# 0003. Build the camera app in React Native, not Flutter

- **Status:** Accepted
- **Date:** 2026-11-08

## Context

The camera side must be a native app: iPhones cannot film with the screen locked, and
Android needs a camera foreground service to film with the screen off (F8). The app also
needs zoom, torch, and focus control (F5). LiveKit offers SDKs for both React Native and
Flutter.

## Decision

Build the camera app in React Native with an Expo dev build and
`@livekit/react-native`.

The dashboard and `packages/crypto-ts` are TypeScript. React Native lets the camera app
share the crypto code and the generated protocol types with the dashboard, so one
implementation of key wrapping and command signing serves both. Flutter would need a
second, Dart implementation of the same crypto, tested to match.

## Consequences

- [ADR 0006](0006-browser-camera-first.md) moves this app behind the browser camera. The
  choice of React Native stands; only the timing changed.
- Expo's dev build (not Expo Go) is required, because LiveKit and camera control need
  native modules.
- If the native capture spike shows that camera control fails while publishing, small
  native modules in Swift and Kotlin fill the gap; Expo Modules make that a contained
  change.
- iPhones need a paid Apple Developer account for dev builds and TestFlight.
