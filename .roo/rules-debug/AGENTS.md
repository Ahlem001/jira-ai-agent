# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Debug mode rules
- Start with [`server.ts`](server.ts) when a Jira request fails; it owns auth, timeout, and HTML-error translation.
- Jira auth switches on `email`: Basic auth when present, Bearer otherwise.
- If Jira returns an HTML login/firewall page, the proxy rewrites it to `"Jira Connection Error"`; inspect the server response body, not just the status.
- When local analysis looks stale, check both [`data/analysis_db.json`](server.ts) and browser `localStorage` keys `jira_config` / `issue_feedback`.
- If HMR or file watching disappears, check `DISABLE_HMR=true` before touching [`vite.config.ts`](vite.config.ts).
- Jira search timeouts are set to 30s and capped at 1500 results; slow "missing data" bugs can just be pagination or timeout issues.
- No test runner exists, so use `npm run lint` and the dev server instead of searching for a hidden single-test command.
- Missing sprint or estimate data usually means one of the fallback fields changed, not that the UI logic broke.
