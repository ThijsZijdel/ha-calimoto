"""Typed views of Calimoto's Parse records. Free of Home Assistant imports."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

GPX_UPLOAD_DEVICE = "gpx-web"


@dataclass(frozen=True, slots=True)
class Account:
    """The signed-in user."""

    object_id: str
    display_name: str
    bike_ids: tuple[str, ...]
    premium_expires: datetime | None
    premium_type: str | None


@dataclass(frozen=True, slots=True)
class Bike:
    """A bike in the garage."""

    object_id: str
    name: str
    brand: str | None
    model: str | None
    type: str | None
    color: str | None
    build_year: int | None
    picture_url: str | None
    updated: datetime | None


@dataclass(frozen=True, slots=True)
class Ride:
    """A recorded ride, in the API's own units: metres, seconds and m/s."""

    object_id: str
    name: str | None
    started: datetime
    updated: datetime | None
    distance: float | None
    duration: float | None
    speed_max: float | None
    speed_average: float | None
    ascent: float | None
    descent: float | None
    track_type: str | None
    region: str | None
    device: str | None
    map_url: str | None


@dataclass(frozen=True, slots=True)
class RideStats:
    """Lifetime figures over the recorded rides."""

    count: int
    distance: float
    duration: float
    latest: Ride | None


def parse_date(value: Any) -> datetime | None:
    """Read a Parse Date column or a plain ISO timestamp."""
    if isinstance(value, dict):
        value = value.get("iso")
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if parsed.tzinfo else None


def record_date(record: dict[str, Any]) -> datetime | None:
    """Return when a ride or route was made, or else uploaded."""
    return parse_date(record.get("timeCreated")) or parse_date(record.get("createdAt"))


def _file_url(value: Any) -> str | None:
    return value.get("url") if isinstance(value, dict) else None


def parse_account(record: dict[str, Any]) -> Account:
    """Read the user, taking premium from the entitlement that lasts longest."""
    entitlements = [
        (expires, purchase.get("premiumType"))
        for purchase in record.get("purchaseInfo") or []
        if (expires := parse_date(purchase.get("expiration")))
    ]
    expires, premium_type = max(
        entitlements, key=lambda item: item[0], default=(None, None)
    )
    return Account(
        object_id=record["objectId"],
        display_name=record.get("usernameDisplay") or record["username"],
        bike_ids=tuple(bike["objectId"] for bike in record.get("bikes") or []),
        premium_expires=expires,
        premium_type=premium_type,
    )


def parse_bike(record: dict[str, Any]) -> Bike:
    """Read a bike, naming it after its brand and model if it has no nickname."""
    brand, model = record.get("brand"), record.get("model")
    return Bike(
        object_id=record["objectId"],
        name=record.get("nickName") or " ".join(filter(None, (brand, model))) or "Bike",
        brand=brand,
        model=model,
        type=record.get("type"),
        color=record.get("color"),
        build_year=record.get("buildYear"),
        picture_url=_file_url(record.get("picture")),
        updated=parse_date(record.get("updatedAt")),
    )


def _parse_ride(record: dict[str, Any]) -> Ride | None:
    started = record_date(record)
    if started is None:
        return None
    return Ride(
        object_id=record["objectId"],
        name=record.get("name"),
        started=started,
        updated=parse_date(record.get("updatedAt")),
        distance=record.get("distance"),
        duration=record.get("duration"),
        speed_max=record.get("speedMax"),
        speed_average=record.get("speedAverage"),
        ascent=record.get("altitudeIncline"),
        descent=record.get("altitudeDecline"),
        track_type=record.get("typeTrack"),
        region=record.get("regionCode"),
        device=record.get("device"),
        map_url=_file_url(record.get("image")),
    )


def recorded_rides(records: Iterable[dict[str, Any]]) -> list[Ride]:
    """Return the rides that were really recorded, each of them once.

    GPX uploads carry their upload date and an estimated duration. Saving a recording
    again adds a row with the same start time to the millisecond; the longest copy counts.
    """
    by_start: dict[datetime, Ride] = {}
    for record in records:
        ride = _parse_ride(record)
        if ride is None or ride.device == GPX_UPLOAD_DEVICE:
            continue
        kept = by_start.get(ride.started)
        if kept is None or (ride.distance or 0) > (kept.distance or 0):
            by_start[ride.started] = ride
    return list(by_start.values())


def ride_stats(rides: list[Ride]) -> RideStats:
    """Add up the rides."""
    return RideStats(
        count=len(rides),
        distance=sum(ride.distance or 0 for ride in rides),
        duration=sum(ride.duration or 0 for ride in rides),
        latest=max(rides, key=lambda ride: ride.started, default=None),
    )
