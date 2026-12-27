"""A fake Calimoto account, served through Home Assistant's mocked HTTP session."""

from __future__ import annotations

import json
import re
from typing import Any

from homeassistant.components.recorder import Recorder
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
    AiohttpClientMockResponse,
)
from yarl import URL

from custom_components.calimoto import api
from custom_components.calimoto.const import DOMAIN

EMAIL = "rider@example.com"
TOKEN = "r:test-token"
JPEG = b"\xff\xd8\xff\xe0 not really a picture"
PNG = b"\x89PNG\r\n\x1a\n not really a picture"


def date(iso: str) -> dict[str, str]:
    """Build a Parse Date column."""
    return {"__type": "Date", "iso": iso}


def ride(object_id: str, started: str, **fields: Any) -> dict[str, Any]:
    """Build a recorded ride of 100 km in 2 hours."""
    return {
        "objectId": object_id,
        "name": f"Ride {object_id}",
        "timeCreated": date(started),
        "updatedAt": started,
        "distance": 100_000,
        "duration": 7_200,
        "speedMax": 30,
        "speedAverage": 15,
        "altitudeIncline": 250,
        "altitudeDecline": 240,
        "typeTrack": "TRACKING",
        "regionCode": "EUROPE",
        "device": "ios",
        "image": {"__type": "File", "url": f"https://files.example.com/{object_id}"},
    } | fields


class FakeCalimoto:
    """Holds the account and answers the integration's requests."""

    def __init__(self) -> None:
        """Start with three recordings, a repeat save and a GPX upload."""
        self.password = "correct"
        self.failure: tuple[int, dict[str, Any]] | None = None
        self.max_page = 1000
        self.delete_after_first_ride_page: str | None = None
        self.requests: list[str] = []
        self.ride_pages = 0
        self.columns: dict[str, set[str]] = {}
        self.user: dict[str, Any] = {
            "objectId": "user1",
            "username": "rider",
            "usernameDisplay": "Rider",
            "bikes": [{"objectId": "bike1"}, {"objectId": "bike2"}],
            "purchaseInfo": [
                {"premiumType": "monthly", "expiration": date("2020-01-01T00:00:00Z")},
                {"premiumType": "yearly", "expiration": date("2099-01-01T00:00:00Z")},
            ],
        }
        self.bikes = [
            {
                "objectId": "bike1",
                "brand": "Acme",
                "model": "Roadster",
                "nickName": "Red",
                "type": "touring",
                "color": "red",
                "buildYear": 2021,
                "picture": {"url": "https://files.example.com/bike1"},
                "updatedAt": "2026-01-01T00:00:00Z",
            },
            {"objectId": "bike2", "brand": "Acme", "model": "Scooter"},
        ]
        self.rides = [
            ride("a", "2026-05-01T08:00:00.001Z"),
            ride("b", "2026-05-02T08:00:00.002Z"),
            ride("b-trimmed", "2026-05-02T08:00:00.002Z", distance=90_000),
            ride("c", "2026-05-03T08:00:00.003Z", distance=50_500),
            ride("upload", "2026-06-01T08:00:00.000Z", device="gpx-web"),
        ]
        self.routes = [
            {"objectId": str(day), "timeCreated": date(f"2026-04-0{day}T12:00:00Z")}
            for day in range(1, 8)
        ]

    async def respond(
        self, method: str, url: URL, data: Any
    ) -> AiohttpClientMockResponse:
        """Answer one request the way Calimoto's Parse Server does."""
        path = url.path.removeprefix("/parse/")
        self.requests.append(path)

        def reply(body: Any, status: int = 200) -> AiohttpClientMockResponse:
            return AiohttpClientMockResponse(method, url, status=status, json=body)

        if url.host == "files.example.com":
            picture = JPEG if url.path.startswith("/bike") else PNG
            return AiohttpClientMockResponse(method, url, response=picture)
        if self.failure:
            return reply(self.failure[1], self.failure[0])
        if path == "login":
            if data["password"] != self.password:
                return reply({"code": 101, "error": "Invalid username/password."}, 404)
            return reply(self.user | {"sessionToken": TOKEN})
        if path == "users/me":
            return reply(self.user)

        rows = {
            "classes/tblTracks": self.rides,
            "classes/tblBikes": self.bikes,
            "classes/tblRoutes": self.routes,
        }[path]
        where = json.loads(url.query["where"])
        if path == "classes/tblBikes":
            rows = [row for row in rows if row["objectId"] in where["objectId"]["$in"]]
        else:
            assert where == {"userId": self.user["objectId"]}
        if url.query.get("order") == "-updatedAt":
            rows = sorted(rows, key=lambda row: row["updatedAt"], reverse=True)
        if keys := url.query.get("keys"):
            columns = set(keys.split(","))
            if url.query.get("order") != "-updatedAt":
                self.columns[path] = columns
            columns = columns | {"objectId", "createdAt", "updatedAt"}
            rows = [{k: v for k, v in row.items() if k in columns} for row in rows]
        skip = int(url.query.get("skip", 0))
        limit = min(int(url.query["limit"]), self.max_page)
        response = reply({"results": rows[skip : skip + limit], "count": len(rows)})
        if path == "classes/tblTracks" and url.query.get("order") == "timeCreated,objectId":
            self.ride_pages += 1
            if skip == 0 and self.delete_after_first_ride_page is not None:
                deleted = self.delete_after_first_ride_page
                self.delete_after_first_ride_page = None
                self.rides = [row for row in self.rides if row["objectId"] != deleted]
        return response


@pytest.fixture(autouse=True)
def _custom_integrations(
    recorder_mock: Recorder, enable_custom_integrations: None
) -> None:
    """Let Home Assistant load this integration, which needs a recorder."""


@pytest.fixture(autouse=True)
def _no_retry_delay(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api, "RETRY_DELAY", 0)


@pytest.fixture
def calimoto(aioclient_mock: AiohttpClientMocker) -> FakeCalimoto:
    """Serve the fake account."""
    fake = FakeCalimoto()
    for method in ("get", "post"):
        aioclient_mock.request(method, re.compile(".*"), side_effect=fake.respond)
    return fake


@pytest.fixture
def entry() -> MockConfigEntry:
    """An account that was set up earlier."""
    return MockConfigEntry(
        domain=DOMAIN,
        title="Rider",
        unique_id="user1",
        data={"email": EMAIL, "token": TOKEN},
    )
