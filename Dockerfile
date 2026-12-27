# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build

ENV CI=true
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@12.29.0 --activate

COPY . .

RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

RUN pnpm build
RUN pnpm --filter @nebula/server build

FROM node:22-bookworm-slim AS runtime

ARG NEBULA_VERSION=unknown
LABEL org.opencontainers.image.title="Nebula" \
      org.opencontainers.image.description="Local-first productivity workspace with a web UI" \
      org.opencontainers.image.source="https://github.com/guimaeduardo/nebula" \
      org.opencontainers.image.version="${NEBULA_VERSION}"

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    NEBULA_WORKSPACE=/workspace \
    NEBULA_UI_DIR=/app/ui

WORKDIR /app

RUN mkdir -p /workspace && chown 1000:1000 /workspace

COPY --from=build --chown=1000:1000 /app/packages/ui/build /app/ui
COPY --from=build --chown=1000:1000 /app/apps/server/dist/server.mjs /app/server.mjs

USER 1000:1000

EXPOSE 8787
VOLUME ["/workspace"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8787/api/health').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "/app/server.mjs"]
