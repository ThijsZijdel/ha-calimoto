"""Choosing what to sync."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr, entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.calimoto.properties import GROUPS

from .conftest import FakeCalimoto

EVERYTHING = {group: list(names) for group, names in GROUPS.items()}


async def setup(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """Load the integration."""
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def choose(
    hass: HomeAssistant, entry: MockConfigEntry, ticked: dict[str, Any]
) -> None:
    """Submit the options form."""
    form = await hass.config_entries.options.async_init(entry.entry_id)
    result = await hass.config_entries.options.async_configure(form["flow_id"], ticked)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()


async def ticked(hass: HomeAssistant, entry: MockConfigEntry) -> dict[str, list[str]]:
    """Return what the options form shows as ticked."""
    form = await hass.config_entries.options.async_init(entry.entry_id)
    hass.config_entries.options.async_abort(form["flow_id"])
    fields = form["data_schema"].schema
    return {str(field): field.description["suggested_value"] for field in fields}


def without(name: str) -> dict[str, list[str]]:
    """Return a form with one box unticked."""
    return {
        group: [item for item in names if item != name]
        for group, names in EVERYTHING.items()
    }


async def test_everything_is_synced_by_default(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """All boxes start ticked, and every entity has one."""
    await setup(hass, entry)
    assert await ticked(hass, entry) == EVERYTHING

    entities = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    boxes = {name for names in EVERYTHING.values() for name in names}
    assert {item.translation_key for item in entities} == boxes | {"rebuild_history"}


async def test_unticked_property_is_not_requested_and_can_come_back(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """Without max speed there's no entity, and Calimoto isn't asked for it."""
    await setup(hass, entry)
    before = set(hass.states.async_entity_ids())
    assert "speedMax" in calimoto.columns["classes/tblTracks"]

    await choose(hass, entry, without("last_ride_max_speed"))
    gone = {"sensor.calimoto_last_ride_max_speed"}
    assert before - set(hass.states.async_entity_ids()) == gone
    assert er.async_get(hass).async_get(gone.pop()) is None
    assert "speedMax" not in calimoto.columns["classes/tblTracks"]
    assert await ticked(hass, entry) == without("last_ride_max_speed")
    assert float(hass.states.get("sensor.calimoto_total_distance").state) == 250.5

    await choose(hass, entry, EVERYTHING)
    assert set(hass.states.async_entity_ids()) == before
    assert float(hass.states.get("sensor.calimoto_last_ride_max_speed").state) == 108


async def test_shared_column_stays_while_one_property_needs_it(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """The total duration still adds up without the last ride's duration."""
    await setup(hass, entry)
    await choose(hass, entry, without("last_ride_duration"))
    assert hass.states.get("sensor.calimoto_last_ride_duration") is None
    assert float(hass.states.get("sensor.calimoto_total_duration").state) == 6


async def test_nothing_ticked(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """Every entity and bike goes, along with the button that has nothing to rebuild."""
    await setup(hass, entry)
    calimoto.requests.clear()
    await choose(hass, entry, {})

    assert er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id) == []
    devices = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    assert [device.name for device in devices] == ["Calimoto"]
    base = {"timeCreated", "distance", "device"}
    assert calimoto.columns["classes/tblTracks"] == base
    assert "classes/tblBikes" not in calimoto.requests
    assert "classes/tblRoutes" not in calimoto.requests
