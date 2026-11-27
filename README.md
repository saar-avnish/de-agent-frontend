# Data Engineering Agent — Frontend Console (`de-agent-frontend`)

Standalone React + TypeScript developer console for the Data Engineering (DE) Agent Stage 1–2 platform.

---

## Architecture

- **Stateless View Layer:** Zero browser `localStorage` or `sessionStorage`; all execution telemetry and artifacts sync from the backend REST API (`src/services/api.ts`).
- **Page 1 (`src/pages/PlanStudioPage.tsx`):** Author or upload `planner.json` contracts, format JSON, preview inferred GoF materialization strategies and dbt 1.8+ TDD fixtures, and trigger Stage 1 &rarr; Stage 2 execution.
- **Page 2 (`src/pages/GateMonitorPage.tsx`):** Single-viewport (`100vh`) zero-overflow master-detail workbench:
  - Fixed top telemetry bar with Execution ID copy/lookup, status badge, runtime, and compact Stage 1 &rarr; Stage 2 stepper.
  - Left pane (`40%`): Non-expanding Gate 1 & Gate 2 selector cards above a scrollable, word-wrapped diagnostics and GoF trace inspector.
  - Right pane (`60%`): Category filter bar (`All`, `SQL`, `YAML`, `Manifest`, `Logs`), file selector tabs/dropdown, and single-active-file bounded code viewport (`overflow: auto`) with sticky copy header.
- **Modal-Only Setup (`src/components/DbtInitModal.tsx`):** Accessible modal launched from `Navbar.tsx` to configure target warehouse dialects (`duckdb :memory:`, `bigquery`, `snowflake`) and run runtime verification (`POST /api/dbt/init`).

---

## Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://127.0.0.1:8000` | Backend FastAPI gateway base URL (used by `src/services/api.ts` and Vite dev proxy in `vite.config.ts`). |

---

## Installation & Running

```bash
npm install
npm run dev       # Starts Vite dev server at http://localhost:3000
npm run build     # Type-checks with tsc and builds production bundle into dist/
```
