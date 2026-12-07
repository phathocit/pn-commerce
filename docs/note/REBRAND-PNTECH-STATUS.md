# PNTECH rebrand status

This note tracks values intentionally left unchanged until PNTECH confirms the production domain and integration accounts.

| Area | Current value | Status | Required before cutover |
| --- | --- | --- | --- |
| Production site | `https://tmdt.vnxtech.vn` | Pending | Confirm PNTECH primary domain and www/subdomain policy |
| Legacy domains | `vnxtech.vn`, `www.vnxtech.vn` | Pending | Decide redirects and retention/ownership of old domains |
| Google Identity | Existing client/origins/callbacks | Pending | Add PNTECH JS origins and callback URLs in Google Cloud |
| GHN/Ahamove | Webhook URLs derive from public site URL | Pending | Register PNTECH webhook URLs with providers and verify signatures |
| SMTP | Current sender and message-id domain use PNTECH | Pending | Provision PNTECH sender/domain and SPF, DKIM, DMARC |
| Nginx/Cloudflare | Host allowlist and TLS routing use PNTECH domains | Pending | Update DNS, certificates, Cloudflare and Nginx together |
| CSP/media origins | FE permits existing PNTECH domains | Pending | Replace/add PNTECH origins after domain is known |
| SEO/canonical/sitemap | Current canonical origin derives from site URL | Pending | Set PNTECH canonical URL and decide legacy redirects |
| Logo assets | Local PNTECH wordmark and mark drafts are used by the refreshed FE | Needs brand approval | Confirm the final PNTECH logo, favicon, and social preview assets before production |
| Historical source links | Imported WordPress content references old URLs | Keep pending decision | Decide whether preserve citations, rewrite links, or add redirects |

## Local development naming

Local-only infrastructure is being renamed to `pntech` for PostgreSQL database/user and MinIO bucket/media paths. Browser localStorage keys for cart and PC-builder drafts will use new PNTECH keys without migrating old values.

## Database migration review

The migration `20261030100000_legacy_seo_landing_categories` was changed to create the PNTECH SEO landing categories without requiring the retired VNXTECH product catalog. This supports a clean PNTECH database, but its checksum differs from the original migration recorded in older databases. Treat this as a clean-database bootstrap migration only: do not run `prisma migrate deploy` against a database that has the original migration recorded until its migration history and data are explicitly reconciled. Keep old VNXTECH volumes intact for rollback. A future shared/staging database cutover requires a reviewed forward migration or an explicit baseline/reconciliation plan and a verified backup.

The root Compose project now uses the `pntech_*` named volumes, separate from legacy `vnx-e_*` volumes. A new stack therefore starts with empty PostgreSQL/Redis/MinIO data; it does not rename, copy, or delete legacy volumes. Provision the `pntech` MinIO bucket and its required read policy before starting BE, since the application does not create buckets or policies.
