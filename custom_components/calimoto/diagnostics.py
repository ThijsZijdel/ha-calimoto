"""Diagnostics without anything that identifies the rider or their location."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.const import CONF_EMAIL, CONF_TOKEN
from homeassistant.core import HomeAssistant

from .coordinator import CalimotoConfigEntry

TO_REDACT = {
    CONF_EMAIL,
    CONF_TOKEN,
    "object_id",
    "display_name",
    "bike_ids",
    "name",
    "map_url",
    "picture_url",
}


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: CalimotoConfigEntry
) -> dict[str, Any]:
    """Return the entry and the last poll, redacted."""
    data = entry.runtime_data.data
    return {
        "entry": async_redact_data(dict(entry.data), TO_REDACT),
        "account": async_redact_data(asdict(data.account), TO_REDACT),
        "bikes": [
            async_redact_data(asdict(bike), TO_REDACT) for bike in data.bikes.values()
        ],
        "rides": async_redact_data(asdict(data.rides), TO_REDACT),
        "route_count": data.route_count,
    }
