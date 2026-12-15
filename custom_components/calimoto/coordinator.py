"""Polling for the Calimoto integration."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import CalimotoAuthError, CalimotoClient, CalimotoError
from .const import DOMAIN, SCAN_INTERVAL
from .models import (
    Account,
    Bike,
    Ride,
    RideStats,
    parse_account,
    parse_bike,
    recorded_rides,
    ride_stats,
)
from .properties import (
    BIKE_COLUMNS,
    CONF_EXCLUDED,
    TOTAL_COLUMNS,
    bike_columns,
    ride_columns,
)

_LOGGER = logging.getLogger(__name__)

type CalimotoConfigEntry = ConfigEntry[CalimotoCoordinator]


@dataclass(frozen=True, slots=True)
class CalimotoData:
    """The account as of the last poll."""

    account: Account
    bikes: dict[str, Bike]
    recorded: list[Ride]
    rides: RideStats
    route_count: int | None


class CalimotoCoordinator(DataUpdateCoordinator[CalimotoData]):
    """Polls the account, and downloads the ride list only when it changed."""

    config_entry: CalimotoConfigEntry

    def __init__(
        self, hass: HomeAssistant, entry: CalimotoConfigEntry, client: CalimotoClient
    ) -> None:
        """Set up polling for one account."""
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=SCAN_INTERVAL,
        )
        self.client = client
        self.excluded = set(entry.options.get(CONF_EXCLUDED, ()))
        if self.excluded.issuperset(TOTAL_COLUMNS):
            self.excluded.add("rebuild_history")
        self._ride_revision: tuple[int, str | None] | None = None

    def syncs(self, name: str | None) -> bool:
        """Return whether the user wants the entity with this translation key."""
        return name not in self.excluded

    async def _async_update_data(self) -> CalimotoData:
        try:
            account = parse_account(await self.client.me())
            revision, route_count, bikes = await asyncio.gather(
                self.client.ride_revision(account.object_id),
                self._route_count(account),
                self._bikes(account),
            )
            if revision == self._ride_revision:
                recorded = self.data.recorded
            else:
                recorded = recorded_rides(
                    await self.client.rides(
                        account.object_id, ride_columns(self.excluded)
                    )
                )
        except CalimotoAuthError as err:
            raise ConfigEntryAuthFailed(str(err)) from err
        except CalimotoError as err:
            raise UpdateFailed(str(err)) from err

        self._ride_revision = revision
        return CalimotoData(
            account=account,
            bikes=bikes,
            recorded=recorded,
            rides=ride_stats(recorded),
            route_count=route_count,
        )

    async def _route_count(self, account: Account) -> int | None:
        if not self.syncs("route_count"):
            return None
        return await self.client.route_count(account.object_id)

    async def _bikes(self, account: Account) -> dict[str, Bike]:
        if self.excluded.issuperset(BIKE_COLUMNS):
            return {}
        rows = await self.client.bikes(account.bike_ids, bike_columns(self.excluded))
        return {row["objectId"]: parse_bike(row) for row in rows}
