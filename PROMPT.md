Bertindaklah sebagai Staff Product Designer dan Principal Frontend Engineer yang berpengalaman membangun developer tools presisi tinggi (setara Linear, Raycast, Scalar API Reference, dan Postman). Rancang dan bangun **UI interaktif dan responsif** untuk aplikasi showcase portofolio Backend Developer bernama **"TaskFlow API Studio"** — sebuah **Agile/Scrum Board & REST To-Do API Showcase**.

### 1. Bahasa UI & Tujuan Inti
- **Aturan Bahasa Ketat:** Seluruh teks di dalam aplikasi (navigasi, heading, tombol, label status, placeholder, modal, empty state, toast, pesan error, API docs, dan seed data) **WAJIB 100% menggunakan Bahasa Inggris profesional yang ringkas dan konsisten**. Jangan mencampur Bahasa Indonesia dan Bahasa Inggris di dalam UI.
- **Backend-First Showcase:** Aplikasi ini BUKAN klon Trello generik. Setiap interaksi (login, create/edit/move/delete task, manage sprint/label, filter, RBAC test, reset) HARUS menembak endpoint REST sungguhan lewat **Mock Service Worker (`msw` v3)** dan tampil real-time di **Live API Inspector Drawer** lengkap dengan headers, `X-RateLimit-*`, status code, latency, `requestId`, dan **Middleware Pipeline Trace**.

### 2. Tech Stack, MSW Gate, Persistence & Boundaries
- **Framework:** Next.js (App Router) + React + TypeScript (`strict: true`).
- **Styling:** Tailwind CSS dengan CSS variables untuk **Dark Mode (default)** dan **Light Mode** penuh.
- **Tipografi:** `Poppins` (UI, headings, buttons) dan `JetBrains Mono` (task codes `TSK-104`, endpoints, HTTP methods/status, headers, IDs, JSON payloads).
- **MSW v3 Client Gate & Auto-Session (`'use client'` `<MswProvider>`):**
  - Ketika `NEXT_PUBLIC_API_MODE === 'mock'`, jalankan `worker.start({ onUnhandledRequest: 'bypass' })` **sebelum** query awal `@tanstack/react-query` dieksekusi (tampilkan boot skeleton ringan agar tidak terjadi flash `404` / hydration mismatch).
  - **First-Load Auto-Session (`OWNER`):** Seed awal `localStorage` **otomatis menyertakan sesi aktif `OWNER` (`Hanif`)** saat kunjungan pertama agar Board langsung terbuka dalam hitungan detik (*zero login required*).
  - **Persistensi `localStorage`:** Simpan seluruh state mock DB (`users`, `sprints`, `labels`, `tasks`, `subtasks`, `activities`, `session`) ke key **`taskflow_sandbox_v1_3`** (bungkus `try/catch` dengan fallback in-memory bila quota penuh) agar perubahan bertahan saat `F5`/reload. `Reset Demo Sandbox` (`POST /api/v1/demo/reset`) menghapus key ini, memulihkan 14 seed data kanonis, dan mereset counter kode tugas ke `114` (tugas baru berikutnya kembali `TSK-115`).
- **SDK Contracts & Auth Adapter:** Pisahkan tipe & client di `src/lib/api/` seolah dihasilkan **`@hey-api/openapi-ts`**. Buat adapter tipis `src/lib/api/auth-adapter.ts` untuk menormalkan respons/error native **`better-auth`** (`/api/v1/auth/*` tidak memakai envelope `{ data, requestId }`).
- **Batas `MSW Sandbox` vs `Live API`:** Saat `NEXT_PUBLIC_API_MODE === 'live'`, bypass MSW ke `NEXT_PUBLIC_API_BASE_URL`, **nonaktifkan `Chaos Simulator`** (tampilkan badge `"MSW Sandbox Only"`), dan bangun panel *Pipeline Trace* di Inspector murni dari header HTTP nyata (`X-Request-ID`, `X-RateLimit-*`, status code, latency) — bukan 10-step trace internal buatan.
- **Data Fetching & Table:** `@tanstack/react-query` (Optimistic UI + rollback saat `409`/`422`/`500` + baca langsung `meta.warnings` dari response `PATCH /tasks/:id/status`), `@tanstack/react-table` (Backlog/List view headless dengan sorting, filtering, pagination).
- **URL Query Sync:** `nuqs` (parameter `sprintId` wajib menerima `'null'` atau UUID; `sort=dueDate:*` mengurutkan `NULLS LAST`).
- **Drag & Drop:** **`@atlaskit/pragmatic-drag-and-drop`** (DILARANG memakai `@dnd-kit`). Sertakan fallback keyboard & menu cepat mobile.
- **Interactive ERD:** **`@xyflow/react` v13** (zoom, pan, drag node, custom table cards).
- **Syntax Highlighting (`shiki` v4):** **Lazy-load / dynamic import** hanya untuk bahasa `json`, `bash`, dan `http` (tema `github-dark-default` & `github-light-default`).
- **Other Libraries & Config:** `cmdk` (`Ctrl/Cmd + K`), `zustand`, `zod`, `lucide-react`, `framer-motion`. Pusatkan `GITHUB_REPO_URL`, `PORTFOLIO_URL`, `NEXT_PUBLIC_DEMO_MODE`, dan `NEXT_PUBLIC_DEMO_PASSWORD` (catatan: hanya dipakai saat `DEMO_MODE=true` untuk sandbox terisolasi, bukan praktik produksi) di `src/config/site.ts`.

### 3. Design System & Palet Warna Lengkap (Dark + Light Mode)
Estetika: **Clean Tactical Dev Workspace** — presisi, minimalis, terinspirasi kontrol sistem/HUD teknis halus. **DILARANG** memakai gradien ungu/pink generik atau efek neon berlebihan.

| Token | Dark Mode (Default) | Light Mode |
| :--- | :--- | :--- |
| Canvas Background | `#0B0F17` | `#F8FAFC` |
| Card / Primary Surface | `#111827` | `#FFFFFF` |
| Elevated Panel / Drawer | `#162032` | `#F1F5F9` |
| Subtle Border (`1px`) | `#1F2937` (hover `#334155`) | `#E2E8F0` (hover `#CBD5E1`) |
| Primary Text | `#F8FAFC` | `#0F172A` |
| Secondary Text | `#94A3B8` | `#475569` |
| Muted Text | `#64748B` | `#64748B` |
| Primary Accent (Active / Online) | `#10B981` + Cyan `#06B6D4` | `#059669` + Cyan `#0891B2` |
| HTTP `GET` | `#38BDF8` | `#0284C7` |
| HTTP `POST` | `#34D399` | `#059669` |
| HTTP `PATCH` / `PUT` | `#FBBF24` | `#D97706` |
| HTTP `DELETE` | `#FB7185` | `#E11D48` |
| Status `2xx` / `4xx` / `5xx` | `#34D399` / `#FBBF24` / `#FB7185` | `#059669` / `#D97706` / `#E11D48` |

Pastikan kontras minimal WCAG AA di **kedua mode** (termasuk badge, tabel, input, dan blok `shiki`).

### 4. Routing, Telemetry Bar, Auth Guard & Layout 3-Zona
- **Route Root (`/`):** Langsung render **Board View** (berkat auto-session `OWNER` awal di MSW Sandbox) dengan **compact dismissible Sandbox Banner** di atas kanvas (`"Interactive Sandbox · Powered by MSW v3 · Zero login required"`) berisi tombol cepat `"Open API Docs"`, `"Try Chaos 500"`, dan `"Architecture Notes"`.
- **Alur `Sign Out` & Layar `401`:** Klik `Sign Out` memanggil `POST /api/v1/auth/sign-out`, menghapus sesi lokal, menjalankan `queryClient.clear()`, dan me-redirect ke `/auth` dengan toast (`POST /auth/sign-out · 200 OK`). Layar terkunci **`401 AUTH_UNAUTHORIZED`** (dengan tombol `Sign In` & `1-Click Demo Account`) **HANYA** tampil ketika pengguna membuka `/`, `/board`, atau `/backlog` **setelah** `Sign Out` atau saat toggle `Force 401 Session Expired` aktif.
- **Top Telemetry Bar (`48px`):** Mode indicator (`MSW v3 Sandbox` / `Live API`), live `Rate Limit: 94/100` (dari header `X-RateLimit-Remaining`), latency terakhir (`38ms`), active user/role pill (`OWNER` / `MEMBER` / `VIEWER`), Dark/Light toggle, `Cmd+K` button, dan toggle Inspector.
- **Left Collapsible Sidebar (`64px`–`220px`):** Nav (`Board`, `Backlog`, `Auth & RBAC`, `Docs & ERD`) + Portfolio Chrome bawah (`Source Code (GitHub)`, modal `Architecture & Trade-offs`, `Back to Portfolio`).
- **Main Content Canvas** + **Resizable/Dockable Live API Inspector Drawer** (Right ↔ Bottom).
- **Special Pages:** Custom **`not-found.tsx` (404)** dan **`error.tsx` (Error Boundary)** bergaya dev workspace.

### 5. Empat View Utama, Audit Log & Semua Modal/Dialog
1. **Board View (`/` & `/board`):**
   - Header Sprint Aktif: `Sprint 04 — Auth Hardening & Perf`, tanggal, sprint goal 1 baris, progress bar story points (`3 / 32 pts done`), `+ New Task`, `Manage Labels`, dan menu sprint (`Create Sprint`, `Edit Sprint`, `Complete Sprint`, `Switch Sprint View` ke `Sprint 03`).
   - 5 kolom: `BACKLOG` (3 tugas `sprintId: null`), `TODO` (3), `IN_PROGRESS` (4 — badge amber **`4/3` + tooltip `WIP_LIMIT_EXCEEDED`**), `IN_REVIEW` (2), `DONE` (1).
   - **Drag & Warning Real-Time:** Transisi valid memanggil `PATCH /api/v1/tasks/:id/status` dengan `{ status, sprintId, beforeTaskId, afterTaskId }` (Optimistic UI) dan langsung membaca `meta.warnings` dari respons untuk menyalakan/mematikan badge `WIP_LIMIT_EXCEEDED` tanpa refetch tambahan. Transisi terlarang (`BACKLOG` → `DONE`, `TODO` → `IN_REVIEW`, `DONE` → `BACKLOG`, dll.) memicu drop highlight merah & **`422 INVALID_STATUS_TRANSITION`** nyata + rollback animasi.
   - **Sprint `COMPLETED` (`Sprint 03`) Read-Only:** Tampilkan banner `"Read-Only · Completed Sprint"`, **matikan drag-and-drop** serta seluruh tombol mutasi pada tugas di dalamnya (`TSK-114`) untuk **semua role termasuk `OWNER`** (sesuai `409 SPRINT_ALREADY_COMPLETED`).
   - **Empty Sprint State:** Jika tidak ada sprint `ACTIVE`, tampilkan empty state dengan CTA `Create / Activate Sprint` (`OWNER`) atau info read-only (non-`OWNER`).
   - Kartu tugas ringkas: mono code (`TSK-104`), priority dot+label, judul maks 2 baris, maks 2 label pills, story points, subtask ratio (`2/4`), avatar assignee, due date, drag handle.

2. **Backlog / List View (`/backlog` — 2 Tab: `Tasks` & `Audit Log`):**
   - **Tab `Tasks`:** Live Query String Bar dari `nuqs` (`GET /api/v1/tasks?status=IN_PROGRESS&priority=HIGH&sprintId=null&search=casl&sort=dueDate:asc&page=1&limit=10`, tombol `Copy cURL` & `Inspect`) + **`@tanstack/react-table`** (sorting, filter chips multi-select `status`, `priority`, `label`, `sprintId` termasuk opsi `Backlog (null)`, `includeDeleted`, search debounced, pagination footer).
     - Saat `includeDeleted=true` (`OWNER`), baris terhapus tampil redup (`opacity-60`), judul *strikethrough*, rose pill `DELETED`, dan tombol **`Restore`** (jika sprint asalnya sudah `COMPLETED`, tampilkan toast peringatan `"Restored to BACKLOG because original sprint is COMPLETED"`).
   - **Tab `Audit Log`:** Tabel global terpaginasi memanggil **`GET /api/v1/activities`** (filter `taskCode`, `actorId`, `action`) agar reviewer bisa langsung memeriksa baris snapshot **`task_id: null` / `task_code_snapshot`** tepat setelah melakukan `Hard Delete`.

3. **Auth & RBAC Console (`/auth`):**
   - Form Sign In / Sign Up (`better-auth` email/password; **Sign Up tidak memiliki input `role`** — tampilkan catatan kecil `"Server enforces role input: false (defaults to VIEWER in Demo Mode, MEMBER otherwise)"`) + status sesi (`GET /api/v1/auth/get-session`).
   - **1-Click Demo Account Switcher** (memanggil standar **`POST /api/v1/auth/sign-in/email`**; dilarang membuat endpoint bypass/switch-role tanpa password): `OWNER` (`hanif@taskflow.dev`), `MEMBER` (`raka@taskflow.dev`), `VIEWER` (`recruiter@guest.dev`).
   - **Konsistensi Kontrol `OWNER`-only:** Tombol destruktif/admin di toolbar/tabel (`includeDeleted`, `Hard Delete`, `Manage Labels` create/edit/delete, menu `Create/Edit/Activate/Complete Sprint`, `Reset Demo Sandbox` di `cmdk`) tetap **visible namun `disabled`** dengan tooltip `"Requires OWNER role (returns 403 Forbidden)"` bagi non-`OWNER`.
   - **Interactive `"Test RBAC Guard (403)"` Card** (tepat di bawah matriks CASL v7): 4 tombol *live probe* (`Try Edit TSK-102`, `Try Delete TSK-103`, `Try Hard Delete TSK-105`, `Try Create Label`) yang selalu bisa diklik untuk menembak request nyata sesuai role aktif — langsung membuka Inspector menunjukkan `200`/`403 FORBIDDEN_RESOURCE`/`403 FORBIDDEN_HARD_DELETE`!
   - Matriks izin aktif **CASL v7** visual + token bearer/session *masked* + tombol `Sign Out`.

4. **API Docs & ERD Blueprint (`/docs`):**
   - **Tab API Reference (bergaya Scalar):** Seluruh endpoint `/auth/*` (dengan badge **`Native better-auth envelope`** & catatan `role: input false` di `sign-up`), `/users/*`, `/sprints/*`, `/labels/*`, `/tasks/*` (`DELETE` soft `200` vs `?permanent=true` `204`, `restore`, attach/detach labels), `/subtasks/*`, `/tasks/:id/activities`, **`/activities`** (global), `/health/*`, `/demo/reset` (`setval` reset ke `TSK-115`), katalog lengkap **23 `error.code`**, JSON highlighted `shiki`, dan tombol **`Try It`**.
   - **Tab Interactive ERD (`@xyflow/react` v13):** Node tabel kustom untuk 10 tabel (`users`, `sessions`, `accounts`, `verifications`, `sprints`, `tasks`, `subtasks`, `labels`, `task_labels`, `task_activity_logs`) lengkap dengan badge `PK`/`FK`/`UQ`/`NN`, **composite index badges** (`IDX: sprint_id, status, position`), badge enum **`task_priority (LOW→URGENT)`**, **`CHECK: chk_tasks_backlog_sprint`**, **`UNIQUE WHERE ACTIVE: uq_sprints_single_active`**, **`SEQ: task_code_seq`**, serta **`ON DELETE SET NULL` + kolom `*_snapshot`** pada `task_activity_logs`.

5. **Modal, Drawer & Dialog Wajib:**
   - **Create Task Modal** (`+ New Task`, FAB, key `N`): status awal dibatasi hanya `BACKLOG` (`sprintId: null` otomatis) atau `TODO` (wajib memilih sprint `ACTIVE`/`PLANNED`); tidak ada input `ownerId`; validasi Zod menampilkan JSON `400 VALIDATION_ERROR`.
   - **Sprint Dialogs:** `Create / Edit Sprint`, `Activate Sprint` (info `409 SPRINT_ACTIVE_CONFLICT`), dan **`Complete Sprint`** dengan radio `carryOverTarget`: **`BACKLOG`** (jelaskan: sistem otomatis memindah ke `sprintId: null` + `status: BACKLOG`) vs **`NEXT_SPRINT`** (pilih sprint `PLANNED`; jelaskan: status aktif direset ke `TODO`).
   - **Label Manager:** CRUD master labels (`/api/v1/labels`) dengan color swatch (`OWNER` edit, non-`OWNER` read-only).
   - **Task Detail Slide-Over:** Edit metadata (tanpa `status`/`sprintId`/`ownerId` di payload metadata), label attach/detach chips, Subtasks Checklist (maks 20), Immutable Activity Audit Trail (termasuk `SUBTASK_*`, `SPRINT_CARRY_OVER`, diff `before_json → after_json`, clickable `requestId` ke Inspector), `Soft Delete` (`200`), `Restore`, `Hard Delete` (`?permanent=true`, `204`, `OWNER` only).
   - **Destructive Confirmations:** `Hard Delete` (menjelaskan log tetap aman di tab `Audit Log` dengan `task_id = NULL` & `task_code_snapshot`) dan `Reset Demo Sandbox` (menjelaskan reset `task_code_seq → 114`).

### 6. Live API Inspector, Chaos Simulator & Command Palette
- **Live API & Middleware Inspector Drawer** (resizable, minimize, dock Right ↔ Bottom):
  - Empty state: `"No requests captured yet — interact with the board or click Try It in API Docs."`
  - Log kronologis (`Method`, `path`, `status`, `latency ms`, `requestId`).
  - Tab detail (`shiki`): **Pipeline Trace** (di mode MSW: 10 tahap eksak sinkron PRD `CORS → Helmet → RequestID → RateLimit → AuthGuard → CASL → ZodPipe → Service → Serializer → Response`, step gagal menyala merah/amber + `error.code`; di mode Live API: ringkasan header HTTP nyata), **Headers**, **Body**, **Response JSON**, dan **cURL**.
- **Chaos Simulator Strip** (aktif hanya di mode **`MSW v3 Sandbox`**; tampil badge `"MSW Sandbox Only"` di `Live API`): `Force 401 Session Expired`, `Force 500 Server Error` (uji Optimistic rollback), `Trigger 429 Rate Limit` (countdown `Retry-After`), slider `Network Latency (0ms – 1500ms)`.
- **Command Palette (`cmdk` — `Ctrl/Cmd + K`):** Cari tugas by code/title, pindah view, switch demo role, toggle Dark/Light, toggle/dock Inspector, trigger Chaos toggles, buka `New Task` / `Manage Labels` / `Architecture & Trade-offs`, dan `Reset Demo Sandbox` (`disabled` + tooltip bila non-`OWNER`).

### 7. Canonical Seed Data v1.3 (UUID v4 Deterministik — Tanpa Lorem Ipsum)
**DILARANG** memakai slug seperti `sp-04` atau `usr-owner` sebagai ID. Gunakan UUID v4 deterministik berikut:
- **Users:**
  - Hanif Miftahulhuda (`OWNER`, `hanif@taskflow.dev`): `11111111-1111-4111-8111-111111111001`
  - Raka Pratama (`MEMBER`, `raka@taskflow.dev`): `11111111-1111-4111-8111-111111111002`
  - Guest Recruiter (`VIEWER`, `recruiter@guest.dev`): `11111111-1111-4111-8111-111111111003`
- **Sprints:**
  - `Sprint 03 — Core Schema & CRUD` (`COMPLETED`, `wipLimit: 3`): `22222222-2222-4222-8222-222222222003`
  - `Sprint 04 — Auth Hardening & Perf` (`ACTIVE`, `wipLimit: 3`): `22222222-2222-4222-8222-222222222004`
- **Labels:** `Auth` (`#10B981`, `...3001`), `DB` (`#38BDF8`, `...3002`), `API` (`#06B6D4`, `...3003`), `Redis` (`#F43F5E`, `...3004`), `Testing` (`#FBBF24`, `...3005`), `DX` (`#94A3B8`, `...3006`) — prefix `33333333-3333-4333-8333-33333333`.
- **14 Tasks** (ID `44444444-4444-4444-8444-444444444101`..`4114`; urutan tuple seragam `(sprintId, status, priority, pts, owner/assignee, labels, subtasks)`):
  1. `TSK-101` (`Sprint 04`, `DONE`, `HIGH`, `3 pts`, Hanif/Hanif, `Auth`,`API`, `3/3`): "Integrate better-auth bearer plugin & bodyParser:false in NestJS"
  2. `TSK-102` (`Sprint 04`, `IN_PROGRESS`, `HIGH`, `3 pts`, Hanif/Hanif, `DB`, `2/3`): "Add composite index (sprint_id, status, position) on tasks"
  3. `TSK-103` (`Sprint 04`, `IN_PROGRESS`, `URGENT`, `5 pts`, Hanif/Raka, `Redis`,`API`, `1/3`): "Configure Redis SlidingWindowCounter on ThrottlerGuard"
  4. `TSK-104` (`Sprint 04`, `IN_PROGRESS`, `HIGH`, `5 pts`, Hanif/Hanif, `Auth`,`Testing`, `2/4`): "Enforce CASL v7 ownership rules to block cross-user IDOR (403)" — subtasks `55555555-5555-4555-8555-555555551041`..`1044`
  5. `TSK-105` (`Sprint 04`, `IN_PROGRESS`, `MEDIUM`, `2 pts`, Raka/Raka, `API`,`DB`, `1/2`): "Implement atomic status transition & append-only audit log"
  6. `TSK-106` (`Sprint 04`, `IN_REVIEW`, `HIGH`, `5 pts`, Hanif/Raka, `Testing`,`DX`, `3/3`): "Run Testcontainers Postgres + Redis suite in GitHub Actions"
  7. `TSK-107` (`Sprint 04`, `IN_REVIEW`, `MEDIUM`, `3 pts`, Raka/Raka, `API`,`DX`, `2/2`): "Wire nestjs-zod ZodSerializerInterceptor to strip credentials"
  8. `TSK-108` (`Sprint 04`, `TODO`, `MEDIUM`, `2 pts`, Hanif/Raka, `DB`, `0/2`): "Add ON DELETE SET NULL + task_code_snapshot on activity logs"
  9. `TSK-109` (`Sprint 04`, `TODO`, `HIGH`, `3 pts`, Hanif/Hanif, `API`, `0/3`): "Expose CRUD endpoints for labels & task-label attachments"
  10. `TSK-110` (`Sprint 04`, `TODO`, `LOW`, `1 pt`, Raka/unassigned, `DX`, `0/2`): "Add nestjs-pino redaction rules for auth, cookie, and password"
  11. `TSK-111` (`null`, `BACKLOG`, `MEDIUM`, `3 pts`, Hanif/unassigned, `API`,`DX`, `0/2`): "Generate type-safe Next.js SDK via @hey-api/openapi-ts"
  12. `TSK-112` (`null`, `BACKLOG`, `LOW`, `2 pts`, Hanif/unassigned, `API`, `0/2`): "Implement sprint complete carry-over endpoint & validation"
  13. `TSK-113` (`null`, `BACKLOG`, `LOW`, `3 pts`, Raka/unassigned, `Redis`,`Testing`, `0/2`): "Add /health/ready probe verification for Postgres & Redis outage"
  14. `TSK-114` (`Sprint 03`, `DONE`, `HIGH`, `3 pts`, Hanif/Hanif, `DB`,`API`, `3/3`): "Set up PostgreSQL task_code_seq sequence & idempotent seed"
- Lengkapi minimal 2–4 entri `task_activity_logs` per tugas aktif (`Sprint 04` & `Sprint 03`).

### 8. Responsif, Aksesibilitas & Larangan
- **Desktop (`>= 1280px`):** Sidebar ramping + 5 kolom penuh + Inspector kanan/bawah.
- **Tablet (`768px – 1279px`):** Sidebar overlay drawer; Kanban scroll horizontal (`snap-x`); Inspector bottom sheet.
- **Mobile (`< 768px`):** Nol horizontal overflow di `body`. Kanban menjadi **status tab pill** satu kolom per layar dengan menu cepat `"Move Status"` dan `"Move Up / Move Down"` (reorder) di kartu; FAB `+`; Task Detail & API Inspector tampil sebagai full-screen bottom sheet.
- **Aksesibilitas & Shortcuts:** WCAG AA (Dark & Light), visible focus ring, `aria-label` lengkap, shortcuts (`N` new task, `/` search, `I` toggle Inspector, `Esc` close dialog/drawer, `Ctrl/Cmd+K` command palette).
- **Empty/Loading/Error States:** Boot skeleton MSW, loading skeleton, empty filter state (+ `Reset Filters`), error envelope display (`400`/`401`/`403`/`409`/`422`/`429`/`500`), technical toast (`PATCH /tasks/TSK-105 · 200 OK · 41ms`).
- **Struktur Modul & Larangan:** Susun modular di `src/app/`, `src/components/`, `src/features/`, `src/lib/api/`, `src/mocks/`, `src/store/`, `src/config/site.ts` tanpa `// TODO` atau mock handler kosong. **DILARANG:** memakai `@dnd-kit`, menggambar ERD dengan ASCII art, membuat endpoint bypass auth tanpa password, menyediakan input `role` saat Sign Up, menggunakan slug non-UUID sebagai ID, mencampur bahasa UI Indonesia–Inggris, memalsukan log Inspector di luar MSW, atau menampilkan password plaintext.
