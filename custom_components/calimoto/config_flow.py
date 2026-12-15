"""Sign-in for the Calimoto integration."""

from __future__ import annotations

from collections.abc import Mapping
import logging
from typing import Any

import voluptuous as vol

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlowWithReload,
)
from homeassistant.const import CONF_EMAIL, CONF_PASSWORD, CONF_TOKEN
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)

from .api import (
    CalimotoAuthError,
    CalimotoClient,
    CalimotoConnectionError,
    CalimotoError,
)
from .const import DOMAIN
from .models import parse_account
from .properties import CONF_EXCLUDED, GROUPS

_LOGGER = logging.getLogger(__name__)

PASSWORD_FIELD = TextSelector(
    TextSelectorConfig(
        type=TextSelectorType.PASSWORD, autocomplete="current-password"
    )
)
USER_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_EMAIL): TextSelector(
            TextSelectorConfig(type=TextSelectorType.EMAIL, autocomplete="username")
        ),
        vol.Required(CONF_PASSWORD): PASSWORD_FIELD,
    }
)
REAUTH_SCHEMA = vol.Schema({vol.Required(CONF_PASSWORD): PASSWORD_FIELD})
OPTIONS_SCHEMA = vol.Schema(
    {
        vol.Optional(group): SelectSelector(
            SelectSelectorConfig(
                options=list(names),
                multiple=True,
                mode=SelectSelectorMode.LIST,
                translation_key=group,
            )
        )
        for group, names in GROUPS.items()
    }
)


class CalimotoConfigFlow(ConfigFlow, domain=DOMAIN):
    """Exchanges email and password for a session token; the password isn't kept."""

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> CalimotoOptionsFlow:
        """Let the user choose what to sync."""
        return CalimotoOptionsFlow()

    async def _sign_in(
        self, email: str, password: str, errors: dict[str, str]
    ) -> dict[str, Any] | None:
        client = CalimotoClient(async_get_clientsession(self.hass))
        try:
            return await client.login(email, password)
        except CalimotoAuthError:
            errors["base"] = "invalid_auth"
        except CalimotoConnectionError:
            errors["base"] = "cannot_connect"
        except CalimotoError:
            _LOGGER.exception("Unexpected answer to the Calimoto sign-in")
            errors["base"] = "unknown"
        return None

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Add an account."""
        errors: dict[str, str] = {}
        if user_input is not None:
            email = user_input[CONF_EMAIL].strip()
            user = await self._sign_in(email, user_input[CONF_PASSWORD], errors)
            if user:
                account = parse_account(user)
                await self.async_set_unique_id(account.object_id)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(
                    title=account.display_name,
                    data={CONF_EMAIL: email, CONF_TOKEN: user["sessionToken"]},
                )
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(
                USER_SCHEMA, {CONF_EMAIL: (user_input or {}).get(CONF_EMAIL)}
            ),
            errors=errors,
        )

    async def async_step_reauth(
        self, entry_data: Mapping[str, Any]
    ) -> ConfigFlowResult:
        """Start again when Calimoto no longer accepts the session token."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the password of the same account."""
        entry = self._get_reauth_entry()
        email = entry.data[CONF_EMAIL]
        errors: dict[str, str] = {}
        if user_input is not None:
            user = await self._sign_in(email, user_input[CONF_PASSWORD], errors)
            if user:
                await self.async_set_unique_id(user["objectId"])
                self._abort_if_unique_id_mismatch(reason="wrong_account")
                return self.async_update_reload_and_abort(
                    entry, data_updates={CONF_TOKEN: user["sessionToken"]}
                )
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=REAUTH_SCHEMA,
            description_placeholders={"email": email},
            errors=errors,
        )


class CalimotoOptionsFlow(OptionsFlowWithReload):
    """Saves what is left out, so that anything new is synced by default."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Show everything that can be synced, with the current choice ticked."""
        if user_input is not None:
            excluded = [
                name
                for group, names in GROUPS.items()
                for name in names
                if name not in user_input.get(group, [])
            ]
            return self.async_create_entry(data={CONF_EXCLUDED: excluded})

        excluded = self.config_entry.options.get(CONF_EXCLUDED, [])
        return self.async_show_form(
            step_id="init",
            data_schema=self.add_suggested_values_to_schema(
                OPTIONS_SCHEMA,
                {
                    group: [name for name in names if name not in excluded]
                    for group, names in GROUPS.items()
                },
            ),
        )
