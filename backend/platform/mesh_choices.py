"""The contract for the scopes and radio settings of Comms's live mesh map: what valid ones are.

``comms.meshScopes`` lists the scopes, ``comms.meshChannelScopes`` says which one each channel
uses, and ``comms.meshRadios`` holds what each companion radio keeps itself. Comms writes all
three (``sentinel_comms.services.mesh``); this checks one edited by hand, in the config file or
an upload. Keep the names' rules in step with ``sentinel_meshcore.sending.scopes``.
"""

from __future__ import annotations

import re
from typing import Annotated, Any

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    TypeAdapter,
    ValidationError,
    model_validator,
)

MAX_SCOPES = 100
MAX_CHANNELS = 500
MAX_RADIOS = 100
_MAX_SCOPE_BYTES = 30
_SCOPE_NAME = re.compile(r"[\w-]+")

_HexKey = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]


class InvalidMeshChoices(ValueError):
    """A mesh scope or radio setting that must not be stored or used."""


def _cleaned_scope(name: object) -> object:
    return name.strip().removeprefix("#").lower() if isinstance(name, str) else name


def _checked_scope(name: str) -> str:
    if not _SCOPE_NAME.fullmatch(name) or len(name.encode()) > _MAX_SCOPE_BYTES:
        raise ValueError(f"a scope is letters, numbers and hyphens, up to {_MAX_SCOPE_BYTES}")
    return name


def _checked_default_scope(name: str) -> str:
    # The radio keeps the "#" too, so there is room for one less.
    if name and len(_checked_scope(name).encode()) >= _MAX_SCOPE_BYTES:
        raise ValueError(f"a radio's default scope can be up to {_MAX_SCOPE_BYTES - 1} letters")
    return name


_Scope = Annotated[str, BeforeValidator(_cleaned_scope), AfterValidator(_checked_scope)]
_DefaultScope = Annotated[str, BeforeValidator(_cleaned_scope), AfterValidator(_checked_default_scope)]


class _ChannelScope(BaseModel):
    """The scope of one channel. Its ``id`` is written by Sentinel; without one, the name alone finds it."""

    model_config = ConfigDict(extra="forbid", strict=True)

    channel: Annotated[str, StringConstraints(max_length=64)]
    scope: _Scope
    id: _HexKey | None = None

    @model_validator(mode="after")
    def _check_names_a_channel(self) -> _ChannelScope:
        if not self.channel and self.id is None:
            raise ValueError("a channel needs a name")
        return self


class _MeshRadio(BaseModel):
    """What one companion radio keeps itself. Sentinel gives it an edit when it is connected."""

    model_config = ConfigDict(extra="forbid")

    publicKey: _HexKey  # noqa: N815
    name: Annotated[str, StringConstraints(max_length=64)] = ""
    latitude: Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False, strict=True)] | None = None
    longitude: Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False, strict=True)] | None = None
    defaultScope: _DefaultScope | None = None  # noqa: N815

    @model_validator(mode="after")
    def _check_both_or_neither(self) -> _MeshRadio:
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("a location needs both a latitude and a longitude")
        return self


_SCOPES: TypeAdapter[list[str]] = TypeAdapter(Annotated[list[_Scope], Field(max_length=MAX_SCOPES)])
_CHANNELS: TypeAdapter[list[_ChannelScope]] = TypeAdapter(
    Annotated[list[_ChannelScope], Field(max_length=MAX_CHANNELS)]
)
_RADIOS: TypeAdapter[list[_MeshRadio]] = TypeAdapter(Annotated[list[_MeshRadio], Field(max_length=MAX_RADIOS)])


def _refuse_repeats(values: list[Any], what: str) -> None:
    if len(set(values)) != len(values):
        raise ValueError(f"{what} is there twice")


def _valid_scopes(value: object) -> list[str]:
    return sorted(set(_SCOPES.validate_python(value)))


def _valid_channel_scopes(value: object) -> list[dict[str, Any]]:
    channels = _CHANNELS.validate_python(value)
    _refuse_repeats([channel.id or channel.channel for channel in channels], "a channel")
    return [channel.model_dump(exclude_none=True) for channel in channels]


def _valid_radios(value: object) -> list[dict[str, Any]]:
    radios = _RADIOS.validate_python(value)
    _refuse_repeats([radio.publicKey for radio in radios], "a radio")
    return [radio.model_dump() for radio in radios]


# Each setting's own check.
MESH_CHOICE_VALIDATORS = {
    "meshScopes": _valid_scopes,
    "meshChannelScopes": _valid_channel_scopes,
    "meshRadios": _valid_radios,
}


def validated_mesh_choice(key: str, value: object) -> Any:
    """Return a tidied value for one of :data:`MESH_CHOICE_VALIDATORS`' settings; None, not written yet, stays None.

    Raises:
        InvalidMeshChoices: with the setting, and where it is wrong.
    """
    if value is None:
        return None
    try:
        return MESH_CHOICE_VALIDATORS[key](value)
    except ValidationError as exc:
        issue = exc.errors()[0]
        place = ".".join(str(part) for part in issue["loc"])
        message = issue["msg"].removeprefix("Value error, ")
        raise InvalidMeshChoices(f"{key} {place}: {message}" if place else f"{key}: {message}") from None
    except ValueError as exc:
        raise InvalidMeshChoices(f"{key}: {exc}") from None
