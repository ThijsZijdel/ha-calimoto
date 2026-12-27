"""The last ride's map and the bikes' pictures."""

from __future__ import annotations

from datetime import datetime

from homeassistant.components.image import ImageEntity, ImageEntityDescription
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .api import CalimotoError
from .coordinator import CalimotoConfigEntry, CalimotoCoordinator
from .entity import CalimotoBikeEntity, CalimotoEntity
from .models import Bike

PARALLEL_UPDATES = 0

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"

RIDE_MAP = ImageEntityDescription(key="last_ride_map", translation_key="last_ride_map")
BIKE_PICTURE = ImageEntityDescription(key="picture", translation_key="bike_picture")


async def async_setup_entry(
    hass: HomeAssistant,
    entry: CalimotoConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up ride and bike images."""
    coordinator = entry.runtime_data
    if coordinator.syncs(RIDE_MAP.translation_key):
        async_add_entities([RideMapImage(hass, coordinator)])
    if coordinator.syncs(BIKE_PICTURE.translation_key):
        async_add_entities(
            BikeImage(hass, coordinator, bike) for bike in coordinator.data.bikes.values()
        )


class StoredImage(ImageEntity):
    """A picture in Calimoto's file storage.

    Home Assistant's own URL fetching rejects bike pictures, because the storage serves
    them without a content type. They are JPEG; ride maps are PNG.
    """

    coordinator: CalimotoCoordinator
    _downloaded: tuple[str, bytes] | None = None

    @property
    def source_url(self) -> str | None:
        """Where the current picture is stored."""
        raise NotImplementedError

    async def async_image(self) -> bytes | None:
        """Return the picture, downloading each one once."""
        url = self.source_url
        if url is None:
            return None
        if self._downloaded is None or self._downloaded[0] != url:
            try:
                picture = await self.coordinator.client.file(url)
            except CalimotoError as err:
                raise HomeAssistantError(str(err)) from err
            self._downloaded = (url, picture)
            is_png = picture.startswith(PNG_SIGNATURE)
            self._attr_content_type = "image/png" if is_png else "image/jpeg"
        return self._downloaded[1]


class RideMapImage(CalimotoEntity, StoredImage):
    """Calimoto's map preview of the last ride."""

    def __init__(self, hass: HomeAssistant, coordinator: CalimotoCoordinator) -> None:
        """Set up the map."""
        CalimotoEntity.__init__(self, coordinator, RIDE_MAP)
        ImageEntity.__init__(self, hass)

    @property
    def source_url(self) -> str | None:
        """Where the last ride's map is stored."""
        ride = self.coordinator.data.rides.latest
        return ride.map_url if ride else None

    @property
    def image_last_updated(self) -> datetime | None:
        """When the last ride was last saved."""
        ride = self.coordinator.data.rides.latest
        return ride.updated if ride else None


class BikeImage(CalimotoBikeEntity, StoredImage):
    """The picture of a bike."""

    def __init__(
        self, hass: HomeAssistant, coordinator: CalimotoCoordinator, bike: Bike
    ) -> None:
        """Set up the picture."""
        CalimotoBikeEntity.__init__(self, coordinator, BIKE_PICTURE, bike)
        ImageEntity.__init__(self, hass)

    @property
    def available(self) -> bool:
        return super().available and self.source_url is not None

    @property
    def source_url(self) -> str | None:
        """Where the bike's picture is stored."""
        bike = self.coordinator.data.bikes.get(self._bike_id)
        return bike.picture_url if bike else None

    @property
    def image_last_updated(self) -> datetime | None:
        """When the bike was last edited."""
        return self.bike.updated
