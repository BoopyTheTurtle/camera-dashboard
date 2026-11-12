# 0005. Record on the camera, through one pipeline

- **Status:** Accepted
- **Date:** 2026-11-12

## Context

The first spec offered four recording targets — viewer device, server storage, camera
phone, and a recorder bot — plus a separate mechanism that buffered footage on the phone
during signal loss (F6, F7). Each target needed its own recorder, and the gap buffer
duplicated the camera-phone target. A recording made on a viewer device also re-encodes a
stream that the network has already thinned and dropped frames from.

## Decision

The camera is the only recorder. While a session records, the camera writes segments of
about 10 seconds to local storage, encrypts each as it closes, and handles it according to
the session's recording policy:

| Policy | Behaviour |
| --- | --- |
| Off | No segments are written |
| Keep on phone | Segments stay on the camera, encrypted |
| Upload now | Segments upload over tus during the session, behind the live stream |
| Upload later | Segments wait for Wi-Fi or for the operator's go-ahead |

Signal loss needs no special case: the camera keeps writing segments, and they upload when
the link returns. Viewers download segments and decrypt them locally. Each camera stamps
segments in server time, using a clock offset measured when it joins.

## Consequences

- One recorder replaces three, and gap filling falls out of the same mechanism.
- Recordings hold the camera's original footage, not what survived the network.
- "Upload now" sends the footage twice over mobile data, roughly 2 GB per camera per hour
  at 2 Mbps. "Upload later" exists for that reason.
- Recording the live stream on a viewer device leaves v1. A viewer who wants a copy
  downloads the segments.
- If the camera phone is lost before its segments upload, that footage is lost with it.
  "Upload now" is the policy for sessions where this matters.
- The browser camera must record segments too (MediaRecorder writing to browser storage).
  How well that holds over hours, above all on iOS Safari, is tested in Phase 5.
