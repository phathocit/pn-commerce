# PNTECH Agent Instructions

## Project architecture

- This repository contains the PNTECH e-commerce application: `fe/` is the Next.js App Router frontend and `be/` is the NestJS API using Prisma and PostgreSQL.
- Read the relevant source, existing project notes, and nearby patterns before changing code. Treat the implementation as the source of truth when older notes conflict; correct a note only after confirming the current behavior.
- Keep changes scoped to the requested outcome. Preserve unrelated user changes and inspect `git status` before editing or using Git operations.

## Frontend (`fe/`)

- Follow `fe/AGENTS.md` and its linked data-fetching rule. Before changing Next.js code, read the relevant documentation shipped in `fe/node_modules/next/dist/docs/` for the installed version.
- Prefer Server Components for initial public page reads when server rendering, SEO, or metadata benefits. Use Client Components when a flow needs interaction, browser APIs/state, authentication in the browser, realtime updates, or client-side filtering/pagination.
- The NestJS API is the domain backend. Use the existing FE API helpers and proxy conventions for API reads and mutations. Do not move existing mutations to Next.js Server Actions by default; choose a Server Action only when it fits the feature and preserves authentication, authorization, validation, error handling, and the NestJS domain boundary.
- Use `generateMetadata` for dynamic pages where page-specific metadata is required. Follow the installed Next.js guidance for `next/image`, `next/link`, caching, and revalidation.

## Backend (`be/`)

- Follow the existing NestJS module structure: keep transport concerns in controllers/DTOs and business rules in services; use Prisma through the established database infrastructure.
- Preserve authentication, RBAC, data-access boundaries, audit behavior, and transaction/concurrency guarantees in affected flows.
- Do not run destructive database operations, reset data/volumes, or perform imports/seeds unless the user explicitly authorizes that operation and the target has been checked.

## Verification and operations

- Choose checks appropriate to the change and report exactly what ran and its result. Do not claim checks passed unless they were executed.
- Do not expose secrets or copy real credentials into code, docs, logs, or examples.
- Do not deploy to production without an explicit request. Review the diff and deployment target before any requested release action.
- Do not create duplicate project status or handoff documents when a canonical one already exists.
