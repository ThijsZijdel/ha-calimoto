"""Signing in."""

from __future__ import annotations

from homeassistant.config_entries import SOURCE_USER
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.calimoto.const import DOMAIN

from .conftest import EMAIL, TOKEN, FakeCalimoto

SIGN_IN = {"email": EMAIL, "password": "correct"}


async def test_sign_in_keeps_the_token_only(
    hass: HomeAssistant, calimoto: FakeCalimoto
) -> None:
    """The entry has a session token and no password."""
    form = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    assert form["type"] is FlowResultType.FORM

    result = await hass.config_entries.flow.async_configure(form["flow_id"], SIGN_IN)
    await hass.async_block_till_done()
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Rider"
    assert result["data"] == {"email": EMAIL, "token": TOKEN}
    assert result["result"].unique_id == "user1"


@pytest.mark.parametrize(
    ("failure", "password", "error"),
    [
        (None, "wrong", "invalid_auth"),
        ((503, {}), "correct", "cannot_connect"),
        ((400, {"code": 1, "error": "?"}), "correct", "unknown"),
        ((200, {"objectId": "user1"}), "correct", "unknown"),
        ((200, {"sessionToken": TOKEN}), "correct", "unknown"),
    ],
)
async def test_errors_can_be_corrected(
    hass: HomeAssistant,
    calimoto: FakeCalimoto,
    failure: tuple[int, dict] | None,
    password: str,
    error: str,
) -> None:
    """A failed sign-in is sent once, explained, and can be tried again."""
    form = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    calimoto.failure = failure
    result = await hass.config_entries.flow.async_configure(
        form["flow_id"], SIGN_IN | {"password": password}
    )
    assert result["errors"] == {"base": error}
    assert calimoto.requests == ["login"]

    calimoto.failure = None
    result = await hass.config_entries.flow.async_configure(form["flow_id"], SIGN_IN)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()


async def test_same_account_twice(
    hass: HomeAssistant, calimoto: FakeCalimoto, entry: MockConfigEntry
) -> None:
    """An account can only be added once."""
    entry.add_to_hass(hass)
    form = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(form["flow_id"], SIGN_IN)
    assert result["reason"] == "already_configured"


@pytest.mark.parametrize(
    ("user_id", "reason", "token"),
    [("user1", "reauth_successful", TOKEN), ("user2", "wrong_account", "r:old")],
)
async def test_reauth(
    hass: HomeAssistant,
    calimoto: FakeCalimoto,
    entry: MockConfigEntry,
    user_id: str,
    reason: str,
    token: str,
) -> None:
    """Signing in again replaces the token, for the same account only."""
    entry.add_to_hass(hass)
    hass.config_entries.async_update_entry(entry, data={"email": EMAIL, "token": "r:old"})
    calimoto.user["objectId"] = user_id

    form = await entry.start_reauth_flow(hass)
    assert form["step_id"] == "reauth_confirm"
    result = await hass.config_entries.flow.async_configure(
        form["flow_id"], {"password": "correct"}
    )
    await hass.async_block_till_done()
    assert result["reason"] == reason
    assert entry.data["token"] == token
