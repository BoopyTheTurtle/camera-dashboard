# Compose

Docker Compose stack. Phase 1 starts it with LiveKit, Caddy, and the API on the VPS.
Phase 2 adds Postgres and splits it into a base file plus `dev` (homelab) and `prod` (VPS)
overlays. Phase 5 adds tusd, writing encrypted recordings to local disk.

**Status:** placeholder. First built in Phase 1.
