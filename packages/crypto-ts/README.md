# crypto-ts

Device-side cryptography shared by the dashboard, the browser camera, and later the native
camera app: key pairs, sealed boxes for key wrapping, Ed25519 signatures, roster signing
and verification, and segment encryption. Built on libsodium (libsodium.js in browsers, a
native binding in React Native) and tested against fixed vectors. The server performs none
of this.

**Status:** placeholder. Built in Phase 2. See
[ADR 0002](../../docs/adr/0002-e2ee-key-scheme.md).
