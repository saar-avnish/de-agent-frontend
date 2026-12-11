# DE-Agent Frontend

Web workbench for the DE-Agent pipeline: edit the `planner.json` contract, run the gated
pipeline, trace model lineage, review checks, and promote a passing run to production.
Talks to [`de-agent-backend`](../de-agent-backend) over its REST API.

Stack: React 18, TypeScript (strict), Vite 5, Monaco, ReactFlow + Dagre.
Tooling: ESLint 9 (flat config), Prettier, Vitest.

## Getting started

Requires Node 22+ (`.nvmrc` pins the version CI uses).

```bash
npm ci
cp .env.example .env      # then adjust as needed
npm run dev               # http://localhost:3000, proxies /api and /health to the backend
```

## Scripts

| Script                                      | What it does                                           |
| ------------------------------------------- | ------------------------------------------------------ |
| `npm run dev`                               | Vite dev server with HMR                               |
| `npm run build`                             | Typecheck, then production bundle into `dist/`         |
| `npm run preview`                           | Serve the built bundle locally                         |
| `npm run typecheck`                         | `tsc` for the app (`tsconfig.json`) and Vite config    |
| `npm run lint` / `lint:fix`                 | ESLint, zero warnings allowed                          |
| `npm run format` / `format:check`           | Prettier write / verify                                |
| `npm test` / `test:watch` / `test:coverage` | Vitest unit tests                                      |
| `npm run check`                             | Everything CI gates on: typecheck, lint, format, tests |

## Project structure

Code is grouped by feature. Each feature folder exposes its public API through an `index.ts`;
import from the folder (`../lineage`), not from files inside another feature.

```
src/
├── main.tsx, App.tsx       entry point and root component
├── api/client.ts           typed REST client + upstream-context headers
├── config/                 Monaco theme, RBAC permission mirror, Stage 4 rules
├── components/             shared, feature-agnostic UI (DataTable, ConfirmModal, GuardedButton)
├── features/
│   ├── workspace/          app shell: header, run progress, execution strip, workspace popover
│   ├── files/              Files drawer: project tree, upload/format/reset actions
│   ├── editor/             tabs, Monaco editor, Checks view, Inspector, Stage 4 card
│   ├── lineage/            project DAG and focused model lineage (graphUtils.ts is pure logic)
│   └── runtime/            dbt runtime and execution log modals
├── styles/                 global tokens and app-level CSS
├── types/                  DTOs mirroring the backend schemas
├── utils/                  small shared helpers
└── test/                   test fixtures and helpers
```

Tests sit next to the code they cover (`*.test.ts`). Pure logic runs in Node; files that need
a DOM opt in with a `// @vitest-environment jsdom` header.

## Configuration

Copy `.env.example` to `.env`. All variables are read at build time.

| Variable               | Default                                | Purpose                                                                  |
| ---------------------- | -------------------------------------- | ------------------------------------------------------------------------ |
| `VITE_API_BASE_URL`    | _(empty: same-origin `/api`)_          | Backend base URL; the dev server also proxies `/api` and `/health` to it |
| `VITE_DEFAULT_ROLE`    | `admin`                                | Initial role for the Upstream Context switcher                           |
| `VITE_DEFAULT_USER_ID` | `ide-user`                             | Sent as `X-User-Id`                                                      |
| `VITE_UPSTREAM_CHAIN`  | `portal-gateway -> orchestrator-agent` | Sent as `X-Upstream-Chain`                                               |
| `VITE_ALLOWED_DOMAINS` | `*`                                    | Sent as `X-Allowed-Domains` (CSV, `*` = all)                             |

There is no login. The backend authorizes on upstream identity headers. In production the
gateway in front of this app must set them and strip any copies a client sends; the in-app
role switcher exists for testing.

## Docker

The image builds the bundle, then serves it from nginx, which proxies `/api` and `/health`
to the backend.

```bash
docker build -t de-agent-frontend .
docker run -p 8080:80 -e BACKEND_URL=http://host.docker.internal:8000 de-agent-frontend
```

| Runtime variable | Default               | Purpose                                   |
| ---------------- | --------------------- | ----------------------------------------- |
| `BACKEND_URL`    | `http://backend:8000` | Where nginx forwards `/api` and `/health` |

The container answers `GET /healthz` for liveness checks.

## CI

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests: install, typecheck,
lint, format check, unit tests, build, and a Docker image build.
