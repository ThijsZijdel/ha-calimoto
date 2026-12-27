"""Diagnostics without anything that identifies the rider or their location."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant

from .coordinator import CalimotoConfigEntry

async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: CalimotoConfigEntry
) -> dict[str, Any]:
    """Return a summary of the last successful poll."""
    data = entry.runtime_data.data
    return {
        "ride_count": data.rides.count,
        "bike_count": len(data.bikes),
        "route_count": data.route_count,
        "has_latest_ride": data.rides.latest is not None,
    }
