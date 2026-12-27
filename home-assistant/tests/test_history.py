"""Rebuilding the statistics, in a real recorder database."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from freezegun.api import FrozenDateTimeFactory
from homeassistant.components.recorder import get_instance
from homeassistant.components.recorder.statistics import (
    get_last_short_term_statistics,
    statistics_during_period,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)
from pytest_homeassistant_custom_component.components.recorder.common import (
    async_wait_recording_done,
    do_adhoc_statistics,
)

from custom_components.calimoto import history
from custom_components.calimoto.const import SCAN_INTERVAL

from .conftest import FakeCalimoto, ride

DISTANCE = "sensor.calimoto_total_distance"
DURATION = "sensor.calimoto_total_duration"
RIDES = "sensor.calimoto_ride_count"
ROUTES = "sensor.calimoto_route_count"


@pytest.fixture(autouse=True)
async def _installed(
    hass: HomeAssistant,
    calimoto: FakeCalimoto,
    entry: MockConfigEntry,
    freezer: FrozenDateTimeFactory,
) -> None:
    """Install the integration months after the last ride."""
    await hass.config.async_set_time_zone("Europe/Amsterdam")
    freezer.move_to("2026-08-10T10:01:00Z")
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def record(hass: HomeAssistant) -> None:
    """Let Home Assistant write the statistics of the current five minutes."""
    await async_wait_recording_done(hass)
    now = dt_util.utcnow()
    start = now.replace(minute=now.minute // 5 * 5, second=0, microsecond=0)
    do_adhoc_statistics(hass, start=start)
    await async_wait_recording_done(hass)


async def press(hass: HomeAssistant) -> None:
    """Press the button."""
    await hass.services.async_call(
        "button",
        "press",
        {"entity_id": "button.calimoto_rebuild_history"},
        blocking=True,
    )
    await async_wait_recording_done(hass)


async def growth(
    hass: HomeAssistant, entity_id: str, period: str = "month"
) -> dict[str, float]:
    """Return what a graph of growth shows, without the empty bars."""
    rows = await get_instance(hass).async_add_executor_job(
        statistics_during_period,
        hass,
        datetime(2026, 1, 1, tzinfo=UTC),
        None,
        {entity_id},
        period,
        None,
        {"change"},
    )
    return {
        dt_util.as_local(dt_util.utc_from_timestamp(row["start"])).strftime(
            "%m-%d" if period == "day" else "%m"
        ): pytest.approx(row["change"])
        for row in rows.get(entity_id, [])
        if row["change"]
    }


async def newest(hass: HomeAssistant, entity_id: str) -> tuple[float, float]:
    """Return the value and running total that Home Assistant continues from."""
    rows = await get_instance(hass).async_add_executor_job(
        get_last_short_term_statistics, hass, 1, entity_id, False, {"state", "sum"}
    )
    return rows[entity_id][0]["state"], rows[entity_id][0]["sum"]


async def test_growth_follows_the_ride_dates(hass: HomeAssistant) -> None:
    """The past is empty after installation, and exact after a rebuild."""
    await record(hass)
    assert await growth(hass, DISTANCE) == {}
    assert await newest(hass, DISTANCE) == (250.5, 0)

    await press(hass)

    assert await growth(hass, DISTANCE) == {"05": 250.5}
    assert await growth(hass, DISTANCE, "day") == {
        "05-01": 100,
        "05-02": 100,
        "05-03": 50.5,
    }
    assert await growth(hass, DURATION) == {"05": 6}
    assert await growth(hass, RIDES) == {"05": 3}
    assert await growth(hass, ROUTES) == {"04": 7}
    assert await newest(hass, DISTANCE) == (250.5, 250.5)


async def test_new_rides_continue_from_the_rebuilt_history(
    hass: HomeAssistant, calimoto: FakeCalimoto, freezer: FrozenDateTimeFactory
) -> None:
    """The next ride adds only itself, and rebuilding again changes nothing."""
    await record(hass)
    await press(hass)

    calimoto.rides.append(ride("d", "2026-08-10T10:15:00.000Z", distance=30_000))
    freezer.tick(SCAN_INTERVAL + timedelta(seconds=5))
    async_fire_time_changed(hass)
    await hass.async_block_till_done(wait_background_tasks=True)
    await record(hass)
    assert await newest(hass, DISTANCE) == (280.5, 280.5)

    freezer.move_to("2026-08-10T10:56:00Z")
    hass.states.async_set("sensor.unrelated", "1")
    await record(hass)
    expected = {"05": 250.5, "08": 30}
    assert await growth(hass, DISTANCE) == expected

    await press(hass)
    assert await growth(hass, DISTANCE) == expected
    assert await newest(hass, DISTANCE) == (280.5, 280.5)


async def test_a_ride_deleted_at_calimoto_leaves_the_history(
    hass: HomeAssistant, calimoto: FakeCalimoto
) -> None:
    """Rebuilding replaces what an earlier rebuild wrote."""
    await record(hass)
    await press(hass)
    del calimoto.rides[0]
    await press(hass)
    assert await growth(hass, DISTANCE, "day") == {"05-02": 100, "05-03": 50.5}


async def test_nothing_changes_without_statistics_or_calimoto(
    hass: HomeAssistant, calimoto: FakeCalimoto
) -> None:
    """The button explains why it can't work yet."""
    with pytest.raises(HomeAssistantError) as error:
        await press(hass)
    assert error.value.translation_key == "no_statistics_yet"

    await record(hass)
    calimoto.failure = (503, {})
    with pytest.raises(HomeAssistantError) as error:
        await press(hass)
    assert error.value.translation_key == "calimoto_unavailable"
    assert await growth(hass, DISTANCE) == {}


async def test_partial_rebuild_names_the_total_without_statistics(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    await record(hass)

    def without_route_statistics(hass, limit, statistic_id, has_mean, types):
        if statistic_id == ROUTES:
            return {}
        return get_last_short_term_statistics(hass, limit, statistic_id, has_mean, types)

    monkeypatch.setattr(
        history, "get_last_short_term_statistics", without_route_statistics
    )
    with pytest.raises(HomeAssistantError) as error:
        await press(hass)
    await async_wait_recording_done(hass)

    assert error.value.translation_key == "partial_statistics_rebuild"
    assert error.value.translation_placeholders == {"entities": ROUTES}
    assert await growth(hass, DISTANCE) == {"05": 250.5}
    assert await growth(hass, ROUTES) == {}
