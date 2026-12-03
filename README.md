# Data Engineering Agent — IDE Workbench (`de-agent-frontend`)

Full-viewport (`100vh`) IDE-grade dbt workbench modeled on modular 3-pane IDE architecture (**Monaco Editor + ReactFlow/Dagre Medallion Lineage + Contextual Contract Inspector + Runtime/Log Modals**), wired strictly to `de-agent-backend` Stage 1 & Stage 2 REST APIs.

---

## IDE Architecture (`src/`)

- **`src/config/api.ts` & `vite.config.ts`**: Single typed REST HTTP client reading `import.meta.env.VITE_API_BASE_URL` with `/api` & `/health` dev proxy fallback.
- **`src/config/monaco.ts`**: Custom `"de-agent-dark"` Monaco Editor theme and JSON/YAML/SQL language configuration.
- **`src/components/main/`**:
  - `MainLayout.tsx`: Top command bar (health pill, execution lookup, Gate 1 & Gate 2 badges, runtime trigger, CLI logs trigger, `Run Stage 1 → 2` button) + 3-pane IDE layout.
  - `uiState.ts`: Persists sidebar collapse, inspector visibility, and active view mode (`code | lineage | diagnostics`) in `localStorage`.
  - `sidebar/`: Left collapsible Project Explorer (`260px`) with `SidebarActions` (`Upload JSON`, `Format`, `Reset`, `Refresh`) and searchable `FileTree` pinning `blueprint/planner.json` above synthesized dbt artifacts.
  - `LogResultModal.tsx` & `ConfirmModal.tsx`: Interactive CLI stdout/stderr + GoF trace modal and blueprint overwrite confirmation modal.
- **`src/components/editor/`**:
  - `editor/`: Multi-tabbed IDE center workbench (`Code`, `Lineage`, `Gate Diagnostics`), file breadcrumb header with Copy/Download actions, and live Monaco Editor for `planner.json` + read-only artifact inspection.
  - `GraphView.tsx`: Full-project ReactFlow + Dagre Medallion DAG (`Sources -> Bronze -> Silver -> Gold -> Platinum`) with DFS cycle detection.
  - `LineageGraph.tsx`: Focused model upstream/downstream lineage graph with red cycle path highlighting.
  - `DataTable.tsx`: Structured diagnostic tables for GoF Gate Chain execution, GoF strategy routing, PII governance, and Blast Radius audit.
  - `MetadataSidebar.tsx`: Right collapsible Contextual Inspector (`300px`) displaying active model/source GoF strategy, grain keys, SCD Type-2 metadata, column tests, PII classification, and dbt 1.8+ `unit_tests`.
- **`src/components/dbt/DbtInitModal.tsx`**: Modal dialog to configure warehouse dialect (`duckdb`, `bigquery`, `snowflake`), server artifact storage (`memory`, `s3`, `gcs`), and execute ephemeral runtime verification (`POST /api/dbt/init`).

---

## Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://127.0.0.1:8000` | Backend FastAPI gateway base URL. |

---

## Installation & Running

```bash
npm install
npm run dev       # Starts Vite dev server at http://localhost:3000
npm run build     # Type-checks with tsc and builds production bundle into dist/
```
