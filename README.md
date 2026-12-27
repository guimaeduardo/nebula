<p align="center">
  <img src="packages/ui/src/lib/assets/logo-horizontal.svg" alt="Nebula" height="56" />
</p>

<p align="center">
  <a href="https://github.com/guimaeduardo/nebula/releases/latest">Download</a> •
  <a href="#what-is-nebula">What is Nebula?</a> •
  <a href="#features">Features</a> •
  <a href="#getting-started">Getting Started</a> •
  <a href="#open-source">Open Source</a>
</p>

---

## What is Nebula?

Nebula is a security-focused desktop app built for personal and professional organization and planning. It is straightforward and distraction-free, giving you the tools you need to manage your work and ideas without unnecessary clutter.

## Features

- **Linked Notes** — Write notes and connect them to each other to build a structured knowledge base.
- **Kanban** — Organize tasks into boards and columns to track progress from start to finish.
- **Freeform Boards** — Lay out ideas, notes, and elements freely on an open canvas.
- **Calendar** — Schedule tasks, deadlines, and events alongside your projects.
- **Pomodoro** — Built-in timer to help you stay focused during work sessions.
- **Node Graph** — Visualize how your notes and ideas connect in an interactive graph view.
- **Light & Dark Themes** — Switch themes depending on your environment and preference.

## Getting Started

1. Go to the [Releases](https://github.com/guimaeduardo/nebula/releases/latest) page.
2. Download the package for your Linux system (`.AppImage`, `.deb`, or `.rpm`).
3. Run the app and start organizing.

*(If you use the `.AppImage`, make sure it is marked as executable before launching it.)*

## Self-hosting

Nebula can also run as a Docker web server on a home server behind Nginx Proxy Manager or Tailscale. The image is published to GHCR and mounts an ordinary workspace directory as a persistent volume.

See [docs/self-hosting.md](docs/self-hosting.md) for the Compose example, workspace migration, UID/GID ownership, reverse-proxy settings and GHCR update instructions.

## Open Source

Nebula is free and open source. Anyone is welcome to inspect, modify, and build upon the code.

To run it locally:

```bash
git clone [https://github.com/guimaeduardo/nebula.git](https://github.com/guimaeduardo/nebula.git)
cd nebula
pnpm install
pnpm desktop:dev
```

If you run into a bug or have a suggestion, feel free to open an issue or submit a pull request.

## License

Check the repository for license details.
