# 0006. Build the browser camera before the native app

- **Status:** Accepted
- **Date:** 2026-11-12

## Context

The first plan made the native camera app a prerequisite for any live video. That put the
riskiest work — React Native, WebRTC capture, app distribution, an Apple Developer
account — ahead of the first end-to-end test. Yet a phone browser can already scan a QR
code, join a LiveKit room, encrypt, and publish, using the same `livekit-client` and
crypto code as the dashboard.

## Decision

The first camera client is a page in the dashboard app (F11). Pairing, per-camera keys,
remote control, and recording are all built and proven on the browser camera first. The
native app ([ADR 0003](0003-react-native-over-flutter.md)) follows as an upgrade that adds
what browsers cannot give: zoom and focus on iPhones, filming with the screen off on
Android, and a stream that survives leaving the foreground.

After the browser camera has run in the field, a decision gate confirms which platforms
need the native app.

## Consequences

- The system runs end to end, on real carrier networks, with no native code and no Apple
  account. The encryption and network risks are answered early with production code.
- Until the native app lands, iPhones offer partial camera control (F5), and every phone
  must keep the camera tab in the foreground (F8). Guided Access on iOS and screen pinning
  on Android hold it there; the phones are on power.
- The dashboard app carries two roles, viewer and camera. Keep the camera page's code in
  its own module so the native app can reuse the logic.
- The camera reports its capabilities, and the dashboard shows only the controls a camera
  supports. The native app later reports more; the protocol stays the same.
