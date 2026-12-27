"""Minimal read-only client for Calimoto's Parse Server."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime
from http import HTTPStatus
import json
from typing import Any

from aiohttp import ClientError, ClientSession, ClientTimeout

from .models import record_date

SERVER = "https://parse-server.prod.calimoto.com/parse"
# Public keys that ship in the Calimoto Android app; they identify the app, not a user.
HEADERS = {
    "X-Parse-Application-Id": "E5wspJcHRFQpuyh7f6dsDvo69p75sq3gExyBMl8X",
    "X-Parse-Client-Key": "5xo5HmdZ33bL9FEAhjZxakv8Sfbm2MV7JgNghxgr",
}

TIMEOUT = ClientTimeout(total=30)
READ_ATTEMPTS = 3
RETRY_DELAY = 1.0
PAGE_SIZE = 500

PARSE_LOGIN_FAILED = 101
PARSE_INVALID_SESSION = 209


class CalimotoError(Exception):
    """Calimoto refused a request or sent something unusable."""


class CalimotoConnectionError(CalimotoError):
    """Calimoto could not be reached, or failed in a way worth retrying."""


class CalimotoAuthError(CalimotoError):
    """The password is wrong, or the session token is no longer valid."""


@dataclass(frozen=True, slots=True)
class Login:
    object_id: str
    display_name: str
    session_token: str


class CalimotoClient:
    """Reads the account that owns the session token."""

    def __init__(self, session: ClientSession, token: str | None = None) -> None:
        """Use a shared aiohttp session."""
        self._session = session
        self._token = token

    async def login(self, email: str, password: str) -> Login:
        """Sign in and validate the session details."""
        body = await self._request(
            "POST",
            f"{SERVER}/login",
            headers=HEADERS | {"X-Parse-Revocable-Session": "1"},
            json={"username": email, "password": password},
        )
        object_id = body.get("objectId")
        display_name = body.get("usernameDisplay") or body.get("username")
        session_token = body.get("sessionToken")
        if (
            not isinstance(object_id, str)
            or not object_id
            or not isinstance(display_name, str)
            or not display_name
            or not isinstance(session_token, str)
            or not session_token
        ):
            raise CalimotoError("Calimoto sign-in response is missing account details")
        return Login(object_id, display_name, session_token)

    async def me(self) -> dict[str, Any]:
        """Return the signed-in user."""
        return await self._get("users/me")

    async def ride_revision(self, user_id: str) -> tuple[int, str | None]:
        """Return the ride count and newest edit, which change whenever any ride does."""
        body = await self._query(
            "tblTracks",
            {"userId": user_id},
            order="-updatedAt",
            keys="updatedAt",
            limit=1,
            count=1,
        )
        newest = body["results"][0]["updatedAt"] if body["results"] else None
        return body["count"], newest

    async def rides(self, user_id: str, columns: list[str]) -> list[dict[str, Any]]:
        """Return the given columns of every ride."""
        return await self._all("tblTracks", user_id, ",".join(columns))

    async def route_dates(self, user_id: str) -> list[datetime]:
        """Return when each planned route was made."""
        rows = await self._all("tblRoutes", user_id, "timeCreated")
        return [created for row in rows if (created := record_date(row))]

    async def _all(
        self, class_name: str, user_id: str, keys: str
    ) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        while True:
            body = await self._query(
                class_name,
                {"userId": user_id},
                order="timeCreated,objectId",
                keys=keys,
                limit=PAGE_SIZE,
                skip=len(rows),
                count=1,
            )
            rows += body["results"]
            if not body["results"] or len(rows) >= body["count"]:
                return rows

    async def route_count(self, user_id: str) -> int:
        """Return the number of planned routes."""
        body = await self._query("tblRoutes", {"userId": user_id}, limit=0, count=1)
        return body["count"]

    async def bikes(
        self, bike_ids: tuple[str, ...], columns: list[str]
    ) -> list[dict[str, Any]]:
        """Return the given bikes. Calimoto hides the fields of any other query."""
        if not bike_ids:
            return []
        body = await self._query(
            "tblBikes",
            {"objectId": {"$in": list(bike_ids)}},
            keys=",".join(columns),
            limit=len(bike_ids),
        )
        return body["results"]

    async def file(self, url: str) -> bytes:
        """Download a stored picture. These are public and get no session token."""
        try:
            async with self._session.get(url, timeout=TIMEOUT) as response:
                response.raise_for_status()
                return await response.read()
        except (ClientError, TimeoutError) as err:
            raise CalimotoConnectionError(f"Picture download failed: {err!r}") from err

    async def _query(
        self, class_name: str, where: dict[str, Any], **params: str | int
    ) -> dict[str, Any]:
        return await self._get(
            f"classes/{class_name}", {"where": json.dumps(where), **params}
        )

    async def _get(
        self, path: str, params: dict[str, str | int] | None = None
    ) -> dict[str, Any]:
        headers = HEADERS | {"X-Parse-Session-Token": self._token or ""}
        for attempt in range(1, READ_ATTEMPTS + 1):
            try:
                return await self._request(
                    "GET", f"{SERVER}/{path}", headers=headers, params=params
                )
            except CalimotoConnectionError:
                if attempt == READ_ATTEMPTS:
                    raise
                await asyncio.sleep(RETRY_DELAY * 2 ** (attempt - 1))
        raise AssertionError("unreachable")

    async def _request(self, method: str, url: str, **kwargs: Any) -> dict[str, Any]:
        try:
            async with self._session.request(
                method, url, timeout=TIMEOUT, **kwargs
            ) as response:
                status = response.status
                text = await response.text()
        except (ClientError, TimeoutError) as err:
            raise CalimotoConnectionError(f"Calimoto is unreachable: {err!r}") from err

        if status == HTTPStatus.TOO_MANY_REQUESTS or status >= 500:
            raise CalimotoConnectionError(f"Calimoto answered HTTP {status}")
        try:
            body = json.loads(text)
        except ValueError as err:
            raise CalimotoConnectionError("Calimoto sent invalid JSON") from err
        if status >= 400 or not isinstance(body, dict):
            code = body.get("code") if isinstance(body, dict) else None
            if code in (PARSE_LOGIN_FAILED, PARSE_INVALID_SESSION):
                raise CalimotoAuthError(f"Calimoto rejected the sign-in (code {code})")
            raise CalimotoError(f"Calimoto answered HTTP {status}, code {code}")
        return body
