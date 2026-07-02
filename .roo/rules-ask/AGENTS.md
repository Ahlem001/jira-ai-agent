# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Ask mode context
- [`README.md`](README.md) is minimal; the source is the real documentation for behavior and constraints.
- [`server.ts`](server.ts) is both API server and Vite host, so runtime behavior differs from a static Vite app.
- The Jira base URL is hardcoded in [`server.ts`](server.ts); the stored URL in config is mostly for display links.
- [`src/App.tsx`](src/App.tsx) is the orchestration layer; most features are derived from its memoized views and duplicated helper logic.
- Sprint handling and Jira field fallbacks are spread across multiple components; file names suggest separation, but the data model is shared.
- No test framework was found, so answers about testing should mention the absence of a repo-defined test command.
