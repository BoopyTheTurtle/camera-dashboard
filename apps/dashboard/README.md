# Dashboard

React + Vite app with two pages: the dashboard for viewers and the browser camera for
phones ([ADR 0006](../../docs/adr/0006-browser-camera-first.md)).

| Path | Page | Status |
| --- | --- | --- |
| `/` | Dashboard grid | Placeholder; the live grid is Phase 1, task 4 |
| `/camera` | Browser camera | Publishes encrypted video and audio |

## Browser camera

The page joins a LiveKit room as a camera and publishes 720p video with three simulcast
layers (180p, 360p, 720p) plus audio. It switches encryption on before it connects, and
it stops itself unless LiveKit confirms every published track is encrypted. While live, it
keeps the screen awake.

Phase 1 has no accounts and no pairing, so the page takes four values by hand:

| Field | Meaning |
| --- | --- |
| Room | Any name; cameras and viewers in the same room see each other |
| Camera name | This camera's identity in the room |
| Access token | The stack's `CAMDASH_DEV_ACCESS_TOKEN` |
| Encryption passphrase | Shared by the team; at least 16 characters. Use a long random string |

A link can carry all four in its fragment, which browsers never send to the server:
`/camera#room=field-1&id=cam-07&access=…&pass=…`. The page reads the fragment once and
removes it from the address bar. The link itself is a secret: whoever has it can join and
decrypt, so send it over a channel you trust.

Both shortcuts are marked `DEV-ONLY` in the code. Phase 2 replaces the access token with
passkey login; Phase 3 replaces the passphrase with per-camera keys sealed to the team's
verified devices, and the link with a pairing QR code.

## Layout

| Path | Holds |
| --- | --- |
| `src/camera/` | Camera page; `CameraSession.ts` holds the join-encrypt-publish sequence, free of React |
| `src/media/` | Per-participant key provider, the dev key derivation, and the E2EE worker |
| `src/api/` | Calls to the API (dev-only, hand-written until the generated client arrives) |
| `src/lib/` | Pure helpers |
| `e2e/` | Playwright tests against the compose stack |

## Commands

From the repository root:

```bash
npm run dev -w apps/dashboard
```

```bash
npm run check
```

The browser tests need the compose stack running locally (see
[infra/compose/README.md](../../infra/compose/README.md)) and three variables set to the
stack's values: `CAMDASH_DEV_ACCESS_TOKEN`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
They drive the Chrome already installed on the machine, with a fake camera and microphone:

```bash
npm run e2e -w apps/dashboard
```

Set `E2E_BROWSER_CHANNEL=msedge` to use Edge.
