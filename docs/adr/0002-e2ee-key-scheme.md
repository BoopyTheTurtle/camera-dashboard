# 0002. End-to-end key scheme

- **Status:** Proposed — confirm the signing keys before Phase 2
- **Date:** 2026-11-08

## Context

The server must never see plaintext video or audio (security bar, N1, N2). Team members
use several devices, cameras join by scanning a QR code (F4), and membership changes over
time. Control commands must resist forgery and replay.

## Decision

1. **Device keys.** Every member device and every paired camera generates, at enrolment:
   - an X25519 key pair, for wrapping keys;
   - an Ed25519 key pair, for signing control commands.

   Only the public keys reach the server.
2. **Room key.** The dashboard generates a random room key per session and wraps it to
   each member device's X25519 public key. The server stores only the wrapped blobs.
3. **Pairing.** The QR code carries the server URL, a single-use pairing token with a
   5-minute TTL, and the room key in the URL fragment. The key reaches the camera through
   its lens, never through the server.
4. **Rotation.** A new room key starts every session. Removing a member or camera rotates
   the key mid-session through LiveKit key indexes.
5. **Recordings.** Each file gets its own XChaCha20-Poly1305 key, wrapped to every team
   key and to an offline team recovery key.
6. **Commands.** Viewers sign each control command with Ed25519 and attach a sequence
   number; cameras reject bad signatures and replayed numbers. The signature covers the
   exact serialized bytes of the command, carried base64url-encoded in a `SignedMessage`
   wrapper, so neither side needs JSON canonicalization (`packages/protocol`).

All primitives come from libsodium (libsodium.js, PyNaCl, and native bindings).

## Consequences

- The spec lists only X25519 keys; this ADR adds the Ed25519 signing pair, which command
  signing needs. Confirm before Phase 2 implements enrolment.
- Losing every device key and the recovery key loses every recording, by design. The
  restore procedure must be tested (Phase 5).
- Crypto code lives in `packages/crypto-ts` and one Python module, both tested against
  shared vectors so the two sides cannot drift.
