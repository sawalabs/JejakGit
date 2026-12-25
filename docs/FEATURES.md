# Features — JejakGit

Dokumentasi cara kerja fitur utama yang tersedia di JejakGit.

---

## 1. Multi-Repo Tabs & Collapsible Tab Groups
- **Isolated Runtime (`src/features/git-client/hooks/useWorkspaceTabs.ts`):** Setiap tab memiliki `TabRuntimeState` terpisah (commit list, status working tree, filter history, filter sidebar, draft commit, scroll position). Request IPC diberi `requestId` agar respons lama tidak menimpa tab aktif.
- **Tab Groups (`src/features/git-client/components/TabBar.tsx`):** Mendukung pembuatan grup berwarna, collapse/expand, `Alt+Click` focus mode, drag-and-drop reorder kontigu, batch Git actions (`Refresh All`, `Fetch All`, `Pull All --ff-only`), serta pengikatan **Git Identity Profile** per grup.

## 2. Virtualized Commit Graph & `// WIP` Row
- **Graph Engine (`src/features/git-client/utils/graphLayout.ts`):** Menghitung posisi lane, edge fork/merge bezier, dan warna jalur per tema (`SLATE_INDIGO_LANE_PALETTE`, `OBSIDIAN_LANE_PALETTE`, `WARM_AMBER_LANE_PALETTE`). Saat filter aktif, parent yang tidak tampil dipangkas agar tidak terjadi *staircase lane leak*.
- **Virtualization (`src/features/git-client/components/CommitHistoryPanel.tsx`):** Menggunakan windowed rendering berbasis `rowHeight` (`28px` / `32px` / `36px`) dengan `overscan = 12` dan viewport-sliced SVG (`visibleEdges` + `visibleNodes`). Mendukung pagination `git log` (initial `400`, `Load +400`, `Load all`).
- **`// WIP` Node:** Baris virtual paling atas saat ada perubahan lokal (`dirtyCount > 0`), menampilkan ringkasan konflik/unstaged/staged dan klik langsung menuju tab Working / Changes View.

## 3. Changes View & Line-Level Staging
- **Status Parser (`electron/gitService.ts`):** Memakai `git status --porcelain=v1 -z -uall` dengan parser NUL-delimited yang memisahkan 4 bucket (`conflicts`, `staged`, `unstaged`, `untracked`), mendukung status ganda `MM`/`AM`, serta urutan rename `-z` (`NEW\0OLD`).
- **Watcher Hemat RAM:** Menggunakan `fs.watch` pada `.git/` dan worktree (mengabaikan `node_modules`, `build`, `dist`, `.git/objects`, dll.) dengan debounce + refresh saat jendela fokus.
- **Hunk & Line-Level Stage / Unstage / Discard (`DiffViewer.tsx` & `buildLinePatch.ts`):** Header tiap hunk menyediakan tombol `Stage Hunk`, `Unstage Hunk`, dan `Discard` (dengan modal konfirmasi aman); klik atau `Shift+Click` pada baris `+`/`-` di Unified diff memunculkan toolbar mengambang untuk menyusun patch parsial via `buildLinePatch()`. Keduanya menjaga line endings (`CRLF`/`LF`) dan mengeksekusi `git apply --unidiff-zero` via IPC `jejakgit:git:applyHunk` dengan pola *keep previous data* (anti-blink).
- **`.gitignore` Context Menu:** Klik kanan working file menyediakan submenu `Ignore (.gitignore)` (exact file, extension, folder) dengan toast `Undo`.

## 4. 3-Way Merge Conflict Resolver (`ConflictResolverModal.tsx`)
- Mengambil stage `:1:` (base), `:2:` (ours/HEAD), `:3:` (theirs/incoming), dan isi working file dari `getConflictVersions` (menjaga line ending `CRLF`/`LF` serta aman terhadap direktori/submodule tanpa `EISDIR`).
- **Layout 3 Kolom Tersinkronisasi:** `Current (HEAD)` | `Merged Result` | `Incoming` dengan ribbon SVG melengkung (JetBrains-style), mode `Visual | Raw`, drawer `Show Base`, navigasi konflik `↑ ↓`, undo/redo, search `Ctrl+F`, code minimap interaktif, serta modal konfirmasi `Discard Unsaved Merge Edits`.

## 5. AI Auto-Generate Commit & Advance Commit
- **Unified Commit Textbox (`CommitTextbox.tsx`):** Satu textarea multiline (baris 1 = subject dengan counter `0/72`, setelah baris kosong = body), toggle `Amend`, tombol `✨ AI` dengan pilihan gaya (`Conventional`, `Concise`, `Detailed`), serta **Commit Prefix Guard** per-repo (validasi regex, tombol quick-prepend `+ <defaultPrefix>`, dan opsi blokir commit bila prefix tidak cocok).
- **3 Engine AI (`electron/apiModelClient.ts`, `electron/mcpCommitClient.ts`, `src/skills/commitSkill.ts`):**
  1. **API Models:** Koneksi langsung ke OpenAI/OpenAI-compatible, Google Gemini, Anthropic Claude, Ollama, atau OpenRouter.
  2. **MCP Servers:** Koneksi ke server MCP lokal (`stdio`) atau remote (`http`) untuk `discoverTools` dan `generateCommit`.
  3. **Built-in Commit Skill:** Generator lokal deterministik sebagai fallback atau mode offline.
- **Advance Commit (`AdvanceCommitModal.tsx`):** Mendukung `--signoff`, `--gpg-sign`, `--no-verify`, `--allow-empty`, `--author` override, serta daftar Co-authored-by.
- **Quick Undo (`Undo Last Commit`):** Tombol flat `Undo` di toolbar (dan `Undo Last Commit (Soft Reset)` di Command Palette) memanggil `jejakgit:git:checkUndoCommit` untuk memeriksa apakah `HEAD` sudah ter-push ke remote (`git branch -r --contains HEAD`), lalu menjalankan `git reset --soft HEAD~1` agar perubahan kembali ke Staging Area—atau menampilkan modal konfirmasi (`Cancel` / `Undo Anyway`) jika commit sudah ada di remote.

## 6. History, Blame, Compare & Interactive Rebase
- **File History & Blame (`FileHistoryModal.tsx`):** Riwayat commit per file (`git log --follow`), blame line-by-line (`git blame --line-porcelain`), dan `Restore to Working Tree`.
- **Compare Refs (`CompareView.tsx`):** Perbandingan dua branch/tag/commit dalam mode `...` (three-dot) atau `..` (two-dot) beserta diff per file, dapat dipicu via context menu maupun `Ctrl+Click` / `Cmd+Click` dua commit/branch di Commit Graph & Sidebar.
- **Interactive Rebase (`InteractiveRebaseModal.tsx` & `electron/rebaseRunner.ts`):** Preflight safety check + editor sequence untuk `pick`, `reword`, `squash`, `fixup`, dan `drop`.
- **Edit Commit Message / Preserve Merges (`RewordCommitModal.tsx` & `electron/rebaseRunner.ts`):** Klik kanan commit manapun (termasuk non-`HEAD` di bawah merge commit) → `Edit Commit Message...`. Membuat backup ref (`refs/jejakgit-backup/<branch>-<ts>`), menjalankan `git rebase -i --rebase-merges` (atau `--root --rebase-merges` untuk root commit) secara non-interaktif, deteksi remote push (`jejakgit:git:getCommitRemotes`), **Auto-abort & Restore** otomatis bila rebase gagal/konflik, serta bar tipis pasca-reword untuk `Restore Backup` (`jejakgit:git:restoreBackupRef`) atau `Dismiss`.
- **Reflog & Operation Banner (`ReflogPanel.tsx`, `OperationBanner.tsx`):** Deteksi `MERGE_HEAD`, `rebase-merge`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `BISECT_LOG` dengan aksi `Continue` / `Skip` / `Abort`, serta undo recovery via `git reflog`.

## 7. Git Identity Profiles, External Tools, Host Integrations & Updater
- **Git Identity Profiles:** Binding profil `user.name` / `user.email` per Tab Group dengan indikator *Email mismatch* dan tombol one-click `Switch to <Profile>`.
- **External Tools (`electron/externalTools.ts`):** Auto-detect VS Code, Android Studio, Windows Terminal, PowerShell, Git Bash, dan File Explorer (plus path override) di Toolbar, Repo Switcher, Command Palette, dan context menu Tab/Submodule.
- **Host Integrations (`electron/gitHostClient.ts`):** Koneksi GitHub/GitLab/Gitea/Bitbucket (manual PAT atau **`1-Click Auto-Connect`** via `gh` CLI & Git Credential Manager) dengan token terenkripsi `safeStorage` untuk daftar PR di sidebar, dot status CI di commit graph, **Create Pull Request langsung di dalam aplikasi** (`CreatePullRequestModal.tsx` via `jejakgit:host:createPr`), serta **Searchable Repo Picker** di modal Clone.
- **Background Auto-Fetch & In-App Updater:** Auto-fetch sekuensial dengan notifikasi desktop saat `behind` naik, serta update checker semver (`electron/updater.ts`) dengan verifikasi SHA-256 sebelum meluncurkan installer.
- **GitLogDrawer (`GitLogDrawer.tsx`):** Drawer log perintah Git per tab/semua tab dengan penyamaran secret otomatis.
- **Integrated Terminal (`IntegratedTerminalDrawer.tsx` & `electron/terminalManager.ts`):** Terminal terintegrasi berbasis `@xterm/xterm` dengan multi-tab, pilihan shell (`PowerShell`, `PowerShell 7`, `Command Prompt`, `Git Bash`, `Zsh`, `Bash`), persistensi working directory (`cd`/env), streaming output ANSI, riwayat perintah (`↑`/`↓`), interrupt (`Ctrl+C`), resize drawer, sinkronisasi tema otomatis, serta shortcut `Ctrl+\`` / `Cmd+\``.
- **Partial Apply Stash (`DiffViewer.tsx` & `electron/gitService.ts`):** Preview diff stash menyediakan tombol `Apply File` dan `Apply Hunk` (`jejakgit:git:applyStashPatch`) dengan pelestarian `CRLF`/`LF` tanpa perlu pop seluruh stash.
- **Git Worktree Quick View (`LeftSidebar.tsx` & `electron/gitService.ts`):** Section `WORKTREES` di sidebar untuk melihat daftar worktree (`git worktree list --porcelain`), membuka di tab baru / File Explorer, menambah worktree via modal (`jejakgit:git:addWorktree`), dan menghapus dengan konfirmasi (`jejakgit:git:removeWorktree`).

## 8. Command Palette & Quick Switcher (`CommandPalette.tsx`)
- **Keyboard-First Dual Mode:**
  - `Ctrl+K` / `Cmd+K` (atau `Ctrl+Shift+P`): Membuka **Command Palette** untuk seluruh aksi aplikasi, operasi Git (`Fetch`, `Pull`, `Push`, `Checkout`, `Create Branch`, `Stash`), navigasi view (`Changes`, `Commit History`, `Reflog`), akses langsung tab `Settings` (`Appearance`, `AI Commit`, `External Tools`, `Git & Remotes`, `Profiles`, `Integrations`, `Shortcuts`), serta **Theme Switcher** instan (`slate-indigo`, `obsidian-emerald`, `warm-graphite-amber`).
  - `Ctrl+P` / `Cmd+P`: Membuka mode **Quick Open** yang memfokuskan pencarian cepat ke Tab terbuka, Recent Repositories, dan Local Branches.
- **Navigasi & Persistensi:** Mendukung navigasi `↑`/`↓`, eksekusi `Enter`, tutup `Esc`/klik backdrop, dan pencatatan perintah terbaru (`recentPaletteCommands`) di local store.
