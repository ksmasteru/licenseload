# LicenseLoad

Design follow-up, license board, planning imports and capacity reports for the PHOVA design team.

The team shares a few seats of CFX/BladeGen, SolidWorks Flow Simulation, Fluent and Fluent HPC. When every seat is taken, the pump project waiting for it is blocked. LicenseLoad records that, so the shortage can be shown to the company with evidence instead of impressions.

## Design follow-up: where design time goes, and why

The team's valve and pump designs (from the design follow-up workbook, one row per design) live in the app. Each design moves through Calculation & Simulation, 3D Design, 2D Design, Design Review and the Mfg Folder, then PM approval, foundry RFQ and prototype test.

- **My designs** is each engineer's five-minute weekly update: the % of each stage (or NA when a stage does not apply), the forecast finish (with the reason whenever it moves later), the next action and comments. Saving with no change still records the check. **Blocked…** records that work has stopped and why; **Work resumed** ends it.
- **Designs** is the shared tracker: every design with its stage progress, status, planned and forecast finish, days late and what blocks it, as a table or as a plan-versus-actual timeline. Leads import the workbook, add designs and edit plans here. Everything exports to Excel.
- **Where time goes** answers the questions behind the tracker: how late the open designs are, which stage they wait in, how many days were lost to each cause, which designs are stuck longest, and, for leads only, the same per engineer (engineers see their own row).

Reasons come in four groups the team chose: **Reviews & approvals** (design review or committee, PM sign-off), **Inputs & dependencies** (input data, another team, foundry or supplier, test results), **Planning & capacity** (busy on other work, more work than estimated, holiday, organisation change, on hold) and **Tools & rework** (software license, rework after review, technical problem). A license wait joins that license's line on the board and counts once for the design.

**How status is decided** (the tracker's own rules, editable under Settings): progress is the weighted average of the stage % (weights 10/30/30/20/10, NA stages left out); planned % is the time elapsed between planned start and planned finish. Completed when the Mfg Folder is at 100%. Otherwise On hold, Not planned, Upcoming (start ahead and nothing done), Delayed (past the planned finish, forecast more than 5 days late, or 25% behind plan), At risk (forecast late or 10% behind), On track.

**How lost time is measured**: every change is a row in `design_event` (append-only, like the other history tables), with when it was recorded and when it happened. Blocked days are the time between "blocked" and "resumed", by reason; overlapping waits for one design count once. Forecast slips are counted in days, by reason. Time in a stage runs from when the previous stage reached 100% to when this one does. The tracker's per-stage dates are stage start dates and are imported as dated history; where the tracker had no date, the stage is shown as "entered before the import" and left out of the averages. The tracker's report date (Settings sheet) is taken as each imported design's last update, so designs nobody has updated since show as stale. All days are calendar days, as in the tracker.

The license board and planning imports below still work as before.

It answers three questions:

1. **Who is using which license right now, and who is waiting?** The license board: engineers take a seat when they start, release it when they finish, and join a line when it is busy.
2. **Where does the plan need more license time than the seats can give?** Planned load per license per week, from the planning workbook (any column layout).
3. **How much work was blocked, on which projects?** Every wait is recorded with the project and stage it blocked, and summarised in an Excel report with charts.

The **Who’s on what** page puts it together for everyone: each engineer's license use and place in line right now, next to the studies the workbook plans for them this week, grouped by person or by project.

**My tasks** shows each engineer the studies the lead's workbook assigns to them. They press Start, Blocked (choosing the reason: license, input data, review, test results, technical problem or other), Resume and Done. **Assignments** shows the lead every study's status, what blocks it and for how long, and the total blocked time by reason.

**Notifications** (the bell, and desktop notifications if allowed): a license you asked about is free, the license you waited for is yours, "still using it?", your seat was released automatically, and, for leads, someone is blocked.

## Architecture

```
 browser ──► frontend (React 19, Tailwind v4, nginx) ──/api──► backend (Spring Boot 3.4, Java 21) ──► PostgreSQL 16
                                                                    │
                                                                    └──► ingest (Python FastAPI): reads workbooks, writes Excel reports
```

| Part | Folder | Role |
|---|---|---|
| Backend | `backend/` | Auth (JWT + rotating refresh tokens), roles, license board, imports, analytics, reports. Flyway migrations. Prometheus metrics. |
| Ingest | `ingest/` | Stateless. Finds the header row, guesses columns from French or English names, normalises rows, writes the Excel report with native charts. |
| Frontend | `frontend/` | Board, planned load, team timeline, data and imports, reports, settings. |
| Monitoring | `monitoring/` | Optional Prometheus and Grafana (`--profile monitoring`). |

The weekly load rules live in one plain Java class, `backend/.../analytics/LoadCalculator.java`, with no framework code, so they are easy to read and test.

## Run it

Requirements: Docker with Compose.

```bash
cp .env.example .env
# fill in DB_PASSWORD, JWT_SECRET (openssl rand -base64 48) and ADMIN_PASSWORD (10+ characters)
docker compose up --build
```

Open http://localhost:8088 and log in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`.

For a demo with the five engineers from the handed-over data, set `DEMO_USERS=true` and `DEMO_PASSWORD` in `.env` before the first start. They log in as `e001` to `e005`.

With monitoring: `docker compose --profile monitoring up --build`, then Prometheus on :9090 and Grafana on :3000.

A test workbook with French headers, a title row and extra columns is in `ingest/tests/sample_planning.xlsx`.

## Develop

```bash
# database only
docker compose up db

# ingest service (port 8001)
cd ingest && python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt && uvicorn app.main:app --reload --port 8001

# backend (port 8080), pointing at the compose database on 5433
cd backend
DB_URL=jdbc:postgresql://localhost:5433/licenseload DB_PASSWORD=... JWT_SECRET=... ADMIN_PASSWORD=... mvn spring-boot:run

# frontend (port 5173, proxies /api to 8080)
cd frontend && npm install && npm run dev
```

## Configuration

Backend settings are environment variables (see `backend/src/main/resources/application.yml`).

| Variable | Default | Meaning |
|---|---|---|
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | local PostgreSQL | Database connection |
| `JWT_SECRET` | none, required | At least 32 bytes |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL` | `PT15M` / `P7D` | Token lifetimes (ISO-8601) |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | `admin`, none | First admin, created only when the user table is empty |
| `DEMO_USERS`, `DEMO_PASSWORD` | `false` | Create engineers `e001` to `e005` |
| `INGEST_URL` | `http://localhost:8001` | Ingest service |
| `COOKIE_SECURE`, `COOKIE_SAME_SITE` | `false`, `Strict` | Refresh cookie; use `true` behind HTTPS, `None` if the frontend is on another domain |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated, for split deployments |
| `HOURS_PER_DAY` | `8` | Converts effort given in hours to days |

License settings (seats, calendar, reminder and automatic release hours, HPC run limit) are edited on the Settings page by a lead or admin.

Each person's planned studies are found by matching their name in the workbook (accents, dots and capitals are ignored). When the workbook writes a name differently, an admin sets "Name in the planning workbook" under Settings, People. Names in the plan that match no account are listed on the Who’s on what page.

### Deploying like DocuMind (Railway + Vercel)

Deploy `backend/` and `ingest/` as two Railway services with a Railway PostgreSQL, and `frontend/` on Vercel with `VITE_API_URL` set to the backend URL. Because the refresh cookie then crosses domains, set `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=None` and `CORS_ORIGINS` to the Vercel URL. Check with PHOVA before putting engineer names and license data on an external host; the Docker Compose setup also runs on a company server.

## Roles

| Role | Can |
|---|---|
| Engineer | Use the board, see everything else |
| Lead | Also upload workbooks, choose the current plan, edit licenses, release someone else's seat |
| Admin | Also manage people |

## How the board works

- **Take**: only when a seat is free and nobody is waiting. The license row is locked during every change, so two people cannot get the last seat at the same moment.
- **I need it**: joins the line. The wait starts now and is tied to the pump and stage it blocks.
- **Release**: the seat goes straight to the first person in line; their wait ends and is recorded with its length.
- **Reminder**: on office-hours licenses, after `reminderHours` the holder is asked "still in use?". With no answer, the seat is released automatically at `autoReleaseHours`, dated at that moment, and handed over.
- **Run limit**: the HPC shows time left before its run limit (36 hours by default).

## How assignments work

A study is assigned to the person whose name is in its engineer column (matched on "Name in the planning workbook", or the display name). Progress is stored as events (started, blocked with a reason, resumed, done, reopened), so status and blocked time come from the record, not from someone's memory. Tasks are keyed by the workbook's study ID, so their history carries over when a new version of the workbook is uploaded; without an ID column, the key is pump, start date and study name.

Desktop notifications only appear while LicenseLoad is open in a browser tab (it checks every 10 seconds). Notifications when the browser is closed need Web Push or a Teams message; see Next steps.

## How planned load is worked out

Weeks start on Monday. A study takes up every week from the week of its start date to the week of its finish date, and its effort is spread evenly over those weeks. A seat gives 5 working days a week on office hours, or 7 on a 24/7 calendar.

- **Overbooked**: planned days are more than the seats can give.
- **More studies than seats**: studies overlap, but the planned days still fit.
- Studies without effort count as present but add no days; the app says how many there are.

## Why the records can be trusted

- `board_event`, `task_event`, `import_batch` and `study` are append-only. A database trigger rejects any update or delete, whatever the application does.
- Each import keeps the uploaded file's SHA-256, its sheet, header row and column mapping. Earlier imports stay available and can be made current again.
- Reports name the file and fingerprint they were built from.
- Refresh tokens are stored as hashes. Using a token that was already rotated revokes that whole login.

## API (all under `/api`, JSON, `Authorization: Bearer <token>`)

| Method and path | What it does |
|---|---|
| `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me` | Login and session |
| `GET /board` | Licenses with holders and waiting lines |
| `POST /board/licenses/{id}/take`, `/wait` | Body `{pump, stage}` |
| `POST /board/sessions/{id}/release`, `/keep` | Release a seat, answer the reminder |
| `POST /board/waits/{id}/leave` | Leave the line |
| `GET /board/events?from&to&limit` | Activity log |
| `GET /overview` | Everyone's current license use and place in line, with their planned studies this week |
| `POST /board/licenses/{id}/watch`, `DELETE` the same | Be told when a busy license is free |
| `GET /tasks/mine` | Studies the current workbook assigns to me, with status and history |
| `GET /tasks` | Every assignment, for leads |
| `POST /tasks/events` | `{taskKey, action: START, BLOCK, RESUME, DONE or REOPEN, reason, note}` |
| `GET /notifications`, `POST /notifications/{id}/read`, `/notifications/read-all` | Inbox |
| `GET /designs` | Every design with status, stage progress, blocked time and time in stage |
| `GET /designs/{id}` | One design with its full history |
| `POST /designs/{id}/update` | Weekly update `{pct: {CALC: "0.5", MFG: "NA"}, forecastFinish, forecastReason, forecastNote, nextAction, comment}` |
| `POST /designs/{id}/block`, `/unblock` | `{reason, note, since}`; reasons in `GET /designs` `meta.reasons` |
| `PUT /designs/{id}/plan`, `POST /designs` | Plan changes and new designs, for leads (a baseline change needs a note) |
| `GET /designs/analysis?from&to&category` | Where time goes: totals, time lost by reason, stages, stuck designs, people (leads) |
| `GET /designs/export.xlsx` | The same as an Excel workbook (Summary, Designs, People for leads, History) |
| `POST /designs/import/preview`, `/designs/import` | Multipart `file`: the design follow-up workbook |
| `GET`, `PUT /designs/settings` | Status thresholds and stage weights |
| `POST /imports/preview` | Multipart `file` (optional `sheet`, `headerRow`): sheets and guessed columns |
| `POST /imports` | Multipart `file`, `sheet`, `headerRow`, `mapping` (JSON field to column index) |
| `GET /imports`, `POST /imports/{id}/activate` | Import history, choose the current plan |
| `GET /studies` | Studies of the current plan |
| `GET /analytics/load?from&to` | Planned weekly load per license |
| `GET /analytics/waits?from&to` | Time lost waiting, by license, project and engineer |
| `GET /reports/capacity.xlsx?from&to&license` | Excel report with charts |
| `GET/POST/PATCH /licenses`, `/users` | Settings (lead or admin; users admin only) |

Errors are RFC 7807 problem details; `detail` is written to be shown to the person as is.

## Tests and status

| Part | Status |
|---|---|
| Ingest | `cd ingest && pytest`: 9 tests pass (header detection, French and English columns, dates, units, normalisation, report with charts). |
| Load rules | `LoadCalculatorTest` reproduces the browser prototype on the 12 sample studies (CFX overbooked on 19 Jan and 6 Apr 2026, overlap on 14 Sep). Verified by compiling the class on its own. |
| Frontend | `npm run build` passes with strict TypeScript. Every page was checked against realistic API responses. |
| Backend | **Not yet built with Maven.** The code passed a syntax check but was written without access to the Spring libraries, so expect small fixes on the first `mvn package`. Integration tests with Testcontainers are the next step. |

## Next steps

1. Build and run the backend; fix anything the first compile finds.
2. Load the real planning workbook and confirm seats, dates (days or weeks) and effort units with E-001.
3. If IT can export license server (FlexNet) logs, import their checkout and DENIED lines as measured evidence alongside the board.
4. Live updates with server-sent events, and Web Push or Teams messages so notifications arrive with the browser closed.
5. Integration tests for the board's concurrency and the append-only triggers.
