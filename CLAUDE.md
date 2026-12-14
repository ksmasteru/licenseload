# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

LicenseLoad is an internal app for the PHOVA hydraulic design team. It covers four things: design follow-up (valve and pump designs, stage progress, and where and why time is lost), a license board (the team's few shared seats of CFX/BladeGen, SolidWorks Flow Simulation, Fluent and Fluent HPC), planning-workbook imports, and Excel capacity reports. `README.md` is the functional spec. It holds the status rules, how lost time and planned load are measured, how the board behaves, and the full API table. Read it before changing behaviour, and update it when behaviour changes.

## Commands

Full stack (Docker): `cp .env.example .env`, fill in `DB_PASSWORD`, `JWT_SECRET` (32+ bytes) and `ADMIN_PASSWORD` (10+ chars), then `docker compose up --build`. The app is on http://localhost:8088. Set `DEMO_USERS=true` and `DEMO_PASSWORD` before the first start to create the engineers `e001`–`e005`.

Local development, one process per service:

```bash
docker compose up db                     # PostgreSQL on host port 5433

cd ingest && python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt && uvicorn app.main:app --reload --port 8001

cd backend   # port 8080
DB_URL=jdbc:postgresql://localhost:5433/licenseload DB_PASSWORD=... JWT_SECRET=... ADMIN_PASSWORD=... mvn spring-boot:run

cd frontend && npm install && npm run dev   # port 5173, proxies /api to :8080
```

Tests and checks:

```bash
cd ingest && pytest                                   # all ingest tests
cd ingest && pytest tests/test_tracker.py -k <name>   # one test
cd ingest && python tests/make_sample_design_tracker.py --today 2026-12-14   # rewrite the sample tracker workbook

cd backend && mvn test                                # all backend unit tests
cd backend && mvn test -Dtest=DesignRulesTest         # one class (or -Dtest=DesignRulesTest#method)

cd frontend && npm run typecheck                      # strict TS; npm run build also type-checks
cd frontend && npm test                               # Vitest, tests in frontend/tests/
cd frontend && npx vitest run tests/demo-server.test.ts -t "<name>"   # one test

cd frontend && npm run build:demo                     # design pages demo → frontend/dist-demo/
```

Put new tests in the matching tracked folder: `frontend/tests/`, `ingest/tests/` or `backend/src/test/`. Never leave them only outside the repo or in an ignored path. The frontend has no linter. The repo has no Maven wrapper. `docker compose build backend` compiles the backend without a local Maven, but it skips tests. The README says the backend was written without compiling against Spring, so the first real Maven build may need small fixes.

## Architecture

```
browser → frontend (React 19, Vite, Tailwind v4; nginx in Docker) ─/api→ backend (Spring Boot 3.4, Java 21) → PostgreSQL 16
                                                                         └→ ingest (FastAPI): reads workbooks, writes .xlsx reports
```

### Excel goes through the ingest service

The backend never reads or writes Excel itself. `backend/.../importer/IngestClient.java` sends uploaded files to ingest as multipart requests and gets JSON back. It also posts JSON to ingest and gets `.xlsx` bytes back.
- `/parse` and `/normalize` handle the planning workbook. `ingest/app/excel.py` finds the header row and guesses columns from French or English names.
- `/tracker/parse` handles the design follow-up workbook (`ingest/app/tracker.py`).
- `/report/capacity` and `/report/designs` build reports with native charts (`report.py`, `design_report.py`).

Ingest is stateless. A new Excel feature needs an endpoint in `ingest/app/main.py` and a matching method in `IngestClient`. Reference data (engineer codes, pump codes and stages) lives in `backend/src/main/resources/reference.json`, is loaded by `ReferenceData`, and is sent to ingest for normalisation.

### Backend layout

The backend has one package per feature: `board`, `design`, `importer`, `license`, `task`, `analytics`, `report`, `overview`, `notification`, `auth`, `user`, `security`. Each package holds a Controller, a Service, `*Dtos` (records), `*Enums`, and JPA entities with their repositories.

The domain rules live in plain Java classes with no Spring code, and the unit tests call them directly without a Spring context. Put new rule logic in these classes and keep the services thin:
- `analytics/LoadCalculator`: planned load per license per week.
- `task/TaskTimeline`: task status and blocked time, derived from task events.
- `design/DesignRules`: design progress, planned %, status and days late. Thresholds and stage weights come from the `design_settings` table and are editable on the Settings page.
- `design/DesignHistory`: replays design events into blocked periods, forecast slips and time spent in each stage.

### History tables are append-only

`board_event`, `task_event`, `design_event`, `import_batch`, `study` and `design_import` have a Postgres trigger (`forbid_change()` in `V1__schema.sql`) that rejects UPDATE and DELETE. The app derives current state and every report from these events. To change state, insert a new event; code that updates or deletes these rows fails at runtime. Flyway owns the schema (`ddl-auto: none`). Add a new `V{n}__*.sql` file for each schema change and never edit an applied migration.

### Imports and versions

Each planning import keeps the file's SHA-256, its sheet, header row and column mapping. `app_state.active_import_id` points to the current plan, and earlier imports can be made current again. Tasks are keyed by the workbook's study ID, or by pump, start date and study name when there is no ID column, so their history survives a re-upload. People are matched to workbook names with accents, dots and case ignored, or by their "Name in the planning workbook" setting. The design tracker is imported once to seed the data. After that, engineers update designs in the app.

### Cross-cutting conventions

- **Time**: inject the `java.time.Clock` bean (`config/ClockConfig`) instead of calling `Instant.now()` or `LocalDate.now()`, so tests can fix the time. JDBC runs in UTC.
- **Errors**: throw `common/ApiException` (`notFound`, `conflict`, `badRequest`, `forbidden`). `GlobalExceptionHandler` turns it into an RFC 7807 `ProblemDetail`, and the frontend's `errorMessage()` shows `detail` to the user exactly as written. Write those messages as plain sentences for engineers.
- **Auth**: the backend is stateless. The JWT access token travels in the `Authorization` header and the frontend keeps it in memory only. The refresh token is an HttpOnly cookie scoped to `/api/auth`. It is rotated on every use and stored as a hash, and reusing an old one revokes the whole login. `frontend/src/lib/api.ts` retries once on a 401, sharing a single refresh call.
- **Roles**: `ENGINEER`, `LEAD`, `ADMIN`. Endpoints for leads use `@PreAuthorize("hasAnyRole('LEAD','ADMIN')")`. `App.tsx` also hides routes by role (`canManage`, `isAdmin`), but only the backend check enforces access. Per-engineer performance figures are for leads and admins; engineers see only their own row.

### Frontend

`pages/` has one file per route, and routes are defined in `App.tsx`. `lib/types.ts` mirrors the backend DTOs by hand, so update it whenever a DTO changes. Domain helpers live in `lib/` (`designs.ts`, `tasks.ts`, `weeks.ts`, `format.ts`). Server state goes through TanStack Query, which polls for live data: about every 5 s on the board and 10 s for notifications. The app has no SSE or WebSockets. Set `VITE_API_URL` only when the API is on another origin.

### Design pages demo

`frontend/demo/` builds a demo of the real My designs, Designs and Where time goes pages that needs no server. `vite.demo.config.ts` swaps `src/lib/api.ts` for `demo/api.ts`, whose requests are answered in the browser by `demo/server.ts`. That file generates a made-up plan relative to today and repeats the backend logic: `DesignRules`, `DesignHistory`, the views in `DesignService` and `DesignAnalysisService`. When those backend classes change, update `demo/server.ts` to match. `frontend/tests/demo-server.test.ts` checks the generated plan and the rules.

### Deployment

`docker-compose.yml` is for local use (port 8088, DB on 5433). `docker-compose.server.yml` runs on a shared company server behind a Cloudflare tunnel, with ports bound to 127.0.0.1 (4275 for the web app, 5435 for Postgres). Those ports were chosen to avoid the other apps on that machine, and its header comment lists the ports already taken, so read it before changing any port. Behind HTTPS, `CORS_ORIGINS` must be the public address.
