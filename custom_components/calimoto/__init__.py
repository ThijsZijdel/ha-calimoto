"""The Calimoto integration: your rides, garage and premium status, read-only."""

from __future__ import annotations

from homeassistant.const import CONF_TOKEN, Platform
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import CalimotoClient
from .const import DOMAIN
from .coordinator import CalimotoConfigEntry, CalimotoCoordinator

PLATFORMS = [
    Platform.BINARY_SENSOR,
    Platform.BUTTON,
    Platform.IMAGE,
    Platform.SENSOR,
]


async def async_setup_entry(hass: HomeAssistant, entry: CalimotoConfigEntry) -> bool:
    """Set up one Calimoto account."""
    client = CalimotoClient(async_get_clientsession(hass), entry.data[CONF_TOKEN])
    coordinator = CalimotoCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator

    _sync_entity_registry(hass, entry)
    account_id = coordinator.data.account.object_id
    garage_ids = set(coordinator.data.account.bike_ids)
    bike_ids = set(coordinator.data.bikes)
    _remove_stale_devices(hass, entry, garage_ids | {account_id})
    # Bikes point at the account's registry entry, so that has to exist first.
    dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={(DOMAIN, account_id)}
    )
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    @callback
    def reload_on_garage_change() -> None:
        if (
            set(coordinator.data.bikes) != bike_ids
            or set(coordinator.data.account.bike_ids) != garage_ids
        ):
            hass.config_entries.async_schedule_reload(entry.entry_id)

    entry.async_on_unload(coordinator.async_add_listener(reload_on_garage_change))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: CalimotoConfigEntry) -> bool:
    """Unload one Calimoto account."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


def _sync_entity_registry(hass: HomeAssistant, entry: CalimotoConfigEntry) -> None:
    registry = er.async_get(hass)
    for entity in er.async_entries_for_config_entry(registry, entry.entry_id):
        if entry.runtime_data.syncs(entity.translation_key):
            if not entity.options.get(DOMAIN, {}).get("sync_disabled"):
                continue
            if entity.disabled_by == er.RegistryEntryDisabler.INTEGRATION:
                registry.async_update_entity(entity.entity_id, disabled_by=None)
            registry.async_update_entity_options(entity.entity_id, DOMAIN, None)
        elif entity.disabled_by is None:
            registry.async_update_entity_options(
                entity.entity_id, DOMAIN, {"sync_disabled": True}
            )
            registry.async_update_entity(
                entity.entity_id, disabled_by=er.RegistryEntryDisabler.INTEGRATION
            )


def _remove_stale_devices(
    hass: HomeAssistant, entry: CalimotoConfigEntry, current_ids: set[str]
) -> None:
    registry = dr.async_get(hass)
    current = {(DOMAIN, object_id) for object_id in current_ids}
    for device in dr.async_entries_for_config_entry(registry, entry.entry_id):
        if not device.identifiers & current:
            registry.async_remove_device(device.id)
