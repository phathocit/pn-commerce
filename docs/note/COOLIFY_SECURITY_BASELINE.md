# PNTECH security baseline for Coolify

This note preserves security principles from the legacy deployment configuration. It is a baseline for the future Coolify setup, not a copy of the old Nginx or host configuration. Validate each setting against the selected Coolify version and deployment architecture.

## Network exposure

- Expose the storefront through Coolify's proxy and the approved PNTECH domain.
- Keep PostgreSQL, Redis, and the NestJS API on private application networks. Do not publish database or cache ports to the Internet.
- Route API, media, and Socket.IO traffic through the intended application proxy path. Confirm WebSocket upgrade handling and backend reachability without exposing the backend directly.
- Keep object storage private where possible. If product media must be public, expose only the required read path or use appropriately scoped public-read policy; keep administrative consoles private.

## Credentials and application access

- Store production secrets in Coolify's protected environment-variable or secret mechanism; never commit them or put real values in example files.
- Use separate least-privilege database and object-storage credentials for the application. Do not give runtime services database-owner or storage-root credentials.
- Use distinct credentials and storage for development, staging, and production. Rotate credentials if they are exposed or their ownership changes.
- Enable secure, HTTP-only authentication cookies when HTTPS is active. Configure trusted origins and callback URLs for the actual PNTECH domain.

## Container and proxy hardening

- Preserve container hardening where the application supports it: drop unnecessary capabilities, disable privilege escalation, and use a read-only root filesystem with narrowly scoped writable temporary/cache mounts.
- Trust forwarded client-IP and HTTPS headers only from the actual Coolify proxy or explicitly trusted upstream proxies. Do not carry over the legacy Cloudflare or LAN IP allowlist without verifying the new network path.
- Apply request-size and connection/rate limits at the trusted edge where appropriate, including WebSocket limits. Do not rely on client-supplied forwarding headers for identity or rate-limit keys.

## Logs and data lifecycle

- Avoid logging query strings, credentials, tokens, or unnecessary personal data. Set a defined retention period and restrict access to logs.
- Treat persistent database and media volumes as data, not backups. Configure backups and verify restoration before relying on them.
- Run schema migrations only against the intended PNTECH database after verifying the target and backup. The legacy migration checksum warning remains relevant; do not apply the clean-bootstrap migration to an existing VNXTECH database without an explicit reconciliation plan.

## Deployment review checklist

- Confirm public domains, TLS, trusted proxy path, and allowed origins.
- Confirm only intended public routes and ports are exposed.
- Confirm production secrets, least-privilege service accounts, and storage policies.
- Confirm migration target, backup freshness, and restore procedure.
- Confirm health checks, log retention, and post-deploy authentication/API/media/WebSocket behavior.
