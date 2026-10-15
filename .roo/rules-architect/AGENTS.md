# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Architecture rules
- [`server.ts`](server.ts) is not a separate backend; it serves the app, proxies Jira, and persists analysis data.
- Analysis state is intentionally split between browser state and [`data/analysis_db.json`](server.ts); designs that assume a single source of truth will drift.
- The Jira proxy is the only sanctioned network path; browsers never talk to Jira directly.
- Several dashboards depend on the exact Jira field fallback chains in [`src/lib/jira.ts`](src/lib/jira.ts) and [`src/App.tsx`](src/App.tsx).
- Sprint classification is reused across [`src/App.tsx`](src/App.tsx), [`src/components/SprintPlanning.tsx`](src/components/SprintPlanning.tsx), and [`src/components/SprintsAnalysis.tsx`](src/components/SprintsAnalysis.tsx); changing one in isolation will break consistency.
- [`TicketAnalysis.tsx`](src/components/TicketAnalysis.tsx) treats the history array as the authoritative analysis record and limits growth to 30 entries.
- Admin-only surfaces are keyed off the hardcoded username `ahleeemdabbous3`; non-admin flow is not a generic role system.
- `DISABLE_HMR=true` is a structural dev setting, not a runtime toggle to remove.
