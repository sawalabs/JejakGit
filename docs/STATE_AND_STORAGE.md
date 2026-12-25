# State & Local Storage — JejakGit

Dokumentasi persistensi lokal (`electron/store.ts`) dan isolasi state per tab.

---

## 1. Lokasi & Mekanisme Penyimpanan

- **Desktop (Electron):** Disimpan sebagai JSON di `app.getPath('userData')/JejakGit-state.json` oleh `DiskStateStore` (`electron/store.ts`).
- **Atomic Write:** Penulisan dilakukan ke file sementara (`.tmp.<pid>`) lalu `rename` secara atomik dengan debounce `150ms` dan `flush()` sinkron saat aplikasi ditutup. Jika file JSON rusak, state otomatis pulih ke default tanpa crash.
- **Web Fallback (`src/services/platformAdapter.ts`):** Menyimpan state di `localStorage` (`jejakgit_web_state_v1`).

---

## 2. Skema State (`PersistedAppState`, `schemaVersion: 10`)

| Field | Tipe / Fungsi |
|---|---|
| `schemaVersion` | `10` |
| `openTabs`, `tabGroups`, `activeTabId` | Daftar tab terbuka, grup tab (`identityProfileId?`), dan tab aktif. |
| `closedRepoPaths`, `closedTabRecords` | Riwayat tab tertutup untuk `Ctrl+Shift+T` (maksimal 15 entri). |
| `recentRepos` | Daftar repositori terakhir dibuka (deduplikasi, maksimal 20). |
| `identityProfiles` | Daftar profil `GitIdentityProfile` (`name`, `gitUserName`, `gitUserEmail`, `sshKeyPath?`, `color`). |
| `externalTools` | Custom path override untuk editor/terminal eksternal. |
| `hostAccounts` | Akun GitHub/GitLab/Gitea/Bitbucket (`encryptedToken` dienkripsi via `safeStorage`). |
| `windowBounds`, `layout` | Ukuran/posisi window, lebar sidebar/inspector, `GitLogDrawer`, dan `IntegratedTerminalDrawer` (`terminalDrawerOpen`, `terminalDrawerHeight`). |
| `preferences` | `themePreset` (default `'slate-indigo'`), `layoutMode`, `inspectorPosition`, `rowDensity`, `diffFontSize`, `welcomeBackgroundPath/Dim/Blur`, `autoFetchInterval`, `autoFetchScope`, `notifyOnRemoteAhead`, `updateFeedUrl`. |
| `commitAi` | Konfigurasi `preferredEngine`, `apiModels`, `mcpServers`, `defaultCommitStyle`, `defaultSignoff`, `defaultGpgSign`. |
| `repoStates` | State UI per-repo (`lastSelectedCommitSha`, `historyFilterQuery`, `refFilterQuery`, `expandedSections`, draft commit, `graphScrollTop`, `commitPrefix`). |

---

## 3. Panduan Migrasi `schemaVersion`

Setiap perubahan struktur `PersistedAppState` di `electron/store.ts` wajib mengikuti langkah berikut:
1. Naikkan literal `schemaVersion` di `electron/types.ts`, `electron/store.ts` (`createDefaultState()`), dan `src/services/platformAdapter.ts`.
2. Tambahkan blok `if (version < N)` secara berurutan di `migrateState()` (`electron/store.ts`) untuk mengisi nilai default field baru **tanpa menghapus data pengguna yang sudah ada**.
3. Tambahkan normalisasi defensif di `normalizeState()`.
4. Perbarui assertion `schemaVersion` di `tests/` dan tambahkan test migrasi `v(N-1) -> vN`.
