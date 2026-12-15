"""Premium status."""

from __future__ import annotations

from homeassistant.components.binary_sensor import (
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from .coordinator import CalimotoConfigEntry
from .entity import CalimotoEntity

PARALLEL_UPDATES = 0

PREMIUM = BinarySensorEntityDescription(
    key="premium",
    translation_key="premium",
    entity_category=EntityCategory.DIAGNOSTIC,
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: CalimotoConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the premium sensor."""
    if entry.runtime_data.syncs(PREMIUM.translation_key):
        async_add_entities([PremiumSensor(entry.runtime_data, PREMIUM)])


class PremiumSensor(CalimotoEntity, BinarySensorEntity):
    """On while a premium purchase hasn't expired."""

    @property
    def is_on(self) -> bool:
        """Compare the latest expiry with now, so it turns off without an account change."""
        expires = self.coordinator.data.account.premium_expires
        return expires is not None and expires > dt_util.utcnow()
