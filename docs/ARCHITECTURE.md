# Architecture — JejakGit

## 1. Struktur Folder Utama

```text
jejakgit/
├── electron/                  # Electron Main Process & Preload
│   ├── main.ts                # Lifecycle, single-instance lock, splash & main window, CLI arg
│   ├── preload.ts             # contextBridge -> window.jejakGitApi & window.jejakGitApi
│   ├── ipcHandlers.ts         # Registrasi seluruh channel IPC (wrapIpc, safeStorage, fs.watch)
│   ├── store.ts               # DiskStateStore (atomic JSON write + migrasi schemaVersion: 10)
│   ├── terminalManager.ts     # Persistent shell sessions & streaming IPC untuk Integrated Terminal
│   ├── gitService.ts          # Eksekusi Git aman (execFile, -z -uall status, diff, rebase, dll.)
│   ├── rebaseRunner.ts        # Interactive rebase runner (GIT_SEQUENCE_EDITOR / GIT_EDITOR)
│   ├── apiModelClient.ts      # Klien API AI (OpenAI-compatible, Gemini, Anthropic)
│   ├── mcpCommitClient.ts     # Klien MCP stdio / HTTP untuk AI commit generation
│   ├── gitHostClient.ts       # Integrasi GitHub / GitLab / Gitea (PR & CI checks)
│   ├── externalTools.ts       # Deteksi & launcher detached untuk editor/terminal eksternal
│   ├── updater.ts             # Pengecekan update semver + download & verifikasi SHA-256
│   └── types.ts               # Kontrak tipe bersama Main, Preload, dan Renderer
├── src/
│   ├── styles/tokens.css      # Design tokens terpusat (slate-indigo, obsidian-emerald, warm-graphite-amber)
│   ├── components/
│   │   ├── BrandMark.tsx      # Logo & wordmark JejakGit
│   │   └── ui/                # Komponen UI reusable (Button, Card, Modal, Badge, Input, SegmentedControl)
│   ├── services/
│   │   └── platformAdapter.ts # Abstraksi Desktop (window.jejakGitApi) vs Web Fallback (HTTP + localStorage)
│   ├── skills/
│   │   └── commitSkill.ts     # Skill & prompt generator pesan commit lokal / AI
│   ├── features/git-client/
│   │   ├── api/gitApi.ts      # Client wrapper yang merutekan IPC atau HTTP /api/*
│   │   ├── hooks/             # useWorkspaceTabs, useContextMenu
│   │   ├── utils/             # graphLayout, buildLinePatch, gitContextMenuItems, tabGroupHelpers
│   │   ├── components/        # WorkspaceShell, TabBar, CommitHistoryPanel, IntegratedTerminalDrawer, ConflictResolverModal, dll.
│   │   ├── types.ts           # Tipe domain UI Git client
│   │   └── theme.css          # Layout & styling spesifik workspace
│   ├── server.mjs             # Server HTTP lokal fallback untuk mode web/review (port 4173)
│   └── *.mjs                  # Mirror runtime Node untuk mode web & unit test
├── installer/                 # Custom C# WPF Windows Setup & Uninstaller (csc.exe)
├── tests/                     # Test suite node:test (41 tests)
└── docs/                      # Dokumentasi arsitektur, fitur, design system, & storage
```

---

## 2. Alur Main Process vs Renderer Process

1. **Main Process (`electron/main.ts`):**
   - Mengelola `app.requestSingleInstanceLock()`, jendela splash awal, dan `BrowserWindow` utama dengan `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true`.
   - Menginisialisasi `DiskStateStore` pada `app.getPath('userData')/JejakGit-state.json`.
   - Memanggil `registerIpcHandlers(store, getMainWindow)` sebelum window memuat bundle Vite (`dist/index.html` atau `http://localhost:5173`).

2. **Preload Bridge (`electron/preload.ts`):**
   - Mengekspos objek bertipe `JejakGitDesktopApi` via `contextBridge.exposeInMainWorld('jejakGitApi', api)`.
   - Tidak pernah mengekspos `ipcRenderer` mentah atau akses shell langsung ke renderer.

3. **Renderer Abstraction (`src/services/platformAdapter.ts` & `src/features/git-client/api/gitApi.ts`):**
   - Mendeteksi `isDesktop = Boolean(window.jejakGitApi)`.
   - Pada mode desktop, seluruh operasi memanggil `window.jejakGitApi.*` dan menerima `IpcResult<T>` (`{ ok: true, data }` atau `{ ok: false, error, stderr, command, durationMs }`).
   - Pada mode web fallback (`src/server.mjs`), panggilan dialihkan ke endpoint `/api/*` dan state UI disimpan ke `localStorage`.

---

## 3. Daftar Channel Electron IPC (`electron/ipcHandlers.ts`)

| Kategori | Channel |
|---|---|
| **State & Storage** | `jejakgit:state:get`, `jejakgit:state:patch`, `jejakgit:state:updateRepoUi`, `jejakgit:state:recordRecent`, `jejakgit:state:removeRecent` |
| **Repo & Watcher** | `jejakgit:git:openRepo`, `jejakgit:git:initRepo`, `jejakgit:git:cloneRepo`, `jejakgit:git:repoState`, `jejakgit:git:repoSummary`, `jejakgit:git:status`, `jejakgit:git:ignoredFiles`, `jejakgit:git:watchRepo`, `jejakgit:git:unwatchRepo`, event `jejakgit:git:repoChanged` |
| **Working Tree & Diff** | `jejakgit:git:stage`, `jejakgit:git:unstage`, `jejakgit:git:discard`, `jejakgit:git:discardAllUnstaged`, `jejakgit:git:fileDiff`, `jejakgit:git:applyHunk`, `jejakgit:git:addGitignore`, `jejakgit:git:removeGitignore` |
| **Commit, Branch, Tag, Stash** | `jejakgit:git:commit`, `jejakgit:git:commitDetails`, `jejakgit:git:commitPatch`, `jejakgit:git:commitContext`, `jejakgit:git:createBranch`, `jejakgit:git:deleteBranch`, `jejakgit:git:renameBranch`, `jejakgit:git:deleteRemoteBranch`, `jejakgit:git:checkout`, `jejakgit:git:createTag`, `jejakgit:git:deleteTag`, `jejakgit:git:pushTag`, `jejakgit:git:deleteRemoteTag`, `jejakgit:git:applyStash`, `jejakgit:git:dropStash`, `jejakgit:git:showStash`, `jejakgit:git:applyStashPatch`, `jejakgit:git:stashBranch`, `jejakgit:git:clearStashes` |
| **Remote, Merge, Rebase & Conflict** | `jejakgit:git:action`, `jejakgit:git:fetchRemote`, `jejakgit:git:pullBranch`, `jejakgit:git:pushBranch`, `jejakgit:git:addRemote`, `jejakgit:git:setRemoteUrl`, `jejakgit:git:removeRemote`, `jejakgit:git:merge`, `jejakgit:git:rebase`, `jejakgit:git:cherryPick`, `jejakgit:git:revert`, `jejakgit:git:reset`, `jejakgit:git:checkUndoCommit`, `jejakgit:git:resolveConflict`, `jejakgit:git:conflictVersions`, `jejakgit:git:saveConflictResolution`, `jejakgit:git:operationAction`, `jejakgit:git:prepareInteractiveRebase`, `jejakgit:git:executeInteractiveRebase`, `jejakgit:git:getCommitRemotes`, `jejakgit:git:rewordCommit`, `jejakgit:git:restoreBackupRef`, `jejakgit:git:deleteBackupRef` |
| **History, Blame, Compare & Submodule** | `jejakgit:git:reflog`, `jejakgit:git:fileHistory`, `jejakgit:git:fileAtRevision`, `jejakgit:git:restoreFileRevision`, `jejakgit:git:fileBlame`, `jejakgit:git:compareRefs`, `jejakgit:git:compareFileDiff`, `jejakgit:git:updateSubmodule`, `jejakgit:git:syncSubmodule`, `jejakgit:git:listWorktrees`, `jejakgit:git:addWorktree`, `jejakgit:git:removeWorktree` |
| **Identity & External Tools** | `jejakgit:git:getIdentity`, `jejakgit:git:setLocalIdentity`, `jejakgit:ssh:listKeys`, `jejakgit:tools:detect`, `jejakgit:tools:open` |
| **AI & MCP Commit** | `jejakgit:ai:testModel`, `jejakgit:ai:generateCommit`, `jejakgit:mcp:discoverTools`, `jejakgit:mcp:generateCommit` |
| **Host Integrations (PR & CI)** | `jejakgit:host:saveToken`, `jejakgit:host:test`, `jejakgit:host:prs`, `jejakgit:host:autoConnect`, `jejakgit:host:listRepos`, `jejakgit:host:createPr` |
| **OS, Dialog, Notifikasi & Updater** | `jejakgit:dialog:openDirectory`, `jejakgit:dialog:pickSshKey`, `jejakgit:dialog:pickWelcomeBackground`, `jejakgit:fs:list`, `jejakgit:clipboard:writeText`, `jejakgit:shell:openExternal`, `jejakgit:shell:showItemInFolder`, `jejakgit:shell:openDataFolder`, `jejakgit:notify:show`, event `jejakgit:notification:activateTab`, `jejakgit:updater:check`, `jejakgit:updater:download`, `jejakgit:updater:install` |
| **Integrated Terminal** | `jejakgit:terminal:shells`, `jejakgit:terminal:create`, `jejakgit:terminal:execute`, `jejakgit:terminal:write`, `jejakgit:terminal:interrupt`, `jejakgit:terminal:close`, event `jejakgit:terminal:data`, `jejakgit:terminal:prompt`, `jejakgit:terminal:exit` |
