"""What can be left out of the sync, and which Calimoto columns each choice needs.

A property is named after the translation key of its entity.
"""

from __future__ import annotations

from collections.abc import Collection
from typing import Final

CONF_EXCLUDED: Final = "excluded"

RIDE_COLUMNS: Final[dict[str, tuple[str, ...]]] = {
    "last_ride_name": ("name", "typeTrack"),
    "last_ride_date": (),
    "last_ride_distance": (),
    "last_ride_duration": ("duration",),
    "last_ride_max_speed": ("speedMax",),
    "last_ride_avg_speed": ("speedAverage",),
    "last_ride_ascent": ("altitudeIncline",),
    "last_ride_descent": ("altitudeDecline",),
    "last_ride_region": ("regionCode",),
    "last_ride_map": ("image",),
}
TOTAL_COLUMNS: Final[dict[str, tuple[str, ...]]] = {
    "total_distance": (),
    "total_duration": ("duration",),
    "ride_count": (),
    "route_count": (),
}
BIKE_COLUMNS: Final[dict[str, tuple[str, ...]]] = {
    "bike_type": ("type",),
    "bike_build_year": ("buildYear",),
    "bike_color": ("color",),
    "bike_picture": ("picture",),
}

# The groups of the options form.
GROUPS: Final[dict[str, tuple[str, ...]]] = {
    "last_ride": tuple(RIDE_COLUMNS),
    "totals": tuple(TOTAL_COLUMNS),
    "premium": ("premium", "premium_expiry", "premium_type"),
    "bikes": tuple(BIKE_COLUMNS),
}

# Always needed, to tell recordings from uploads and repeat saves.
RIDE_BASE_COLUMNS: Final = ("timeCreated", "distance", "device")
BIKE_BASE_COLUMNS: Final = ("brand", "model", "nickName")


def ride_columns(excluded: Collection[str]) -> list[str]:
    """Return the ride columns to ask Calimoto for."""
    return _columns(RIDE_BASE_COLUMNS, RIDE_COLUMNS | TOTAL_COLUMNS, excluded)


def bike_columns(excluded: Collection[str]) -> list[str]:
    """Return the bike columns to ask Calimoto for."""
    return _columns(BIKE_BASE_COLUMNS, BIKE_COLUMNS, excluded)


def _columns(
    base: tuple[str, ...],
    optional: dict[str, tuple[str, ...]],
    excluded: Collection[str],
) -> list[str]:
    wanted = [
        column
        for name, columns in optional.items()
        if name not in excluded
        for column in columns
    ]
    return list(dict.fromkeys((*base, *wanted)))
