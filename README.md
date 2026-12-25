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

## Features

### Multi-Repo Tabs, Tab Groups & Multi-Stack Workspaces
- **Isolated Multi-Repo Tabs** — Per-tab runtime state (commit list, working tree status, history/sidebar filters, commit draft, and scroll position), pinned tabs, and drag-and-drop reordering.
- **Collapsible Tab Groups** — Color-coded groups, `Alt+Click` focus mode, batch actions (`Refresh All`, `Fetch All` with `--prune`/`--tags`, `Pull All` with `--ff-only`/`--rebase`), and per-group **Git Identity Profiles**.
- **Multi-Stack Workspaces** — Group multiple repositories (`backend`, `frontend`, `android`, `desktop`, etc.) into persistent Workspaces via **Scan Parent Folder**, manual selection, or saving open tabs; run concurrent **Pull All / Fetch All / Refresh All**, and switch via the Workspace Sidebar or `Ctrl+Alt+1..9` / `Ctrl+Alt+[` / `]`.

### Virtualized Commit Graph & Repository Navigation
- **Virtualized Commit Graph (`5,000+` Commits)** — Configurable row density (`28px` / `32px` / `36px`), viewport-sliced SVG rendering, `git log` pagination (`400`, `Load +400`, `Load all`), and decoupled history vs. sidebar filters.
- **`// WIP` Working-Tree Node** — Virtual top row showing conflict/unstaged/staged counts with one-click jump to the Changes view.
- **Branches, Tags, Stashes, Submodules & Worktrees** — Full sidebar management including a **WORKTREES** quick view to list, open, add, and remove Git worktrees.

### Working Tree, Diff Inspector & Staging
- **Low-Memory `fs.watch` & Status Parser** — Real-time `git status --porcelain=v1 -z -uall` updates while ignoring `node_modules`, `build`, `dist`, and `.git/objects`.
- **Hunk & Line-Level Staging** — Stage, unstage, or discard individual hunks (with safe discard confirmation) or selected `+`/`-` lines (`Click` / `Shift+Click`) while preserving `CRLF`/`LF` line endings.
- **Partial Apply Stash** — Apply individual files (`Apply File`) or hunks (`Apply Hunk`) directly from stash diff previews without popping the whole stash.
- **`.gitignore` Context Menu** — Right-click working files to ignore exact path, extension, or folder with an `Undo` toast.

### 3-Way Conflict Resolver & Recovery
- **3-Column Synchronized Merge Conflict Resolver** — `Current (HEAD)` | `Merged Result` | `Incoming` layout with curved SVG ribbons, `Visual | Raw` modes, `Show Base` drawer, conflict navigation (`↑ ↓`), undo/redo, `Ctrl+F` search, and interactive code minimap.
- **Active Operation Banner** — Auto-detects `MERGE_HEAD`, `rebase-merge`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, and `BISECT_LOG` with `Continue`, `Skip`, and `Abort` actions.
- **Reflog Recovery** — Browse `git reflog` and recover lost commits or branch states.

### Commit, AI Commit Generation & History Rewrite
- **Unified Commit Textbox & Prefix Guard** — Multiline subject (`0/72` counter) + body editor, `Amend` toggle, and per-repo **Commit Prefix Guard** (regex validation, quick-prepend `+ <prefix>`, and optional commit blocking).
- **AI Auto-Generate Commit (3 Engines)** — `Conventional`, `Concise`, and `Detailed` styles powered by **API Models** (OpenAI, Gemini, Anthropic, Ollama, OpenRouter), **MCP Servers** (`stdio`/`http`), or the built-in offline **Commit Skill**.
- **Advance Commit & Quick Undo** — `--signoff`, `--gpg-sign`, `--no-verify`, `--allow-empty`, `--author` override, and `Co-authored-by` trailers; plus **Undo Last Commit** (`git reset --soft HEAD~1`) with remote-push safety check.
- **History, Blame, Compare & Rebase** — File History (`--follow`) + line-by-line Blame + `Restore to Working Tree`; `...` / `..` branch/commit Compare (including `Ctrl+Click` / `Cmd+Click` two-target compare); **Interactive Rebase** (`pick`, `reword`, `squash`, `fixup`, `drop`); and **Edit Commit Message (Preserve Merges)** with automatic `refs/jejakgit-backup/` creation and auto-restore on conflict.

### Integrated Terminal, Command Palette & Integrations
- **Integrated Terminal (`Ctrl+\`` / `Cmd+\``)** — Multi-tab `@xterm/xterm` terminal supporting PowerShell, PowerShell 7, Command Prompt, Git Bash, Zsh, and Bash with persistent `cd`/env, command history, and automatic theme sync.
- **Command Palette & Quick Open** — `Ctrl+K` / `Ctrl+Shift+P` for all Git actions, navigation, settings, and instant Theme Switcher; `Ctrl+P` for Quick Open across open tabs, recent repos, and local branches.
- **Git Host Integrations (`safeStorage` Encrypted)** — GitHub, GitLab, Gitea, and Bitbucket support with **1-Click Auto-Connect** (`gh` CLI & Git Credential Manager), sidebar Pull Requests, commit graph CI status dots, **In-App Create Pull Request**, and **Searchable Clone Repo Picker**.
- **Git Identity Profiles & SSH Key Picker** — Per-Tab-Group `user.name` / `user.email` profiles, `~/.ssh/` key auto-detection + native `Browse...`, and email mismatch guard.
- **External Tools, GitLog Drawer, Auto-Fetch & Updater** — Auto-detects VS Code, Android Studio, Windows Terminal, PowerShell, Git Bash, and File Explorer; secret-masked Git command log drawer; quiet background auto-fetch with desktop notifications; and SHA-256 verified in-app updater.
- **Low Eye-Strain Design System** — `Slate Indigo` (default), `Obsidian Emerald`, and `Warm Graphite Amber` themes (`src/styles/tokens.css`), adjustable diff font size, and custom Welcome background image.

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
