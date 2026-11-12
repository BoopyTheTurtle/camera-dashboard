# 0002. End-to-end key scheme

- **Status:** Accepted
- **Date:** 2026-11-08; rewritten after the design review and accepted 2026-11-12

## Context

The server must never hold plaintext video, audio, or keys (security bar, N1, N2). Team
members use several devices, cameras join by scanning a QR code (F4), and membership
changes over time. Control commands must resist forgery and replay.

The first draft of this ADR had two gaps:

- **Unverified public keys.** The dashboard wrapped keys to whatever public keys the
  server listed. A compromised server could list a key of its own and receive every room
  key.
- **One shared room key.** Every camera held the key that decrypts every stream, and the
  pairing QR code carried it. One stolen camera phone exposed the whole session.

## Decision

1. **Device keys.** Every member device and every camera generates, at enrolment:
   - an X25519 key pair, for receiving wrapped keys;
   - an Ed25519 key pair, for signing.

   Private keys never leave the device.
2. **Signed roster.** The team keeps a versioned roster of device public keys, covering
   members, cameras, and the team recovery key. A device already on the roster signs each
   new version. A device accepts a new version only when its number is higher and a device
   from the version it already trusts signed it. The device that creates the team signs
   version 1. The server stores and serves the roster but holds no key that can sign one
   (N7).
3. **Pairing and enrolment.** The approving device shows a QR code with a single-use
   pairing token (5-minute TTL) and a one-time pairing secret in the URL fragment. The new
   device returns its public keys with a MAC keyed by that secret; the approving device
   verifies the MAC and signs the newcomer onto the roster. The new device pins the roster
   it receives in the same exchange. The secret authenticates one exchange and is never a
   media key. Cameras pair once (F4).
4. **Per-camera media keys.** Each camera generates its own media key per session and
   seals it (libsodium sealed box) to every member device on the roster. Viewers obtain a
   sender key for the data channel the same way, sealed to the cameras. The server stores
   only the sealed blobs.
5. **Rotation.** A camera makes a new media key for every session and whenever a member
   device leaves the roster, switching through LiveKit key indexes. Removing a camera
   revokes its credential and its roster entry; no other device changes keys.
6. **Recordings.** Each segment gets its own XChaCha20-Poly1305 key, sealed to every
   member device and to the offline team recovery key. The camera then discards the key
   ([ADR 0005](0005-record-on-the-camera.md)).
7. **Commands.** Viewers sign each control command with Ed25519. The command names its
   session and carries a sequence number; cameras reject bad signatures, replayed numbers,
   and commands from another session. The signature covers the exact serialized bytes of
   the command, carried base64url-encoded in a `SignedMessage` wrapper, so neither side
   needs JSON canonicalization (`packages/protocol`).

All primitives come from libsodium: libsodium.js in browsers and a native binding in React
Native. The server performs none of this cryptography.

## Consequences

- A stolen camera phone exposes its own live stream for the current session only. It holds
  no key to other streams or to its own recorded segments.
- The server cannot add a device unnoticed, but it can still withhold or delay roster
  updates; devices show the roster version so members can spot a stale one.
- **Limit: the browser trusts the code the server sends.** An attacker who actively
  controls the server can serve altered dashboard code and take keys from the browser.
  The scheme protects against a passive server compromise, not this one. A strict Content
  Security Policy narrows the risk; an installed app or a separately hosted dashboard
  would close it.
- Per-camera keys depend on LiveKit's per-participant key provider working across Chrome,
  Safari, and React Native. The walking skeleton tests this. The fallback is one shared
  room key per session, sealed to the roster and never placed in a QR code.
- Enrolling a device that has no camera (a desktop PC) needs the scan to run the other way
  or a typed code. A typed code has little entropy and would need a PAKE; settle this in
  Phase 2.
- Losing every device key and the recovery key loses every recording, by design. The
  restore procedure must be tested.

## Left for Phase 2

Acceptance covers the scheme above, including the Ed25519 signing key pair per device,
which the original spec did not list. Two implementation choices remain, and each gets
its own ADR when Phase 2 settles it:

- how a device with no camera enrols;
- where browsers keep private keys: IndexedDB, or non-extractable WebCrypto keys, which
  resist theft by injected script but restrict the choice of primitives.
