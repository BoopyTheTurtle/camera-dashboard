# Build context: the repository root (the dashboard build needs the npm workspace).
#   docker build -f infra/caddy/Dockerfile .

# Caddy with the layer4 plugin, which routes raw TLS on port 443 by server name. That lets
# TURN-over-TLS and HTTPS share the one port strict mobile networks leave open.
FROM caddy:2.11.9-builder AS caddy-builder
RUN xcaddy build v2.11.9 --with github.com/mholt/caddy-l4@v0.1.3

FROM node:24-bookworm-slim AS dashboard-builder
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/dashboard/package.json apps/dashboard/
COPY packages/protocol/package.json packages/protocol/
RUN --mount=type=cache,target=/root/.npm npm ci
COPY apps/dashboard apps/dashboard
COPY packages/protocol packages/protocol
RUN npm run build -w apps/dashboard

FROM caddy:2.11.9
COPY --from=caddy-builder /usr/bin/caddy /usr/bin/caddy
COPY --from=dashboard-builder /repo/apps/dashboard/dist /srv/dashboard
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
