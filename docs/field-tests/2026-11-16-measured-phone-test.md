# Field test: one phone, measured

- **Date:** November 16, 2026
- **Code:** commit `5f75f95` (Phase 1, tasks 1–5, plus the stats readouts and the clock)
- **Tester:** Edgar

This test repeats the [first phone test](2026-11-13-first-phone-test.md) with numbers. It
explains that test's one-second delay, measures the delay on Wi-Fi at a quarter of a
second, and finds that the stream starves on a roaming 5G connection for a reason still
unknown. A packet capture on the server then shows only ciphertext on the wire.

## Setup

| Part | Used |
| --- | --- |
| Server | The Contabo VPS at `trolotoi.com`, redeployed that morning |
| Camera | Pixel 9a, GrapheneOS, its Chromium browser, on the browser camera page |
| Viewer | Chrome on a Windows PC, on the dashboard |
| Networks | Home Wi-Fi, then 5G on a roaming SIM |

One camera and one viewer shared one room. The camera pointed at the dashboard's clock, so
each screenshot shows the live clock beside the clock inside the tile; their difference is
the glass-to-glass delay. Stats come from **Show stats** on both pages. The camera page's
round trip covers the phone's leg to the server; the dashboard's covers the viewer's.

## The phone's browser forced TCP

The first stats readout showed `path direct, TCP` on Wi-Fi. The server was sound: its
firewall and Docker both publish UDP 7882, and its TURN port answered a UDP probe from
outside. The cause sat on the phone. GrapheneOS's browser ships with **WebRTC IP handling
policy** at its strictest value, which forbids direct UDP. Setting it to **Default**
(Settings → Privacy and security) moved the path to `direct, UDP` at once.

That setting forced TCP on November 13 as well, on Wi-Fi and on mobile data alike. It is
the likeliest source of that day's one-second delay.

## Results on Wi-Fi

| Reading | Grid | Focused |
| --- | --- | --- |
| Path | direct, UDP | direct, UDP |
| Delay, glass to glass | 0.21 s, 0.23 s | 0.27 s, 0.30 s |
| Received | 180×320, 20 fps, 165 kbit/s | 720×1280, 30 fps, 1785 kbit/s |
| Viewer buffer | 27 ms | 83 ms |
| Viewer decode time | 0.7 ms | 4.9 ms |
| Packet loss | 0.0 % | 0.0 % |
| Round trip, viewer to server | 22 ms | 31 ms |
| Round trip, phone to server | 30 ms | 27 ms |
| Phone sends | 141 kbit/s, one layer | 1807 kbit/s, three layers |
| Phone encode time | 12.3 ms | 22.4 ms |
| Quality limited by | none | none |

Each delay figure is one screenshot. The last digit of the clock inside the tile blurs, so
read each figure as accurate to a few hundredths of a second.

Focused, the phone sent all three simulcast layers: 180×320 at 70 kbit/s, 360×640 at
200 kbit/s, and 720×1280 at 1537 kbit/s.

## Results on roaming 5G

The SIM was roaming, and the stream starved on every attempt. A speed test on the phone
over the same connection measured 62 Mbit/s down and 33 Mbit/s up, with latency of 82 ms
unloaded and 407 ms loaded.

| Attempt | Path | Phone sends | Limited by | Round trip, phone to server | Delay |
| --- | --- | --- | --- | --- | --- |
| Switched from Wi-Fi mid-session, focused | direct, UDP | 32 kbit/s, 1 fps | bandwidth | 549 ms | 2.47 s |
| Clean start, first reading | direct, UDP | 17 kbit/s, 2 fps | none | 896 ms | about 1.6 s |
| Clean start, second reading | direct, UDP | 81 kbit/s, 21 fps | bandwidth | 520 ms | about 1.8 s |
| Clean start, policy back to strict, nine hours later | direct, TCP | 47 kbit/s, 14 fps | none | 919 ms | not read |

On every attempt the phone sent only the 180×320 layer, focused or not. During the clean
UDP run the phone's round trip swung between 150 ms and 1000 ms. The viewer's leg stayed
healthy throughout: 24–28 ms round trip and no packet loss. In the focused attempt the
viewer's buffer grew to 1192 ms at one frame a second, which accounts for most of that
delay.

The two clean-start delays come from blurred photographs and are approximate. The TCP
attempt ran in the evening, in another room, and is a single reading.

## Packet capture on the server

`tcpdump` captured 45 seconds on the server's public interface during a Wi-Fi session over
UDP, with the tile focused; the viewer joined inside the window.
[`capture_check.py`](../../infra/vps/capture_check.py) classified all 13,649 packets, and
the server dropped none.

| Traffic | Packets | Finding |
| --- | --- | --- |
| Media, UDP 7882 | 13,419 | 12,360 SRTP, 887 SRTCP, 154 STUN, 18 DTLS; none unrecognised |
| HTTPS and signalling, TCP 443 | 214 | All TLS; both connections opened during the capture begin with a TLS handshake |
| TURN, UDP 3478 | 16 | STUN only |
| HTTP, TCP 80 | 0 | |
| Media over TCP, 7881 | 0 | |

The media bodies are encrypted, not merely compressed. Plain VP8 opens each packet with
one of a handful of byte values; random data spreads over all 256. Each of the nine
streams matches the random spread: the largest, 4,084 packets, shows 256 distinct first
bytes, and the smallest, 162 packets, shows 125 where chance predicts 120.

The only readable strings in the capture are the host names `livekit.trolotoi.com` and
`app.trolotoi.com`, which a TLS handshake sends in the clear by design. No token,
passphrase, or request text appears.

A second dashboard tab, joined with a wrong passphrase during the same session, reported
**Cannot decrypt**.

## What this settles

- **The delay target holds on Wi-Fi.** Over UDP the delay measures 0.21–0.30 s against a
  target of under 1 s (F2).
- **The phone's processor has room.** It encodes three layers, 720p among them, in 22 ms a
  frame, and the browser reports no limit on quality.
- **Focus works.** It raises the tile from 180p to 720p and the bitrate to the 1.7 Mbit/s
  cap. With one camera the grid tile fills the screen and looks focused while it still
  shows 180p; that explains the middling picture seen on November 13.
- **The stack reacts correctly to a starved sender.** It drops the upper layers and keeps
  the smallest one alive.
- **The server's TURN listener passes the public smoke test,** which now passes in full
  apart from the join-token check, skipped for want of the access token on the PC.
- **The wire carries only ciphertext and connection metadata.** This meets the capture
  criterion for one phone on Wi-Fi. The capture alone cannot show that the server is
  blind, because SRTP would hide the media from the wire without the end-to-end layer.
  The wrong-passphrase viewer supplies that half: it receives what the server forwards
  and decodes nothing.

## What it leaves open

- **Why roaming 5G starves.** The connection carries 33 Mbit/s up in a speed test, yet the
  stream held under 100 kbit/s with a round trip of half a second or more, over UDP and
  over TCP. The phone sent too little to congest the link itself. Candidates, unranked:
  the route from the roaming network to this server, the carrier's handling of real-time
  traffic, and the browser's bandwidth estimate on a link whose latency quintuples under
  load. One roaming SIM cannot separate them.
- **Mobile data remains unproven.** The exit criteria ask for measured delay under 1 s on
  the UDP path from phones on mobile data across two carriers. A roaming SIM is a poor
  stand-in for a carrier; local SIMs are needed.
- **The stack stopped answering between the tests.** Before the redeploy, ports 80 and 443
  accepted connections and sent nothing, while SSH answered. The redeploy cleared it, and
  nobody inspected the containers first, so the cause is unknown.
- **A strict browser fails silently.** Any camera whose browser forbids UDP streams over
  TCP with no notice. The camera page could warn when its path is TCP.

## Not tested

- A local SIM, and a second carrier.
- An iPhone with Safari, and a stock Android phone with Chrome.
- More than one camera, or a session longer than a few minutes.
- A client forced onto the TURN relay.
- A capture of a session over TCP or through the relay.

## Next

Repeat the mobile-data test on a local SIM before changing any bitrate, codec, or buffer
setting. If the roaming SIM is tested again, read the LiveKit log on the server during the
session and trace the route from the phone to the server, so the three candidates above
can be told apart. Check the containers before the next deploy if the stack is again
silent.
