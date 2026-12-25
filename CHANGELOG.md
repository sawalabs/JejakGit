# Changelog

All notable changes to **JejakGit** by **sawalabs** are documented in this file.

## [v0.1.0-alpha] — 2026-12-25

### Added
- **Multi-Repo Tabs, Tab Groups & Workspaces:** Isolated per-tab runtime state, collapsible colored Tab Groups with `Alt+Click` focus mode, batch Git actions (`Fetch All`, `Pull All`, `Refresh All`), and persistent **Multi-Stack Workspaces** (`WorkspaceSidebar.tsx`, `WorkspaceManagerModal.tsx`) with parent-folder repository scanning.
- **Virtualized Commit Graph & Inspector:** High-performance windowed commit graph (`5,000+` commits) with configurable row density, `// WIP` working-tree node, `git log` pagination, commit details, and unified/split diff inspector.
- **Working Changes & 3-Way Conflict Resolver:** Real-time `fs.watch` status, hunk & line-level stage/unstage/discard, `.gitignore` context menu with Undo, and a 3-column synchronized **Merge Conflict Resolver** (`Current`, `Merged Result`, `Incoming`) with curved ribbons and minimap.
- **History, Blame, Compare & Interactive Rebase:** File History + line-by-line Blame, Ref Compare (`...` / `..`), Interactive Rebase (`pick`, `reword`, `squash`, `fixup`, `drop`), Edit Commit Message (`--rebase-merges` with backup refs), Reflog Time Machine, Partial Apply Stash, and Git Worktree management.
- **Integrated Terminal (`Ctrl+\``):** Built-in multi-tab terminal powered by `@xterm/xterm` & `@xterm/addon-fit` (PowerShell, PowerShell 7, Command Prompt, Git Bash, Zsh, Bash) with persistent `cwd`/env, live ANSI streaming, command history (`↑`/`↓`), `Ctrl+C` interrupt, resizable drawer, and automatic theme token sync.
- **AI Commit Generation & Host Integrations:** Unified Commit Textbox & Advance Commit modal supporting **API Models** (OpenAI-compatible, Gemini, Anthropic, Ollama, OpenRouter), **MCP Servers** (`stdio`/`http`), and built-in Commit Skill; Commit Prefix Guard; Quick Undo (`git reset --soft HEAD~1`); Git Identity Profiles with `~/.ssh/` key picker; External Tools launcher; encrypted GitHub/GitLab/Gitea/Bitbucket PR & CI integration (`safeStorage`, 1-Click Auto-Connect, In-App Create PR, searchable Clone Repo Picker); and SHA-256 verified in-app updater.
- **Low Eye-Strain Design System & Command Palette:** `Slate Indigo` (default), `Obsidian Emerald`, and `Warm Graphite Amber` themes (`src/styles/tokens.css`), reusable UI primitives (`src/components/ui/`), and dual-mode Command Palette (`Ctrl+K` / `Ctrl+P`).
