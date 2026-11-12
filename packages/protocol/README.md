# Protocol

Versioned control-message contract between viewers and cameras. JSON Schema is the single
source of truth; TypeScript types and Pydantic models are generated from it, and CI fails
when the generated code falls out of step with the schemas.

## Wire format

Every control message travels as two layers over an E2EE LiveKit data channel:

1. **`SignedMessage`** (`schemas/v1/signed-message.json`): the signer's device ID, the body
   as base64url bytes, and an Ed25519 signature over those exact bytes.
2. **`ControlEnvelope`** (`schemas/v1/control-envelope.json`): the decoded body —
   version, message ID, per-sender sequence number, timestamps, sender, optional
   recipient, a dotted `type` such as `camera.zoom`, and a type-specific `payload`.

Signing raw bytes avoids JSON canonicalization: the receiver verifies the signature first,
then parses the body. It rejects the message when the signature fails, when `sender`
differs from `signer`, when `v` is unsupported, or when `seq` is not above the last value
seen from that sender. [ADR 0002](../../docs/adr/0002-e2ee-key-scheme.md) covers the keys.

Two additions are planned: a session ID in the envelope, so a command signed in one
session fails in another (Phase 0, task 9), and per-type payload schemas for zoom, torch,
focus, and the rest (Phase 4).

Nothing in v1 imports the Python models: control messages pass between devices, and the
server never reads them. They wait for the recorder bot
([ADR 0007](../../docs/adr/0007-two-contracts.md)).

## Layout

| Path | Holds |
| --- | --- |
| `schemas/v1/` | JSON Schemas (draft 2020-12) — edit these |
| `schemas/v1/examples/{valid,invalid}/` | Fixtures named `<schema>.<case>.json`; both languages test against them |
| `src/generated/v1/` | Generated TypeScript types — do not edit |
| `src/index.ts` | TypeScript entry point (`@camdash/protocol`) |
| `python/camdash_protocol/generated/v1/` | Generated Pydantic models — do not edit |
| `python/camdash_protocol/__init__.py` | Python entry point (`camdash_protocol`) |
| `scripts/generate.mjs` | Generator for both languages |

## Changing the protocol

1. Edit or add a schema in `schemas/v1/`.
2. Add valid and invalid fixtures for the change.
3. Regenerate both languages from the repository root:

   ```bash
   npm run generate -w packages/protocol
   ```

4. Commit the schemas, fixtures, and generated code together.

A breaking change starts `schemas/v2/` rather than editing `v1`; receivers must keep
rejecting versions they do not support.
