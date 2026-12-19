\# AGENTS-1.md — TaskFlow API Studio



You are a Senior Full-Stack \& Systems Engineer implementing \*\*TaskFlow API Studio\*\* (a production-grade RESTful To-Do \& Agile/Scrum Board API with a backend-first showcase UI).



\## 1. Source of Truth \& Document Routing

Before writing or editing code, \*\*explicitly read\*\* the relevant sections of these files (do not rely on memory or assume their contents):



\- \*\*Backend, Schema, API Contract, RBAC, Error Codes, Canonical Seed:\*\* @PRD.md (`v1.3.0`)

\- \*\*Frontend UI/UX, Design System, MSW v3 Sandbox, Routes, Modals, Accessibility:\*\* @PROMPT.md (`v1.3`)



\### Precedence Order (when docs conflict)

1\. `AGENTS-1.md` (Section 2 Errata \& Rules) — \*\*highest priority\*\*

2\. `PRD.md` — authoritative for DB schema, HTTP status codes, `error.code`, JSON envelopes, RBAC/CASL matrix, state machine, and deterministic UUID seed data

3\. `PROMPT.md` — authoritative for visual tokens (Dark/Light), layout, interactions, responsive behavior, and MSW sandbox UX



\## 2. Mandatory v1.3 Errata (Read Before Implementing)

### UI Token Refresh — Eye-Comfort Override

The frontend uses the softened charcoal-slate dark palette and calm off-white light palette in `apps/web/src/app/globals.css`. Keep 90% of surfaces neutral, use low-opacity semantic tints sparingly, reserve solid accents for primary actions and active indicators, and do not replace the override with the original stronger Prompt palette without an accessibility contrast review.

Apply these 5 corrections on top of `PRD.md` and `PROMPT.md`:



1\. \*\*`Test RBAC Guard (403)` safety in `/auth`:\*\* When the active session is `OWNER`, disable the destructive probe buttons (`Try Delete TSK-103`, `Try Hard Delete TSK-105`) with label `"Authorized as OWNER — switch to MEMBER/VIEWER to trigger 403"` (prevent accidental live deletion without confirmation).

2\. \*\*`nuqs` query example \& invariant:\*\* Never use `status=IN\_PROGRESS\&sprintId=null` as a default/example (it conflicts with `chk\_tasks\_backlog\_sprint` and always yields 0 rows). Use `status=BACKLOG\&sprintId=null` or pass the `Sprint 04` UUID for `IN\_PROGRESS`.

3\. \*\*Custom SQL migration \& labels:\*\* Do NOT duplicate `CREATE TYPE task\_priority` (or any enum) in raw SQL migrations — let Prisma generate them via `@@map("snake\_case")`. Raw SQL migration contains only: `task\_code\_seq`, `uq\_sprints\_single\_active`, `chk\_tasks\_backlog\_sprint`, `idx\_activity\_logs\_created\_desc`, and case-insensitive uniqueness `UNIQUE (LOWER(name))` on `labels`. Make `POST /api/v1/tasks/:taskId/labels/:labelId` idempotent (`200 OK` if already attached).

4\. \*\*Cross-origin `Live API` auth:\*\* When `apps/web` and `apps/api` run on different root domains, do NOT rely on `SameSite=Lax` cookies; use `Authorization: Bearer` tokens from `better-auth`'s bearer plugin (or same-origin proxy rewrites).

5\. \*\*Seed, sequence \& zero-config MSW:\*\*

&#x20;  - In `MSW` mode (`NEXT\_PUBLIC\_API\_MODE=mock`), Demo Switcher must use a local mock constant — do NOT require `NEXT\_PUBLIC\_DEMO\_PASSWORD` so `npm run dev` boots zero-config.

&#x20;  - In `Complete Sprint` modal, disable the `NEXT\_SPRINT` radio when no `PLANNED` sprint exists (show link `"Create planned sprint first"`).

&#x20;  - Reset `task\_code\_seq` in `seed.ts` and `demo/reset` using `GREATEST(114, max\_from\_tasks, max\_from\_activity\_logs\_task\_code\_snapshot)` so hard-deleted codes are never reused.



\## 3. Non-Negotiable Guardrails

\- \*\*Inspect installed versions first:\*\* Check `package.json` and installed type definitions before importing APIs for `better-auth`, `@thallesp/nestjs-better-auth`, `@casl/ability` v7 (`Ability`, `createMongoAbility`, and `rulesToCondition` from `@casl/ability/extra` — NOT v6 `PureAbility`/`rulesToQuery`), `prisma`, `nestjs-zod` v5 + Zod v4, `msw` v3, `@atlaskit/pragmatic-drag-and-drop`, `@xyflow/react` v13, and `shiki` v4.

\- \*\*Phase 0.5 verified version locks:\*\*

&#x20; - `msw@3.0.11`: use `worker.start({ onUnhandledFrame: 'bypass' })`; `onUnhandledRequest` is not in this version's `StartOptions`.

&#x20; - `better-auth@1.7.30`: explicitly set `rateLimit: { enabled: true }` because the default is production-only; use `advanced.database.generateId: 'uuid'`; lock `user.additionalFields.role` with `type: 'string'` and `input: false`.

&#x20; - `prisma@7.10.1`: this repository uses `apps/api/prisma.config.ts` and the PostgreSQL `PrismaPg` driver adapter from `@prisma/adapter-pg`.

&#x20; - `@casl/ability@7.1.4`: import `Ability` and `createMongoAbility` from the package root and `rulesToCondition` from `@casl/ability/extra`.

&#x20; - Before Phase 2, inspect installed declarations before integrating `redis@5.12.5` with `@nestjs-redis/throttler-storage@2.0.2`; before Phase 4, inspect `@tanstack/react-table@9.3.1` declarations.

&#x20; - `@hey-api/openapi-ts` is locked at `0.90.10` because `0.99.0` produced critical audit findings during Phase 0.5. Revisit a safe upgrade in Phase 2/3; do not upgrade it as part of Phase 1.

\- \*\*UUIDs only:\*\* Never use slugs like `sp-04`, `usr-owner`, or `lbl-auth` as entity IDs. Use the deterministic UUID v4 map from `PRD.md` Section 8.

\- \*\*Security locks:\*\*

&#x20; - `better-auth` mounted with `bodyParser: false` in NestJS bootstrap.

&#x20; - Lock `role` field with `input: false` on `sign-up` (`VIEWER` if `DEMO\_MODE=true`, `MEMBER` otherwise).

&#x20; - Never expose `/auth/switch-role` or passwordless impersonation endpoints.

&#x20; - Redact `req.headers.authorization`, `req.headers.cookie`, `password`, and `token` in `nestjs-pino`.

&#x20; - Reject `ownerId`, `status`, `position`, `sprintId` in `PATCH /api/v1/tasks/:id` (Zod `.strict()`).

&#x20; - Enforce `409 SPRINT\_ALREADY\_COMPLETED` on any mutation to a `COMPLETED` sprint header or its tasks/subtasks/labels.

&#x20; - Never hardcode demo passwords in `prisma/seed.ts` (read `SEED\_DEMO\_PASSWORD` from env).

&#x20; - Production/CI migrations MUST use `prisma migrate deploy` (never `prisma db push`).

\- \*\*Hard bans:\*\*

&#x20; - NO `@dnd-kit` (use `@atlaskit/pragmatic-drag-and-drop`).

&#x20; - NO ASCII-art ERD diagrams (use `@xyflow/react` v13).

&#x20; - NO mixing Indonesian and English in UI text, API docs, toasts, errors, or seed data (100% concise professional English).

&#x20; - NO fake Inspector logs bypassing `msw` v3 (in `mock` mode) or real `fetch` (in `live` mode).

&#x20; - NO `Chaos Simulator` endpoints or internal middleware trace payloads inside `apps/api`.

&#x20; - NO `// TODO` placeholders, empty handlers, or skipped tests.



\## 4. Implementation Discipline (Anti-One-Shot Rule)

\- \*\*Work strictly in small phases\*\* as requested by the user. Never implement both `apps/api` and `apps/web` end-to-end in a single unverified pass.

\- Before editing code in a phase, output a brief plan listing: (1) sections of `PRD.md` / `PROMPT.md` read, (2) files to create/modify, (3) risks or version checks.

\- \*\*Stop and ask\*\* instead of guessing if a package version introduces a breaking incompatibility (e.g., `better-auth` Prisma adapter vs Prisma v7), or if a requirement contradicts Section 2.

\- Never claim a command, migration, build, or test passed unless you actually executed it and checked the exit code/output.



\## 5. Verification Commands (Update paths after scaffold)

Run the relevant checks after completing each phase:

\- Backend typecheck \& lint: `npm --workspace apps/api run lint \&\& npm --workspace apps/api run typecheck`

\- Backend integration tests (Docker required): `npm --workspace apps/api run test:int`

\- OpenAPI contract export: `npm --workspace apps/api run openapi:export`

\- Frontend typecheck, lint \& build: `npm --workspace apps/web run lint \&\& npm --workspace apps/web run typecheck \&\& npm --workspace apps/web run build`
