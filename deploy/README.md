# VNX Docker deployment

> Legacy VNXTECH deployment reference. PNTECH public domain, TLS/DNS and provider integrations are still pending; do not use the VNXTECH URLs below for a PNTECH release. Current rebrand status: `docs/note/REBRAND-PNTECH-STATUS.md`.

Public URL: https://tmdt.vnxtech.vn

Traffic: public mapping / Cloudflare -> host Nginx (80 or 192.168.10.182:3000) -> FE Docker. FE proxies `/api/v1/*` to `be:3000` and `/media/*` to the MinIO public bucket. Nginx forwards `/socket.io/` to BE on `127.0.0.1:3002` for authenticated chat realtime; the backend is not published on a public interface. Socket.IO accepts at most 32 simultaneous connections per client IP. PostgreSQL, Redis, and MinIO remain private on the Docker network.

Run from `/var/www/vnx-e`:

```sh
docker compose build
docker compose up -d postgres redis minio
docker compose --profile tools build db-init
docker compose --profile tools run --rm db-init
docker compose up -d be fe
docker compose ps
docker compose logs --tail 100 be fe
```

Configuration: root `.env` contains public URL, PostgreSQL/MinIO owner secrets, and separate `POSTGRES_APP_USER` / `POSTGRES_APP_PASSWORD` and `MINIO_APP_ACCESS_KEY` / `MINIO_APP_SECRET_KEY` credentials for the backend. Staging uses matching `STAGING_POSTGRES_APP_USER` / `STAGING_POSTGRES_APP_PASSWORD` and `STAGING_MINIO_APP_ACCESS_KEY` / `STAGING_MINIO_APP_SECRET_KEY` credentials. The backend identities must be restricted to application data and bucket object operations; never pass database-owner or MinIO-root credentials to a backend. `be/.env` contains JWT secrets and SMTP/OAuth configuration. All secret files are ignored by Git and mode 0600. Public frontend variables are embedded at build time; changing the public URL or Google client ID requires rebuilding FE. HTTPS secure cookies are enabled.

For PNTECH bootstrap, configure `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in the protected root `.env` only when you intentionally want `db-init` to create/update that administrator. The seed runs independently of `SEED_TEST_CATALOG`; the catalog remains skipped unless explicitly enabled. Production seed passwords require at least 16 characters. Never put real credentials in Git or `.env.example`.

Google sign-in is configured with matching FE and BE client IDs. Google Cloud must allow JavaScript origin `https://tmdt.vnxtech.vn`. The app uses Google Identity Services ID tokens, so no client secret is needed. A complete sign-in requires a real Google account.

SMTP is not configured yet. Set real SMTP values in `be/.env`, then recreate BE.

The DB is new and seeded with ADMIN/CUSTOMER roles only. Catalog migration `20260930142000_catalog_v2_schema` bridges the old migration to the current schema and was verified on this fresh DB. Do not apply it to an existing populated catalog without reviewing data conversion and backing up first.

Customer support chat stores its message history in PostgreSQL. Configure Telegram in Admin → Hội thoại; production registers a secret-authenticated webhook at `/api/v1/chat/telegram/webhook`. Set a private 32-byte `TELEGRAM_CONFIG_ENCRYPTION_KEY` (64 hex characters) in `be/.env` before saving Telegram credentials. Link an Admin's Telegram account with the one-time `/link` code in a private chat with the bot. Replies to mirrored customer messages are sent to the website; other topic messages stay internal.

Named volumes retain DB, Redis and MinIO data across container recreations. Do not run `docker compose down -v` unless intentionally deleting this stack's data. Containers restart automatically with Docker.

The root Compose project is now `pntech` and uses `pntech_postgres_data`, `pntech_redis_data` and `pntech_minio_data`. These are intentionally distinct from legacy `vnx-e_*` volumes, so the first PNTECH start is an empty database/storage bootstrap. Preserve the old volumes for rollback; never rename them or attach them to the PNTECH stack. Before starting BE on a clean MinIO volume, create the `pntech` bucket and apply the required read policy using the MinIO administrative procedure approved for that environment. The app does not provision either.

Migration caution: `20261030100000_legacy_seo_landing_categories` in this source no longer asserts/assigns legacy catalog products. Its checksum differs from the old migration recorded by existing installations. Only run it against the new empty PNTECH database; reconcile/backup any pre-existing database first. Do not use this Compose bootstrap as an in-place upgrade for the VNXTECH beta or production database.

MinIO image is built from upstream release RELEASE.2025-10-15T17-29-55Z because official Community images could not be pulled from Docker Hub or Quay during deployment.

Storage buckets and their public-read policy are provisioned separately from the app runtime. The backend only checks that its configured bucket exists and can list, read, upload, and delete objects; it cannot create buckets or change bucket policies.

Nginx config: `deploy/nginx.conf`, installed at `/etc/nginx/sites-available/vnx-ecommerce`; install `deploy/nginx-log-format.conf` into `/etc/nginx/conf.d/vnx-e-log-format.conf`, `deploy/cloudflare-real-ip.conf` into `/etc/nginx/conf.d/cloudflare-real-ip.conf`, and `deploy/nginx-logrotate.conf` as `/etc/logrotate.d/nginx`. The RealIP include trusts Cloudflare's published ranges and the dedicated LAN edge proxy `192.168.10.156/32` for client IP headers. The HTTPS scheme check also recognizes the dedicated edge proxy `192.168.10.155/32`; it is not trusted to supply client IP headers. Keep the Cloudflare ranges current and update the proxy addresses if the edge hosts change. Untrusted clients cannot bypass the HTTPS redirect with a forged `CF-Visitor` header. Access logs record the URI without query strings or referrers, rotate daily for 7 days, and use mode 0600. App containers use journald with `deploy/journald-retention.conf` installed as `/etc/systemd/journald.conf.d/90-vnxtech-retention.conf`; journal data is readable by root and the `systemd-journal` group, and retention is configured for 7 days (vacuum timing follows journald rotation behavior). Validate with `nginx -t` before reload. The LAN listener is specific to this VM's IP.

Previous PM2 application `vnx-ecommerce` under user `phocit` is stopped, and PM2 state saved. Source `/var/www/vnx-e-commerce` remains available. To roll back, stop Docker FE first, restore the previous Nginx config, then start the PM2 app and reload Nginx. Other projects' containers were left unchanged.
