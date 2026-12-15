"""Sensors for the last ride, lifetime totals, premium and the garage."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import EntityCategory, UnitOfLength, UnitOfSpeed, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.typing import StateType

from .coordinator import CalimotoConfigEntry, CalimotoData
from .entity import CalimotoBikeEntity, CalimotoEntity
from .models import Bike, Ride

PARALLEL_UPDATES = 0


@dataclass(frozen=True, kw_only=True)
class AccountSensorDescription(SensorEntityDescription):
    """A sensor on the account device."""

    value: Callable[[CalimotoData], StateType | datetime]


@dataclass(frozen=True, kw_only=True)
class RideSensorDescription(SensorEntityDescription):
    """A sensor about the last ride."""

    value: Callable[[Ride], StateType | datetime]
    attributes: Callable[[Ride], dict[str, Any]] | None = None


@dataclass(frozen=True, kw_only=True)
class BikeSensorDescription(SensorEntityDescription):
    """A sensor on a bike's device."""

    value: Callable[[Bike], StateType]


RIDE_SENSORS = (
    RideSensorDescription(
        key="last_ride_name",
        translation_key="last_ride_name",
        value=lambda ride: ride.name,
        attributes=lambda ride: {
            "ride_id": ride.object_id,
            "track_type": ride.track_type,
            "recorded_with": ride.device,
            "share_link": f"https://calimoto.com/calimotour/t-{ride.object_id}",
        },
    ),
    RideSensorDescription(
        key="last_ride_date",
        translation_key="last_ride_date",
        device_class=SensorDeviceClass.TIMESTAMP,
        value=lambda ride: ride.started,
    ),
    RideSensorDescription(
        key="last_ride_distance",
        translation_key="last_ride_distance",
        device_class=SensorDeviceClass.DISTANCE,
        native_unit_of_measurement=UnitOfLength.METERS,
        suggested_unit_of_measurement=UnitOfLength.KILOMETERS,
        suggested_display_precision=1,
        value=lambda ride: ride.distance,
    ),
    RideSensorDescription(
        key="last_ride_duration",
        translation_key="last_ride_duration",
        device_class=SensorDeviceClass.DURATION,
        native_unit_of_measurement=UnitOfTime.SECONDS,
        suggested_unit_of_measurement=UnitOfTime.MINUTES,
        suggested_display_precision=0,
        value=lambda ride: ride.duration,
    ),
    RideSensorDescription(
        key="last_ride_max_speed",
        translation_key="last_ride_max_speed",
        device_class=SensorDeviceClass.SPEED,
        native_unit_of_measurement=UnitOfSpeed.METERS_PER_SECOND,
        suggested_unit_of_measurement=UnitOfSpeed.KILOMETERS_PER_HOUR,
        suggested_display_precision=0,
        value=lambda ride: ride.speed_max,
    ),
    RideSensorDescription(
        key="last_ride_avg_speed",
        translation_key="last_ride_avg_speed",
        device_class=SensorDeviceClass.SPEED,
        native_unit_of_measurement=UnitOfSpeed.METERS_PER_SECOND,
        suggested_unit_of_measurement=UnitOfSpeed.KILOMETERS_PER_HOUR,
        suggested_display_precision=0,
        value=lambda ride: ride.speed_average,
    ),
    RideSensorDescription(
        key="last_ride_ascent",
        translation_key="last_ride_ascent",
        device_class=SensorDeviceClass.DISTANCE,
        native_unit_of_measurement=UnitOfLength.METERS,
        suggested_display_precision=0,
        value=lambda ride: ride.ascent,
    ),
    RideSensorDescription(
        key="last_ride_descent",
        translation_key="last_ride_descent",
        device_class=SensorDeviceClass.DISTANCE,
        native_unit_of_measurement=UnitOfLength.METERS,
        suggested_display_precision=0,
        value=lambda ride: ride.descent,
    ),
    RideSensorDescription(
        key="last_ride_region",
        translation_key="last_ride_region",
        value=lambda ride: ride.region,
    ),
)

# Lifetime figures are TOTAL, not TOTAL_INCREASING: deleting a ride lowers them.
ACCOUNT_SENSORS = (
    AccountSensorDescription(
        key="total_distance",
        translation_key="total_distance",
        device_class=SensorDeviceClass.DISTANCE,
        state_class=SensorStateClass.TOTAL,
        native_unit_of_measurement=UnitOfLength.METERS,
        suggested_unit_of_measurement=UnitOfLength.KILOMETERS,
        suggested_display_precision=0,
        value=lambda data: data.rides.distance,
    ),
    AccountSensorDescription(
        key="total_duration",
        translation_key="total_duration",
        device_class=SensorDeviceClass.DURATION,
        state_class=SensorStateClass.TOTAL,
        native_unit_of_measurement=UnitOfTime.SECONDS,
        suggested_unit_of_measurement=UnitOfTime.HOURS,
        suggested_display_precision=0,
        value=lambda data: data.rides.duration,
    ),
    AccountSensorDescription(
        key="ride_count",
        translation_key="ride_count",
        state_class=SensorStateClass.TOTAL,
        value=lambda data: data.rides.count,
    ),
    AccountSensorDescription(
        key="route_count",
        translation_key="route_count",
        state_class=SensorStateClass.TOTAL,
        value=lambda data: data.route_count,
    ),
    AccountSensorDescription(
        key="premium_expiry",
        translation_key="premium_expiry",
        device_class=SensorDeviceClass.TIMESTAMP,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda data: data.account.premium_expires,
    ),
    AccountSensorDescription(
        key="premium_type",
        translation_key="premium_type",
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda data: data.account.premium_type,
    ),
)

BIKE_SENSORS = (
    BikeSensorDescription(
        key="type",
        translation_key="bike_type",
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda bike: bike.type,
    ),
    BikeSensorDescription(
        key="build_year",
        translation_key="bike_build_year",
        entity_category=EntityCategory.DIAGNOSTIC,
        # Text, so that 2021 isn't shown as "2,021".
        value=lambda bike: str(bike.build_year) if bike.build_year else None,
    ),
    BikeSensorDescription(
        key="color",
        translation_key="bike_color",
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda bike: bike.color,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: CalimotoConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the sensors."""
    coordinator = entry.runtime_data
    async_add_entities(
        [
            *(
                AccountSensor(coordinator, item)
                for item in ACCOUNT_SENSORS
                if coordinator.syncs(item.translation_key)
            ),
            *(
                RideSensor(coordinator, item)
                for item in RIDE_SENSORS
                if coordinator.syncs(item.translation_key)
            ),
        ]
    )
    async_add_entities(
        BikeSensor(coordinator, item, bike)
        for bike in coordinator.data.bikes.values()
        for item in BIKE_SENSORS
        if coordinator.syncs(item.translation_key)
    )


class AccountSensor(CalimotoEntity, SensorEntity):
    """A lifetime total or premium detail."""

    entity_description: AccountSensorDescription

    @property
    def native_value(self) -> StateType | datetime:
        """Return the value as of the last poll."""
        return self.entity_description.value(self.coordinator.data)


class RideSensor(CalimotoEntity, SensorEntity):
    """A detail of the last ride; unknown until there is one."""

    entity_description: RideSensorDescription

    @property
    def native_value(self) -> StateType | datetime:
        """Return the value as of the last poll."""
        ride = self.coordinator.data.rides.latest
        return self.entity_description.value(ride) if ride else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Return the details that aren't worth their own entity."""
        ride = self.coordinator.data.rides.latest
        attributes = self.entity_description.attributes
        return attributes(ride) if ride and attributes else None


class BikeSensor(CalimotoBikeEntity, SensorEntity):
    """A detail of a bike."""

    entity_description: BikeSensorDescription

    @property
    def native_value(self) -> StateType:
        """Return the value as of the last poll."""
        return self.entity_description.value(self.bike)
