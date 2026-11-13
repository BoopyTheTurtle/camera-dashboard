# Field test: first real phone

- **Date:** November 13, 2026
- **Code:** commit `5dc20df` (Phase 1, tasks 1–5)
- **Tester:** Edgar

## Setup

| Part | Used |
| --- | --- |
| Server | Contabo Cloud VPS, 4 vCPUs, 8 GB RAM, Ubuntu, EU region |
| Domain | `trolotoi.com`, with `app`, `livekit`, and `turn` records |
| Camera | Pixel 9a, GrapheneOS, Chromium, on the browser camera page |
| Viewer | Chrome on a Windows PC, on the dashboard |
| Networks | Home Wi-Fi, then mobile data (one carrier) |

One camera and one viewer shared one room. Every observation below was made by eye;
nothing was measured.

## Results

| Check | Result |
| --- | --- |
| Camera goes live on Wi-Fi | Yes |
| Camera goes live on mobile data | Yes, at visibly lower quality |
| Tile appears on the dashboard | Yes |
| Focus sharpens the picture and brings audio | Yes |
| A viewer with a wrong passphrase sees nothing | Yes; the tile reports that it cannot decrypt |
| Delay, glass to glass | About one second |
| Picture quality | Middling |

## What this settles

- The stack runs on a public server with certificates from Let's Encrypt for all three
  names, obtained through the port 443 router.
- LiveKit found its public address, and media reaches the server over the internet,
  including from one mobile network.
- TURN over TLS on port 443 answers on the server. No client has yet been forced through
  it, so relaying itself remains unproven.
- Encryption holds on real devices: the wrong passphrase decodes nothing.

## What it leaves open

- **Delay.** One second sits at the edge of the target (F2: under 1 s), and a by-eye
  estimate can be off by several hundred milliseconds. Possible causes, unranked until
  measured: the media taking a TCP or relayed path, the viewer's playout buffer, and the
  round trip from Latvia to a server in Germany.
- **Quality.** Three things are known to hold it down: grid tiles show the 180p layer by
  design; the 720p layer is capped at 1.7 Mbit/s; and on mobile data the phone lowers
  quality when its uplink falls short. Whether the phone's processor also limits it is
  unknown.
- **The phone.** GrapheneOS hardens its browser beyond stock Chrome, which may affect
  encoding speed or connection setup. One unusual phone is not a sample.

## Not tested

- An iPhone with Safari, and a stock Android phone with Chrome.
- A second carrier.
- More than one camera, or a session longer than a few minutes.
- A client forced onto the TURN relay.
- A packet capture on the server.

## Next

Measure before tuning. The dashboard and the camera page now have a stats readout
(resolution, frame rate, bitrate, what limits quality, and whether the media path is direct
or relayed), and the dashboard has a millisecond clock for measuring glass-to-glass delay;
`apps/dashboard/README.md` explains how to read them. Repeat this test with both and
record numbers.
