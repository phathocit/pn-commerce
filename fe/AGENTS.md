<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

Also follow the repository-level `AGENTS.md`. For frontend data loading and API mutations, follow [the PNTECH frontend data-fetching rule](.agents/rules/api-fetching-rule.md) together with the installed Next.js documentation; the rule is scoped guidance, not a blanket requirement to put every GET on the server or every mutation in a Server Action.
