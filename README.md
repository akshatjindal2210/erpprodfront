# JFL ERP Portal

A unified web portal for plant operations at JFL. It covers finished-goods inventory, customer records, raw-material store, production, engineering masters, purchase, HR and task management, with one shared admin console, login and permission model.

| | |
|---|---|
| **Version** | See `version` in `package.json` (frontend and backend are released together). Release history: [readme/version-notes](readme/version-notes/README.md) |
| **Frontend** | Next.js 16 · React 19 · Tailwind CSS 4 · installable PWA |
| **Backend** | Node.js 24 · Express 5 · PostgreSQL · Socket.IO |

---

## Table of contents

1. [Modules](#modules)
2. [Key features](#key-features)
3. [Tech stack](#tech-stack)
4. [Project structure](#project-structure)
5. [Getting started](#getting-started)
6. [Useful commands](#useful-commands)
7. [Configuration](#configuration)
8. [Architecture](#architecture)
9. [Database and migrations](#database-and-migrations)
10. [Release process](#release-process)
11. [Deployment](#deployment)
12. [Development guidelines](#development-guidelines)
13. [Documentation index](#documentation-index)
14. [Open items](#open-items)

---

## Modules

Every app has the same name on both sides: `backend/src/apps/<app>` and `frontend/src/apps/<app>`.

| App | Purpose | API prefix | Key features |
|-----|---------|-----------|--------------|
| **IMS** | Finished-goods inventory | `/api` | Box stickers and Box Finder, trays and Manage Tray, locations, packing standards, gate entry, invoice receiving, store in, forwarding notes, store out, stock adjustment, QC hold, audit, schedule planning, shortage, inventory and ERP stock reports |
| **CRM** | Customer records and schedules | `/api/crm` | Customer Master, Customer Item Code, Schedule Planning. Same data as IMS, with separate CRM permissions |
| **RM Store** | Raw-material store | `/api/rmstore` | MRN, coils, store in, QC check, RM rejection, issue and in-process requests, store out, stock adjustment, inventory audit and report, RM spec, store locations, coil logs |
| **Production** | Shop-floor planning and output | `/api/production` | Job cards (board and calendar), planning, production entry, shortage, tooling, bins, locations |
| **Engineering** | Engineering masters | `/api/engineering` | Process, finish process, prime item, machine masters, item–process mapping |
| **Purchase** | Purchase support | `/api/purchase` | Masters, shortage |
| **HRMS** | People and attendance | `/api/hrms` | Employees, attendance (Hikvision devices), attendance logs, gate pass, leave, loans and deductions, OT approval |
| **Task** | Work management | `/api/task` | Tasks, recurring tasks, CL tasks, red tickets, reminders, reports, categories, holidays |
| **Dashboard** | Configurable dashboards | `/api/dashboard` | Dashboard builder with SQL and hybrid widgets |
| **Core / Settings** | Admin console | `/api/core` | Users, departments, designations, modules and permissions, attributes, app configuration, shifts, notifications (inbox, push, templates), training videos and SOPs, activity logs |
| **Template** | Scaffold for new apps | not mounted | Starting point for a new app |

---

## Key features

- **Feature-based architecture:** each app and feature module lives in its own folder, so new features can be added without touching others.
- **Role-based access control:** route protection in middleware plus per-module permissions (view, add, edit, delete, authorize) enforced by the backend.
- **Multi-app portal:** IMS, CRM, RM Store, Production, Engineering, Purchase, HRMS and Task in one portal with a single login.
- **Real-time updates:** live notifications and data refresh over Socket.IO.
- **Progressive Web App:** installable on desktop and mobile, with push notifications even when the app is closed.
- **QR and barcode scanning:** phone camera, laser scanner or keyboard input for boxes, trays, coils, bins and locations.
- **Reusable UI components:** shared data tables, list toolbars, filters, modals, forms and scan inputs.
- **Dashboard builder:** admins design dashboards with SQL and hybrid widgets and publish them per user.
- **Excel import/export and print:** list export, bulk import templates, and printable QR stickers and labels.

---

## Tech stack

| Layer | Technologies |
|-------|--------------|
| Frontend | Next.js 16 (App Router, Turbopack, React Compiler), React 19, Redux Toolkit with encrypted redux-persist, Tailwind CSS 4, Socket.IO client, html5-qrcode, Recharts, Tiptap, read/write-excel-file |
| Backend | Express 5 (ES modules), `pg`, JWT in an httpOnly cookie, Socket.IO, multer, node-cron, web-push, winston and morgan, pdfjs-dist with @napi-rs/canvas, qrcode |
| Database | PostgreSQL. Tables are created and patched automatically on startup |
| Integrations | Internal ERP API (`/data/imsdata`, `/data/hikconnect`), WhatsApp API, Hikvision attendance devices, Web Push (VAPID) |
| Infrastructure | Caddy reverse proxy with automatic HTTPS (Cloudflare DNS) |

### Frontend libraries

- **Framework:** [Next.js 16](https://nextjs.org/) (App Router)
- **UI library:** [React 19](https://react.dev/)
- **State management:** [Redux Toolkit](https://redux-toolkit.js.org/) with [Redux Persist](https://github.com/rt2zz/redux-persist)
- **Styling:** [Tailwind CSS 4](https://tailwindcss.com/)
- **Icons:** [Lucide React](https://lucide.dev/)
- **Charts:** [Recharts](https://recharts.org/)
- **Rich text editor:** [Tiptap](https://tiptap.dev/)
- **Real-time:** [Socket.io-client](https://socket.io/docs/v4/client-api/)
- **QR scanning:** [html5-qrcode](https://github.com/mebjas/html5-qrcode)
- **Drag and drop / layouts:** [dnd kit](https://dndkit.com/), [react-grid-layout](https://github.com/react-grid-layout/react-grid-layout)
- **Notifications:** [React-Toastify](https://fkhadra.github.io/react-toastify/)

---

## Project structure

```text
ERP-App/
├── backend/            REST API, real-time server and cron jobs   (separate git repo)
├── frontend/           Next.js web app / PWA                      (separate git repo)
├── caddy/              Caddyfile and Caddy binary
└── VERSION-NOTES.md    working notes: version commands, ERP API samples
```

### Backend

```text
backend/
├── app.js                      server entry: HTTP + Socket.IO + startup sequence
├── scripts/                    db-backup.js, attach-sa-tc-rmtc.js
└── src/
    ├── index.js                Express app and route mounts
    ├── config/                 app settings, CORS, DB pool, table map, initDB, portal catalog
    ├── platform/               shared runtime: auth, access control, activity logger, utilities
    ├── lib/documents/          shared file attachment store
    ├── jobs/                   scheduled jobs
    ├── migrations/             versioned one-time migrations
    ├── backfills/              manual data backfills
    └── apps/<app>/
        ├── lib/                app config (table DDL, views, seeds), middleware, services
        ├── modules/<feature>/  routes → controllers → models (+ utils, services)
        ├── manage/             app admin APIs (logs, app config, notifications)
        └── routes/index.js     route aggregator
```

### Frontend

```text
frontend/src/
├── app/            Next.js routes (thin page.js files)
├── apps/<app>/     lib/ (endpoints, services, helpers) · modules/<feature>/ · manage/
├── platform/       API client, Redux store, layouts, guards, hooks, utilities
├── common/         shared product features: login, portal, PWA, dashboard builder, logs
├── ui/             shared UI kit: common/ (lists, forms, scan, modals, tables) and primitives/
├── config/         portal registry, app launcher, quick-launch codes
└── middleware.js   route protection and redirects
```

Import aliases: `@/apps`, `@/platform`, `@/common`, `@/ui`, `@/config`.

---

## Getting started

### Prerequisites

- Node.js 24 or later
- PostgreSQL 14 or later (an empty database is enough)
- Network access to the internal ERP API (needed for IMS, RM Store and HRMS data)

### 1. Backend setup

1. Go to the backend folder:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create `backend/.env` (see [Configuration](#configuration)).
4. Start the development server:
   ```bash
   npm run dev
   ```

The API starts on [http://localhost:8000](http://localhost:8000). On the first run it creates all tables and the root admin user from the `ROOT_*` variables.

### 2. Frontend setup

1. Go to the frontend folder:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create `frontend/.env` (see [Configuration](#configuration)).
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000) and sign in with the root user.

### 3. Production build

```bash
# backend
cd backend
npm start

# frontend
cd frontend
npm run build
npm start
```

### Available scripts

| Location | Command | Description |
|----------|---------|-------------|
| backend | `npm run dev` | Start with auto-reload (nodemon) |
| backend | `npm start` | Start for production |
| backend | `npm run backup` | Run a one-off PostgreSQL backup |
| backend | `npm run attach-sa-docs` | Bulk-attach TC/RMTC files to RM stock adjustments from an Excel sheet (`SA_ATTACH_EXCEL`, `--step=download\|upload\|all`) |
| frontend | `npm run dev` | Start the development server |
| frontend | `npm run build` / `npm start` | Build for production and serve the build |
| frontend | `npm run lint` | Run ESLint |

---

## Useful commands

### Version bump

Run in **both** `backend/` and `frontend/` so the versions stay in sync.

| Command | Example |
|---------|---------|
| `npm version patch --no-git-tag-version` | x.y.Z: bug fixes (e.g. 1.0.0 → 1.0.1) |
| `npm version minor --no-git-tag-version` | x.Y.0: new features (e.g. 1.0.1 → 1.1.0) |
| `npm version major --no-git-tag-version` | X.0.0: breaking changes (e.g. 1.1.0 → 2.0.0) |
| `npm version <x.y.z> --no-git-tag-version` | set an exact version |

`--no-git-tag-version` stops npm from creating a git commit and tag, so you can commit manually.

### Free a busy port (Windows)

```powershell
netstat -ano | findstr :8000      # find the process ID using the port
taskkill /PID <pid> /F            # stop that process
```

### Other

| Command | Purpose |
|---------|---------|
| `npm run backup` (backend) | Take a PostgreSQL backup now |
| `node scripts/attach-sa-tc-rmtc.js --step=download` (backend) | Download TC/RMTC files only; `--step=upload` attaches them |
| `Remove-Item -Recurse -Force .next` (frontend) | Clear the Next.js cache if pages look stale after a pull |
| `npx @next/codemod@canary middleware-to-proxy .` (frontend) | Migrate `middleware.js` to the Next 16 `proxy.js` convention |
| `npx web-push generate-vapid-keys` | Generate a new Web Push key pair |

---

## Configuration

Both apps read a `.env` file. These files hold secrets and are git-ignored; never commit them.

### `backend/.env`

| Group | Variables |
|-------|-----------|
| Server | `PORT` (default 8000), `NODE_ENV`, `DOMAIN` (cookie domain: `.jflbharat.com` in production, `localhost` locally), `CLIENT_URL` (comma-separated allowed frontend origins) |
| Database | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL` |
| Security | `JWT_SECRET` (required in production) |
| Root user | `ROOT_NAME`, `ROOT_EMAIL`, `ROOT_PHONE`, `ROOT_USERNAME`, `ROOT_PASSWORD` |
| File uploads | `UPLOAD_PATH` (an `uploads/` folder is created inside it) |
| Backups | `DB_BACKUP_ENABLED`, `DB_BACKUP_WEEKLY_ENABLED`, `DB_BACKUP_HOURLY_ENABLED`, `DB_BACKUP_DIR`, `DB_BACKUP_HOURLY_DIR`, `DB_BACKUP_WEEKLY_DIR`, `DB_BACKUP_CRON`, `DB_BACKUP_HOURLY_START_HOUR`, `DB_BACKUP_HOURLY_END_HOUR`, `DB_BACKUP_HOURLY_KEEP_COUNT`, `PG_DUMP_PATH` |
| ERP integration | `ERP_IMS_API_URL`, `HRMS_ERP_API_URL`, `HRMS_HIKCONNECT_API_URL`, `WA_API_URL`, `ERP_API_URL`, `ERP_API_TOKEN`, `ERP_API_TIMEOUT_MS` |
| Web Push | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_API_BASE_URL`, `PUSH_API_BASE_FALLBACKS`, `COMPANY_BACKEND_URL`, `INTERNAL_FRONTEND_HOST`, `EXTERNAL_FRONTEND_HOST` |
| Task | `CL_CLONE_ALLOWED_HOUR` (IST hour at which CL tasks are generated; blank means midnight) |

### `frontend/.env`

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_API_MODE` | `live` selects the backend by hostname; any other value uses `NEXT_PUBLIC_BACKEND_URL_DEV` |
| `NEXT_PUBLIC_BACKEND_URL_DEV` | Backend URL for local development |
| `NEXT_PUBLIC_BACKEND_URL_DOMAIN`, `NEXT_PUBLIC_BACKEND_URL_INSIDE` | Office-network hostname and the internal backend URL it maps to |
| `NEXT_PUBLIC_BACKEND_URL2_DOMAIN`, `NEXT_PUBLIC_BACKEND_URL_OUTSIDE` | Public hostname and the external backend URL it maps to |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web Push public key (must match the backend key) |
| `NEXT_PUBLIC_SECRET_KEY_REDUX` | Encryption key for saved app state |
| `NEXT_PUBLIC_APP_ENV` | Environment label |
| `NEXT_PUBLIC_HRMS_APP_ORIGIN` | Optional base URL for gate-pass QR codes |

---

## Architecture

### Request flow

```text
Browser / PWA
   │
   ▼
Next.js frontend (:3000)
   • middleware.js redirects to /login when the auth cookie is missing
   • services call {BACKEND_URL}/api/... through platform/api/apiClient.js
   │
   ▼
Express backend (:8000)
   CORS → body parsing → request logging → cookies → /uploads (static files)
   → /api/<app>  (activity logger)
        → authenticate → accessControl(module, action) → controller → model → PostgreSQL
   │
   └─ Socket.IO on the same port: cookie-authenticated, one room per user for live notifications
```

### Authentication and permissions

- **Login** sets a JWT in the httpOnly cookie `auth_token`. Sessions end at 23:59 IST on the day of login.
- **`authenticate`** loads the user on every request and blocks inactive accounts.
- **`accessControl(module, action)`** allows a request only when:
  - the module is active
  - the user has access to the app
  - the user's permissions, set directly or through attributes, include the action (`view`, `add`, `edit`, `delete` or `authorize`)
- **Super admins** bypass these checks.
- **Public endpoints** (no login): login/logout, the VAPID key, push delivery receipts and the Hikvision device webhooks.

### Startup sequence

1. Connect to PostgreSQL.
2. Create or patch each app's tables: Core, IMS, Task, RM Store, HRMS, Purchase, Engineering, Dashboard, then the shared documents table.
3. Run migrations for the current version, create Production tables, drop legacy tables and sync ID sequences.
4. Seed the root user and IMS data, warm the ERP lookup cache, start the scheduled jobs and listen on `PORT`.

### Scheduled jobs (`src/jobs`)

| Job | Purpose |
|-----|---------|
| Recurring tasks | Creates task instances from recurring definitions |
| CL tasks | Generates daily checklist tasks |
| Task notifications | Sends due and overdue reminders |
| Production entry | Production entry automation |
| Database backup | Hourly and weekly `pg_dump` with retention |
| Log cleanup | Removes old log files |

---

## Database and migrations

- **Queries:** use `dbQuery(sql, params)` from `src/config/db/db.js`; it accepts `$1` or `?` placeholders. Use `withTransaction(fn)` for writes that span several statements.
- **Table names:** take them from `src/config/db/dbTables.js`; never hard-code them.
- **Schema changes:** edit the table definition in `apps/<app>/lib/config/tables/...` using create-if-missing / `patchCol` so that every restart is safe.
- **One-time migrations:** add a file `src/migrations/v<version>/<name>.js` that exports a default async function. Only the folder that matches the current `package.json` version runs, on every startup, so each job must be safe to run more than once. `.mjs` files never run automatically.
- **Manual backfills:** live in `src/backfills/`. Enable one in `initDB.js`, restart once, then disable it again.

Full guide: [backend/src/migrations/README.md](../backend/src/migrations/README.md)

---

## Release process

1. Bump the version in **both** repos:
   ```bash
   npm version patch --no-git-tag-version
   ```
2. Add any migration under `backend/src/migrations/v<new-version>/`.
3. Write release notes in `frontend/readme/version-notes/v<new-version>.md` and add the release to the index there.
4. Commit and push the backend and frontend repos.

> **Important:** every environment must start at least once on each version that has a migration folder. Skipping a version skips its migrations. Before upgrading an environment, check `backend/src/migrations/` for any versions between its current version and the new one, and start it on each of those first.

---

## Deployment

| Component | How it runs |
|-----------|-------------|
| Backend | `npm start` on `PORT` (8000), under a process manager so it restarts automatically |
| Frontend | `npm run build`, then `npm start` (port 3000) |
| Proxy | Caddy serves HTTPS: `dev.jflbharat.com` → `:3000` and `devnode.jflbharat.com` → `:8000` |

Production checklist:
- `NODE_ENV=production` so cookies are marked secure.
- `DOMAIN=.jflbharat.com` so the login cookie is shared across subdomains.
- `CLIENT_URL` lists every frontend origin.
- Back up `UPLOAD_PATH` together with the database.

---

## Development guidelines

**Adding a backend endpoint**
1. Create `apps/<app>/modules/<feature>/` with `routes/`, `controllers/` and `models/`.
2. Mount the router in `apps/<app>/routes/index.js`.
3. Protect each route with `authenticate` and `accessControl(module, action)`, and register the module in the portal catalog.
4. Whitelist any sort column or field name that comes from the request before putting it into SQL; pass values only as parameters.

**Adding a frontend page**
1. Build the page in `apps/<app>/modules/<feature>/`.
2. Add a thin route file in `src/app/<app>/...` that re-exports it.
3. Add API paths to `apps/<app>/lib/config/endpoints.js` and call them through the app's service layer.
4. Put shared UI in `src/ui`, cross-app features in `src/common` and core runtime code in `src/platform`.

**General**
- Keep the frontend and backend versions in sync.
- Run `npm run build` in `frontend/` before releasing.
- Test with a non-admin user as well; super admins bypass permission checks.

---

## Documentation index

Detailed documentation lives in [`readme/`](readme/).

| Topic | Location |
|-------|----------|
| Backend structure | [app-flow/BACKEND_STRUCTURE.md](readme/app-flow/BACKEND_STRUCTURE.md) |
| Frontend structure | [app-flow/FRONTEND_STRUCTURE.md](readme/app-flow/FRONTEND_STRUCTURE.md) |
| New module / new app | [CREATE-NEW-MODULE.md](readme/app-flow/CREATE-NEW-MODULE.md), [CREATE-NEW-APP.md](readme/app-flow/CREATE-NEW-APP.md), [CREATE-APP-FROM-TEMPLATE.md](readme/app-flow/CREATE-APP-FROM-TEMPLATE.md) |
| Dashboard builder | [DASHBOARD-BUILDER.md](readme/app-flow/DASHBOARD-BUILDER.md) |
| Import / export | [IMPORT_EXPORT.md](readme/app-flow/IMPORT_EXPORT.md) |
| Permissions | [SPECIAL_PERMISSIONS.md](readme/docs/SPECIAL_PERMISSIONS.md) |
| ERP internal API | [internal-api-imsdata.md](readme/docs/internal-api-imsdata.md) |
| Business flows per module | [module-flow/](readme/module-flow/README.md) |
| Release history | [version-notes/](readme/version-notes/README.md) |
| Migrations | [backend/src/migrations/README.md](../backend/src/migrations/README.md) |

---

## Open items

| Priority | Item |
|----------|------|
| High | Move the Cloudflare API token out of `caddy/Caddyfile` into an environment variable (`{env.CF_API_TOKEN}`) and rotate it. |
| High | Move the Hikvision webhook key (currently hard-coded as `DUMMY_LIVE_KEY`) into `.env`, and check it before an upload is accepted. Update the device configuration at the same time. |
| Medium | Gradually resolve the React Compiler lint errors (`react-hooks/set-state-in-effect`, `react-hooks/refs`). They do not affect the build or runtime. |
| Low | Rename `middleware.js` to `proxy.js` (Next 16 deprecation): `npx @next/codemod@canary middleware-to-proxy .` |