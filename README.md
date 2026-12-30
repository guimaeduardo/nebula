<p align="center">
  <img src="packages/ui/src/lib/assets/logo-horizontal.svg" alt="Nebula" height="56" />
</p>

<p align="center">
  <a href="https://guimaeduardo.github.io/nebula/">
    <img src="https://img.shields.io/badge/Website-Nebula_v0.1.9-31B5EB?style=for-the-badge&labelColor=0c0b11&logoColor=white" alt="Nebula website — v0.1.9" />
  </a>
</p>

<p align="center">
  <a href="https://guimaeduardo.github.io/nebula/">Website</a> •
  <a href="https://github.com/guimaeduardo/nebula/releases/latest">Download</a> •
  <a href="#what-is-nebula">What is Nebula?</a> •
  <a href="#features">Features</a> •
  <a href="#whats-new-in-v019">What's new</a> •
  <a href="#optional-self-hosting-docker">Self-Hosting (Optional)</a> •
  <a href="#backup">Backup</a> •
  <a href="#native-sync">Native Sync (Optional)</a> •
  <a href="#open-source">Open Source</a>
</p>

---

## What is Nebula?

Nebula v0.1.9 is a security-focused, local-first workspace for personal and professional organization and planning. It is straightforward and distraction-free, giving you the tools you need to manage your work and ideas without unnecessary clutter — while keeping your notes and workspace data as plain `.md` and `.json` files on disk. You can use the desktop app on its own, run the Docker web version on its own, or combine both with optional Native Sync — Docker is never required.

## Features

- **Linked Notes** — Write notes and connect them to each other to build a structured knowledge base.
- **Kanban** — Organize tasks into boards and columns to track progress from start to finish.
- **Freeform Boards** — Lay out ideas, notes, and elements freely on an open canvas.
- **Calendar** — Schedule tasks, deadlines, and events alongside your projects.
- **Pomodoro** — Built-in timer to help you stay focused during work sessions.
- **Node Graph** — Visualize how your notes and ideas connect in an interactive graph view.
- **Light & Dark Themes** — Switch themes depending on your environment and preference.
- **Optional Self-Hosted Web UI** — Run the same workspace in Docker on your own server, or skip it entirely.
- **Portable ZIP Backups** — Export and import your workspace from the app, in every mode.
- **Optional Native Sync** — Manually sync the desktop app with your own server, explicitly and on demand.

## What's new in v0.1.9

- **Unified durable tombstones** — Web/API deletions, project deletions, rename sources, and native sync now share the same tombstone store in `.nebula/`, so deletions propagate consistently and re-creating a file cancels its tombstone.
- **Content-based deletion reconciliation** — Desktop sync compares file hashes against the sync base instead of relying on timestamps: unchanged synced files are deleted locally, while unsynced edits and local-only notes are preserved and uploaded.
- **Legacy-safe behavior** — Missing remote files without a tombstone are skipped with the sync base intact; files deleted by older servers remain local until deleted again from the web UI or desktop.

## Getting Started

1. Go to the [Releases](https://github.com/guimaeduardo/nebula/releases/latest) page, or open the [v0.1.9 release](https://github.com/guimaeduardo/nebula/releases/tag/v0.1.9).
2. Download the package for your system:
   - **Linux** — `.AppImage`, `.deb`, or `.rpm`, with SHA-256 checksums in `SHA256SUMS.txt`.
   - **Windows (x64)** — the NSIS installer (for example `Nebula_0.1.9_x64-setup.exe`), with its SHA-256 checksum in `SHA256SUMS-windows.txt`.
3. Run the app or installer and start organizing.

- If you use the `.AppImage`, make sure it is marked as executable before launching it.
- **Windows SmartScreen notice:** Windows builds are currently unsigned, so Microsoft Defender SmartScreen may show “Windows protected your PC” when you run the installer. Verify the installer hash against `SHA256SUMS-windows.txt`, then choose **More info → Run anyway** only if you downloaded it from the official GitHub Releases page.
- **Desktop workspace location:** on Linux the workspace lives in `$XDG_DATA_HOME/com.guimaeduardo.nebula/workspace` (normally `~/.local/share/com.guimaeduardo.nebula/workspace`); on Windows it lives in `%APPDATA%\com.guimaeduardo.nebula\workspace` (normally `C:\Users\<you>\AppData\Roaming\com.guimaeduardo.nebula\workspace`). Notes and workspace JSON remain plain `.md` and `.json` files in that directory.
- The desktop app is fully standalone — Docker self-hosting and Native Sync are optional.

## Optional Self-Hosting (Docker)

Docker self-hosting is completely optional and independent of the desktop app. If you prefer a browser-only workspace, Nebula can run as a Docker web server on a home server, local network, or VPS behind Nginx Proxy Manager, Tailscale, or another private TLS proxy. The image is published to GHCR (`ghcr.io/guimaeduardo/nebula:0.1.9`, plus `0.1` and `latest` tags) and mounts an ordinary workspace directory as a persistent volume.

Quick start from the repository's `deploy/` directory:

```bash
# 1. Host workspace owned by your UID/GID (default 1000:1000)
sudo install -d -m 0755 -o 1000 -g 1000 /srv/nebula/workspace

# 2. Optional shared proxy network for Nginx Proxy Manager
docker network create nebula-proxy

# 3. Configure the deployment
cd deploy
cp nebula.env.example .env
chmod 600 .env

# 4. Pull and start
docker compose --env-file .env pull
docker compose --env-file .env up -d
docker compose --env-file .env ps
```

Edit `deploy/.env` before starting:

```dotenv
NEBULA_VERSION=0.1.9
PUID=1000
PGID=1000
NEBULA_WORKSPACE=/srv/nebula/workspace
NEBULA_WORKSPACE_LABEL=Nebula
NEBULA_AUTH_TOKEN=
NEBULA_SYNC_TOKEN=
NEBULA_TRUSTED_PROXIES=
NEBULA_PROXY_NETWORK=nebula-proxy
```

- `NEBULA_WORKSPACE` is bind-mounted to `/workspace` inside the container. This persistent volume holds all notes, boards, calendar data, graph files, attachments, `settings.json`, and server sync metadata under `.nebula/`. It must be readable and writable by `PUID:PGID`.
- On first run, open the web UI and create the administrator account. Nebula stores its scrypt hash in `.nebula/admin.json` and keeps browser sessions in memory, so restarting the server requires signing in again.
- `NEBULA_AUTH_TOKEN` is an optional Bearer override for automation and recovery; it is never required for a fresh install. When it is the only credential configured, the web UI explains that access is managed by the token. Use a long random value, for example from `openssl rand -hex 32`.
- `NEBULA_SYNC_TOKEN` is an optional static token that enables native sync on `/api/sync/*` with `Authorization: Bearer <token>` or `X-Nebula-Token`. It remains supported alongside tokens created in the UI. When neither source has an active token, native sync returns `503`.
- `NEBULA_TRUSTED_PROXIES` is an optional comma-separated list of proxy IPs or IPv4 CIDRs. Only connections from these proxies may supply `X-Forwarded-For` for rate limiting.
- The container listens on `0.0.0.0:8787` internally and intentionally publishes no host port. Point your reverse proxy at `nebula:8787` on the shared proxy network; the filesystem is read-only except for `/workspace` and `/tmp`.
- `PUID` and `PGID` must match the owner of the host workspace directory. Do not run as root or point Desktop and the Docker server at the same live directory.

See [docs/self-hosting.md](docs/self-hosting.md) for the full Compose setup, workspace migration, UID/GID ownership, Nginx Proxy Manager settings, GHCR update instructions, and troubleshooting.

<a id="backup"></a>

## Backup (ZIP)

The **Backup** dialog in the TopBar exports the workspace as `nebula-backup-YYYY-MM-DD.zip` and imports it back. On desktop, export opens a native save dialog; in the web/Docker UI, the ZIP is downloaded through the browser from the authenticated backup route.

- **Export** includes the workspace `.md` and `.json` files. Hidden/cache entries, `.nebula/` metadata, and attachments are excluded.
- **Import** accepts a Nebula ZIP up to 128 MiB and offers two modes:
  - **Merge** preserves local files that are not present in the backup.
  - **Replace** removes current `.md` and `.json` files missing from the backup while preserving attachments and `.nebula/`. It asks for confirmation because it cannot be undone.
- Unsafe paths, hidden files, non-Markdown/JSON entries, and oversized archives are rejected.
- For a full disaster-recovery copy that also includes attachments and sync metadata, back up the whole workspace directory, including `.nebula/`, while the container is stopped or after a clean shutdown.

<a id="native-sync"></a>

## Optional Native Sync (Desktop ↔ Server)

Native sync is **optional, manual, and explicit** — there is no automatic background sync in v0.1.9, and you only need it if you choose to combine the desktop app with your own server. It is available only in the Tauri desktop app; the Docker/web server is the sync endpoint.

1. Open the web UI, create the administrator account on first run, then sign in and open **Settings → Sync Tokens** to create a labelled token. Copy the value when it is revealed; it is shown only once. A static `NEBULA_SYNC_TOKEN` still works if you prefer environment-managed credentials.
2. In the Nebula desktop app, click the TopBar sync button to open `NativeSyncDialog`.
3. Enter your server URL (LAN, `.home`, Tailscale, or HTTPS reverse proxy) and the token, then save the configuration. The token is stored on the device outside the workspace files and is never written to logs or shown in errors.
4. Use **Test connection**, **Preview (dry-run)**, or **Sync now**. Preview calculates the plan without changing any files; Sync now applies it inside the workspace lock.

Tokens created in the UI are stored as SHA-256 hashes and metadata in `.nebula/sync-tokens.json`; the raw value is never persisted or shown again. Revoking a token takes effect immediately. Failed authentication and sync requests are rate-limited in memory, and authenticated sync requests have a separate per-token limit. Use HTTPS or Tailscale when entering tokens over a network.

Sync handles deletions with tombstones stored in the server workspace `.nebula/` metadata, so deletes propagate instead of resurrecting files. Web/API deletions, project deletions, and rename sources share the same durable tombstone store as native sync, and creating or overwriting a file cancels its tombstone. When both sides changed the same file, both versions are preserved: the incoming version is written as a `.conflict-*` copy next to the original (for example `note.conflict-YYYYMMDD-HHMMSS.md`), and nothing is deleted automatically. Review conflicts manually before removing either copy. Do not run multiple Nebula server processes against the same workspace.

If a file was deleted from the web UI by an older server version before unified tombstones existed, desktop clients keep their local copy because there is no remote tombstone (absence without a tombstone is treated as skipped). Delete the note again from the web UI (or from desktop) to record a tombstone and propagate the deletion.

## Open Source

Nebula is free and open source. Anyone is welcome to inspect, modify, and build upon the code.

To run it locally:

```bash
git clone https://github.com/guimaeduardo/nebula.git
cd nebula
pnpm install
pnpm desktop:dev
```

If you run into a bug or have a suggestion, feel free to open an issue or submit a pull request.

## License

Check the repository for license details.
