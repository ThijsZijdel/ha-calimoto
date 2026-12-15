"""The button that rebuilds the statistics from past rides."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity, ButtonEntityDescription
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .api import CalimotoError
from .const import DOMAIN
from .coordinator import CalimotoConfigEntry
from .entity import CalimotoEntity
from .history import async_rebuild_history

PARALLEL_UPDATES = 1

REBUILD_HISTORY = ButtonEntityDescription(
    key="rebuild_history",
    translation_key="rebuild_history",
    entity_category=EntityCategory.CONFIG,
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: CalimotoConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the button, unless there are no totals to rebuild."""
    coordinator = entry.runtime_data
    if coordinator.syncs(REBUILD_HISTORY.translation_key):
        async_add_entities([RebuildHistoryButton(coordinator, REBUILD_HISTORY)])


class RebuildHistoryButton(CalimotoEntity, ButtonEntity):
    """Fills in the growth from before the integration was installed."""

    async def async_press(self) -> None:
        """Get the latest rides, then rebuild."""
        await self.coordinator.async_refresh()
        try:
            if not self.coordinator.last_update_success:
                raise CalimotoError("The last poll failed")
            await async_rebuild_history(self.hass, self.coordinator)
        except CalimotoError as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN, translation_key="calimoto_unavailable"
            ) from err
