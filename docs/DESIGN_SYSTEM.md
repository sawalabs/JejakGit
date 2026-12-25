# Design System — JejakGit

JejakGit menerapkan estetika **Flat 2D Modern IDE**: tanpa efek 3D/timbul, tanpa drop shadow berlebihan, minimal teks, dan minimal badge.

---

## 1. Centralized Tokens (`src/styles/tokens.css`)

Seluruh warna, tipografi, spacing, radius, dan transisi dikendalikan dari `src/styles/tokens.css` (dan disinkronkan di `src/features/git-client/theme.css`).

### Preset Tema (`<html data-theme="...">`)

1. **`slate-indigo` (Default — Low Eye-Strain Cool Charcoal)**
   - `--bg-base`: `#14161A`
   - `--bg-surface`: `#191C22`
   - `--bg-elevated`: `#20242C`
   - `--border-subtle`: `#262B35` | `--border-default`: `#323846`
   - `--text-primary`: `#D8DEE9` | `--text-secondary`: `#9AA4B2` | `--text-muted`: `#6B7380`
   - `--accent-primary`: `#5B8DEF` (hover `#749FF3`)
   - `--accent-current`: `#4BA89C` (`--diff-add-bg: rgba(75, 168, 156, 0.12)`)
   - `--accent-incoming`: `#689BF2` (`rgba(104, 155, 242, 0.12)`)
   - `--accent-warning`: `#D49A4A` (`rgba(212, 154, 74, 0.10)`)
   - `--accent-danger`: `#D96B6B` (`--diff-del-bg: rgba(217, 107, 107, 0.12)`)

2. **`obsidian-emerald`**
   - Canvas gelap `#090C0C` / `#0D1110` / `#131817` dengan aksen emerald `#10B981`.

3. **`warm-graphite-amber`**
   - Canvas hangat `#0F0E0D` / `#141311` / `#1B1A17` dengan aksen amber `#F59E0B`.

### Cara Menambah Tema Baru
1. Tambahkan blok `:root[data-theme='nama-tema']` di `src/styles/tokens.css` dan `src/features/git-client/theme.css`.
2. Daftarkan key nama tema ke union `themePreset` di `electron/types.ts`, `electron/store.ts`, `CommitHistoryPanel.tsx`, `graphLayout.ts`, dan kartu pilihannya di `SettingsModal.tsx`.

---

## 2. Katalog Komponen Reusable (`src/components/ui/`)

Import melalui barrel `src/components/ui/index.ts`. Styling didefinisikan di `src/components/ui/ui.css`.

| Komponen | Props Utama | Skala Ukuran Baku |
|---|---|---|
| **`Button`** | `variant`: `'primary' \| 'secondary' \| 'ghost' \| 'danger' \| 'incoming'`<br>`size`: `'xs' \| 'sm' \| 'md'`, `iconOnly?`, `loading?` | `xs`: `24px` (`px: 8px`, `11px`)<br>`sm`: `28px` (`px: 10px`, `12px`)<br>`md`: `32px` (`px: 14px`, `13px`)<br>`iconOnly`: persegi `24×24` / `28×28` / `32×32`, radius `--radius-md` (`6px`), `white-space: nowrap; flex-shrink: 0`. |
| **`Card`** | `surface`: `'surface' \| 'elevated'`<br>`padding`: `'none' \| 'sm' \| 'md' \| 'lg'` | Kontainer surface datar dengan `1px solid var(--border-subtle)`, radius `--radius-lg` (`10px`). |
| **`Modal`** | `isOpen`, `title`, `size`: `'sm' \| 'md' \| 'lg'`, `maxWidth?`, `footer?`, `onClose?` | `sm`: `420px`, `md`: `560px`, `lg`: `820px`. Padding seragam `--space-5` (`20px`), footer gap `--space-2` (`8px`), `z-index: 120`. |
| **`Badge`** | `variant`: `'neutral' \| 'emerald' \| 'incoming' \| 'warning' \| 'danger'` | Tinggi `20px` (`--badge-h`), `px: 6px`, `11px`, radius `--radius-sm` (`4px`), `white-space: nowrap; flex-shrink: 0`. |
| **`Input` & `Select`** | `size`: `'sm' \| 'md'`, `leftIcon?`, `rightSlot?` | `sm`: `28px`, `md`: `32px` (sejajar persis dengan `Button`), `px: 10px`, `1px solid var(--border-default)`, radius `--radius-md` (`6px`). |
| **`SegmentedControl`** | `options: { value, label }[]`, `value`, `onChange`, `size`: `'sm' \| 'md'` | `sm`: `28px`, `md`: `32px`, container `padding: 2px`, radius `--radius-md` (`6px`). |

---

## 3. Micro-Interaction, Transisi & Aksesibilitas
- **Transisi Spesifik & Cepat (`100–150ms`):** Dilarang menggunakan `transition-all`. Tombol, tab, `SegmentedControl`, dan sidebar item menggunakan transisi spesifik (`background-color 120ms ease, border-color 120ms ease, color 120ms ease`).
- **Modal & Popover (`120ms ease-out`):** Backdrop menggunakan fade `opacity` (`jg-backdrop-in`), sedangkan panel modal/popover menggunakan fade + subtle scale `0.98 → 1` (`jg-modal-in`) tanpa drop shadow berlebihan.
- **Anti-Blink (`transition: none`):** Baris kode, `DiffViewer`, `ConflictResolverModal`, dan `CommitHistoryPanel` wajib `transition: none`. Spinner loading diff ditunda `~150ms` agar fetch cepat tidak berkedip.
- **Focus Ring Keyboard:** `:focus-visible` menampilkan outline tipis `1.5px solid var(--accent-primary)` pada `Button`, `SegmentedControl`, dan item navigasi sidebar.
