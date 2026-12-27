"""Rebuilds the long-term statistics from the dates of past rides and routes.

Home Assistant only counts from the day the integration was installed. Its statistics
hold one row per hour with the value (`state`) and a running total (`sum`), and graphs
of growth are differences between sums.
"""

from __future__ import annotations

from bisect import bisect_left
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from itertools import accumulate

from homeassistant.components.recorder import DOMAIN as RECORDER_DOMAIN, get_instance
from homeassistant.components.recorder.models import (
    StatisticData,
    StatisticMeanType,
    StatisticMetaData,
)
from homeassistant.components.recorder.statistics import (
    async_import_statistics,
    get_last_short_term_statistics,
    get_metadata,
    statistics_during_period,
)
from homeassistant.components.sensor import DOMAIN as SENSOR_DOMAIN
from homeassistant.const import UnitOfLength, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from homeassistant.util.unit_conversion import DistanceConverter, DurationConverter

from .const import DOMAIN
from .coordinator import CalimotoCoordinator

HOUR = timedelta(hours=1)
EPOCH = datetime.fromtimestamp(0, UTC)

type Growth = list[tuple[datetime, float]]


async def async_rebuild_history(
    hass: HomeAssistant, coordinator: CalimotoCoordinator
) -> None:
    """Replace the history of the lifetime sensors with what really happened."""
    rides = coordinator.data.recorded
    routes = (
        await coordinator.client.route_dates(coordinator.data.account.object_id)
        if coordinator.syncs("route_count")
        else []
    )
    growth: dict[str, Growth] = {
        "total_distance": [(ride.started, ride.distance or 0) for ride in rides],
        "total_duration": [(ride.started, ride.duration or 0) for ride in rides],
        "ride_count": [(ride.started, 1) for ride in rides],
        "route_count": [(created, 1) for created in routes],
    }

    registry = er.async_get(hass)
    rebuilt = False
    skipped: list[str] = []
    for entity in er.async_entries_for_config_entry(
        registry, coordinator.config_entry.entry_id
    ):
        events = growth.get(entity.translation_key or "")
        if events is None or entity.domain != SENSOR_DOMAIN or entity.disabled:
            continue
        if await _async_rebuild(hass, entity.entity_id, sorted(events)):
            rebuilt = True
        else:
            skipped.append(entity.entity_id)
    if not rebuilt:
        raise HomeAssistantError(
            translation_domain=DOMAIN, translation_key="no_statistics_yet"
        )
    if skipped:
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="partial_statistics_rebuild",
            translation_placeholders={"entities": ", ".join(skipped)},
        )


async def _async_rebuild(hass: HomeAssistant, entity_id: str, events: Growth) -> bool:
    """Rebuild one sensor. Returns False if it has no statistics to continue from."""
    recorder = get_instance(hass)
    metadata = await recorder.async_add_executor_job(
        lambda: get_metadata(hass, statistic_ids={entity_id})
    )
    latest = await recorder.async_add_executor_job(
        get_last_short_term_statistics, hass, 1, entity_id, False, {"state", "sum"}
    )
    if entity_id not in metadata or entity_id not in latest:
        return False
    existing = await recorder.async_add_executor_job(
        statistics_during_period,
        hass,
        EPOCH,
        None,
        {entity_id},
        "hour",
        None,
        {"state"},
    )
    unit_class = metadata[entity_id][1]["unit_class"]
    unit = metadata[entity_id][1]["unit_of_measurement"]

    # Home Assistant started its sum at 0 on the day of installation, and adds every
    # change to the newest row. Lift the sum to the sensor's value, so that new rows
    # continue where the rebuilt ones end.
    row = latest[entity_id][0]
    offset = (row["state"] or 0) - (row["sum"] or 0)
    if offset:
        recorder.async_adjust_statistics(entity_id, EPOCH, offset, unit)

    async_import_statistics(
        hass,
        StatisticMetaData(
            mean_type=StatisticMeanType.NONE,
            has_sum=True,
            name=None,
            source=RECORDER_DOMAIN,
            statistic_id=entity_id,
            unit_class=unit_class,
            unit_of_measurement=unit,
        ),
        _rows(
            _convert(events, unit_class, unit),
            {
                datetime.fromtimestamp(old["start"], UTC)
                for old in existing.get(entity_id, [])
            },
        ),
    )
    return True


def _convert(events: Growth, unit_class: str | None, unit: str | None) -> Growth:
    """Convert from Calimoto's metres and seconds to the unit of the statistics."""
    if unit_class == DistanceConverter.UNIT_CLASS:
        convert = DistanceConverter.converter_factory(UnitOfLength.METERS, unit)
    elif unit_class == DurationConverter.UNIT_CLASS:
        convert = DurationConverter.converter_factory(UnitOfTime.SECONDS, unit)
    else:
        return events
    return [(when, convert(amount)) for when, amount in events]


def _rows(events: Growth, existing: set[datetime]) -> list[StatisticData]:
    """Return the total at the end of every hour that needs a row."""
    dates = [when for when, _ in events]
    totals = [0.0, *accumulate(amount for _, amount in events)]
    rows: list[StatisticData] = []
    for hour in sorted(existing | _new_hours(dates)):
        total = totals[bisect_left(dates, hour + HOUR)]
        rows.append(StatisticData(start=hour, state=total, sum=total))
    return rows


def _new_hours(dates: Iterable[datetime]) -> set[datetime]:
    """Pick the hours of the rides themselves, plus the last hour of every day.

    That keeps day, week and month graphs exact without a row for each hour of years.
    """
    hours = {_hour(when) for when in dates}
    if not hours:
        return hours
    first = min(hours)
    # A graph needs a row before the first ride to see that ride as growth.
    hours.add(first - HOUR)

    now = dt_util.utcnow()
    day = dt_util.start_of_local_day(dt_util.as_local(first))
    while day < now:
        day = dt_util.start_of_local_day(day.date() + timedelta(days=1))
        hours.add(_hour(day - HOUR))
    # Home Assistant may still be about to write the last full hour itself.
    return {hour for hour in hours if hour < _hour(now) - HOUR}


def _hour(when: datetime) -> datetime:
    return dt_util.as_utc(when).replace(minute=0, second=0, microsecond=0)
