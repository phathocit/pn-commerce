# Hướng dẫn tiếp nhận source và vận hành kỹ thuật

## Phiên bản bàn giao

- Repository: `https://github.com/phathocit/pn-commerce`
- Source ứng dụng: snapshot PNTECH hiện tại được chuyển sang repository này ngày 2026-12-08; lịch sử Git trước khi chuyển vẫn nằm tại repository cũ.
- Beta: `https://tmdt.vnxtech.vn`, đang chạy image được build từ commit này.
- Production: chưa xác nhận triển khai commit bàn giao này.

Thư mục snapshot source được bàn giao không có `.git`. Để phát triển tiếp và giữ lịch sử, cấp quyền GitHub rồi clone repository; không dùng snapshot này làm bản sao thay thế remote Git.

## Kiến trúc

- `fe/`: Next.js storefront và admin UI.
- `be/`: NestJS API và Prisma.
- PostgreSQL lưu dữ liệu nghiệp vụ; Redis dùng cho session/rate limit; MinIO lưu media.
- FE proxy request API/media; backend không nên được public trực tiếp ra Internet.
- `docker-compose.yml`, `docker-compose.local.yml`, `deploy/README.md`: cấu hình và thao tác triển khai.

## Chạy môi trường local

Yêu cầu Docker Engine/Compose, Node.js 22, npm và pnpm. FE/BE chạy bằng dev server trong terminal; Docker chỉ chạy PostgreSQL, Redis và MinIO.

Từ thư mục gốc repository, tạo file cấu hình local nếu chưa có và khởi động hạ tầng. Không ghi đè các file `.env` hiện có:

```powershell
if (!(Test-Path be/.env)) { Copy-Item be/.env.example be/.env }
if (!(Test-Path fe/.env.local)) { Copy-Item fe/.env.example fe/.env.local }
docker compose -f docker-compose.local.yml up -d postgres redis minio
npm ci --prefix be
pnpm --dir fe install --frozen-lockfile
```

Chỉ với database PNTECH local mới, tách biệt và sau khi kiểm tra `DATABASE_URL`, khởi tạo schema và dữ liệu cần thiết:

```powershell
pnpm --dir be exec prisma migrate deploy
pnpm --dir be run db:seed
```

Compose local dùng PostgreSQL `127.0.0.1:55472`, Redis `127.0.0.1:6379`, MinIO API `127.0.0.1:19000` và console `127.0.0.1:19001`. Nếu đã có file `.env`, cập nhật các cổng MinIO tương ứng trong `be/.env` và `fe/.env.local`. Ở lần chạy đầu, mở MinIO Console, đăng nhập bằng `pntech` / `local-minio-dev-only`, tạo bucket `pntech` và bật anonymous download cho bucket để ảnh dùng được từ FE. Các giá trị trong `.env.example` là local-only; không dùng chúng ngoài máy phát triển.

Chạy hai lệnh sau ở hai terminal riêng:

```powershell
pnpm --dir be run start:dev
pnpm --dir fe dev --hostname 127.0.0.1
```

FE: `http://localhost:3000`; BE: `http://localhost:8000/api/v1`. Cấu hình `SEED_ADMIN_EMAIL` và `SEED_ADMIN_PASSWORD` trong `be/.env` trước khi seed tài khoản quản trị local. Không bật `SEED_TEST_CATALOG` nếu muốn database không có sản phẩm mẫu.

Không dùng `docker-compose.yml` cho quy trình local này; file đó là stack triển khai đầy đủ. Không dùng `docker compose down -v` trong thao tác thường ngày vì lệnh này xóa volumes của project Compose hiện hành.

## Secrets và dịch vụ ngoài

Các giá trị cấu hình nằm ở root Compose environment, `be/.env` và các biến FE public build-time. Danh sách mẫu có trong `be/.env.example`, Compose files và `deploy/README.md`. Tài liệu này không chứa secret.

Tích hợp theo môi trường gồm Google Identity Services, SMTP, VNPay, GHN/Ahamove, Vietmap, Telegram và Facebook. Cần kiểm tra credential, callback URL, allowed origins, trạng thái kết nối và môi trường sandbox/live trước khi bật production. Chuyển secret qua password manager/kênh bảo mật riêng.

## Kiểm tra local ngày 2026-11-25

- Báo cáo đánh giá và giới hạn kiểm tra: `docs/DANH_GIA_LOCAL_2026-11-25.md`.
- Theo dõi xử lý: frontend đã nâng Next.js và eslint-config-next lên 16.4.6, đồng bộ npm/pnpm lockfile; `npm audit --omit=dev` của frontend báo 0 lỗ hổng. Build webpack hoàn tất trên Node 24 trong bản sao dùng junction `node_modules`, nhưng cảnh báo standalone thiếu file do junction nằm ngoài tracing root; chưa coi đây là xác nhận gói standalone. Frontend TypeScript và 9 test script đạt.
- Đã cập nhật test backend theo các dependency/fixture và hành vi hiện tại. Bộ test đầy đủ đạt 43 suite, 209 test trên Node 24.18.0 với `node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand`; script `npm run test:esm` chạy tương đương. Tùy chọn này và lệnh `npm test` mặc định chưa được xác minh trên Node 22. Nhiều test Nest chỉ kiểm tra khởi tạo, không thay thế kiểm thử luồng nghiệp vụ thực.
- Cảnh báo backend thực chất là advisory `effect` gián tiếp qua Prisma. Override 3.22.1 được thử trong bản sao: npm ci, audit, Prisma validate/generate và build đạt trên Node 24 với DATABASE_URL giả; chưa kiểm tra Node 22, migration hoặc runtime trên database tách biệt, nên chưa áp dụng override vào dự án.
- PostgreSQL và Redis healthy, backend kết nối database, Redis và bucket MinIO; API gốc `/api/v1/` trả 200. Frontend hiển thị trang chủ, trang sản phẩm và hộp thoại đăng nhập.
- Database local được kiểm tra có 0 sản phẩm và 1 người dùng; không chạy migration, seed hay import trong lần kiểm tra này. Chưa xác minh đăng nhập, giỏ hàng, thanh toán và các tích hợp ngoài đầu cuối.
- Next.js phát cảnh báo phiên bản có lỗ hổng bảo mật và cảnh báo convention `middleware` đã deprecated. Cần xác minh advisory và lên kế hoạch nâng cấp, kiểm thử tương thích. Google Sign-In báo client ID không hợp lệ trong môi trường kiểm tra.
- Không xóa các script, manifest hoặc tài liệu lịch sử chỉ dựa vào tên file. `be/migrate_data_to_db/` chứa dữ liệu và hướng dẫn import; `be/scratch/` và các script kiểm tra cần được rà soát mục đích và tham chiếu trước khi quyết định dọn.

## Database và migration

The current PNTECH bootstrap changed migration `20261030100000_legacy_seo_landing_categories` to run without the retired product catalog. Existing installations may have the old checksum recorded, so use this migration only with the isolated new PNTECH database; do not apply it in place to an existing VNXTECH database. Root Compose now uses a separate `pntech` project and `pntech_*` volumes while retaining old `vnx-e_*` volumes. MinIO bucket creation and read policy still need to be provisioned before BE starts. See `docs/note/REBRAND-PNTECH-STATUS.md` and `deploy/README.md`.

## Build/deploy

- Build FE lại với `NEXT_PUBLIC_SITE_URL` và `NEXT_PUBLIC_LEGACY_CATEGORY_REDIRECT_STATUS` của môi trường đích. Beta dùng host beta và redirect 302; production phải dùng host chính thức và mã redirect đã được duyệt.
- Không dùng lại FE image beta trên production: origin, canonical, sitemap và redirect status được đóng vào build.
- Theo `deploy/README.md` để triển khai Compose và cấu hình host Nginx/journald/logrotate. Các cấu hình host không tự được cài chỉ bằng cách build container.
- Sau deploy, kiểm tra container health, trang chính, API health, đăng nhập và redirect mẫu. Dùng quy trình backup/rollback đã được người phụ trách duyệt.

## Kiểm chứng release

FE và BE Docker build của commit bàn giao thành công; BE beta healthy, homepage/API health trả `200`, redirect mẫu trả `302`. Automated tests và browser acceptance chưa chạy; cần hoàn tất checklist nội bộ trước production.

## Inventory concurrency follow-up (2026-11-13)

- Reproduced two simultaneous guest order requests against an isolated PostgreSQL database with one tracked unit: before the fix, one request created an order and the other returned HTTP 500 from a PostgreSQL serialization conflict (`40001`, Prisma `P2010`). The database did not oversell.
- Order creation now retries serialization conflicts at most twice with short exponential backoff. A retry that observes the reservation returns `PRODUCT_OUT_OF_STOCK`; repeated conflicts return HTTP 409 (`DB_CONFLICT`).
- Verified after the fix through the Nest API and an isolated PostgreSQL database: responses were 201 and 400 (`PRODUCT_OUT_OF_STOCK`); database state was quantity 1, reserved quantity 1, one order, one reservation. The shipping address lookup was stubbed because local GHN credentials are not configured; order creation and reservation used the real service and database.
- Backend order-service tests: 24 passed. Backend build succeeded. The isolated database and temporary fixture were removed; the main local database remained empty.


## PNTECH clean bootstrap follow-up (2026-11-13)

- Admin seeding is now independent of `SEED_TEST_CATALOG`, keyed by `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`; both must be set together. Production requires a password of at least 16 characters. `.env.example` contains blank placeholders only.
- Root Compose now identifies as `pntech` and mounts `pntech_postgres_data`, `pntech_redis_data`, and `pntech_minio_data`. Existing `vnx-e_*` volumes are preserved and are not attached to this stack.
- The rewritten legacy SEO migration has a checksum mismatch against the historical version. It is documented as a clean-database bootstrap only; existing beta/production DB cutover remains pending backup and migration-history reconciliation.
- Renamed the user guide to `docs/HUONG_DAN_SU_DUNG_PNTECH.md` and removed references to absent historical handover documents. Domain/integration status remains in `docs/note/REBRAND-PNTECH-STATUS.md`.
- Clean MinIO bootstrap still requires provisioning the pntech bucket and its read policy before starting BE; the application cannot create these.

## PNTECH client refresh (2026-11-25)

- Step 1 of the client refresh replaces storefront, PC builder, admin shell, and order print wordmarks with PNTECH assets; favicon and organization metadata now use PNTECH assets as well.
- Reworked the home hero as responsive HTML text/CTA over unbranded product imagery, and replaced the about-section artwork and heading so old baked-in VNX/XTECH marketing graphics no longer appear there. Promotional video cards now show their poster before playback begins.
- Removed the old VNXTECH email, Facebook, hotline, office address and map listing from customer-facing pages because the owner does not want those details displayed. The footer now shows the PNTECH brand only; no legal entity name, tax ID, address or phone is asserted.
- Playwright verification at 390×844 and 1440×900: page width matched viewport, hero and PNTECH logo rendered at expected sizes, no page/console errors, and all hero poster links rendered. Frontend `pnpm exec tsc --noEmit --incremental false` completed successfully.

## PNTECH public page allowlist (2026-11-25)

- User-confirmed public content pages: home, product list/details, article list/details, about, order lookup, PC builder, and product comparison (existing modal).
- User explicitly kept purchase/account flows: cart, checkout/result, sign-in/registration, password recovery, and account/security pages. These remain routable but are marked `noindex, nofollow` and are not primary menu destinations.
- Other frontend page paths return a direct HTTP 404 from `middleware.ts`, including nested paths and unknown slugs. Product detail slugs are allowed only when the catalog endpoint confirms a product; backend errors fail closed. The local catalog is empty, so a valid product-detail slug could not be exercised. Admin remains behind its own auth guard and API/Next assets are outside the page allowlist.
- Primary navigation and footer were pruned to the approved content pages. Sitemap keeps products, articles, about, and PC builder; personal lookup/account/purchase routes are excluded.
- Playwright direct-request check: retained pages and user-approved account/purchase routes returned 200; services, digital solutions/e-invoice, signature pages, unknown routes, and direct `/_not-found` access returned 404. Order lookup and purchase/account routes are `noindex, nofollow`.
- During browser verification, the frontend first showed 500 responses for the public integrations and auth-refresh proxy endpoints because the local BE was not listening. Starting `pnpm run start:dev` restored both proxy flows: integrations returned 200, cart returned 200, and auth refresh returned 401 without a refresh cookie (expected unauthenticated response). The Google Identity button still receives 403 because the local placeholder client ID is invalid; Google sign-in cannot be accepted until a valid local client ID is configured. The database catalog remains empty, so no real product detail slug is available to verify.
- New voucher codes use the PNTECH prefix. See the independent-site cleanup below for the handling of stored legacy codes.

## PNTECH independent-site cleanup (2026-11-25)

- Removed the former legal name, tax ID, office address, telephone, map listing, old logos, old office graphics and old Ministry of Industry and Trade notification badge from public pages/assets. Replaced the About page with content limited to the actual storefront tools and replaced old office imagery on the product page with neutral technology imagery.
- Removed old telephone and Zalo contact buttons from the storefront and order/product flows. The footer policy strip now describes website features rather than inherited shipping/returns/support promises.
- The Organization JSON-LD no longer publishes the former address or phone. `NEXT_PUBLIC_SITE_URL` is the sole source of the public host; its code fallback is local development (`http://localhost:3000`). The VNXTECH domain and image allowlists were removed from Next config, sitemap logic and LLM discovery text.
- Old order-notification email delivery now requires an explicitly configured `ORDER_NOTIFICATION_EMAIL`; message IDs derive from the configured public host. The local `.env` sender was changed to `no-reply@localhost` without printing or changing other secrets. The old admin creation script now requires `SEED_ADMIN_EMAIL` and a 16-character password from the environment.
- XTECH voucher prefixes are rejected, hidden from admin listing and unavailable for checkout without deleting stored records. New and edited vouchers use the PNTECH prefix. Set `PNTECH_DEMO_MODE=false` only when the deployment is intentionally allowed to use live logistics credentials; the default remains demo/sandbox-safe.
- Verification: FE TypeScript check (`pnpm exec tsc --noEmit --incremental false`) and BE build (`pnpm run build`) completed successfully; focused promotion DTO test passed (18 tests). `git diff --check` reported no whitespace errors. Direct HTTP checks returned 200 for home, product list, About, PNTECH logos and a valid image; deleted VNX/XTECH logo and About assets returned 404. Orca browser inspection confirmed the About page and footer show PNTECH without the former company contact/legal details.
- Public business/legal contact fields remain intentionally unpopulated at the owner's request. Configure a new public domain, legal/contact details, SMTP sender/recipient, Google OAuth origins and payment/logistics callbacks only if/when the owner chooses to provide them. Local integrations using placeholder credentials are not production-ready.

## PNTECH home and About visual refresh (2026-11-25)

- Rebuilt the home page as an editorial storefront with a new warm-neutral workstation hero image at `fe/public/images/pntech-workspace-hero.png`, product/category discovery, compare/build-PC paths and article content. Removed the former blue campaign banner composition and unverified partner-logo section from home.
- Reworked `/ve-chung-toi/` around the site's actual product discovery, comparison and PC-builder tools; no legal entity, contact or former-company information was added.
- Replaced the storefront accent palette with forest green, terracotta, warm ivory and charcoal. Shared storefront tokens/header and chat launcher follow the new palette; interface corner radii on home and About are kept at 4px (with no computed radii above 6px in the checked page content).
- Orca browser visual review at 1440x900 and 390x844 confirmed both pages render without horizontal overflow; measured document width matched viewport width at 390px. Browser console showed no page errors. FE TypeScript check (`pnpm exec tsc --noEmit --incremental false`) succeeded. This was a visual/code verification pass, not a full purchase-flow acceptance test.

## Local Ollama AI infrastructure (2026-11-25)

- `ai-infra/compose.yml` runs locally available `alpine/ollama:latest`, whose image metadata identifies it as CPU-only, for local checks. It publishes the API only on `127.0.0.1:11434`, sets `OLLAMA_NUM_PARALLEL=1` and `OLLAMA_MAX_LOADED_MODELS=1`, and persists models in the named Docker volume `pntech-ai-local_ollama_models`.
- Start from repository root with `docker compose -f ai-infra/compose.yml up -d`; check `http://127.0.0.1:11434/api/tags`. Pull models with `docker compose -f ai-infra/compose.yml exec ollama ollama pull <model>`.
- `qwen3:1.7b` is downloaded in the volume. Inference via `/api/generate` was verified on CPU with thinking disabled; a short `2 + 2` prompt returned `4`.
- `docker compose -f ai-infra/compose.yml down` keeps the model volume. Avoid `down --volumes` when models must be preserved.
- The standalone stack is for a backend running on the Windows host. A backend in a separate Compose project needs explicit network integration; the localhost port is deliberately not exposed to the LAN.

## Website chat OpenRouter integration (2026-11-26)

- Website customer text messages can receive an asynchronous AI reply through `ChatAiService`; the reply is stored as `AI_ASSISTANT` and emitted through the existing `/chat` Socket.IO gateway to the customer and admin conversation. Guest REST sends and authenticated Socket.IO/REST sends are wired. Images, product-advice cards, admin messages and external Facebook/Telegram channels do not trigger the AI.
- Set `AI_PROVIDER=openrouter`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` and optionally `OPENROUTER_BASE_URL` in `be/.env`, then restart the backend. The API key remains backend-only. Provider defaults to `disabled`, so missing credentials do not break chat. OpenRouter calls use its OpenAI-compatible `/chat/completions` endpoint, a 45-second timeout and a Vietnamese store-assistant prompt that avoids inventing catalog facts.
- The assistant message source enum is added in migration `20261126120000_chat_ai_assistant`; this additive migration was applied to the local PNTECH database at `127.0.0.1:55472`. Production deployment must apply it through the normal migration rollout.
- Admin unread status is based on the latest customer-originated web message, so a later AI reply does not clear the human follow-up indicator. AI responses update the conversation's last-message time.
- Backend build succeeded after Prisma client generation. Local `be/.env` is configured with OpenRouter model `nvidia/nemotron-3.5-lightning:free`; the API key is present but is never recorded here. A direct API request returned a visible reply with `reasoning.enabled=false`; requests without that option consumed the token limit in reasoning and returned empty content. The chat service disables reasoning for this model/provider call and accepts either an API base URL or one ending in `/chat/completions`.

## Local chat connectivity follow-up (2026-11-26)

- Host-run Next.js development now defaults its API rewrite to `http://127.0.0.1:8000/api/v1`; production Compose continues to supply `API_INTERNAL_URL` explicitly.
- Set `NEXT_PUBLIC_CHAT_SOCKET_URL=http://127.0.0.1:8000` in `fe/.env.local` when running FE and BE as separate host processes. The FE page may use port 3002 if 3000 is occupied; backend socket gateways now authorize the configured `CORS_ORIGINS` list, and the local allowlist includes localhost ports 3000 and 3002.
- Root cause of the local reconnect loop was the frontend trying Socket.IO on its own Next.js origin and the gateway allowlist only containing port 3000. After updating the local URL/origin config and restarting dev processes, the active PNTECH page at `http://127.0.0.1:3002` showed “Đang trực tuyến”; API proxy check returned 200.
- Storefront navigation follow-up: removed the Home text link from desktop and mobile navigation (the PNTECH logo remains the home link); the desktop product-category trigger now shows a grid icon plus “Danh mục” without a border. Orca DOM check confirmed no Home link in either navigation and computed category-trigger border width is `0px`; FE TypeScript check succeeded.

## Admin AI settings (2026-11-26)

- Admin `Cài đặt` now includes a chat AI section for enabling/disabling OpenRouter, choosing the model, replacing the API key, and testing the provider connection. The API key is encrypted in `integration_settings`; admin responses expose only whether a key is configured.
- AI settings are stored in the database and take effect without restarting the backend. Until an admin saves managed settings, the chat runtime uses the existing `AI_PROVIDER`, `OPENROUTER_MODEL`, and `OPENROUTER_API_KEY` environment configuration.
- The test action calls OpenRouter's fixed chat completions endpoint with reasoning disabled. Chat AI uses the same setting and existing Vietnamese system prompt. AI remains disabled by default where no configured env provider is present.
- Additive migration `20261126160000_ai_admin_settings` was applied to the verified local PNTECH database at `127.0.0.1:55472` (`pntech`). Prisma validation/generation, backend watch compilation (0 errors), and frontend TypeScript check succeeded. No production deployment was performed.

## Website chat control and staff queue (2026-11-26)

- Chat conversations now track `AI_ACTIVE`, `HUMAN_ACTIVE`, or `AI_ASSIST` independently from `UNASSIGNED`, `WAITING`, or `ASSIGNED`, and independently from `OPEN`/`CLOSED`. Existing roles remain `ADMIN` and `CUSTOMER`; all admins can manage control and queue state, while only the assigned admin can send staff messages.
- Admin chat lists all conversations without personal or waiting-queue filters. Human handoff moves the conversation to `AI_ASSIST + WAITING`; AI does not reply while waiting. Customers reopening a closed conversation get a new conversation and may inherit shopping context from the previous 30 days.
- Control transitions, claims, transfers, Telegram staff takeovers, and lifecycle changes write audit records. PostgreSQL row locks serialize claims and message/control writes; an AI reply is discarded if its trigger, mode, or `controlVersion` changed before save. Admin disconnect alerts managers without clearing assignment. Waiting conversations alert admins after 5 minutes, with duplicate alerts suppressed.
- Additive migration `20261126180000_chat_control_and_assignment` was applied to verified local PNTECH database `127.0.0.1:55472` (`pntech`). Targeted chat checks passed: 5 suites, 22 tests; FE `tsc --noEmit` passed. No production deployment was performed.

## Chat AI conversation refinements (2026-11-26)

- The admin UI exposes two control choices: `AI_ACTIVE` and `AI_ASSIST` (Human Active + AI suggestions). The follow-up migration `20261126200000_chat_control_two_modes` converts legacy `HUMAN_ACTIVE` records to `AI_ASSIST` and removes that enum value. Handoff remains `AI_ASSIST + WAITING`; AI suggestions are suppressed until an admin takes ownership.
- Control appears as a badge in each Website conversation row and beside the channel/lifecycle badges in the header. A sparkle toggle beside pin, customer info, and close/reopen switches the two modes. The old control/assignment toolbar is removed. The admin who activates Human + AI suggestions atomically takes assignment; switching back to AI releases that assignment. Other admins can read the full conversation but cannot send, attach/share products, or change control while it is assigned to someone else.
- AI greets customers on its first customer-facing response, then answers the question. It is instructed not to guess outside PNTECH shopping/product support; when uncertain or out of scope it explains that the topic needs a staff member and asks the customer to wait, then hands the conversation to the waiting queue. Internal suggestions are not generated until an admin owns the chat.
- Migration `20261126200000_chat_control_two_modes` was applied to local PNTECH database `127.0.0.1:55472` (`pntech`); migration status is clean. Backend build and FE `tsc --noEmit` succeeded. Production was not touched.

## PNTECH storefront and local catalog update (2026-11-25)

- Replaced the editorial home layout with a technology storefront: product discovery hero, quick category links, shopping shortcuts, catalog section and PC builder. `/` and `/ve-chung-toi/` align to a 1320px centered desktop container; the primary brand accent is bright lime green on neutral/charcoal surfaces. The PNTECH wordmark remains white on the dark header with a lime mark, and shared product cards use category illustrations when no approved product photo exists.
- Recolored the shared PNTECH logo asset to charcoal for light surfaces, retained the header's white wordmark, and replaced footer's legacy software/cloud category links with the new laptop, PC, monitor, components and accessories catalog categories. Product tabs now use one lime accent and remain selectable on mobile.
- Added `fe/public/images/pntech-tech-hero.png`. The previous neutral workspace image remains in the repository for the About page.
- Competitor research informed only the category structure and storefront navigation: laptops, desktop PCs, monitors, PC components, peripherals and connectivity; no competitor prices, copy or images were imported. Research references: GEARVN, Tin Học Ngôi Sao, MyGear and Hoàng Long Computer. Category demand/filters should be refined as PNTECH's actual assortment is confirmed.
- Added the guarded local catalog importer `be/prisma/seed/pntech-local-catalog.ts`, run with `pnpm --dir be run db:seed:pntech-catalog`. It refuses non-loopback targets or a database name other than `pntech`; it does not call the general/staging seed, create databases, or modify users/orders. Current local counts: 16 published sample products, 16 variants, 11 brands and 22 categories (including the two pre-existing legacy taxonomy rows); the existing one user and zero orders were preserved.
- Catalog sample variants have contact pricing, no price values and no inventory rows. Product descriptions and the `MẪU LOCAL` product-card badge identify the unverified sample data. No product photos/specifications have been asserted as verified; replace illustration placeholders and confirm data before any real sales use.
- Revisions to `fe/lib/api/public-cache.ts` bump the public cache namespace so the freshly populated local taxonomy appears instead of the prior cached two-category response.
- Orca review at 1440x900 confirmed aligned header/home containers, the new home hero and category grid; mobile visual review confirmed no horizontal overflow at the current narrow viewport. FE TypeScript check passed. BE whole-project typecheck still reports unrelated pre-existing errors in chat/integration/order specs; it reported no remaining errors in the new importer after its type issues were corrected.

## PNTECH local sample blog content (2026-11-26)

- Added `pnpm --dir be run db:seed:pntech-blog`, backed by `be/prisma/seed/pntech-local-blog.ts`. The script refuses non-loopback hosts and any database other than `pntech`, verifies the connected database name, creates missing article categories/tags, and inserts six published Vietnamese technology guides.
- Existing article slugs are skipped without edits; inactive taxonomy collisions stop the seed rather than changing existing records. The seed does not touch products, users, orders, media objects, or other existing posts. Sample article bodies include a note identifying them as website sample content and advising readers to verify product details.
- The six sample articles and their category/tag links were created in the verified local `pntech` database. The public API returned all six, and Orca at `http://127.0.0.1:3002/bai-viet/` displayed the articles and taxonomy after the existing 60-second page cache expired. No featured images were assigned; they can be added through the admin editor when approved assets are available.

## Nest-mediated AI product lookup (2026-11-26)

- Chat AI product questions now trigger a structured criteria extraction request, with filterable specification keys/options loaded from PostgreSQL. Nest validates keys and bounds values before passing criteria to the existing public catalog query rules.
- Chat product lookup reuses the catalog's published/nondeleted product and active variant filters, effective discount pricing, same-variant criteria matching and stock availability. It returns a compact public-only context to the model; the model is instructed to use those results for product, price, specification and stock statements, and to avoid inventing products when no match is found.
- ProductService is exported by ProductModule and injected into ChatModule's AI service. Catalog facet computation is skipped for this internal query. Existing human handoff, AI mode, row-lock and controlVersion checks remain in the response path. No schema or migration change.
- Validation: `pnpm exec tsc --noEmit --incremental false` reached the project sources but reports existing type errors in test/spec files (including chat AI spec constructor arity and unrelated Telegram, integration, and order specs). `pnpm run build` could not clear `be/dist` (`ENOTEMPTY`) while the backend is running. No tests were run.

## Customer AI accepted notice (2026-11-26)

- When Nest confirms an incoming customer message belongs to an open `AI_ACTIVE` conversation, it emits transient `chat:ai:status` events over the existing chat socket. The customer widget displays “Trợ lý AI đã tiếp nhận tin nhắn. Bạn vui lòng đợi trong giây lát nhé…” while processing, then clears the notice when the AI reply arrives or processing ends.
- The notice is not persisted as a chat message. It is not sent to customers in `AI_ASSIST` or human-controlled conversations.

## Guest contact prompt per conversation (2026-11-26)

- Guest chat history includes the current conversation's saved contact name/phone for its owner only. The widget restores those values and hides the optional contact prompt after a successful save, including after closing/reopening the widget or reloading the page.
- Contact details are no longer copied into a newly created guest conversation. Each new conversation can request contact details again; closed conversations retain their own values for admin history.

## AI chat accuracy and failure handling (2026-11-26)

- Criteria extraction normalizes budget values to VND and validates extracted specification values against active catalog definitions/options before searching. Catalog results are explicitly treated as facts, not instructions; response guidance asks only for missing constraints, one question per turn, and avoids repeated greetings.
- If criteria extraction, catalog lookup, or answer generation fails while the conversation is `AI_ACTIVE`, the service sends a deterministic customer notice and uses the existing atomic human handoff path. In assigned `AI_ASSIST`, a safe internal note is stored only if the conversation is still open, assigned, on the same control version, and the triggering customer message is still latest.
- Model output allowance increased to 480 tokens to reduce truncated advice while keeping replies concise.

## AI database-only response boundary (2026-11-26)

- AI product answers are scoped to verified catalog data fetched in Nest and facts supplied by the customer in the conversation. Product questions are grounded with validated PostgreSQL search results; questions outside that scope go to staff instead of receiving a general model answer.
- If the catalog service is unavailable, AI_ACTIVE hands off to staff; AI_ASSIST records an internal note. Greeting/clarification language remains generated by the configured model under the database-only prompt policy.

## AI response formatting (2026-11-26)

- Chat AI removes Markdown bold delimiters (`**`) from generated answer text before storing or emitting customer-visible replies and internal suggestions.

## Strict latest-message AI scope gate (2026-11-26)

- AI product intent is classified from the newest customer message, with only explicit product follow-up references or short product constraints allowed to inherit prior catalog context. A math expression or explicit math request is rejected before any model call, even if earlier messages discussed products; unrelated requests hand off to staff.

## Enforced DB-only customer answers (2026-11-26)

- The free-form OpenRouter answer-generation call was removed. OpenRouter now returns only structured product intent and search criteria; Nest validates the criteria and fetches published products with active variants from PostgreSQL.
- Nest formats every product name, price, specification and availability statement directly from the returned catalog rows. It lists at most three matched products. If the request is not classified as product-related, no criteria are available, or no products match, the customer is handed to staff (simple greetings receive a fixed prompt asking which product they need).
- Therefore model prose cannot supply product facts or answer unrelated questions such as arithmetic. The model remains the criteria parser; product facts sent to customers come only from Nest's catalog query.

## PNTECH researched local catalog (2026-11-27)

- Added 61 researched catalog products to the local `pntech` database using `be/prisma/seed/pntech-researched-catalog.ts`; rerun with `pnpm --dir be run db:seed:pntech-researched-catalog`. The script refuses a non-loopback host or a database other than `pntech`, skips existing slugs and SKUs, and does not modify the 16 existing sample products, users, or orders.
- The researched products, observed shop prices, and manufacturer/retailer source links are indexed in `docs/PNTECH_CATALOG_RESEARCH_2026-11-27.md`.
- The original 61 researched source entries cover 10 laptops, 10 monitors, 1 desktop PC, 8 CPUs, 3 RAM products, 9 SSDs, 10 keyboard/mouse products, 5 routers, and 5 printers. Their source-backed price, SKU and specification data remain in the seed and research index. Three related product families were later consolidated into configurable listings; see the multi-variant follow-up below.
- At the initial import, each row represented one exact model/configuration and did not have artificial options. Three families now expose real capacity or speed choices linked to their existing SKU variants.
- Product descriptions include the retailer price source and manufacturer specification source URL. Prices are the listed shop prices observed on 2026-11-27 and can change. Per the owner's instruction, this shop price is the stored base price and the checkout adds 10% VAT.
- No package weight or carton dimensions were sourced, so all four shipping/package fields remain null. Device dimensions, component dimensions and weights were not substituted for package measurements. The source rows retain 207 locally stored images across MinIO and the local catalog; see the current public gallery distribution in the image and variant follow-up entries below.
- The catalog importer writes directly with Prisma to create the researched local catalog; the separate image importer adds the product gallery rows after verifying source images. The normal product service requires images when publishing a product. No production/beta database was touched. No automated test suites were requested or run. Read-only catalog checks confirmed the 61 source records; after grouping, 56 researched pages and 16 sample pages remain published (72 total), with SKU prices, 10% VAT, zero inventory/reservations, package fields, specifications and related-product data preserved.

## PNTECH catalog image import (2026-11-27)

- The original 61 source rows retain 207 image links and MinIO objects. After the 3 family groupings, 56 researched product pages are published with 195 gallery links: 34 listings have 3 images, 19 have 4, one has 5 and two have 6. All 207 MinIO objects were checked.
- Images come from product/manufacturer galleries or the product-specific supplemental image list in be/prisma/seed/pntech-local-image-supplements.json. The importer converts images to WebP, uploads them to local MinIO, and links them through product_images.
- Re-run with pnpm --dir be run db:seed:pntech-images. Products already having at least 3 images are skipped. Use -- --dry-run to preview or -- --only=slug1,slug2 to limit scope. The script refuses non-local PostgreSQL and MinIO targets.
- Product price and specification source pages remain in product descriptions; supplemental image URLs are listed in the JSON file above. No production or beta environment was changed.

## PNTECH multi-variant product families (2026-11-27)

- Consolidated the existing exact-configuration rows into three published family listings: Kingston NV3 (500GB/1TB/2TB), Samsung 990 PRO (1TB/2TB/4TB), and Kingston FURY Beast 32GB (5200/5600 MT/s). The selectors are linked to numeric specification definitions for capacity or RAM speed.
- Kept every original SKU, price, tracked inventory row and variant ID. Inventory and reservations remain 0/0. The 5 former SKU-specific product pages are retained as soft-hidden DRAFT rows; their old URLs redirect to the new family pages. Their original rows and non-primary image links remain in PostgreSQL.
- Variant-specific specifications such as Kingston NV3 read/write speeds now live on each variant. Shared specifications remain on the product. Family galleries contain 5–6 images, including one image from each version.
- Apply only to local PNTECH with pnpm --dir be run db:group-pntech-variants; use -- --dry-run to preview. The script verifies no orders, nonzero inventory, reviews, wishlists or recent views before it changes anything. The catalog seed also checks existing SKU before creating a row, so rerunning it will not recreate the moved variants.
- Read-only verification confirmed 3 family pages, 8 active variants with unique SKUs and original prices, 5 old-page redirects, all 0/0 stock, and working Nest API responses (3/3/2 variants). No production or beta database was changed.
