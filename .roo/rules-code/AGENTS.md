# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Code mode rules
- Use [`src/lib/jira.ts`](src/lib/jira.ts) for all Jira access; never call Jira directly from components.
- Preserve the Jira field fallbacks in [`searchIssues()`](src/lib/jira.ts): story points, sprint data, and labels are read from multiple custom fields.
- Keep sprint parsing in [`src/App.tsx`](src/App.tsx), [`src/components/SprintPlanning.tsx`](src/components/SprintPlanning.tsx), and [`src/components/SprintsAnalysis.tsx`](src/components/SprintsAnalysis.tsx) aligned; each scans `sprint`, `customfield_10020`, and `customfield_10500`.
- Do not assume [`JiraConfig.url`](src/types/jira.ts) controls the server target; [`server.ts`](server.ts) always proxies to the fixed Jira host.
- When changing analysis saves, preserve both `localStorage` sync and the POST to [`/api/analysis`](server.ts).
- [`TicketAnalysis.tsx`](src/components/TicketAnalysis.tsx) expects history-first storage; top-level root cause/action plan are secondary.
- Keep the `@` alias pointing at the repo root as configured in [`tsconfig.json`](tsconfig.json) and [`vite.config.ts`](vite.config.ts).
- The local `cn()` helper pattern is repeated in multiple files; do not introduce a new shared helper unless you are refactoring all callers.
- `DISABLE_HMR=true` is a deliberate dev override, not a bug to remove.
