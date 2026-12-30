# Self-hosting Nebula with Docker

Nebula can run as a small web server on a home server or VPS. The container serves the same Svelte UI as the desktop app and stores every note, board, calendar, graph, project and attachment as ordinary files under one workspace directory.

The server binds to `0.0.0.0:8787` inside the container. Publish it only through a private network or a reverse proxy with TLS.

## Requirements

- Docker Engine with Compose v2.
- An existing workspace directory owned by the UID/GID that will run the container (default `1000:1000`).
- Nginx Proxy Manager on a shared Docker network, or another TLS-terminating proxy on a private network such as Tailscale.

## Quick start

1. Create the workspace directory and, if needed, copy an existing desktop workspace into it. See [Migrating a desktop workspace](#migrating-a-desktop-workspace).

   ```bash
   sudo install -d -m 0755 -o 1000 -g 1000 /srv/nebula/workspace
   ```

2. Create the Docker network shared with Nginx Proxy Manager. If NPM already has a network you want to reuse, skip this and point `NEBULA_PROXY_NETWORK` at that network instead.

   ```bash
   docker network create nebula-proxy
   ```

   Attach NPM to that network as an external network in its own Compose file, or connect the running NPM container:

   ```bash
   docker network connect nebula-proxy <npm-container>
   ```

3. From the repository's `deploy/` directory, copy and edit the environment file:

   ```bash
   cd deploy
   cp nebula.env.example .env
   chmod 600 .env
   ```

   At minimum, confirm `NEBULA_WORKSPACE`, `PUID`, `PGID`, and `NEBULA_PROXY_NETWORK`. The first visit to the web UI creates the administrator account; `NEBULA_AUTH_TOKEN` is not required. Optionally set `NEBULA_TRUSTED_PROXIES` to the proxy IP/CIDR so rate limiting can distinguish clients through `X-Forwarded-For`.

4. Pull the published image and start the service:

   ```bash
   docker compose --env-file .env pull
   docker compose --env-file .env up -d
   docker compose --env-file .env ps
   ```

5. In Nginx Proxy Manager, create a Proxy Host pointing to `nebula:8787`. See [Nginx Proxy Manager](#nginx-proxy-manager).

The Compose file intentionally has no `ports:` section. The service is reachable only by containers on the shared proxy network. Do not publish it directly to the public internet.

## Container layout and security

- Runtime image: Node 22 slim, with no package manager, compiler, source tree, or desktop/Tauri tooling.
- The SPA is copied to `/app/ui`; the bundled server is `/app/server.mjs`.
- The container runs as numeric UID/GID `1000:1000` by default. Compose overrides this with `${PUID:-1000}:${PGID:-1000}`.
- There is no root entrypoint and no runtime `chown`/`chmod` step. The image never changes ownership of mounted files.
- The root filesystem is read-only. `/workspace` is the persistent writable volume and `/tmp` is a temporary in-memory filesystem.
- Sync metadata is written by the server to `/workspace/.nebula/`. It is not user content and is hidden from the file API. Hashed sync tokens and their metadata live in `/workspace/.nebula/sync-tokens.json`, so they survive container recreation with the workspace volume and are excluded from workspace ZIP exports.
- `/api/health` is public, returns only status/mode/workspace label, and is used by the container healthcheck.

## UID/GID and workspace ownership

Set `PUID` and `PGID` to the owner of the host directory:

```bash
id -u
id -g
```

```dotenv
PUID=1000
PGID=1000
NEBULA_WORKSPACE=/srv/nebula/workspace
```

If the directory is owned by another user, either change the Compose UID/GID to match it or change ownership once on the host:

```bash
sudo chown -R 1000:1000 /srv/nebula/workspace
```

The workspace must be readable, writable and searchable by that UID/GID. Nebula writes files atomically by creating a temporary file in the destination directory and renaming it, so the filesystem must support normal same-directory renames. A read-only bind mount, root-owned workspace, or UID mismatch will leave the UI unusable even though the API process starts.

Do not set `PUID`/`PGID` to root and do not add a permission-fixing entrypoint. If an existing `/workspace/.nebula` directory came from another UID, include it in the one-time ownership correction or remove it and let the server rebuild its index.

## Migrating a desktop workspace

The workspace format is portable: copy the contents, not the application or its settings store.

1. Close Nebula Desktop so no pending debounced writes remain.
2. Locate its workspace. On Linux it is normally:

   ```text
   ~/.local/share/com.guimaeduardo.nebula/workspace/
   ```

   If desktop development uses `NEBULA_DESKTOP_WORKSPACE`, use that path instead.

3. Copy the tree into the Docker workspace while preserving names and ownership:

   ```bash
   sudo install -d -m 0755 -o 1000 -g 1000 /srv/nebula/workspace
   rsync -a --exclude '.nebula/' \
     "$HOME/.local/share/com.guimaeduardo.nebula/workspace/" \
     /srv/nebula/workspace/
   sudo chown -R 1000:1000 /srv/nebula/workspace
   ```

   If you are restoring a Nebula Docker workspace backup rather than migrating from Desktop, keep `.nebula/` so the server retains its sync revision and tombstones.

4. Start or restart the container and verify the projects, notes, kanban boards, canvas boards, calendar, graph data, attachments and `settings.json` are present.

The following move unchanged:

- `settings.json`
- `projetos/<slug>/project.json`
- Markdown notes and JSON project data, including kanban, board, calendar and graph files
- Attachments under `projetos/<slug>/anexos/`

Browser-local state does not migrate and is not required. In particular, `localStorage['nebula.theme']` is only a pre-render theme cache; the authoritative theme, language, active project and Pomodoro preferences are in workspace `settings.json`. Sidebar state is transient.

Do not point Desktop and the Docker server at the same live directory and write from both. After migration, the server is the single writer. The Tauri desktop app supports optional, manual native sync to the server from the TopBar sync dialog using a token created in **Settings → Sync Tokens** or the static `NEBULA_SYNC_TOKEN`; automatic background sync and Android sync are not part of v0.1.9, and sync is not required for this migration.

Web deletions now record durable tombstones shared with native sync, so deleting a synced note in the web UI propagates to desktop clients. Files deleted by older server versions before this change have no tombstone: desktop clients keep those local copies (missing remote files without a tombstone are skipped) until the note is deleted again from the web UI or desktop, which records a tombstone.

## Authentication and reverse proxy

### First-run admin and sessions

A fresh web install requires no environment secret. The first visit shows **Create Admin Account**; the account is stored in `.nebula/admin.json` as a scrypt hash, never as plain text. Login creates an `HttpOnly; SameSite=Lax` session cookie, marked `Secure` over HTTPS or when `X-Forwarded-Proto: https` reaches the server. Sessions live in memory and are cleared by signing out or restarting the container.

`NEBULA_AUTH_TOKEN` is an optional Bearer override for automation and recovery. When it is configured without a local account, the web UI explains that token-managed access is active; creating the first account then requires sending that Bearer token to `/api/auth/setup` (or removing the override and restarting). The override is never needed for a fresh install and never replaces the stored admin password.

`/api/health` and `/api/auth/status` remain unauthenticated. Protected routes return `401` without a browser Basic Auth challenge. The token must never be baked into the frontend build or passed in a URL query string.

### Sync token management

**Settings → Sync Tokens** creates manual tokens for native sync. The raw token is returned only once; only its SHA-256 hash, prefix, label and usage timestamps are stored in `.nebula/sync-tokens.json`. Revoking a token removes it immediately, and a static `NEBULA_SYNC_TOKEN` remains supported alongside stored tokens.

Management endpoints accept the admin session cookie or the `NEBULA_AUTH_TOKEN` Bearer override and never accept a sync token as administrator credentials. Origin validation compares the public host, so reverse proxies such as `http://nebula.home` work without a special `/api/` Nginx location block. Failed login, setup and token-management authentication attempts are rate-limited.

Failed administrative and sync authentication attempts are rate-limited per client, and authenticated sync traffic has a separate per-token limit. Counters live in server memory and reset when the container restarts. Behind a reverse proxy, set `NEBULA_TRUSTED_PROXIES` to the proxy's container IP or network CIDR, for example `172.18.0.0/16`; do not trust a broader range than the proxy network. Without it, all proxied clients share the proxy's rate-limit bucket. Use HTTPS or Tailscale so tokens are not sent in clear text.

### Nginx Proxy Manager

Create a Proxy Host with:

- Scheme: `http`
- Forward hostname: `nebula`
- Forward port: `8787`
- Websockets Support: optional (the current UI does not require it)
- Block Common Exploits: optional

On the SSL tab, enable a Let's Encrypt certificate, Force SSL and HTTP/2, and consider HSTS. Terminate TLS at NPM; the container itself speaks plain HTTP only.

On the Advanced tab, raise the body limit above the 128 MiB backup upload cap as well as the 10 MiB attachment cap and the larger JSON envelope allowed for text writes:

```nginx
client_max_body_size 140m;
```

Nebula already sends the correct cache policy:

- API responses, including attachments and sync manifests: `Cache-Control: no-store`.
- SPA `index.html`: `Cache-Control: no-cache`.
- Fingerprinted `/_app/immutable/` assets: `Cache-Control: public, max-age=31536000, immutable`.

Do not enable NPM Proxy Cache for this host, and do not override those headers with a blanket cache rule. If custom Nginx configuration is added, keep API responses out of any cache and preserve the immutable header on `/_app/immutable/`.

NPM Basic Auth Access Lists can be used as an outer layer, in addition to Nebula’s own first-run admin account and session login. With NPM Basic Auth enabled, expect the proxy prompt followed by Nebula’s login screen; choose the layers that match how you access the server.

## Updates from GHCR

Images are published as:

```text
ghcr.io/guimaeduardo/nebula:latest
ghcr.io/guimaeduardo/nebula:0.1.9
ghcr.io/guimaeduardo/nebula:0.1
```

An exact `X.Y.Z` tag identifies that release, `X.Y` moves to the newest compatible patch release in that minor line, and `latest` points to the newest stable release. Prereleases receive only their exact prerelease version tag and never move `latest`.

Pin `NEBULA_VERSION` in `deploy/.env` for reproducible deployments:

```dotenv
NEBULA_VERSION=0.1.9
```

To update:

1. Change `NEBULA_VERSION` to the desired published version. Check available tags on the GitHub Container Registry package page or run:

   ```bash
   docker pull ghcr.io/guimaeduardo/nebula:0.1.9
   ```

2. Pull and recreate only the Nebula service:

   ```bash
   cd deploy
   docker compose --env-file .env pull nebula
   docker compose --env-file .env up -d nebula
   docker compose --env-file .env ps
   ```

The workspace and its `.nebula/` metadata remain mounted and are not replaced by image updates. To roll back, set `NEBULA_VERSION` to the previous exact version and run the same pull/up commands. `latest` is supported for convenience but makes rollback and version auditing less obvious; Watchtower is not included, so updates happen only when you pull.

If the GHCR package is private, authenticate on the Docker host with a token that has `read:packages`, then pull as usual:

```bash
echo "$GHCR_READ_TOKEN" | docker login ghcr.io -u <github-user> --password-stdin
```

## Backups and troubleshooting

- The app's workspace backup exports a ZIP (`nebula-backup-YYYY-MM-DD.zip`) with the workspace `.md` and `.json` files, excluding `.nebula/`, hidden/cache files and attachments. In Docker/Web it is served by the authenticated `GET /api/backup/export` route; imports use `POST /api/backup/import?mode=merge|replace`.
- Import supports **Merge** (keeps local files not present in the ZIP) and **Replace** (with confirmation; replaces managed `.md`/`.json` files and preserves attachments and `.nebula/`). Paths outside `workspace/`, hidden files, non-Markdown/JSON entries and oversized archives are rejected.
- Back up the entire workspace directory, including `.nebula/` and attachments, while the container is stopped or after a clean shutdown. Notes and JSON files remain readable without Nebula.
- `docker compose --env-file .env logs -f nebula` shows server errors. Public API errors do not include absolute host paths.
- Confirm `/api/health` from another container on the proxy network:

  ```bash
  docker run --rm --network nebula-proxy curlimages/curl:latest \
    http://nebula:8787/api/health
  ```

- If writes fail with permission errors, check that the host directory owner matches `PUID:PGID` and that the mount is writable.
- Do not run multiple Nebula containers against the same workspace simultaneously. The sync journal and write serialization are designed for one server process per workspace.
