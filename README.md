<div align="center">

<img src="./src/assets/jejakgit-icon.svg" alt="JejakGit Logo" width="84" height="84" />

# JejakGit (`v0.1.0-alpha`)

**Fast, low eye-strain desktop Git client built by [sawalabs](https://github.com/sawalabs/JejakGit)**

Track every commit trail across multiple repositories with a smooth commit graph, 3-way conflict resolver, line-level staging, per-project Git profiles, and AI-assisted commit messages.

[![Version](https://img.shields.io/badge/version-v0.1.0--alpha-5B8DEF?style=flat-square)](https://github.com/sawalabs/JejakGit/releases)
[![Electron](https://img.shields.io/badge/Electron-Desktop-4BA89C?style=flat-square)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/Publisher-sawalabs-20242C?style=flat-square)](./LICENSE)

[Download Latest Release](https://github.com/sawalabs/JejakGit/releases) · [Changelog](./CHANGELOG.md) · [Architecture](./docs/ARCHITECTURE.md) · [Features](./docs/FEATURES.md)

</div>

---

## Screenshots

### Smooth Commit Graph & `Slate Indigo` Theme
![JejakGit Commit Graph](./docs/screenshots/commit-graph.png)

### Working Changes & Line-Level Diff Inspector
![JejakGit Changes & Diff](./docs/screenshots/changes-diff.png)

### 3-Way Synchronized Merge Conflict Resolver
![JejakGit 3-Way Conflict Resolver](./docs/screenshots/conflict-resolver.png)

### Git Identity Profiles & SSH Key Picker
![JejakGit Profiles & SSH Key Picker](./docs/screenshots/settings-profiles.png)

### Integrated Terminal
![JejakGit Integrated Terminal](./docs/screenshots/integrated-terminal.png)

---

## Highlights

- **Multi-Repo Tabs & Collapsible Tab Groups** — Switch between repositories without losing your place, pin important tabs, reorder with drag-and-drop, run group batch actions (`Fetch All`, `Pull All`, `Refresh`), and assign **Git Identity Profiles** per group with an `~/.ssh/` key picker and email mismatch guard.
- **High-Speed Commit Graph (`5,000+` Commits)** — Smoothly navigate large histories with adjustable row density (`28px` / `32px` / `36px`), a live `// WIP` working-tree node, and independent history and sidebar filters.
- **Working Tree, Line Staging & 3-Way Conflict Resolver** — Instant file-change detection, line-level and hunk-level stage/unstage/discard, one-click `.gitignore` with Undo, and a 3-column Merge Conflict Resolver with visual ribbons and a minimap.
- **History, Blame, Compare & Interactive Rebase** — Inspect file history and blame, compare branches (`...` / `..`), rewrite history cleanly with interactive rebase (`pick`, `reword`, `squash`, `fixup`, `drop`), and recover lost commits via Reflog.
- **AI Commit Messages, Integrated Terminal & Integrations** — Draft commit messages directly from your changes using **API Models** (OpenAI, Gemini, Anthropic, Ollama, OpenRouter) or **MCP Servers**; run commands in the built-in multi-tab **Integrated Terminal** (`Ctrl+\``); and connect GitHub, GitLab, Gitea, or Bitbucket for PRs and CI status with OS-encrypted credentials, External Tools shortcuts, background auto-fetch alerts, and verified in-app updates.
- **Low Eye-Strain Themes** — Designed for long coding sessions with `Slate Indigo` (default), `Obsidian Emerald`, and `Warm Graphite Amber` themes.

---

## Documentation

- **[CHANGELOG.md](./CHANGELOG.md)** — Release history and notes.
- **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)** — Folder structure, Main/Preload/Renderer flow, and Electron IPC channel reference.
- **[docs/FEATURES.md](./docs/FEATURES.md)** — Deep dive into JejakGit's features and workflows.
- **[docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md)** — Centralized design tokens, `data-theme` presets, and `src/components/ui/` catalog.
- **[docs/STATE_AND_STORAGE.md](./docs/STATE_AND_STORAGE.md)** — `userData` persistence (`DiskStateStore`) and `schemaVersion: 10` migration guide.

---

## Development

```bash
npm install
npm run typecheck
npm test
npm run dev:electron
```

## Build Official Windows Installer (`sawalabs`)

```bash
npm run dist:win
```

Outputs `release/JejakGit-Setup-<version>-x64.exe` and `release/latest.json` with `CompanyName = sawalabs` PE metadata and Authenticode signing (set `JEJAKGIT_CERT_PFX` and `JEJAKGIT_CERT_PASSWORD` in CI for a trusted CA/EV certificate).
