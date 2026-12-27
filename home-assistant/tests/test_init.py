"""Polling, totals and entities."""

from __future__ import annotations

from datetime import timedelta

from homeassistant.components.image import async_get_image
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)

from custom_components.calimoto.const import DOMAIN, SCAN_INTERVAL
from custom_components.calimoto.diagnostics import async_get_config_entry_diagnostics

from .conftest import JPEG, PNG, FakeCalimoto, ride


async def setup(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """Load the integration."""
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def poll(hass: HomeAssistant) -> None:
    """Let the next scheduled poll run."""
    async_fire_time_changed(
        hass, dt_util.utcnow() + SCAN_INTERVAL + timedelta(seconds=5)
    )
    await hass.async_block_till_done(wait_background_tasks=True)


def value(hass: HomeAssistant, entity_id: str) -> str:
    """Return an entity's state."""
    state = hass.states.get(entity_id)
    assert state, f"{entity_id} is missing; there are {hass.states.async_entity_ids()}"
    return state.state


async def test_entities(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """Every value arrives in the unit it's shown in."""
    await setup(hass, entry)

    expected = {
        "sensor.calimoto_last_ride_name": "Ride c",
        "sensor.calimoto_last_ride_date": "2026-05-03T08:00:00+00:00",
        "sensor.calimoto_last_ride_distance": 50.5,
        "sensor.calimoto_last_ride_duration": 120,
        "sensor.calimoto_last_ride_max_speed": 108,
        "sensor.calimoto_last_ride_avg_speed": 54,
        "sensor.calimoto_last_ride_ascent": 250,
        "sensor.calimoto_last_ride_descent": 240,
        "sensor.calimoto_last_ride_region": "EUROPE",
        "sensor.calimoto_total_distance": 250.5,
        "sensor.calimoto_total_duration": 6,
        "sensor.calimoto_ride_count": 3,
        "sensor.calimoto_route_count": 7,
        "sensor.calimoto_premium_expiry": "2099-01-01T00:00:00+00:00",
        "sensor.calimoto_premium_type": "yearly",
        "binary_sensor.calimoto_premium": "on",
        "sensor.red_type": "touring",
        "sensor.red_build_year": "2021",
        "sensor.red_colour": "red",
        "sensor.acme_scooter_type": "unknown",
    }
    for entity_id, wanted in expected.items():
        state = value(hass, entity_id)
        if isinstance(wanted, str):
            assert state == wanted, entity_id
        else:
            assert float(state) == pytest.approx(wanted), entity_id

    distance = hass.states.get("sensor.calimoto_last_ride_distance")
    assert distance.attributes["unit_of_measurement"] == "km"
    name = hass.states.get("sensor.calimoto_last_ride_name")
    assert name.attributes["share_link"].endswith("/t-c")


async def test_images(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """Pictures load although the storage sends no content type, and only once."""
    await setup(hass, entry)

    for entity_id, content_type, content in (
        ("image.calimoto_last_ride_map", "image/png", PNG),
        ("image.red_picture", "image/jpeg", JPEG),
    ):
        for _ in range(2):
            image = await async_get_image(hass, entity_id)
            assert (image.content_type, image.content) == (content_type, content)
    assert calimoto.requests.count("/c") == 1


async def test_first_bike_picture_appears_on_poll(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    await setup(hass, entry)
    entity_id = "image.acme_scooter_picture"
    assert value(hass, entity_id) == "unavailable"
    calimoto.bikes[1]["picture"] = {"url": "https://files.example.com/bike2"}

    await poll(hass)

    image = await async_get_image(hass, entity_id)
    assert image.content == JPEG


async def test_rides_download_only_after_a_change(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """An unchanged account costs one small ride query per poll, not the full list."""
    await setup(hass, entry)
    assert calimoto.ride_pages == 1

    calimoto.requests.clear()
    await poll(hass)
    assert calimoto.requests.count("classes/tblTracks") == 1
    assert calimoto.ride_pages == 1

    calimoto.rides.append(ride("d", "2026-07-01T08:00:00.000Z"))
    await poll(hass)
    assert calimoto.ride_pages == 2
    assert value(hass, "sensor.calimoto_last_ride_name") == "Ride d"
    assert float(value(hass, "sensor.calimoto_total_distance")) == pytest.approx(350.5)

    del calimoto.rides[0]
    await poll(hass)
    assert value(hass, "sensor.calimoto_ride_count") == "3"


async def test_server_side_page_limit(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """All rides count even if the server returns fewer rows than asked for."""
    calimoto.max_page = 2
    await setup(hass, entry)
    assert value(hass, "sensor.calimoto_ride_count") == "3"


async def test_ride_removed_between_pages_does_not_skew_totals(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    calimoto.max_page = 2
    calimoto.delete_after_first_ride_page = "a"

    await setup(hass, entry)

    assert value(hass, "sensor.calimoto_ride_count") == "2"
    assert float(value(hass, "sensor.calimoto_total_distance")) == pytest.approx(150.5)


async def test_account_without_rides(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """Last-ride sensors are unknown, not zero."""
    calimoto.rides = []
    calimoto.user |= {"bikes": [], "purchaseInfo": []}
    await setup(hass, entry)
    assert value(hass, "sensor.calimoto_last_ride_distance") == "unknown"
    assert value(hass, "sensor.calimoto_ride_count") == "0"
    assert value(hass, "binary_sensor.calimoto_premium") == "off"


async def test_outage_and_recovery(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """An outage makes entities unavailable until the next good poll."""
    await setup(hass, entry)
    calimoto.failure = (503, {})
    await poll(hass)
    assert value(hass, "sensor.calimoto_total_distance") == "unavailable"

    calimoto.failure = None
    await poll(hass)
    assert float(value(hass, "sensor.calimoto_total_distance")) == pytest.approx(250.5)


async def test_revoked_session_asks_to_sign_in_again(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """Parse error 209 starts the reauth flow, without retrying."""
    calimoto.failure = (400, {"code": 209, "error": "Invalid session token"})
    await setup(hass, entry)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    assert calimoto.requests == ["users/me"]
    (flow,) = hass.config_entries.flow.async_progress()
    assert flow["step_id"] == "reauth_confirm"


async def test_sold_bike_disappears(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """The device goes when the bike leaves the garage."""
    await setup(hass, entry)
    registry = dr.async_get(hass)
    assert registry.async_get_device_by_identifier((DOMAIN, "bike2"), entry.entry_id)
    # The bikes hang off the account's device.
    account = registry.async_get_device_by_identifier((DOMAIN, "user1"), entry.entry_id)
    bike = registry.async_get_device_by_identifier((DOMAIN, "bike1"), entry.entry_id)
    assert account and bike and bike.via_device_id == account.id

    calimoto.user["bikes"].pop()
    await poll(hass)
    left = {
        identifier
        for device in dr.async_entries_for_config_entry(registry, entry.entry_id)
        for identifier in device.identifiers
    }
    assert left == {(DOMAIN, "user1"), (DOMAIN, "bike1")}


async def test_unload(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """The account can be removed."""
    await setup(hass, entry)
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert entry.state is ConfigEntryState.NOT_LOADED


async def test_diagnostics_hide_the_rider(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """The support download contains aggregate counts, without ride details."""
    await setup(hass, entry)
    diagnostics = await async_get_config_entry_diagnostics(hass, entry)
    assert diagnostics == {
        "ride_count": 3,
        "bike_count": 2,
        "route_count": 7,
        "has_latest_ride": True,
    }
