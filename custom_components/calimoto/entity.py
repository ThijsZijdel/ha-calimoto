"""Shared entity bases: one device for the account, one per bike."""

from __future__ import annotations

from homeassistant.helpers.device_registry import (
    DeviceEntryType,
    DeviceInfo,
    async_get_device_id_by_identifier,
)
from homeassistant.helpers.entity import EntityDescription
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import CalimotoCoordinator
from .models import Bike


class CalimotoEntity(CoordinatorEntity[CalimotoCoordinator]):
    """An entity on the account device."""

    _attr_has_entity_name = True

    def __init__(
        self, coordinator: CalimotoCoordinator, description: EntityDescription
    ) -> None:
        """Attach the entity to the account."""
        super().__init__(coordinator)
        self.entity_description = description
        account = coordinator.data.account
        self._attr_unique_id = f"{account.object_id}_{description.key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, account.object_id)},
            name="Calimoto",
            manufacturer="Mosa (unofficial)",
            model=account.display_name,
            entry_type=DeviceEntryType.SERVICE,
            configuration_url="https://calimoto.com",
        )


class CalimotoBikeEntity(CoordinatorEntity[CalimotoCoordinator]):
    """An entity on a bike's device."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: CalimotoCoordinator,
        description: EntityDescription,
        bike: Bike,
    ) -> None:
        """Attach the entity to a bike."""
        super().__init__(coordinator)
        self.entity_description = description
        self._bike_id = bike.object_id
        self._attr_unique_id = f"{bike.object_id}_{description.key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, bike.object_id)},
            name=bike.name,
            manufacturer=bike.brand,
            model=bike.model,
            via_device_id=async_get_device_id_by_identifier(
                coordinator.hass,
                (DOMAIN, coordinator.data.account.object_id),
                config_entry_id=coordinator.config_entry.entry_id,
            ),
        )

    @property
    def available(self) -> bool:
        """Go unavailable when the bike leaves the garage."""
        return super().available and self._bike_id in self.coordinator.data.bikes

    @property
    def bike(self) -> Bike:
        """The bike as of the last poll."""
        return self.coordinator.data.bikes[self._bike_id]
