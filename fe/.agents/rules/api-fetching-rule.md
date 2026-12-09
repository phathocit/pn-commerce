---
description: "PNTECH frontend data fetching and API interaction guidance"
---

# Frontend data fetching and API interaction

This rule applies to `fe/` and complements `fe/AGENTS.md` and the installed Next.js documentation. The frontend uses NestJS as its domain API; follow the existing helpers and route/proxy conventions.

## Initial rendering and public data

- Prefer a Server Component for the initial read of public pages when server rendering, SEO, or page metadata benefits from it.
- Use the existing server-side API/cache helpers where available. Select caching and revalidation based on freshness requirements; do not assume every GET should be cached.
- Dynamic public pages that need page-specific SEO should provide `generateMetadata()` using data that has been validated for that route.

## Interactive and browser-dependent flows

- Use Client Components and the existing `browserApi` helpers when the flow needs event handlers, local/browser state, authentication handled in the browser, realtime updates, or data that loads in response to user interaction (for example search, filters, pagination, chat, cart, or PC Builder).
- Keep client components as focused as practical, but do not move interactive data fetching to the server solely to satisfy a blanket GET rule.
- Do not expose secrets or server-only credentials to browser code.

## Mutations and the NestJS boundary

- Send business mutations to the existing NestJS API through the established FE API helpers. Keep business validation and state changes in the NestJS modules/services.
- Next.js Server Actions are optional UI transport mechanisms, not a default replacement for NestJS endpoints. Use one only when the feature benefits from it and it preserves authentication, authorization, validation, error handling, and the NestJS domain boundary.
- Treat every mutation entry point as requiring server-side validation and authorization; client-side validation is for user feedback and does not replace backend checks.

## Next.js conventions

- Read the relevant documentation from the installed Next.js version before implementing framework-specific behavior, and heed its deprecation notices.
- Use `next/image` and `next/link` where appropriate, following the installed version's usage requirements such as image sizing.
