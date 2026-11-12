# Generated from schemas/v1/signed-message.json by scripts/generate.mjs. Do not edit.

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SignedMessage(BaseModel):
    """
    Wire wrapper for every control message, protocol version 1. The signature covers the exact body bytes, so no JSON canonicalization is needed: verify sig over base64url-decoded body, then parse the body as a ControlEnvelope.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    v: Literal[1]
    """
    Protocol version. A receiver rejects versions it does not support.
    """
    signer: str = Field(..., pattern="^[A-Za-z0-9_-]{1,64}$")
    """
    Device ID whose Ed25519 public key verifies sig.
    """
    body: str = Field(..., max_length=16384, pattern="^[A-Za-z0-9_-]+$")
    """
    UTF-8 JSON of a ControlEnvelope, base64url-encoded without padding.
    """
    sig: str = Field(..., pattern="^[A-Za-z0-9_-]{86}$")
    """
    Ed25519 signature (64 bytes) over the decoded body bytes, base64url-encoded without padding.
    """
