# Coolify deployment draft

This is a new deployment definition. Keep `docker-compose.local.yml` for local development; this stack starts with a separate, empty PNTECH database and fresh MinIO volume.

## Coolify resource

- Create a Git-based Docker Compose Application from the repository root, use `compose.coolify.yml`, and keep the normal Coolify-managed Compose deployment mode (not Raw).
- Set the deployment branch explicitly. Keep Base Directory at the repository root so the Docker build contexts and `ops/coolify` bind mounts resolve.
- After Coolify parses the Compose services, add the storefront domain to service `fe`, internal port `3000`.
- Add the same hostname with path `/socket.io` to service `be`, internal port `3000`. Coolify supports service-specific path-prefix routing; confirm Socket.IO connects over WebSocket after deployment.
- Keep the integrated Coolify proxy enabled. Do not add host `ports:` mappings.
- Do not expose database, Redis, MinIO API, MinIO Console, or the BE root publicly.

## Required Coolify variables

- `PUBLIC_SITE_URL`: final HTTPS origin without a trailing slash.
- `POSTGRES_ADMIN_PASSWORD`, `POSTGRES_APP_PASSWORD`: separate passwords. Use a long URL-safe value for `POSTGRES_APP_PASSWORD` (`A-Z`, `a-z`, `0-9`, `_`, `-`) because Compose uses it in `DATABASE_URL`.
- `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_APP_ACCESS_KEY`, `MINIO_APP_SECRET_KEY`: distinct credentials. Use alphanumeric characters, `_`, or `-` for MinIO root user/password because the health check builds an `MC_HOST_local` URL from them. The app key is scoped to the `pntech` bucket; do not use MinIO root credentials in BE.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`: each at least 32 characters.
- `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`, `MAIL_PASSWORD`, `MAIL_FROM`: production SMTP settings.
- `GOOGLE_CLIENT_ID`: Web OAuth client ID. The Compose file derives the legacy callback URL from `PUBLIC_SITE_URL`; the current login flow uses Google Identity Services with a JavaScript callback, so configure the domain as an Authorized JavaScript origin. A redirect URI is not used by this flow.
- `TELEGRAM_CONFIG_ENCRYPTION_KEY`: stable 64-character hexadecimal key. The backend uses it to encrypt stored integration secrets, including the initial SMTP password and credentials configured through Admin. Keep it in Coolify backups and preserve it across redeploys and database restores; rotating it without re-encrypting stored values makes those values unreadable.

### If using a personal Gmail account for sending

Set `MAIL_HOST=smtp.gmail.com`, `MAIL_PORT=465`, `MAIL_SECURE=true`, and use the Gmail address for both `MAIL_USER` and `MAIL_FROM` (for example, `PNTECH <your-address@gmail.com>` for `MAIL_FROM`). Put a Google App Password in `MAIL_PASSWORD`, not the account's normal password. Google requires 2-Step Verification before an App Password can be created; keep this value private and enter it directly in Coolify. Google may revoke App Passwords when the account password changes.

The Compose file sets `PNTECH_DEMO_MODE=false`; do not change it for production. Optional values include `AI_PROVIDER`, `OPENROUTER_MODEL`, `OPENROUTER_BASE_URL`, token expiry/grace settings, and `LEGACY_CATEGORY_REDIRECT_STATUS`. Do not enable test catalog seeding in production. VNPay credentials can be configured from Admin settings after first sign-in; complete and test the production merchant setup before offering online payment.

## First deployment

1. Enter all required Coolify variables and confirm the HTTPS hostname, Git branch, repository root, and new empty database volume.
2. Deploy the Compose resource. `postgres-init` creates or updates the app role after PostgreSQL is healthy; `db-migrate` applies Prisma migrations; `minio-init` creates the private bucket and scoped app account before BE starts. The initialization commands and bucket policy are embedded in `compose.coolify.yml`, avoiding host file bind mounts for one-shot setup jobs.
3. Create the initial administrator once. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (at least 16 characters), then run `seed-admin` with the `bootstrap` profile from the Coolify resource's deployment directory. Do not run it on every deploy: the seed updates the admin password to the configured value.
4. Verify the storefront, sign-in, API requests, image upload/read/delete, and Socket.IO over WebSocket. Configure and test regular PostgreSQL and MinIO backups before storing real business data.

Coolify's current documentation supports assigning a Compose service, internal port, and path prefix to each domain route. The expected routes here are `/` to `fe:3000` and `/socket.io` to `be:3000`. [Coolify Domains](https://coolify.io/docs/core/networking/domains), [Docker Compose applications](https://coolify.io/docs/applications/builds/docker-compose).

## MinIO maintenance note

The pinned MinIO Community version is built and published by Coollabs from the last upstream Community release. MinIO Community is no longer maintained upstream; this deployment has no upstream security-update path. The MinIO data volume is single-node storage, so it needs a separate tested backup.
