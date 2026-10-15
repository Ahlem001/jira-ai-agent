# AGENTS.md

Guidance for agents working in this repository.

## Commands
- `npm run dev` — starts [`server.ts`](server.ts) (API + Vite middleware) on port **3001** (default, override via `PORT`).
- `npm run build` — bundles client with Vite, server with `esbuild` into `dist/server.cjs`.
- `npm start` — runs the production build (`node dist/server.cjs`).
- `npm run clean` — removes `dist/`.
- `npm run lint` — `tsc --noEmit`.
- No test framework exists.
- `npm run clean` runs `rm -rf dist` (Unix shell) — use an admin PowerShell on Windows (e.g. `Remove-Item -Recurse -Force dist`).

## Setup
- Requires `GEMINI_API_KEY` in `.env` (or injected by AI Studio at runtime).
- Also accepts `APP_URL` for self-referential links.
- `.env*` files are gitignored (except `.env.example`); do not commit them.

## Architecture
- [`server.ts`](server.ts) is a single process: Express API + Vite dev middleware (or static `dist/` in prod).
- All Jira requests go through [`src/lib/jira.ts`](src/lib/jira.ts) → client POSTs to `/api/jira/proxy`.
- The proxy always targets `https://jira.technica-engineering.net` (ignores saved URL).
- Auth: `email` present → Basic, otherwise Bearer.
- Search capped at 1500 issues, `maxResults=50`.
- Analysis state is split: browser `localStorage` (`jira_config`, `issue_feedback`, `jira_notifier_prompt_dismissed`) + [`data/analysis_db.json`](server.ts).
- Vite alias `@` → repo root (not `src`).
- `data/` is excluded from Vite file watching in both dev and production configs.
- `DISABLE_HMR=true` disables HMR and file watching; this is intentional, not a bug.
- `data/analysis_db.json` is auto-created as `{}` on server start if missing.
- `process.env.GEMINI_API_KEY` is also injected at Vite build time via `define` in `vite.config.ts`.
- Jira proxy has a 30-second timeout.
- Server listens on `0.0.0.0` (all interfaces), not just `localhost`.
- `.roo/` directory contains Roo Code rule files (separate tool, not OpenCode).
- Dual AI providers: `@google/genai` + `openai` packages both present.
- Zod v4 (not v3) — relevant if adding new validation schemas.

## Jira & data quirks
- Sprint fields scanned across views: `sprint`, `customfield_10020`, `customfield_10500`. Duplicated in [`src/App.tsx`](src/App.tsx), [`src/components/SprintPlanning.tsx`](src/components/SprintPlanning.tsx), and [`src/components/SprintsAnalysis.tsx`](src/components/SprintsAnalysis.tsx); changing one breaks consistency.
- Story points fallback chain: `customfield_10508` → `customfield_10016` → `customfield_10008` → `customfield_10106`.
- The field list in [`searchIssues()`](src/lib/jira.ts:27) is a contract; adding/removing fields affects all downstream views.
- [`TicketAnalysis.tsx`](src/components/TicketAnalysis.tsx) treats the history array as canonical and caps at 30 entries.

## Access control
- Admin is hardcoded to username `ahleeemdabbous3` (email prefix check). Non-admins are restricted to PI planning / PI analysis / rejection views.
- Non-admin view defaults: `pi_planning`. Admin defaults: `dashboard`.

## UI conventions
- Local `cn()` helper (`twMerge(clsx(inputs))`) is repeated in files — no shared utility, keep the pattern.
- Tailwind CSS v4 (`@import "tailwindcss"`), custom Inter + JetBrains Mono fonts.
- Recharts for charts, Lucide icons, Framer Motion (`motion` package), jsPDF + jspdf-autotable for export.
