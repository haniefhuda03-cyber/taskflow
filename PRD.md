\# Product Requirements Document (PRD) — TaskFlow API Studio



| Metadata | Detail |

| :--- | :--- |

| \*\*Nama Produk\*\* | \*\*TaskFlow API Studio\*\* (RESTful To-Do \& Agile/Scrum Board API) |

| \*\*Versi Dokumen\*\* | `1.3.0` (Portfolio Blueprint — Frozen \& Implementation Ready) |

| \*\*Tanggal\*\* | 18 Desember 2026 |

| \*\*Pemilik Proyek\*\* | Hanif Miftahulhuda (Backend / Full-Stack Developer) |

| \*\*Target Evaluasi\*\* | \*Technical Recruiter\*, \*Engineering Manager\*, \& \*Senior Backend Engineer\* |

| \*\*Status\*\* | Frozen — Siap Implementasi |



\### Ringkasan Penyempurnaan `v1.0 → v1.3`

\* \*\*v1.1:\*\* Penambahan endpoint `labels`, `ON DELETE SET NULL` + snapshot audit log, katalog `error.code`, \*state machine\* status, sequence `task\_code\_seq`, dan 14 seed data kanonis.

\* \*\*v1.2:\*\* UUID v4 deterministik penuh, endpoint audit global `GET /api/v1/activities`, pengecualian kontrak native `better-auth`, pemisahan `MSW Sandbox` vs `Live API`, invarian `BACKLOG` ↔ `sprint\_id`, \*fail-open\* Redis, `prisma migrate deploy`, dan env `SEED\_DEMO\_PASSWORD`.

\* \*\*v1.3 (Final Freeze):\*\*

&#x20; 1. \*\*First-load MSW auto-session `OWNER`\*\* agar Board langsung terbuka (TTFI kurang dari 15 detik); layar `401` hanya muncul setelah `Sign Out` atau \*Chaos Toggle\* `Force 401`.

&#x20; 2. \*\*Pola uji `403` konsisten:\*\* tombol admin/destruktif tetap `disabled` + tooltip di toolbar bagi non-`OWNER`, \*\*ditambah\*\* panel \*"Test RBAC Guard (403)"\* di `/auth` Console untuk menembak request `403` nyata ke Inspector.

&#x20; 3. \*\*Anti \*privilege escalation\* di `sign-up`:\*\* field `role` pada `better-auth` dikunci \*\*`input: false`\*\* dengan default server-side (`VIEWER` saat `DEMO\_MODE=true`, `MEMBER` saat `DEMO\_MODE=false`).

&#x20; 4. \*\*Aturan \*carry-over\* `complete sprint` \& \*restore\* selaras `chk\_tasks\_backlog\_sprint`:\*\* `BACKLOG` otomatis menyetel `sprint\_id = NULL` + `status = 'BACKLOG'` (bypass \*state machine\* user oleh sistem); `NEXT\_SPRINT` mereset status aktif ke `TODO`; `restore` tugas dari sprint `COMPLETED` jatuh ke `BACKLOG` dengan peringatan; `PATCH /sprints/:id`, `activate`, dan `complete` menolak sprint `COMPLETED` (`409`).

&#x20; 5. \*\*Keselarasan migrasi Prisma enum:\*\* `@@map("task\_priority")` (beserta `@@map` snake\_case seluruh enum lainnya) untuk menghindari tipe ganda PascalCase di PostgreSQL.

&#x20; 6. \*\*Reset sequence \& validasi query:\*\* `POST /api/v1/demo/reset` wajib menjalankan `setval('task\_code\_seq', 114, true)`; filter `sprintId` memakai Zod union `'null' | uuid`; `sort=dueDate:\*` memakai `NULLS LAST`; `PATCH /tasks/:id/status` mengembalikan `meta.warnings`.

&#x20; 7. \*\*Catatan env Demo Switcher `Live API`:\*\* pendokumentasian eksplisit `NEXT\_PUBLIC\_DEMO\_PASSWORD` khusus sandbox terisolasi (`DEMO\_MODE=true`).



\---



\## 1. Ringkasan Eksekutif \& Tujuan Produk



\### 1.1 Masalah yang Diselesaikan

Mayoritas proyek portofolio "API Daftar Tugas" gagal menonjol karena hanya menampilkan operasi CRUD datar tanpa bukti desain sistem nyata—baik di sisi keamanan, integritas data, maupun observabilitas. \*Recruiter\* juga jarang punya waktu melakukan `git clone` dan menjalankan `docker compose` hanya untuk menguji beberapa endpoint.



\### 1.2 Visi Produk

Membangun backend manajemen tugas \& papan Scrum/Agile yang \*\*ringkas namun berstandar produksi\*\*, dipadukan dengan antarmuka web \*showcase\* interaktif yang langsung memperlihatkan alur kerja REST API, validasi skema JSON, \*middleware\* otentikasi/otorisasi, dan perilaku \*edge case\* (`401`, `403`, `409`, `422`, `429`, `500` \*rollback\*) langsung di browser.



\### 1.3 Indikator Keberhasilan (Portfolio KPI)

\* \*\*Time-to-First-Interaction (TTFI):\*\* Pengunjung memahami \& mencoba minimal 1 endpoint/perpindahan tugas dalam waktu kurang dari \*\*15 detik\*\* lewat mode \*sandbox\* instan (`msw` v3 dengan sesi awal otomatis) tanpa wajib registrasi manual.

\* \*\*Kontrak API 100% Sinkron:\*\* Seluruh endpoint bisnis terdokumentasi di OpenAPI 3.1 (`Scalar`), digabung dengan skema auth `better-auth`, dan menghasilkan klien TypeScript \*type-safe\* via `@hey-api/openapi-ts` tanpa \*type drift\*.

\* \*\*Integritas Pengujian Nyata:\*\* Seluruh jalur kritis (`401`, `403` IDOR, `409` sprint selesai, `422` transisi status, `429`, transaksi status + audit log, soft-delete, hard-delete snapshot) lulus uji integrasi menggunakan \*\*`testcontainers-node`\*\* di atas PostgreSQL \& Redis sungguhan (bukan \*mock\* Prisma).

\* \*\*Performa Lokal/Staging:\*\* Latensi `p95` di bawah \*\*150 ms\*\* untuk query filter/pagination pada dataset uji 10.000 tugas terindeks.



\---



\## 2. Ruang Lingkup Proyek (\*Scope Discipline\*) \& Asumsi Topologi



\* \*\*Asumsi Topologi v1.0 — Single-Workspace:\*\* Seluruh pengguna berada dalam satu ruang kerja logis. Tidak ada tabel `workspaces` atau kolom `workspace\_id` pada v1.0 untuk mencegah \*over-engineering\* multi-tenant.



| Fase | Cakupan Fitur | Prioritas |

| :--- | :--- | :--- |

| \*\*Fase 1 (MVP Core)\*\* | Setup NestJS + PostgreSQL (Prisma) + Redis, autentikasi `better-auth` (`bearer` \& session, `role` `input: false`), otorisasi `@casl/ability` v7, CRUD Sprint, Label \& Task, \*state machine\* transisi status + \*audit trail\* global \& per-task, filter/sort/pagination, `nestjs-zod` + Scalar OpenAPI 3.1, `nestjs/throttler` (Redis), `nestjs-pino`, dan `testcontainers` integration tests. | Wajib |

| \*\*Fase 2 (Showcase \& Polish)\*\* | Frontend Next.js \*decoupled\* (`msw` v3 client gate + `localStorage` persistence + auto-session `OWNER` awal + toggle \*Live API\*), \*Live API Inspector Drawer\*, \*Chaos Simulator\* (`401`/`429`/`500` + latensi khusus MSW), `nuqs` Query Bar, `pragmatic-drag-and-drop` Kanban, `@xyflow/react` ERD interaktif, `shiki` JSON/cURL highlighter, `cmdk` Command Palette, modal Create Task/Sprint/Label, Dark+Light Mode, CI GitHub Actions. | Wajib untuk portofolio |

| \*\*Fase 3 (Opsional)\*\* | Background worker `@nestjs/bullmq` (ekspor CSV/JSON Sprint asinkron \& pengingat tenggat), tracing `@opentelemetry/instrumentation-nestjs-core` (hanya jika \*collector\* seperti Jaeger/Grafana Tempo dijalankan), dan notifikasi \*real-time\* SSE/WebSocket. | \*Out of scope\* v1.0 |



\*\*Secara eksplisit TIDAK masuk cakupan v1.0:\*\* Multi-tenancy/workspaces, SSO perusahaan (SAML/OIDC), sistem \*billing\*/langganan, manajemen lampiran file biner (S3), komentar \*threaded\* bertingkat, dan endpoint \*impersonation\*/\*switch-role\* tanpa kredensial.



\---



\## 3. Persona \& Matriks Hak Akses (RBAC + Ownership)



Pengaturan izin diimplementasikan menggunakan \*\*`@casl/ability` v7\*\* (`Ability`, `createMongoAbility`, `rulesToCondition` — bukan API v6 `PureAbility`/`rulesToQuery` yang sudah diganti).



| Resource \& Aksi | `OWNER` | `MEMBER` | `VIEWER` | Catatan Guard / Status Gagal |

| :--- | :--- | :--- | :--- | :--- |

| \*\*Sprint\*\* — Baca | Ya | Ya | Ya | Tanpa sesi valid → `401 AUTH\_UNAUTHORIZED` |

| \*\*Sprint\*\* — Buat / Edit / Aktifkan / Selesaikan | Ya | Tidak | Tidak | Selain `OWNER` → `403 FORBIDDEN\_RESOURCE`; sprint `COMPLETED` → `409 SPRINT\_ALREADY\_COMPLETED` |

| \*\*Label\*\* — Baca daftar label | Ya | Ya | Ya | Tanpa sesi valid → `401 AUTH\_UNAUTHORIZED` |

| \*\*Label\*\* — Buat / Edit / Hapus master label | Ya | Tidak | Tidak | Selain `OWNER` → `403 FORBIDDEN\_RESOURCE` |

| \*\*Label\*\* — Pasang / Lepas label pada Task | Semua | Jika punya izin ubah pada Task | Tidak | Mengikuti izin \*parent Task\* |

| \*\*Task\*\* — Baca daftar \& detail | Semua | Semua | Semua (mode baca) | `includeDeleted=true` khusus `OWNER` |

| \*\*Task\*\* — Buat baru | Ya | Ya | Tidak | `VIEWER` → `403 FORBIDDEN\_RESOURCE` |

| \*\*Task\*\* — Ubah metadata, status \& reorder | Semua | Hanya milik sendiri (`owner\_id`) atau \*assigned\* (`assignee\_id`) | Tidak | \*Cross-user edit\* oleh `MEMBER` → `403 FORBIDDEN\_RESOURCE` |

| \*\*Task\*\* — Hapus lunak (\*soft delete\*) | Semua | Hanya tugas yang ia buat (`owner\_id`) | Tidak | Bukan pembuat → `403 FORBIDDEN\_RESOURCE` |

| \*\*Task\*\* — Restore / Hapus permanen (`?permanent=true`) | Ya | Tidak | Tidak | Selain `OWNER` → `403 FORBIDDEN\_HARD\_DELETE` / `FORBIDDEN\_RESOURCE` |

| \*\*Subtask\*\* — Tambah / Centang / Hapus | Semua | Jika punya izin ubah pada Task induk | Tidak | Mengikuti kebijakan \*parent Task\* |

| \*\*Activity Log (Per-Task \& Global)\*\* — Baca riwayat | Ya | Ya | Ya | \*Append-only\*; endpoint global `GET /api/v1/activities` mendukung filter `taskCode` pasca \*hard delete\* |

| \*\*Users\*\* — List ringkas (assignee dropdown) | Ya | Ya (`id`, `name`, `image`, `role`) | Terbatas (diri sendiri) | Field kredensial wajib terblokir serializer |

| \*\*Demo Reset\*\* — Reset data sandbox | Ya (`DEMO\_MODE=true`) | Tidak | Tidak | Jika `DEMO\_MODE=false` → `404 DEMO\_MODE\_DISABLED` |



\### Aturan Keamanan Kredensial \& Akun Demo

\* \*\*Anti \*Privilege Escalation\* (`sign-up`):\*\* Registrasi via `POST /api/v1/auth/sign-up/email` mengunci kolom `role` pada konfigurasi `additionalFields` `better-auth` dengan \*\*`input: false`\*\*. Setiap payload yang menyisipkan `"role": "OWNER"` diabaikan/ditolak. Role default ditetapkan mutlak oleh server: \*\*`VIEWER`\*\* saat `DEMO\_MODE=true` (sandbox publik) dan \*\*`MEMBER`\*\* saat `DEMO\_MODE=false`.

\* \*\*Aturan Sprint Selesai (`COMPLETED`):\*\* Seluruh mutasi terhadap sprint `COMPLETED` itu sendiri (edit, aktivasi ulang, penyelesaian ulang) \*\*dan\*\* seluruh tugas/label/subtask di dalamnya ditolak untuk \*\*semua role termasuk `OWNER`\*\* dengan \*\*`409 SPRINT\_ALREADY\_COMPLETED`\*\*.

\* \*\*Mekanisme Aman "Demo Account Switcher":\*\* \*\*Tidak ada endpoint `/auth/switch-role` atau bypass password.\*\* Tombol 1-klik di UI demo hanya tersedia ketika `NEXT\_PUBLIC\_DEMO\_MODE=true` dan memanggil endpoint standar \*\*`POST /api/v1/auth/sign-in/email`\*\*.

&#x20; \* \*Mode `MSW Sandbox`:\* diverifikasi oleh handler mock lokal (tanpa rahasia nyata).

&#x20; \* \*Mode `Live API` (Staging/Portfolio Demo):\* password akun sandbox terisolasi disuntik melalui env klien terpisah \*\*`NEXT\_PUBLIC\_DEMO\_PASSWORD`\*\* khusus saat `DEMO\_MODE=true` dan `NEXT\_PUBLIC\_DEMO\_MODE=true` (pengecualian yang didokumentasikan eksplisit untuk kemudahan evaluasi \*recruiter\* — dilarang memakai password asli, dan di lingkungan produksi kedua flag wajib `false` serta akun demo tidak di-seed).



\---



\## 4. Keputusan Arsitektur Inti (ADR Ringkas)



| Topik | Keputusan | Alasan \& \*Trade-off\* yang Diterima |

| :--- | :--- | :--- |

| \*\*Auth Middleware\*\* | `better-auth` (v1.7.x+ \*patched\*) + `@thallesp/nestjs-better-auth` dengan plugin `bearer` | Menjawab kebutuhan \*middleware\* otentikasi sekaligus meniadakan risiko menulis kriptografi sesi/hash sendiri. \*\*Kewajiban teknis:\*\* (1) `bodyParser: false` pada bootstrap NestJS untuk rute \*handler\* Better Auth; (2) kunci versi \*patch\* terbaru karena riwayat \*security advisory\* 2026; (3) verifikasi kompatibilitas adapter Prisma terhadap versi Prisma terpasang (terutama Prisma v7). |

| \*\*Konvensi ID \& Prisma Mapping\*\* | UUID v4 + `snake\_case` plural (`@@map`/`@map`) | Konfigurasikan opsi \*ID generation\* `better-auth` ke UUID (verifikasi nama opsi persis pada dokumentasi versi terinstal). Petakan seluruh tabel (`users`, `sessions`, `accounts`, `verifications`, dst.) dan \*\*seluruh PostgreSQL enum\*\* (termasuk `@@map("task\_priority")`) ke `snake\_case` agar tidak memicu tipe ganda PascalCase di migrasi Prisma. |

| \*\*Pengecualian Kontrak `better-auth`\*\* | Handler `/api/v1/auth/\*` memakai kontrak native `better-auth` | Karena dipasang langsung dengan `bodyParser: false`, rute `/api/v1/auth/\*` \*\*tidak melewati\*\* `ZodSerializerInterceptor`, \*Global Exception Filter\*, maupun `APP\_GUARD` (`ThrottlerGuard`) NestJS. Konsekuensinya: (1) envelope respons/error auth mengikuti format native `better-auth` dan dinormalisasi oleh adapter klien; (2) \*rate limit\* 10 req/menit dikonfigurasi via opsi `rateLimit` bawaan `better-auth` atau \*middleware\* HTTP sebelum handler; (3) spesifikasi endpoint auth digabung lewat plugin OpenAPI `better-auth` atau \*patch\* manual sebelum `@hey-api/openapi-ts` dijalankan. |

| \*\*CORS, Cookie \& TTL Sesi\*\* | Explicit Origin Whitelist + `credentials: true` | `CORS\_ORIGINS` membaca daftar origin eksplisit dari env (dilarang wildcard `\*` bersama `credentials: true`). Cookie sesi memakai `HttpOnly`, `SameSite=Lax`, dan `Secure` di produksi; masa berlaku sesi dikonfigurasi via env (mis. 7 hari dengan \*sliding window\*). Bearer token tetap didukung untuk klien API/Scalar. |

| \*\*Validasi, DTO \& Docs\*\* | `nestjs-zod` v5.x + \*\*Zod v4\*\* + `@scalar/nestjs-api-reference` | Satu skema menjadi sumber kebenaran tunggal untuk \*request validation\* (`ZodValidationPipe`), \*response sanitization\* (`ZodSerializerInterceptor`), dan OpenAPI 3.1 (`cleanupOpenApiDoc()`). |

| \*\*Rate Limiting \& Redis Outage\*\* | `@nestjs/throttler` + `@nestjs-redis/throttler-storage` (\*fail-open\* bisnis) | Memakai \*atomic Lua script\* di Redis (`SlidingWindowCounter`) sehingga kuota konsisten saat \*horizontal scaling\* dan mengirim header `X-RateLimit-\*` asli. Jika Redis putus sementara, \*limiter\* pada endpoint bisnis bersifat \*\*\*fail-open\*\*\* (request tetap lewat disertai log `warn`), sementara `/health/ready` langsung mengembalikan `503 SERVICE\_UNAVAILABLE`. |

| \*\*Penghapusan Data \& Audit\*\* | \*Soft delete\* default; `ON DELETE SET NULL` + snapshot | `DELETE /tasks/:id` default melakukan \*soft delete\* (`deleted\_at = NOW()`). \*Hard delete\* (`?permanent=true`, khusus `OWNER`) menetapkan `task\_activity\_logs.task\_id = NULL` sambil mempertahankan `task\_code\_snapshot` \& `task\_title\_snapshot`. Audit log tetap terbaca via `GET /api/v1/activities`. |

| \*\*Mode Demo Frontend\*\* | `msw` v3 + `'use client'` gate + `localStorage` + auto-session `OWNER` | Permintaan HTTP tampil nyata di \*Network Tab\* dan \*Live API Inspector\*, tersimpan lintas `F5` (`taskflow\_sandbox\_v1\_3`). Saat `NEXT\_PUBLIC\_API\_MODE=live`, MSW dimatikan dan fetch langsung menuju NestJS. |

| \*\*Batas `MSW Sandbox` vs `Live API`\*\* | \*Chaos Simulator\* \& 10-step trace khusus mode `MSW` | Backend NestJS produksi \*\*dilarang\*\* menyediakan endpoint \*Force 500\* atau mengirim array 10 tahap middleware internal di payload JSON (risiko \*overhead\* dan kebocoran struktur). Di mode `Live API`, klien menonaktifkan chaos dan membangun trace ringkas murni dari header HTTP nyata (`X-Request-ID`, `X-RateLimit-\*`, status code, latensi). |

| \*\*Drag \& Drop\*\* | `@atlaskit/pragmatic-drag-and-drop` | Ringan (\~4.7 kB \*core\*), \*headless\*, aktif dirawat sepanjang 2026, serta teruji di Trello/Jira—menghindari isu \*refactor\* dan \*bug\* sentuh mobile yang sempat muncul di `@dnd-kit`. |



\### Alur 10 Tahap \*Middleware \& Guard Pipeline\* (Sumber Tunggal PRD ↔ UI Inspector)

1\. `CORS` (Origin Whitelist + `credentials`)

2\. `Helmet` (Security Headers)

3\. `RequestID` (`nestjs-pino` `AsyncLocalStorage` → `X-Request-ID`)

4\. `RateLimit` (`Redis ThrottlerGuard` — `SlidingWindowCounter`)

5\. `AuthGuard` (`better-auth` Session / Bearer)

6\. `CASL` (`PoliciesGuard` — RBAC + Ownership)

7\. `ZodPipe` (`ZodValidationPipe` — strict DTO)

8\. `Service` (`Controller` \& `Prisma $transaction`)

9\. `Serializer` (`ZodSerializerInterceptor` — output sanitization)

10\. `Response` (JSON Envelope / Global Exception Filter)



\---



\## 5. Kebutuhan Fungsional, State Machine \& Kriteria Penerimaan



\### FR-01: Otentikasi \& Manajemen Sesi

\* \*\*Kemampuan:\*\* Registrasi akun baru (`role` terkunci `input: false`), login email/password, logout (\*session/token revocation\*), pemeriksaan sesi aktif (`GET /api/v1/auth/get-session`), profil \& izin CASL (`GET /api/v1/users/me`), serta \*demo switch\* aman via login standar.

\* \*\*Kriteria Penerimaan:\*\*

&#x20; \* Password tidak pernah tersimpan \*plaintext\* maupun dikirim balik dalam \*response\* JSON mana pun.

&#x20; \* Token/sesi tidak valid mengembalikan `401 AUTH\_UNAUTHORIZED`; token/sesi kedaluwarsa mengembalikan `401 AUTH\_SESSION\_EXPIRED`.

&#x20; \* Batas ketat \*\*10 request / menit / IP\*\* pada `/api/v1/auth/sign-in/email` dan `/api/v1/auth/sign-up/email` ditegakkan melalui opsi `rateLimit` bawaan `better-auth` atau \*middleware\* HTTP sebelum handler. Endpoint baca umum memakai \*\*100 request / menit / IP atau user\*\*.

&#x20; \* Pada mode `MSW Sandbox`, kunjungan pertama langsung memuat sesi aktif \*\*`OWNER` (`Hanif`)\*\*; layar terkunci `401` baru muncul setelah pengguna melakukan `Sign Out` atau menyalakan `Force 401 Session Expired`.



\### FR-02: Manajemen Sprint \& Papan Scrum/Agile

\* \*\*Kemampuan:\*\* CRUD Sprint, aktivasi 1 sprint aktif dalam satu waktu, penutupan sprint (\*carry-over\*), dan 5 kolom status: `BACKLOG`, `TODO`, `IN\_PROGRESS`, `IN\_REVIEW`, `DONE`.

\* \*\*Kriteria Penerimaan:\*\*

&#x20; \* Hanya boleh ada maksimal 1 sprint berstatus `ACTIVE` (\*partial unique index\* `uq\_sprints\_single\_active` + transaksi → konflik memicu `409 SPRINT\_ACTIVE\_CONFLICT`).

&#x20; \* Sprint berstatus `COMPLETED` bersifat \*\*\*read-only\* total\*\*: `PATCH /sprints/:id`, `POST /sprints/:id/activate`, `POST /sprints/:id/complete`, serta mutasi seluruh tugas/subtask/label di dalamnya ditolak dengan `409 SPRINT\_ALREADY\_COMPLETED`.

&#x20; \* Payload \*\*`POST /api/v1/sprints/:id/complete`\*\*:

&#x20;   \* `{ "carryOverTarget": "BACKLOG" }` — aksi sistem (\*melewati state machine user\*) yang secara atomik menyetel \*\*`sprint\_id = NULL` dan `status = 'BACKLOG'`\*\* untuk seluruh tugas belum `DONE` (memenuhi `chk\_tasks\_backlog\_sprint`), sekaligus mencatat entri `SPRINT\_CARRY\_OVER` di `task\_activity\_logs`.

&#x20;   \* `{ "carryOverTarget": "NEXT\_SPRINT", "targetSprintId": "<uuid>" }` — secara atomik memindahkan tugas belum `DONE` ke sprint `PLANNED` tujuan dan \*\*mereset status `IN\_PROGRESS`/`IN\_REVIEW` menjadi `TODO`\*\* (agar papan sprint baru dimulai bersih tanpa memicu lonjakan WIP). Jika `targetSprintId` kosong atau bukan `PLANNED` → `422 SPRINT\_CARRY\_OVER\_INVALID`.

&#x20; \* Kolom `IN\_PROGRESS` memiliki `wipLimitInProgress` (default `3`). Melewati batas \*\*tidak memblokir\*\* server, tetapi menyertakan `meta.warnings: \["WIP\_LIMIT\_EXCEEDED"]` (dihitung dari `COUNT(\*)` DB pada sprint `ACTIVE` dengan `deleted\_at IS NULL`).

&#x20; \* \*\*Strategi Reorder / Posisi:\*\* `PATCH /api/v1/tasks/:id/status` menerima posisi relatif `{ "beforeTaskId"?: uuid, "afterTaskId"?: uuid }` (diutamakan) atau `position?: number`. Backend menghitung midpoint integer di dalam `prisma.$transaction` (step awal `1000`); jika celah antar kartu kurang dari `2`, backend melakukan \*re-indexing\* seluruh kolom (`1000, 2000, 3000, ...`) dalam transaksi yang sama.



\### FR-03: CRUD Tugas, State Machine Status, Filter \& Labels

\* \*\*Kemampuan:\*\* Pembuatan tugas berkode unik atomik (`TSK-101`, dst.), baca detail + \*subtask\* + \*labels\* + ringkasan \*audit log\*, pembaruan metadata, transisi status + reorder, \*soft delete\* \& \*restore\*, \*hard delete\* khusus `OWNER`, filter/search/sort/pagination, serta manajemen penuh \*labels\*.

\* \*\*Invarian `BACKLOG` ↔ `sprint\_id` \& Anti-Bypass:\*\*

&#x20; \* Status `BACKLOG` \*\*wajib\*\* `sprint\_id IS NULL`; status `TODO`, `IN\_PROGRESS`, `IN\_REVIEW`, dan `DONE` \*\*wajib\*\* `sprint\_id IS NOT NULL` (dijaga oleh transaksi + `CHECK` constraint DB `chk\_tasks\_backlog\_sprint`).

&#x20; \* `POST /api/v1/tasks` \*\*hanya\*\* menerima status awal `BACKLOG` (jika `sprintId` kosong/`null`) atau `TODO` (jika `sprintId` menunjuk sprint `ACTIVE`/`PLANNED`). Mengirim `IN\_PROGRESS`, `IN\_REVIEW`, atau `DONE` saat pembuatan ditolak dengan `422 INVALID\_STATUS\_TRANSITION`; menunjuk sprint `COMPLETED` ditolak dengan `409 SPRINT\_ALREADY\_COMPLETED`.

&#x20; \* `ownerId` \*\*ditolak\*\* pada `CreateTaskDto` \& `UpdateTaskDto` (diambil dari sesi aktif).

&#x20; \* `status`, `position`, dan `sprintId` \*\*ditolak\*\* pada `PATCH /api/v1/tasks/:id` via Zod `.strict()` (`400 VALIDATION\_ERROR`) — wajib melalui `PATCH /api/v1/tasks/:id/status` agar \*state machine\* tidak bisa di-\*bypass\*.

&#x20; \* `PATCH /api/v1/tasks/:id/status` menolak `sprintId` \*\*tujuan\*\* berstatus `COMPLETED` (`409 SPRINT\_ALREADY\_COMPLETED`) dan \*\*selalu mengembalikan `meta.warnings`\*\* (mis. `\["WIP\_LIMIT\_EXCEEDED"]`) agar UI langsung bereaksi tanpa refetch tambahan.

&#x20; \* \*\*Aturan `POST /api/v1/tasks/:id/restore`:\*\* Jika tugas yang dipulihkan dulunya berada pada sprint yang kini sudah `COMPLETED`, sistem memulihkannya ke \*\*`BACKLOG` (`sprint\_id = NULL`, `status = 'BACKLOG'`, `deleted\_at = NULL`)\*\* serta menyertakan `meta.warnings: \["RESTORED\_TO\_BACKLOG\_FROM\_COMPLETED\_SPRINT"]`.

\* \*\*State Machine Transisi Status User (`PATCH /api/v1/tasks/:id/status`):\*\*



| Dari Status (`from`) | Boleh Pindah ke (`to`) | Ditolak (`422 INVALID\_STATUS\_TRANSITION`) |

| :--- | :--- | :--- |

| `BACKLOG` | `BACKLOG` (reorder), `TODO` | `IN\_PROGRESS`, `IN\_REVIEW`, `DONE` |

| `TODO` | `BACKLOG`, `TODO` (reorder), `IN\_PROGRESS` | `IN\_REVIEW`, `DONE` |

| `IN\_PROGRESS` | `TODO`, `IN\_PROGRESS` (reorder), `IN\_REVIEW`, `DONE` \*(hotfix kecil)\* | `BACKLOG` |

| `IN\_REVIEW` | `TODO`, `IN\_PROGRESS`, `IN\_REVIEW` (reorder), `DONE` | `BACKLOG` |

| `DONE` | `TODO` (re-open), `IN\_PROGRESS` (re-open), `DONE` (reorder) | `BACKLOG`, `IN\_REVIEW` |



&#x20; \*Catatan:\* Transisi ke status yang sama diizinkan untuk \*reorder\* (merekam `TASK\_REORDERED`). Tugas berstatus `deleted\_at IS NOT NULL` menolak seluruh mutasi status dengan `409 TASK\_ALREADY\_DELETED`.

\* \*\*Filter \& Query `GET /api/v1/tasks`:\*\*

&#x20; \* `status` (\*comma-separated\*), `priority` (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), `sprintId` (skema Zod union: \*\*`z.union(\[z.literal('null'), z.string().uuid()])`\*\* untuk mendukung filter `BACKLOG`), `assigneeId` (UUID), `label` (nama/slug), `search` (\*case-insensitive\* pada `code` \& `title`), `includeDeleted` (khusus `OWNER`), `sort` (`updatedAt:desc`, `priority:desc`, `dueDate:asc`, `dueDate:desc`, `position:asc` — pengurutan `dueDate` wajib memakai \*\*`NULLS LAST`\*\*), `page` (default `1`), `limit` (default `10`, maks `100`).

&#x20; \* Parameter invalid ditolak dengan `400 INVALID\_QUERY\_PARAM` atau `400 VALIDATION\_ERROR`.

&#x20; \* `meta.warnings: \["WIP\_LIMIT\_EXCEEDED"]` selalu dihitung dari `COUNT(\*)` DB pada sprint `ACTIVE` (`deleted\_at IS NULL`), bukan dari jumlah item pada halaman pagination saat itu.

\* \*\*Labels:\*\* `OWNER` mengelola master label (`GET/POST/PATCH/DELETE /api/v1/labels`). Label dipasang/dilepas ke tugas melalui `POST/DELETE /api/v1/tasks/:taskId/labels/:labelId` atau field opsional `labelIds: uuid\[]` saat `POST /tasks`.

\* \*\*Atomisitas:\*\* Setiap perubahan status/metadata/subtask/label \& penulisan `task\_activity\_logs` wajib berjalan dalam satu `prisma.$transaction`.



\### FR-04: Subtask \& Jejak Audit (\*Immutable Activity Log\*)

\* \*\*Kemampuan:\*\* Tambah, centang, ubah judul, dan hapus subtask (\*\*maks 20 subtask per tugas\*\*; melebihi batas → `422 SUBTASK\_LIMIT\_EXCEEDED`). Setiap mutasi mencatat `actorId`, `actorNameSnapshot`, `taskCodeSnapshot`, `taskTitleSnapshot`, `beforeJson`, `afterJson`, `requestId`, `createdAt`, serta `action` dari daftar baku:

&#x20; \* `TASK\_CREATED`, `STATUS\_CHANGED`, `TASK\_REORDERED`, `TASK\_UPDATED`, `SPRINT\_CARRY\_OVER`, `LABEL\_ATTACHED`, `LABEL\_DETACHED`, `SUBTASK\_ADDED`, `SUBTASK\_UPDATED`, `SUBTASK\_DELETED`, `TASK\_SOFT\_DELETED`, `TASK\_RESTORED`, `TASK\_HARD\_DELETED`.

\* \*\*Kriteria Penerimaan:\*\*

&#x20; \* Respons detail \& list mengembalikan `subtaskStats: { completed: number, total: number }`.

&#x20; \* `task\_activity\_logs` bersifat \*append-only\* dan tetap terbaca via `GET /api/v1/activities` setelah \*hard delete\* (`task\_id = NULL`).



\### FR-05: Observabilitas, Dokumentasi \& Sistem

\* \*\*Kemampuan:\*\* `/api/v1/docs` (Scalar OpenAPI 3.1 UI), `/api/v1/docs-json` (raw OpenAPI JSON untuk `@hey-api/openapi-ts`), `/health/live`, `/health/ready` (memeriksa koneksi Postgres \& Redis nyata), serta header respons `X-Request-ID`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, dan `X-RateLimit-Reset`.

\* \*\*Kriteria Penerimaan:\*\*

&#x20; \* Jika PostgreSQL atau Redis putus, `/health/ready` mengembalikan `503 SERVICE\_UNAVAILABLE` beserta detail status tiap komponen.

&#x20; \* Log JSON `nestjs-pino` memuat `requestId`, `method`, `path`, `statusCode`, `latencyMs`, dan `userId`, serta \*\*wajib me-redact\*\* `req.headers.authorization`, `req.headers.cookie`, `password`, dan `token`.



\---



\## 6. Desain Skema Database (PostgreSQL + Prisma)



| Tabel | Kolom Utama \& Relasi | Indeks, `ON DELETE` \& Kendala Kritis |

| :--- | :--- | :--- |

| \*\*`users`\*\* \*(Better Auth)\* | `id (UUID PK)`, `name`, `email (UNIQUE)`, `role (ENUM user\_role: OWNER, MEMBER, VIEWER)`, `image (nullable)`, `email\_verified (BOOL)`, `created\_at`, `updated\_at` | `UNIQUE(email)` — `@@map("users")`; enum `@@map("user\_role")` |

| \*\*`sessions`\*\*, \*\*`accounts`\*\*, \*\*`verifications`\*\* \*(Better Auth)\* | Mengikuti skema resmi adapter Prisma `better-auth` dengan ID UUID \& `@@map` \*snake\_case\* | `ON DELETE CASCADE` ke `users(id)`; indeks `sessions(token)` dan `sessions(user\_id)` |

| \*\*`sprints`\*\* | `id (UUID PK)`, `name`, `goal`, `status (ENUM sprint\_status: PLANNED, ACTIVE, COMPLETED)`, `wip\_limit\_in\_progress (INT default 3)`, `start\_date`, `end\_date`, `created\_at`, `updated\_at` | \*Partial unique index\* `uq\_sprints\_single\_active`; enum `@@map("sprint\_status")` |

| \*\*`tasks`\*\* | `id (UUID PK)`, `code (VARCHAR UNIQUE)`, `title`, `description\_md`, `status (ENUM task\_status: BACKLOG, TODO, IN\_PROGRESS, IN\_REVIEW, DONE)`, `priority (ENUM task\_priority: LOW, MEDIUM, HIGH, URGENT)`, `position (INT)`, `story\_points (SMALLINT)`, `due\_date (nullable)`, `sprint\_id (UUID FK sprints nullable)`, `owner\_id (UUID FK users)`, `assignee\_id (UUID FK users nullable)`, `deleted\_at (nullable)`, `created\_at`, `updated\_at` | Composite: `(sprint\_id, status, position)`, `(assignee\_id, status)`, `(owner\_id, status)`; index `(deleted\_at)`; `sprint\_id ON DELETE SET NULL`; `owner\_id ON DELETE RESTRICT`; `assignee\_id ON DELETE SET NULL`; `CHECK chk\_tasks\_backlog\_sprint`; enum \*\*`@@map("task\_status")`\*\* \& \*\*`@@map("task\_priority")`\*\* |

| \*\*`subtasks`\*\* | `id (UUID PK)`, `task\_id (UUID FK tasks)`, `title`, `is\_completed (BOOL)`, `position (INT)`, `created\_at`, `updated\_at` | `task\_id ON DELETE CASCADE`; index `(task\_id, position)` |

| \*\*`labels`\*\* | `id (UUID PK)`, `name (VARCHAR UNIQUE)`, `color\_hex (VARCHAR(7))`, `created\_at` | `UNIQUE(name)` |

| \*\*`task\_labels`\*\* | `task\_id (UUID FK tasks)`, `label\_id (UUID FK labels)`, `assigned\_at` | Composite PK `(task\_id, label\_id)`; keduanya `ON DELETE CASCADE` |

| \*\*`task\_activity\_logs`\*\* | `id (UUID PK)`, `task\_id (UUID FK tasks nullable)`, `task\_code\_snapshot (VARCHAR NOT NULL)`, `task\_title\_snapshot (VARCHAR NOT NULL)`, `actor\_id (UUID FK users nullable)`, `actor\_name\_snapshot (VARCHAR NOT NULL)`, `action (VARCHAR)`, `before\_json (JSONB nullable)`, `after\_json (JSONB nullable)`, `request\_id (VARCHAR)`, `created\_at` | \*\*`task\_id ON DELETE SET NULL`\*\*, \*\*`actor\_id ON DELETE SET NULL`\*\*; index `(task\_id, created\_at DESC)`, `(task\_code\_snapshot, created\_at DESC)`, dan `(created\_at DESC)` |



\### Migrasi SQL Mentah \& Catatan `@@map` Enum Prisma

```sql

\-- 1. Seluruh enum di schema.prisma WAJIB memakai @@map("snake\_case") agar tidak muncul tipe ganda PascalCase:

\--    UserRole -> @@map("user\_role")

\--    SprintStatus -> @@map("sprint\_status")

\--    TaskStatus -> @@map("task\_status")

\--    TaskPriority -> @@map("task\_priority")

\-- Urutan deklarasi task\_priority menjamin ORDER BY priority DESC => URGENT > HIGH > MEDIUM > LOW

CREATE TYPE task\_priority AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');



\-- 2. Generator kode tugas atomik bebas race condition

CREATE SEQUENCE IF NOT EXISTS task\_code\_seq START 101 INCREMENT 1;



\-- 3. Maksimal hanya 1 sprint berstatus ACTIVE

CREATE UNIQUE INDEX IF NOT EXISTS uq\_sprints\_single\_active

&#x20; ON sprints (status)

&#x20; WHERE status = 'ACTIVE';



\-- 4. Invarian BACKLOG <-> sprint\_id

ALTER TABLE tasks

&#x20; ADD CONSTRAINT chk\_tasks\_backlog\_sprint

&#x20; CHECK (

&#x20;   (status = 'BACKLOG' AND sprint\_id IS NULL) OR

&#x20;   (status <> 'BACKLOG' AND sprint\_id IS NOT NULL)

&#x20; );



\-- 5. Optimasi query audit log global berdasarkan waktu

CREATE INDEX IF NOT EXISTS idx\_activity\_logs\_created\_desc

&#x20; ON task\_activity\_logs (created\_at DESC);

```

\*Aturan sequence pada service, seed, \& reset:\*

\* Saat `POST /api/v1/tasks`: ambil nomor di dalam `prisma.$transaction` lewat `SELECT nextval('task\_code\_seq') AS seq` lalu format menjadi `TSK-${seq}`.

\* Di akhir `prisma/seed.ts` \*\*dan\*\* `POST /api/v1/demo/reset`: jalankan `SELECT setval('task\_code\_seq', (SELECT COALESCE(MAX(CAST(SPLIT\_PART(code, '-', 2) AS INT)), 100) FROM tasks), true);` (menghasilkan `114` pada dataset kanonis sehingga tugas baru pertama otomatis menjadi \*\*`TSK-115`\*\*).



\---



\## 7. Kontrak REST API, Katalog `error.code` \& Format JSON



Base path utama: `/api/v1` (kecuali \*health probe\* di root `/health/\*`).



\### 7.1 Tabel Endpoint Lengkap



| Method | Endpoint | Auth \& Akses | Keterangan Singkat | Status Sukses |

| :--- | :--- | :--- | :--- | :--- |

| `POST` | `/api/v1/auth/sign-up/email` | Publik (10/mnt) | Registrasi akun baru (`better-auth`; `role` dikunci `input: false`) | `201 Created` |

| `POST` | `/api/v1/auth/sign-in/email` | Publik (10/mnt) | Login \& terbitkan session/bearer token (dipakai juga Demo Switcher) | `200 OK` |

| `POST` | `/api/v1/auth/sign-out` | Auth | Cabut sesi aktif | `200 OK` |

| `GET` | `/api/v1/auth/get-session` | Publik / Auth | Cek sesi aktif bawaan `better-auth` | `200 OK` |

| `GET` | `/api/v1/users/me` | Auth | Profil pengguna + ringkasan izin CASL v7 | `200 OK` |

| `GET` | `/api/v1/users` | `OWNER`, `MEMBER` | Daftar ringkas assignee (tanpa kredensial) | `200 OK` |

| `GET` | `/api/v1/sprints` | Auth | Daftar sprint + agregasi \*story points\* \& WIP count | `200 OK` |

| `POST` | `/api/v1/sprints` | `OWNER` | Buat sprint (`PLANNED`) | `201 Created` |

| `PATCH` | `/api/v1/sprints/:id` | `OWNER` | Edit nama, goal, tanggal, `wipLimitInProgress` (tolak `COMPLETED` → `409`) | `200 OK` |

| `POST` | `/api/v1/sprints/:id/activate` | `OWNER` | Aktifkan sprint (atomik; tolak `COMPLETED` → `409`, aktif lain → `409`) | `200 OK` |

| `POST` | `/api/v1/sprints/:id/complete` | `OWNER` | Selesaikan sprint \& \*carry-over\* (`BACKLOG` / `NEXT\_SPRINT`; tolak `COMPLETED` → `409`) | `200 OK` |

| `GET` | `/api/v1/labels` | Auth | Daftar seluruh label | `200 OK` |

| `POST` | `/api/v1/labels` | `OWNER` | Buat label baru (`name`, `colorHex`) | `201 Created` |

| `PATCH` | `/api/v1/labels/:id` | `OWNER` | Edit nama / warna label | `200 OK` |

| `DELETE` | `/api/v1/labels/:id` | `OWNER` | Hapus label (cascade ke `task\_labels`) | `204 No Content` |

| `GET` | `/api/v1/tasks` | Auth | List + filter (`sprintId='null'|uuid`) + search + sort (`dueDate` `NULLS LAST`) + pagination | `200 OK` |

| `GET` | `/api/v1/tasks/:id` | Auth | Detail tugas + subtasks + labels + activity ringkas | `200 OK` |

| `POST` | `/api/v1/tasks` | `OWNER`, `MEMBER` | Buat tugas baru (`TSK-XXX`; status awal hanya `BACKLOG`/`TODO`) | `201 Created` |

| `PATCH` | `/api/v1/tasks/:id` | `OWNER` / `MEMBER` (pemilik/assignee) | Edit metadata tugas (tolak `ownerId`, `status`, `position`, `sprintId`) | `200 OK` |

| `PATCH` | `/api/v1/tasks/:id/status` | `OWNER` / `MEMBER` (pemilik/assignee) | Transisi status + reorder (`beforeTaskId`/`afterTaskId`) + log + `meta.warnings` | `200 OK` |

| `DELETE` | `/api/v1/tasks/:id` | `OWNER` / `MEMBER` (pembuat) | \*\*Soft delete\*\* (default) → JSON `deletedAt` | `200 OK` |

| `DELETE` | `/api/v1/tasks/:id?permanent=true` | `OWNER` | \*\*Hard delete\*\* (tanpa body; audit log `task\_id = NULL` + snapshot) | `204 No Content` |

| `POST` | `/api/v1/tasks/:id/restore` | `OWNER` | Pulihkan tugas (bila sprint asal `COMPLETED`, jatuh ke `BACKLOG` + warning) | `200 OK` |

| `POST` | `/api/v1/tasks/:taskId/labels/:labelId` | Izin ubah Task | Pasang label ke tugas | `200 OK` |

| `DELETE` | `/api/v1/tasks/:taskId/labels/:labelId` | Izin ubah Task | Lepas label dari tugas | `200 OK` |

| `POST` | `/api/v1/tasks/:taskId/subtasks` | Izin ubah Task | Tambah subtask (maks 20/task) | `201 Created` |

| `PATCH` | `/api/v1/tasks/:taskId/subtasks/:subId` | Izin ubah Task | Toggle selesai / ubah judul subtask | `200 OK` |

| `DELETE` | `/api/v1/tasks/:taskId/subtasks/:subId` | Izin ubah Task | Hapus subtask | `204 No Content` |

| `GET` | `/api/v1/tasks/:id/activities` | Auth | Riwayat \*audit trail\* per tugas (terpaginasi) | `200 OK` |

| `GET` | `/api/v1/activities` | Auth | Audit log global terpaginasi (`taskCode`, `taskId`, `actorId`, `action`); tahan \*hard delete\* | `200 OK` |

| `GET` | `/api/v1/docs` \& `/api/v1/docs-json` | Publik | Scalar OpenAPI 3.1 UI \& raw JSON schema | `200 OK` |

| `GET` | `/health/live` \& `/health/ready` | Publik | Liveness \& Readiness probe (PG + Redis) | `200 OK` / `503` |

| `POST` | `/api/v1/demo/reset` | `OWNER` (`DEMO\_MODE=true`) | Reset seed data sandbox + \*\*`setval('task\_code\_seq', 114, true)`\*\* (di prod → `404`) | `200 OK` |



> \*\*Catatan Kontrak:\*\* Empat rute `/api/v1/auth/\*` mengikuti format JSON native `better-auth` dan tidak menggunakan envelope `{ data, requestId }` / `{ error: { code, ... } }`.



\### 7.2 Katalog Baku `error.code`



| `error.code` | HTTP | Kondisi Pemicu | Retryable |

| :--- | :--- | :--- | :--- |

| `VALIDATION\_ERROR` | `400` | Validasi Zod DTO body/params gagal (termasuk field terlarang pada `.strict()`) | Tidak |

| `INVALID\_QUERY\_PARAM` | `400` | Parameter filter/sort/pagination di luar skema | Tidak |

| `AUTH\_UNAUTHORIZED` | `401` | Tidak ada header/cookie sesi atau token tidak valid | Tidak |

| `AUTH\_SESSION\_EXPIRED` | `401` | Sesi/token valid tetapi sudah melewati masa berlaku | Tidak (re-auth) |

| `FORBIDDEN\_RESOURCE` | `403` | Ditolak CASL v7 (RBAC role atau IDOR lintas user) | Tidak |

| `FORBIDDEN\_HARD\_DELETE` | `403` | Non-`OWNER` mencoba `?permanent=true` | Tidak |

| `TASK\_NOT\_FOUND` | `404` | UUID tugas tidak ditemukan (atau soft-deleted bagi non-`OWNER`) | Tidak |

| `SPRINT\_NOT\_FOUND` | `404` | Sprint tidak ditemukan | Tidak |

| `LABEL\_NOT\_FOUND` | `404` | Label tidak ditemukan | Tidak |

| `SUBTASK\_NOT\_FOUND` | `404` | Subtask tidak ditemukan | Tidak |

| `DEMO\_MODE\_DISABLED` | `404` | `/api/v1/demo/reset` dipanggil saat `DEMO\_MODE=false` | Tidak |

| `SPRINT\_ACTIVE\_CONFLICT` | `409` | Aktivasi sprint baru saat masih ada sprint `ACTIVE` | Tidak |

| `SPRINT\_ALREADY\_COMPLETED` | `409` | Mutasi header sprint `COMPLETED` atau tugas/subtask/label di dalamnya, atau pindah tugas ke sprint `COMPLETED` | Tidak |

| `LABEL\_NAME\_CONFLICT` | `409` | Nama label duplikat | Tidak |

| `TASK\_ALREADY\_DELETED` | `409` | Mutasi/soft-delete ulang pada tugas yang sudah terhapus | Tidak |

| `TASK\_NOT\_DELETED` | `409` | `restore` dipanggil pada tugas yang masih aktif | Tidak |

| `DUPLICATE\_TASK\_CODE` | `409` | Bentrok unik `code` (`TSK-XXX`) | Ya (internal) |

| `INVALID\_STATUS\_TRANSITION` | `422` | Transisi melanggar \*state machine\* atau status awal `POST /tasks` selain `BACKLOG`/`TODO` | Tidak |

| `SUBTASK\_LIMIT\_EXCEEDED` | `422` | Menambah subtask ke-21 pada satu tugas | Tidak |

| `SPRINT\_CARRY\_OVER\_INVALID` | `422` | `targetSprintId` kosong atau tidak berstatus `PLANNED` | Tidak |

| `RATE\_LIMIT\_EXCEEDED` | `429` | Melebihi kuota Redis `SlidingWindowCounter` | Ya (`Retry-After`) |

| `INTERNAL\_SERVER\_ERROR` | `500` | Kesalahan tak tertangani (stack trace disembunyikan) | Ya |

| `SERVICE\_UNAVAILABLE` | `503` | PostgreSQL atau Redis gagal saat `/health/ready` | Ya |



\### 7.3 Contoh Envelope Respons JSON Valid (UUID v4 Deterministik)



\#### a. Single Resource (`GET /api/v1/tasks/44444444-4444-4444-8444-444444444104` → `200 OK`)

```json

{

&#x20; "data": {

&#x20;   "id": "44444444-4444-4444-8444-444444444104",

&#x20;   "code": "TSK-104",

&#x20;   "title": "Enforce CASL v7 ownership rules to block cross-user IDOR (403)",

&#x20;   "descriptionMd": "Ensure MEMBER can only update tasks where owner\_id or assignee\_id matches current session user.",

&#x20;   "status": "IN\_PROGRESS",

&#x20;   "priority": "HIGH",

&#x20;   "position": 3000,

&#x20;   "storyPoints": 5,

&#x20;   "dueDate": "2026-12-19T17:00:00.000Z",

&#x20;   "sprintId": "22222222-2222-4222-8222-222222222004",

&#x20;   "owner": { "id": "11111111-1111-4111-8111-111111111001", "name": "Hanif Miftahulhuda", "role": "OWNER" },

&#x20;   "assignee": { "id": "11111111-1111-4111-8111-111111111001", "name": "Hanif Miftahulhuda", "role": "OWNER" },

&#x20;   "labels": \[

&#x20;     { "id": "33333333-3333-4333-8333-333333333001", "name": "Auth", "colorHex": "#10B981" },

&#x20;     { "id": "33333333-3333-4333-8333-333333333005", "name": "Testing", "colorHex": "#FBBF24" }

&#x20;   ],

&#x20;   "subtasks": \[

&#x20;     { "id": "55555555-5555-4555-8555-555555551041", "title": "Define AbilityFactory using createMongoAbility", "isCompleted": true, "position": 1000 },

&#x20;     { "id": "55555555-5555-4555-8555-555555551042", "title": "Add PoliciesGuard decorator check on PATCH routes", "isCompleted": true, "position": 2000 },

&#x20;     { "id": "55555555-5555-4555-8555-555555551043", "title": "Write MEMBER A vs MEMBER B integration test", "isCompleted": false, "position": 3000 },

&#x20;     { "id": "55555555-5555-4555-8555-555555551044", "title": "Verify hard delete rejects non-OWNER with 403", "isCompleted": false, "position": 4000 }

&#x20;   ],

&#x20;   "subtaskStats": { "completed": 2, "total": 4 },

&#x20;   "deletedAt": null,

&#x20;   "createdAt": "2026-12-08T02:15:00.000Z",

&#x20;   "updatedAt": "2026-12-17T09:42:00.000Z"

&#x20; },

&#x20; "requestId": "req\_01j9k8m4a1z9"

}

```



\#### b. List Pagination (`GET /api/v1/tasks` → `200 OK`)

```json

{

&#x20; "data": \[

&#x20;   {

&#x20;     "id": "44444444-4444-4444-8444-444444444102",

&#x20;     "code": "TSK-102",

&#x20;     "title": "Add composite index (sprint\_id, status, position) on tasks",

&#x20;     "status": "IN\_PROGRESS",

&#x20;     "priority": "HIGH",

&#x20;     "storyPoints": 3,

&#x20;     "position": 1000,

&#x20;     "subtaskStats": { "completed": 2, "total": 3 }

&#x20;   }

&#x20; ],

&#x20; "meta": {

&#x20;   "page": 1,

&#x20;   "limit": 10,

&#x20;   "totalItems": 14,

&#x20;   "totalPages": 2,

&#x20;   "warnings": \["WIP\_LIMIT\_EXCEEDED"]

&#x20; },

&#x20; "requestId": "req\_01j9k8m2x4v7"

}

```



\#### c. Status Transition + Real-Time WIP Warning (`PATCH /api/v1/tasks/44444444-4444-4444-8444-444444444105/status` → `200 OK`)

```json

{

&#x20; "data": {

&#x20;   "id": "44444444-4444-4444-8444-444444444105",

&#x20;   "code": "TSK-105",

&#x20;   "status": "IN\_PROGRESS",

&#x20;   "sprintId": "22222222-2222-4222-8222-222222222004",

&#x20;   "position": 4000,

&#x20;   "updatedAt": "2026-12-18T05:05:00.000Z"

&#x20; },

&#x20; "meta": {

&#x20;   "warnings": \["WIP\_LIMIT\_EXCEEDED"]

&#x20; },

&#x20; "requestId": "req\_01j9k8m5b8e1"

}

```



\#### d. Soft Delete (`DELETE /api/v1/tasks/44444444-4444-4444-8444-444444444109` → `200 OK`)

```json

{

&#x20; "data": {

&#x20;   "id": "44444444-4444-4444-8444-444444444109",

&#x20;   "code": "TSK-109",

&#x20;   "deletedAt": "2026-12-18T05:10:00.000Z"

&#x20; },

&#x20; "requestId": "req\_01j9k8m7c3d2"

}

```



\#### e. Global Audit Log Pasca Hard Delete (`GET /api/v1/activities?taskCode=TSK-109` → `200 OK`)

```json

{

&#x20; "data": \[

&#x20;   {

&#x20;     "id": "66666666-6666-4666-8666-666666660901",

&#x20;     "taskId": null,

&#x20;     "taskCodeSnapshot": "TSK-109",

&#x20;     "taskTitleSnapshot": "Expose CRUD endpoints for labels \& task-label attachments",

&#x20;     "actorId": "11111111-1111-4111-8111-111111111001",

&#x20;     "actorNameSnapshot": "Hanif Miftahulhuda",

&#x20;     "action": "TASK\_HARD\_DELETED",

&#x20;     "beforeJson": { "code": "TSK-109", "deletedAt": "2026-12-18T05:10:00.000Z" },

&#x20;     "afterJson": null,

&#x20;     "requestId": "req\_01j9k8m8f0e4",

&#x20;     "createdAt": "2026-12-18T05:12:00.000Z"

&#x20;   }

&#x20; ],

&#x20; "meta": { "page": 1, "limit": 20, "totalItems": 1, "totalPages": 1 },

&#x20; "requestId": "req\_01j9k8m8h2k5"

}

```



\#### f. Standard Error (`400` / `401` / `403` / `409` / `422` / `429`)

```json

{

&#x20; "error": {

&#x20;   "code": "VALIDATION\_ERROR",

&#x20;   "message": "Request payload validation failed",

&#x20;   "details": \[

&#x20;     { "field": "storyPoints", "issue": "Must be an integer between 1 and 21" }

&#x20;   ],

&#x20;   "statusCode": 400,

&#x20;   "requestId": "req\_01j9k8m9p2q1",

&#x20;   "timestamp": "2026-12-18T05:10:00.000Z",

&#x20;   "path": "/api/v1/tasks"

&#x20; }

}

```



\---



\## 8. Dataset Seed Kanonis (14 Tugas — UUID v4 Deterministik)



\*\*Users (3 akun):\*\*

\* `Hanif Miftahulhuda` (`hanif@taskflow.dev`, `OWNER`): `11111111-1111-4111-8111-111111111001`

\* `Raka Pratama` (`raka@taskflow.dev`, `MEMBER`): `11111111-1111-4111-8111-111111111002`

\* `Guest Recruiter` (`recruiter@guest.dev`, `VIEWER`): `11111111-1111-4111-8111-111111111003`



\*\*Sprints (2 sprint):\*\*

\* `Sprint 03 — Core Schema \& CRUD` (`COMPLETED`, `2026-11-23` s.d. `2026-12-06`, `wipLimitInProgress: 3`): `22222222-2222-4222-8222-222222222003`

\* `Sprint 04 — Auth Hardening \& Perf` (`ACTIVE`, `2026-12-07` s.d. `2026-12-20`, `wipLimitInProgress: 3`): `22222222-2222-4222-8222-222222222004`



\*\*Labels (6 label):\*\*

\* `Auth` (`#10B981`): `33333333-3333-4333-8333-333333333001`

\* `DB` (`#38BDF8`): `33333333-3333-4333-8333-333333333002`

\* `API` (`#06B6D4`): `33333333-3333-4333-8333-333333333003`

\* `Redis` (`#F43F5E`): `33333333-3333-4333-8333-333333333004`

\* `Testing` (`#FBBF24`): `33333333-3333-4333-8333-333333333005`

\* `DX` (`#94A3B8`): `33333333-3333-4333-8333-333333333006`



\*\*Tasks (`TSK-101` – `TSK-114` — UUID pola `44444444-4444-4444-8444-444444444101` s.d. `...4114`):\*\*



| Code | Sprint | Status | Priority | Pts | Owner / Assignee | Labels | Subtask | Judul Tugas |

| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |

| `TSK-101` | Sprint 04 | `DONE` | `HIGH` | 3 | Hanif / Hanif | `Auth`, `API` | 3/3 | Integrate better-auth bearer plugin \& bodyParser:false in NestJS |

| `TSK-102` | Sprint 04 | `IN\_PROGRESS` | `HIGH` | 3 | Hanif / Hanif | `DB` | 2/3 | Add composite index (sprint\_id, status, position) on tasks |

| `TSK-103` | Sprint 04 | `IN\_PROGRESS` | `URGENT` | 5 | Hanif / Raka | `Redis`, `API` | 1/3 | Configure Redis SlidingWindowCounter on ThrottlerGuard |

| `TSK-104` | Sprint 04 | `IN\_PROGRESS` | `HIGH` | 5 | Hanif / Hanif | `Auth`, `Testing` | 2/4 | Enforce CASL v7 ownership rules to block cross-user IDOR (403) |

| `TSK-105` | Sprint 04 | `IN\_PROGRESS` | `MEDIUM` | 2 | Raka / Raka | `API`, `DB` | 1/2 | Implement atomic status transition \& append-only audit log |

| `TSK-106` | Sprint 04 | `IN\_REVIEW` | `HIGH` | 5 | Hanif / Raka | `Testing`, `DX` | 3/3 | Run Testcontainers Postgres + Redis suite in GitHub Actions |

| `TSK-107` | Sprint 04 | `IN\_REVIEW` | `MEDIUM` | 3 | Raka / Raka | `API`, `DX` | 2/2 | Wire nestjs-zod ZodSerializerInterceptor to strip credentials |

| `TSK-108` | Sprint 04 | `TODO` | `MEDIUM` | 2 | Hanif / Raka | `DB` | 0/2 | Add ON DELETE SET NULL + task\_code\_snapshot on activity logs |

| `TSK-109` | Sprint 04 | `TODO` | `HIGH` | 3 | Hanif / Hanif | `API` | 0/3 | Expose CRUD endpoints for labels \& task-label attachments |

| `TSK-110` | Sprint 04 | `TODO` | `LOW` | 1 | Raka / \*unassigned\* | `DX` | 0/2 | Add nestjs-pino redaction rules for auth, cookie, and password |

| `TSK-111` | `null` | `BACKLOG` | `MEDIUM` | 3 | Hanif / \*unassigned\* | `API`, `DX` | 0/2 | Generate type-safe Next.js SDK via @hey-api/openapi-ts |

| `TSK-112` | `null` | `BACKLOG` | `LOW` | 2 | Hanif / \*unassigned\* | `API` | 0/2 | Implement sprint complete carry-over endpoint \& validation |

| `TSK-113` | `null` | `BACKLOG` | `LOW` | 3 | Raka / \*unassigned\* | `Redis`, `Testing` | 0/2 | Add /health/ready probe verification for Postgres \& Redis outage |

| `TSK-114` | Sprint 03 | `DONE` | `HIGH` | 3 | Hanif / Hanif | `DB`, `API` | 3/3 | Set up PostgreSQL task\_code\_seq sequence \& idempotent seed |



\*Subtasks `TSK-104`:\* `55555555-5555-4555-8555-555555551041` s.d. `...1044`.

\*Verifikasi angka:\* Total \*\*14 tugas\*\* (\*\*43 pts\*\*); `Sprint 03` \*\*1 tugas\*\* (`3/3 pts`); `Sprint 04` \*\*10 tugas\*\* (`3/32 pts` selesai; \*\*`IN\_PROGRESS` = 4/3 → memicu `WIP\_LIMIT\_EXCEEDED`\*\*); `BACKLOG` \*\*3 tugas\*\* (`8 pts`).



\---



\## 9. Kebutuhan Non-Fungsional, Keamanan, Pengujian \& Roadmap



\* \*\*Keamanan:\*\* Redaksi kredensial/token di `nestjs-pino`; `CORS` whitelist eksplisit + `credentials: true`; `helmet`; skema Zod `.strict()` anti \*mass-assignment\*; sanitasi output via `ZodSerializerInterceptor`; `role` `input: false` di `better-auth` `sign-up`; pencegahan IDOR diverifikasi uji silang (`Raka` tidak dapat mengubah `TSK-102`/`TSK-104`, tidak dapat menghapus `TSK-103`, dan tidak dapat \*hard delete\* `TSK-105`); password seed wajib melalui env `SEED\_DEMO\_PASSWORD` (gagal startup jika `DEMO\_MODE=true` dan kosong).

\* \*\*Keandalan \& DX:\*\* `docker-compose.yml` lokal (PostgreSQL + Redis + \*healthcheck\*); validasi `.env` saat startup dengan Zod; \*graceful shutdown\* pada `SIGTERM`; CI/produksi wajib memakai \*\*`prisma migrate deploy`\*\* (dilarang `prisma db push`); skrip `seed.ts` \*\*idempoten\*\* + `setval('task\_code\_seq', ...)`.

\* \*\*Strategi Testing:\*\*

&#x20; 1. \*Unit Test:\* Matriks `@casl/ability` v7, \*state machine\* status, skema Zod DTO (termasuk union `sprintId: 'null' | uuid`), kalkulasi midpoint \& \*re-index\* `position`.

&#x20; 2. \*Integration Test (`testcontainers-node` + Supertest):\* PostgreSQL \& Redis nyata; menguji auth (`401`, anti privilege escalation `role: "OWNER"` saat `sign-up`), RBAC \& IDOR (`403`), `SPRINT\_ALREADY\_COMPLETED` (`409` pada header sprint \& mutasi tugas serta \*restore\* jatuh ke `BACKLOG`), \*carry-over\* `complete sprint` (`BACKLOG` \& `NEXT\_SPRINT`), `VALIDATION\_ERROR` (`400` untuk `status`/`ownerId` pada `PATCH /tasks/:id`), `INVALID\_STATUS\_TRANSITION` (`422` termasuk `POST /tasks` dengan status `DONE`), `RATE\_LIMIT\_EXCEEDED` (`429`), \*fail-open\* Redis pada endpoint bisnis vs `503` `/health/ready`, rollback transaksi status/log, `GET /api/v1/activities?taskCode=...` pasca \*hard delete\*, serta `setval` pasca `POST /api/v1/demo/reset` (tugas baru berikutnya = `TSK-115`).

&#x20; 3. \*Contract Test:\* Validasi OpenAPI 3.1 (termasuk gabungan auth routes) + regenerasi SDK via `@hey-api/openapi-ts` tanpa error di CI.

\* \*\*Roadmap Eksekusi (3–4 Minggu):\*\*

&#x20; \* \*\*Minggu 1:\*\* Bootstrap NestJS (`bodyParser: false`) + Docker PG/Redis + Prisma schema (`@@map` enum `task\_priority`, dll.) + migrasi SQL (`task\_code\_seq`, `uq\_sprints\_single\_active`, `chk\_tasks\_backlog\_sprint`) + `better-auth` (`role` `input: false`) + `@casl/ability` v7 + `nestjs-pino` + health probe.

&#x20; \* \*\*Minggu 2:\*\* Endpoint Sprint/Label/Task/Subtask/Activity (per-task \& global) + \*state machine\* + `nestjs-zod` + Scalar OpenAPI 3.1 + Redis `throttler` (\*fail-open\*) + \*seed\* idempoten (`SEED\_DEMO\_PASSWORD` + `setval`) + \*integration tests\* (`testcontainers`).

&#x20; \* \*\*Minggu 3:\*\* Frontend Next.js + `@hey-api/openapi-ts` + `auth-adapter` + `msw` v3 (`'use client'` gate, `localStorage`, auto-session `OWNER`) + Kanban `pragmatic-drag-and-drop` + `nuqs` + `TanStack Query \& Table` + \*Live API Inspector\* (`shiki` lazy-loaded).

&#x20; \* \*\*Minggu 4:\*\* \*Chaos Simulator\* (MSW only), panel \*"Test RBAC Guard (403)"\*, `@xyflow/react` ERD (termasuk `chk\_tasks\_backlog\_sprint` \& `\*\_snapshot`), `cmdk`, modal Create Task/Sprint/Label, Dark+Light mode, audit responsif \& aksesibilitas, GitHub Actions CI (`prisma migrate deploy`), \*deploy\* demo + `README.md` (ADR \& perbandingan Basic Auth vs `better-auth`).
