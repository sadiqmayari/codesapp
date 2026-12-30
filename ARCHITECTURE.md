# ARCHITECTURE.md — CodesApp Architectural Decisions
> This file records decisions made during development.
> Claude Code reads this to stay consistent across sessions.
> Update this whenever a significant architectural decision is made.

---

## AI Phase 2 — auto-responder + multi-provider (2026-06-02)
- **Provider is pluggable, selected platform-wide (not per-tenant).** `LlmService` resolves `platform_settings.ai_provider` and routes to `AnthropicProvider` or `OpenAiProvider` (both implement `LlmProvider`). The result carries the resolved provider so `AiMeteringService` prices it via `PROVIDER_MODELS[provider][tier]`. Selection is a super-admin platform choice because WE bear the cost; a per-tenant choice would fragment cost/quality with no business upside in v1. Each provider has its own env key; the gateway only 503s if the ACTIVE provider's key is missing. Adding a provider = one `LlmProvider` impl + a `PROVIDER_MODELS` entry — `AiService` and metering are untouched.
- **OpenAI mapping quirks:** system blocks are concatenated into one `system` message (no explicit prompt-cache control — OpenAI auto-caches long prefixes; the `cache` flag is ignored). Usage maps `prompt_tokens - cached → inputTokens`, `cached → cacheReadTokens`, `completion_tokens → outputTokens`. Keep the `NormalizedUsage` shape stable so metering stays provider-agnostic.
- **Auto-responder lives in BotsModule, NOT AiModule — deliberate cycle avoidance.** Sending requires `InboxService`. If AiModule imported InboxModule, then `BillingModule → AiModule → InboxModule → UsageMeteringModule → BillingModule` would form the documented 4-file boot-crash cycle. So `AiModule` stays a near-leaf (exports `AiService`/`AiMeteringService`, imports only AuthModule), and the orchestration (`AiAutoReplyService`) sits in BotsModule, which already has `InboxService` via forwardRef. AiService stays pure generation+metering (no send).
- **Auto-reply runs on its own `ai` job queue (concurrency 2), not the inbound `message` worker.** A multi-second model call must not occupy a message-worker slot (only 3) nor hold the single Prisma connection. The enqueue is decoupled from the worker registration (both via the global JobQueueService), so `BotEngineService` enqueues without importing the worker — no extra module coupling.
- **Confidence-gated by construction.** `AiService.autoReplyDecision` forces a JSON `{handoff, reply, reason}` and the parser **fails safe to handoff** on any ambiguity (unparseable output, empty reply, gate 403/over-cap, or a send error like a closed 24h window). The model is system-prompted to hand off on anger/human-request/sensitive-or-unverifiable actions/low confidence. Handoff is a soft signal (conversation → `pending` + `needs-human` label); the inbound message already surfaced the chat as unread, so a missed auto-reply degrades to normal human handling, never to a dropped customer.
- **Guardrails:** never auto-replies when a human is assigned; never fires if a keyword bot already replied (prevents double-replies); only sends inside the 24h window (template-only outside → handoff). All metered/capped like interactive calls.

## AI Copilot — Phase 1 (suggest-only, grounded, metered) (2026-06-02)
- **Suggest-only by design.** Every AI output is returned to the agent to review/edit before sending — the AI never sends a WhatsApp message or mutates a conversation. This is the lowest-risk, highest-value first step; the fully-automated auto-responder (AI as a bot-engine action with confidence-gated handoff) is deferred to Phase 2 on the SAME foundation. Don't auto-send from Phase-1 endpoints.
- **One platform Anthropic key, billed back to tenants.** `ANTHROPIC_API_KEY` is the platform's (env, not per-tenant, not encrypted — it isn't a tenant secret). Cost is metered per call (RAW micro-dollars) and billed back × `platform_settings.ai_price_multiplier` (default 1.5). A per-tenant key model was rejected for v1 — the value is "it just works," and the markup is the business model. If a tenant ever wants BYO-key, add an encrypted per-company column and branch in `AnthropicClientService` — don't retrofit the metering.
- **Cost in micro-dollars, not cents.** Token costs are sub-cent; cents would round to zero. `ai_usage_log.cost_micros` + `usage_metering.ai_cost_micros` store RAW provider cost (millionths of USD); markup is applied only at billing/display (`AiMeteringService.billedCentsFor`). `ai.constants.ts` is the single source of model IDs + per-token prices (USD/MTok == micros/token).
- **Two ledgers, on purpose.** `usage_metering.ai_*` is the fast monthly rollup (cap check, dashboards); `ai_usage_log` is the authoritative per-call ledger. Post-paid billing needs the ledger because cycles are activation-anchored 30-day windows, NOT calendar months — `InvoiceGeneratorService` sums `ai_usage_log.cost_micros` over `[cycleStart(n-1), cycleStart(n))` and folds it into cycle n's invoice. Don't try to bill AI from the calendar-month rollup (window mismatch).
- **Never hold the DB connection across the model call.** With `connection_limit=1`, a multi-second AI HTTP call holding the single Prisma connection would stall the whole process. `AiService.run` loads all context first, releases, calls Anthropic (no DB), then writes metering. Interactive calls are guarded by a per-company in-process semaphore (max 3 → 429) rather than the job queue (the queue is for async/background work; copilot is synchronous/interactive). Phase-2 batch AI would use the job queue.
- **Grounding without RAG (v1).** The KB is injected whole (capped at `KB_CHAR_BUDGET`) into a prompt-cached system block — no embeddings/vector store. For the small KBs tenants start with, full-context + prompt caching is cheaper and simpler than RAG. Revisit (embeddings + retrieval) only when a tenant's enabled KB regularly exceeds the budget.
- **Gating mirrors existing patterns.** Effective AI-on = `subscription.ai_enabled && companies.ai_enabled`; the spend cap resolves `companies.ai_monthly_cap_cents ?? platform default` exactly like `usage_limit_action` / effective-limits. `features.aiEnabled` on `GET /billing/subscription` lets the UI hide AI cleanly (same as `webhookEnabled`). Plan flag is whitelisted in `mapPlanData` (the plan mass-assignment boundary) — add future AI plan fields there.

## Public pricing cards read from `subscriptions` (single source of truth) (2026-06-01)
- The landing-page pricing section is driven by the **real plan rows** (`subscriptions`), not a separate marketing table — so the advertised price/limits can never drift from what is actually billed. Marketing/visibility fields (`is_public`, `display_order`, `is_highlighted`, `tagline`, `features` JSON, `cta_label`, `currency`, `billing_period`) were added to `subscriptions` and edited in the existing super-admin Plans editor. A separate `pricing_plans` table was deliberately rejected (double entry + drift).
- `GET /api/public/pricing` (`PublicModule`) is **unauthenticated by design** — no guards, no tenant scope; it serves logged-out visitors. It lives under the `/api` prefix and returns ONLY `is_public` plans ordered by `display_order`. Cached 5m (`public:pricing` key); `SuperAdminService.createPlan/updatePlan` bust that key. NEVER put tenant/JWT data on a `public/*` route.
- `SuperAdminService.mapPlanData()` is the mass-assignment boundary for plans (the controller passes `@Body() any`) — it whitelists every editable plan field incl. the new pricing fields and coerces types. Add new plan fields there, not by widening the controller.
- The frontend pricing section (`components/landing/pricing-section.tsx`) **fails graceful**: it hides entirely on fetch error or when no plan is public, so the landing page never shows a broken/empty pricing area. Plan selection is NOT part of signup — the CTA goes to `/register` and the super-admin still assigns the plan at activation.

## Cumulative usage (contacts/templates/users) = live COUNT, not the monthly counter (2026-06-01)
- **The capped cumulative dimensions are NEVER read from `usage_metering`.** `usage_metering.contacts_stored` / `templates_used` are per-month counters (`period`-keyed, reset to 0 each calendar month). Contacts/templates/users are cumulative *stored* resources; the plan cap limits the running total. The single source of truth for "current usage of a capped dimension" is `getStoredUsage()` in `common/utils/usage-counts.ts` — live `contact.count` + `template.count` (both `deleted_at:null`, all statuses) + active `user.count`. This mirrors the `effective-limits.ts` single-source pattern.
- **Every enforcement/warning/display consumer uses it (or an inline `contact.count`/`template.count`):** `PlanGuard`, `LimitWarningService` (80%), `LimitNotifierService` (90/99/100 + banner snapshot), `BillingService.getSubscription`, `AnalyticsService.usage` (and the dashboard, which reuses `usage()`), `SuperAdminService.getClientDetail` (limit bars) and `getUsage` (the super-admin Usage page, now company-driven). DO NOT reintroduce a `usage_metering.contacts_stored`-based "current usage" anywhere — that was the month-rollover reset bug (see ERRORS "[Usage] contacts/templates reset every month").
- **What `usage_metering` is still for:** genuinely per-period consumption — `messages_sent`, `webhook_calls`, `conversations_opened` — and to host the `thresholds_notified` fire-once ledger. `contacts_stored`/`templates_used` are still incremented (now meaning "added this period") but no display reads them. Renaming those columns would be a migration and is deliberately deferred — the meaning is documented here instead.
- **Basis decision:** the cap counts ALL non-deleted contacts/templates (including `blocked`/`archived` contacts — they still occupy a stored row). `activeContacts` (non-blocked) exists only as a separate super-admin snapshot tile, not for the cap.

## Per-tenant timezone + printable invoices (2026-05-23)
- **Timezone resolution is GLOBAL in the frontend, not per-call.** `lib/utils.ts` holds a module-level `activeTimeZone`. AuthProvider calls `setActiveTimeZone(company.timezone)` after `/auth/me` returns. Every `fmtDate`/`fmtDateTime` call uses that value via `Intl.DateTimeFormat({ timeZone })`. **Don't pass tz into call sites** — there are ~120 of them and the next refactor will undo it. If you need a one-off override (e.g. an invoice PDF in the OPPOSITE tz from the viewer), build a small helper that wraps `Intl.DateTimeFormat` locally. Logout calls `setActiveTimeZone(null)` to reset to browser default for the login screen.
- **The IANA name MUST be validated** before writing — `Intl.DateTimeFormat({timeZone:'bogus'})` throws `RangeError`. The backend validates in `AuthService.updateCompanyTimezone` via a defensive `new Intl.DateTimeFormat(..)` instantiation; the frontend's `setActiveTimeZone` ALSO validates and falls back to undefined instead of crashing every render. Either side rejecting is fine; both rejecting is paranoid but cheap.
- **PDF strategy: client-side print, not server-side render.** The `/billing/invoice/[id]/print` page is a regular Next.js page sized for A4 portrait via `@page { size: A4 portrait; margin: 12mm 14mm }`. The "Print / Save as PDF" button calls `window.print()`; the browser produces the PDF. This avoids puppeteer (won't run on Hostinger shared) AND avoids pdfkit (looks ugly without ~500 lines of styling). The trade-off: the user clicks "Save as PDF" in the print dialog one extra time — acceptable for an admin/billing workflow. **Don't add a server-side PDF library** unless we move to a host that can run headless Chrome.
- **The print page is tenant-only** (under `(app)/`). Super-admin reaches it via the existing impersonate flow. Building a super-admin-direct path would require either a separate auth gate on the same route or duplicating the page — both worse than impersonation, which is a one-click action that already exists.
- **`getInvoice` returns the company + plan snapshot inline** so the print page hydrates in ONE request. The `company` shape on the response (`{ id, name, logo_url, timezone, owner: {name, email}, plan: {plan_name, monthly_price, setup_fee} }`) is the PDF's data contract — don't trim fields without checking the print page.
- **Legacy-invoice migration is opt-in.** `backend/scripts/rewrite-legacy-invoices.ts` is dry-run by default. The `scripts/` directory is EXCLUDED from `tsconfig.build.json` because including it shifts nest's rootDir computation → `dist/main.js` ends up at `dist/src/main.js` and `server.js` (which requires `./dist/main`) breaks. Don't remove that exclude.

---

## Per-client limit overrides + usage notifications (Phases 4 + 4.5 — 2026-05-23)
- The single source of truth for "what cap applies to this tenant" is `resolveEffectiveLimits()` in `common/utils/effective-limits.ts`. Every consumer (PlanGuard, LimitNotifierService, LimitWarningService, super-admin client-detail payload) uses it — DO NOT inline an `override ?? subscription.<field>` ternary in any of those callers. If you add a fourth dimension later, only this helper changes.
- `LimitNotifierService.evaluate(companyId, dim)` is wired into `UsageMeteringService.increment` AFTER the row write — same place as the legacy `LimitWarningService.check`. The two coexist (warning fires the 80% webhook; notifier fires 90/99/100 socket+email+webhook). Notifier is non-throwing — caller (an increment) MUST NOT be broken by a notification failure.
- **Fire-once ledger:** `usage_metering.thresholds_notified` is a JSON array of strings like `"contacts:90"`. The append-if-absent uses an `updateMany` with a `JSON_CONTAINS = false` WHERE clause — a parallel caller's identical write reports `count=0` and skips silently. This is best-effort idempotency; double-firing once under high concurrency is acceptable (the WHERE clause + the Set-based pre-check keep it rare). NEVER drop the in-memory `Set` pre-check.
- **Scope cut for v1 (deliberate):** notifier evaluates `contacts` + `templates` only. `users` is a live count (not a per-period counter), so a future "warning when team adds the Nth member" needs a different trigger path through `TeamService`. Messages / webhook_calls / conversations have no Subscription cap. Don't extend the notifier dimensions without a corresponding cap field.
- `GET /api/billing/usage-warnings` is TenantGuard'd (only useful for active tenants). The sibling `GET /api/billing/account-status` stays JWT-only (a suspended tenant MUST still be able to call it — that endpoint is what surfaces the billing-blocked screen). Don't unify them.
- **MailService** (`common/services/mail.service.ts`) is the shared Resend-or-SMTP sender, used by `LimitNotifierService` for usage + suspension emails. AuthService keeps its own inline sender (verification emails) — NOT migrated in this commit on purpose: the verification path is the most-exercised email flow on the platform; don't disturb it for a refactor.
- **Suspension email** fires once per non-suspended → suspended transition: `SuperAdminService.suspendClient` checks the prior status before sending; `BillingService.enforceCron` only sends inside the loop that actually flips the company. Re-clicking "Suspend" or a second cron run won't re-spam.
- **Banner UX rule:** per-session dismissal only — `sessionStorage` key `${companyId}:${period}:${dim}:${threshold}`. A new session (new tab/window/browser restart) shows the banner again as long as the condition holds. Don't promote this to localStorage — the whole point is the warning recurs until acted on.
- **Navbar pulse:** only renders when `usageSeverity === 'critical'` (≥99%). At `warn` (90%) the chip is static amber; otherwise hidden. Don't make 90% pulse — it would condition users to ignore the animation.

---

## Super-admin invoice tooling (Phase 3 — 2026-05-23)
- One-off invoices are a deliberately distinct path from the activation-anchored 30-day cycle. They live in the same `invoices` table but use the namespace `INV-{companyId}-OFF-{YYMMDD-HHMMSS}` so they can NEVER collide with the cycle numbers `INV-{companyId}-{cycleStartYYYYMMDD}` that `InvoiceGeneratorService.generateDueInvoices()` raises. The 'OFF' segment is the marker — don't drop it. `period` is NULL on one-offs (the cycle requires `period`'s `YYYY-MM` for backwards-compat aggregation; one-offs aren't part of a cycle).
- `POST /api/super-admin/billing/invoices/generate` is just `BillingService.generateInvoices()` → `InvoiceGeneratorService.generateDueInvoices()` — the same routine the daily cron runs. It is **idempotent** (cycle invoices already raised for this cycle are skipped via `invoice_number` uniqueness). Running it manually is therefore safe; the surfaced confirm exists only to make the action deliberate, not because re-runs are dangerous.
- Per-row "Mark paid" on the super-admin Billing list reuses the existing `POST /api/super-admin/billing/invoices/:id/mark-paid` — no new endpoint. `BillingService.markPaid` ALREADY contains the auto-reactivation logic for cron-suspended companies (per Billing-Lifecycle conventions); do not duplicate that logic in the UI or a new wrapper.
- Amount validation happens in the service via `BadRequestException` (400), not the controller — services own domain rules; controllers stay thin. Tests in the existing invoice-generator spec set the pattern for negative-amount handling.

---

## Super-admin client profile (Phase 2 — 2026-05-23)
- `GET /api/super-admin/clients/:id/detail` is a SIBLING of the existing `GET /clients/:id`, not a replacement — built so the `/super-admin/clients/[id]` profile page hydrates in ONE call (8 KPIs + full invoice history + integrations + last-50 audit + current usage all in one round-trip). The simpler `/clients/:id` endpoint is preserved untouched for backward compat with any future caller; do not delete it.
- The effective usage-limit policy on the response (`effective_usage_limit_action`) mirrors PlanGuard's resolution exactly: `companies.usage_limit_action ?? PlatformSettingService.getUsageLimitAction()`. Always show the effective value on the UI; show "(override)" only when the per-company value is non-null.
- Webhook callback URLs are NOT returned by the API — they're composed client-side from `window.location.origin + '/webhooks/{meta|shopify}/' + key`. This is the same runtime-origin rule used elsewhere (`mediaUrl()` etc.); never bake origin at build time.
- Delete uses a **type-the-name** confirm (not the generic `ConfirmDialog`). The button is disabled until the typed text exactly equals `company.name`. Implemented inline in the page — do not extract into the shared modal lib yet (single use site).
- "Mark paid" reuses the existing super-admin endpoint `POST /api/super-admin/billing/invoices/:id/mark-paid` — no new mutation endpoint added for Phase 2. `BillingService.markPaid` already auto-reactivates a cron-suspended company once it has no remaining pending|overdue invoices (per Billing-Lifecycle conventions in CLAUDE.md).
- The list page (`/super-admin/clients`) no longer renders a Details modal — that responsibility migrated entirely to the profile page. Inline activate/suspend confirms remain so the most common operation (status flip) doesn't require a page navigation.

---

## Core Patterns

### API Response Shape
All API endpoints return this shape:
```typescript
{
  success: boolean,
  data: T | null,
  message: string,
  meta?: {
    page?: number,
    limit?: number,
    total?: number
  }
}
```

### Tenant Scoping Pattern
Every service method that touches the DB receives `companyId` as its first argument:
```typescript
// CORRECT
async getContacts(companyId: number, filters: FilterDto) {
  return this.prisma.contact.findMany({
    where: { company_id: companyId, deleted_at: null, ...filters }
  });
}

// WRONG — never do this
async getContacts(filters: FilterDto) {
  return this.prisma.contact.findMany({ where: filters }); // missing company_id!
}
```

### Guard Execution Order
```
@UseGuards(JwtAuthGuard, TenantGuard, PlanGuard)
```
Guards execute left to right. TenantGuard attaches `req.companyId`. PlanGuard reads `req.companyId` to check limits.

### EncryptionService Usage
```typescript
// Before saving to DB
const encrypted = this.encryptionService.encrypt(plainText);
await this.prisma.shopifyIntegration.create({ data: { access_token_encrypted: encrypted } });

// Before using in API call
const plain = this.encryptionService.decrypt(record.access_token_encrypted);
```

### Job Queue Pattern (MySQL-backed)
No Redis. All async jobs use the `jobs` table with a polling worker:

```typescript
// Enqueue a job
await this.jobQueueService.enqueue('broadcast', { broadcastId, contactId }, { delayMs: 0 });

// Register a worker (done once in module init)
this.jobQueueService.registerWorker('broadcast', async (payload) => {
  await this.processBroadcastJob(payload);
}, 3); // concurrency 3
```

**Poller design:**
- `setInterval` every 2000ms
- `SELECT ... FOR UPDATE SKIP LOCKED` — safe for single-process and future multi-process
- Lease: `locked_until = NOW() + 30s` (renewed by worker on long jobs if needed)
- Retry backoff: 60s → 300s → 1800s (attempts 1 → 2 → 3, then status = `failed`)
- Queue names: `'broadcast'` | `'webhook'` | `'message'`

### In-Process Cache (node-cache)
```typescript
// Set with TTL
this.cache.set(`subscription:${companyId}`, subscriptionData, 300); // 5min

// Get
const cached = this.cache.get<SubscriptionData>(`subscription:${companyId}`);
if (cached) return cached;
```

### Socket.io Room Convention
```typescript
// Join room on connection
socket.join(`company:${companyId}`);

// Emit to all agents in a company
this.server.to(`company:${companyId}`).emit('message.received', payload);
```

### Media File Path Convention
```
/storage/media/{company_id}/{YYYY}/{MM}/{uuid}.{ext}
```

### Soft Delete Convention
Tables with soft delete have `deleted_at DateTime?`.
All queries must include `where: { deleted_at: null }` unless intentionally querying deleted records.

---

## Database Decisions
- Used `jobs` table (MySQL/MariaDB) instead of Redis/BullMQ for the job queue — avoids a Redis dependency; MySQL polling with `SKIP LOCKED` achieves the same reliability
- Used `node-cache` for in-process caching — single Node.js process, so in-process cache is safe and avoids Redis dependency
- `messages` table indexed on `(conversation_id, timestamp DESC)` for inbox query performance
- `usage_metering` uses a `UNIQUE INDEX (company_id, period)` so upserts are safe
- Auth: httpOnly cookie for refresh token (not localStorage) — XSS-safe
- Access token stored in JS memory only (not localStorage) — XSS-safe
- Prisma middleware uses `AsyncLocalStorage` from `node:async_hooks` for tenant context injection
- **DB pool:** `connection_limit=18` on VPS (was `connection_limit=1&pool_timeout=0` on shared hosting — that workaround is retired). MariaDB container on the same Docker network handles concurrent connections fine.

---

## Module Decisions
- Auth uses httpOnly `Secure; SameSite=Lax` cookie for refresh token
- Access token kept in React memory (JS variable), not localStorage
- Axios interceptor handles 401 → call `/auth/refresh` → retry original request
- Socket.io gateway lives in inbox module (Phase 2), not a shared module
- JobQueueService runs inside the main NestJS process — no separate worker files or processes
- CacheService TTL: subscription data 5 min, analytics data 5 min
- Super admin IP whitelist bypassed in `NODE_ENV=development`
- Response headers use `X-CodesApp-*` prefix (not X-ChatCode-*)
- (FE-1) Onboarding gate enforced in the `(app)` layout, not Next middleware (middleware only sees cookies, not onboarding state)
- (FE-1) Toast is an internal provider, not sonner/react-hot-toast — avoids Hostinger build-time registry/CDN flakiness
- (FE-1) Inbox is a persistent route-group layout (list) + nested page (thread); list-level socket state lives in the layout so it survives thread navigation

---

## Known Limitations
> Record things that are intentionally simplified for v1

- 2FA is scaffolded but not enforced in v1
- One WhatsApp number per company (multi-number is Phase 2)
- No file preview for documents in inbox (show download link only)
- Broadcast throttle is fixed at 10 msg/sec (configurable in Phase 2)
- In-process cache (`node-cache`) is lost on process restart — acceptable for TTL'd data

---

## Third-Party API Notes
> Record any quirks discovered during integration

### Meta WhatsApp Cloud API
- Media URLs from Meta expire in ~10 minutes — download immediately on receipt
- 24hr customer service window: after expiry only template messages allowed
- Webhook verification: respond to GET with hub.challenge within 5 seconds
- Message status webhooks arrive separately from message webhooks

### Shopify
- Webhook HMAC header: `X-Shopify-Hmac-Sha256`
- Verify using `SHOPIFY_WEBHOOK_SECRET`, not the API secret
- Always respond 200 within 5 seconds or Shopify retries
- Register raw body parser for `/integrations/shopify/webhook` BEFORE global body parser

---

## Inbox real-time event reference (Phase 2)

All events scoped to room `company:{companyId}`. Client must connect with
`socket.io-client` passing `auth.token` (or `Authorization: Bearer <jwt>`
header) and `transports: ['websocket', 'polling']`.

### Server → client
| Event | Payload | Source |
|---|---|---|
| `agent.online` | `{ userId }` | Socket connect (after JWT verify) |
| `agent.offline` | `{ userId }` | Socket disconnect |
| `message.received` | `{ message, conversationId, contactId, isNewContact }` | `MetaWebhookService` worker |
| `message.sent` | `{ message }` | `InboxService.sendMessage` |
| `message.status` | `{ messageId, status }` | `MetaWebhookService` status updates |
| `message.read.bulk` | `{ conversationId, readBy, readAt }` | `mark.read` event or `POST /mark-read` |
| `conversation.assigned` | `{ conversationId, userId }` | `InboxService.assign` |
| `conversation.updated` | `{ conversationId, status?, addedLabel?, removedLabel? }` | label/status mutations |
| `typing.start` / `typing.stop` | `{ conversationId, userId }` | Client-originated |
| `agent.viewing` / `agent.left` | `{ conversationId, userId }` | Client-originated, used for collision detection |
| `broadcast.progress` | `{ broadcastId, sent, failed, total, status? }` | `BroadcastWorker` every 25 jobs + on completion |

### Client → server (subscribed)
- `typing.start` / `typing.stop` — broadcast to room
- `agent.viewing` / `agent.left` — collision detection
- `mark.read` — server updates `read_at` + `read_by_user_id` then broadcasts `message.read.bulk`

### Authentication
`WsJwtGuard.authenticate()` is called in `handleConnection()` so unauthenticated
sockets are disconnected at handshake — not deferred to first event. Inside the
guard, JWT secret falls back to the insecure placeholder string only when
`JWT_SECRET` is missing (matches `JwtStrategy` behavior so dev still works).

---

## Broadcast throttle implementation (Phase 2)

`BroadcastsService.dispatch()` enqueues per-contact `'broadcast'` jobs with
`delayMs = index * 100`. With worker concurrency=3, this yields ~10 messages
per second per broadcast (and per company, since each company has its own
broadcasts and worker pool is shared globally — total throughput at the
process level is capped by concurrency, not by the spacing).

Status flow:
- `draft` → `sending` on `/send` after dispatch enqueues all jobs
- `scheduled` → `sending` when the single scheduler `dispatch` job fires at `run_at`
- `sending` → `completed` when `sent_count + failed_count >= total`
- Any state ≤ `sending` → `cancelled` via `/cancel` (deletes pending jobs by
  `JSON_EXTRACT(payload, '$.broadcastId')`)

Delivered / read counts are bumped by `MetaWebhookService.handleStatus()`
when it sees a status webhook for a message whose `broadcast_id` is set.

Worker progress emit: every 25 completed jobs the worker emits
`broadcast.progress` to the company room. On completion it emits one final
event with `status: 'completed'`.

---

## Bot engine — fire_webhook handoff to Phase 3

`BotEngineService.runForMessage()` is invoked by `MetaWebhookService` after
the inbound message is persisted. Action types:

- `reply_template` / `send_text` → calls `InboxService.sendMessage` (re-uses
  24hr-window enforcement and DB persistence).
- `assign_agent` → updates `conversations.assigned_user_id` only if it is
  currently unset (so manual assignment is never overwritten).
- `apply_tag` → merges into `contacts.tags` JSON array; no-op if already present.
- `fire_webhook` → **stub for Phase 3**. Enqueues a `'webhook'` job with payload:
  ```json
  {
    "event": "keyword.triggered",
    "webhookEndpointId": <int>,
    "data": { "companyId", "conversationId", "messageId" }
  }
  ```
  No worker is registered for the `'webhook'` queue in Phase 2 — jobs stay
  `pending` until the outbound webhook module (Phase 3) registers its worker.

Active-bot cache: `bots:active:{companyId}` (TTL 60s, via `CacheService`).
Invalidated on every POST/PATCH/DELETE/toggle bot mutation.

---

## Cross-module forward references (Phase 2)

- `InboxModule ↔ BotsModule` — `InboxModule` imports `BotsModule` for
  `BotEngineService`; `BotsModule` imports `InboxModule` for `InboxService`.
  Both use `forwardRef(() => ...)` in both `imports` and constructor
  `@Inject(forwardRef(...))` to break the cycle.
- `InboxGateway` is exported by `InboxModule` so `BroadcastWorker` can emit
  `broadcast.progress` to the company room without duplicating socket logic.

---

## Webhook delivery & HMAC contract (Phase 3)

`WebhookDispatcherService.dispatch(companyId, event, data)` is the single
fan-out entry point (exported by `WebhooksModule`, injected by inbox, bots,
contacts, templates, billing). It loads active endpoints subscribed to the
event (cached at `webhook-endpoints:{companyId}`, TTL 60s, invalidated on every
endpoint mutation), enqueues one `'webhook'` job per matching endpoint, and
never throws to the caller.

`WebhookWorker` (concurrency 3) applies rules **in order** on each pickup:
(a) endpoint missing/inactive → log `failed` reason `endpoint_inactive_or_missing`, consume (no throw);
(b) stale job → log `failed` reason `stale`, consume — see "Phase 2 webhook backlog" in ERRORS.md;
(c) decrypt `secret_key_encrypted`;
(d) build canonical payload `{ event, delivery_id (uuid v4), timestamp (iso), company_id, data }`;
(e) sign `X-CodesApp-Signature: sha256=<hex>` = HMAC-SHA256(rawJsonBody, secret);
(f) POST via Node native `https` (10s timeout, `agent:false` — no keepalive) with
`X-CodesApp-Signature/-Event/-Delivery/-Timestamp` + `Content-Type: application/json`;
(g) status policy: 2xx → log success; 3xx/4xx except 408/429 → log `client_error`, consume (client misconfigured, do NOT retry); 5xx/408/429/network/timeout → log attempt then THROW so `JobQueueService` backs off 60s/300s/1800s;
(h) `usage_metering.webhook_calls` incremented (raw SQL, no UsageMeteringService — avoids re-entering the limit-warning → dispatcher path) on every attempt.

Signature is over the exact raw JSON body string the client receives.
`webhook_logs.payload` stores `{ payload, reason }` (schema has no `reason`
column).

## Limit warning idempotency (Phase 3)

`UsageMeteringService.increment()` calls `LimitWarningService.check(companyId,
field)` after every atomic increment. The check loads subscription limits
(cached `subscription:{companyId}`, 5m) + current-period usage. It fires
`subscription.limit.warning` via the dispatcher exactly once per
(period, dimension) when `0.8 <= used/limit < 1.0`, guarded by a cache flag
`warning:{companyId}:{YYYY-MM}:{dimension}` with TTL = ms remaining in the
month. The 100% hard block stays owned by `PlanGuard` (Phase 1). Only
`contacts` and `templates` dimensions have plan limits; other fields are no-ops.

## Cron secret fallback (Phase 3)

`CronGuard` reads `X-Cron-Secret` header first, then falls back to `?secret=`
query param (UptimeRobot free tier custom-header support is flaky). Compared
constant-time (`crypto.timingSafeEqual`) against `CRON_SECRET`. Missing or
mismatch → **403** (changed from 401 in Phase 2). All cron endpoints are GET,
idempotent, return a JSON summary.

## Cloud API onboarding state machine (Phase 3)

`companies.onboarding_status` JSON canonical shape:
`{ step:1-5, completed:boolean, metaAppId, metaAccessTokenEncrypted,
webhookVerifiedAt, testMessageSentAt }`. Step 3 throws **503** if
`EncryptionService.isUsingPlaceholderKey()` (no real ENCRYPTION_KEY) — never
store secrets under the insecure placeholder. Step 4 writes the real
`companies.waba_id` / `companies.phone_number_id` **columns** (inbox/broadcast/
templates read these). Step 5 sends a test template then stamps
`completed=true`. `/onboarding/status` never returns the token (redacts to
`(set)`). `reset` (owner-only) wipes the JSON + nulls the two columns; it does
NOT delete contacts/messages.

## Per-company Meta credentials (multi-tenant Meta client) (Phase 3)

`MetaClientService.getAccessToken()` reads `onboarding_status.metaAccessTokenEncrypted`
(falls back to the Phase 2 `metaAccessToken` key for pre-migration rows) and
decrypts per request. `MetaClientService.assertOnboarded(companyId)` throws
**412** when `onboarding.completed !== true`; it is called at the start of
inbox send, broadcast worker, and template sync — but NOT from onboarding
step-5 (that runs before `completed` is stamped, so it would deadlock the
wizard).

---

## Frontend patterns (FE-1)

### Token rehydration on mount
The access token lives only in JS memory (`lib/api.ts`). `AuthProvider` calls
`POST /auth/refresh` once on mount (httpOnly `refresh_token` cookie); success →
store new access token + user, failure → the `(app)` layout pushes to `/login`.
No localStorage/sessionStorage anywhere. The axios response interceptor also
does 401 → refresh → retry → (on refresh fail) redirect to `/login`.

### Onboarding gate placement
Enforced in `app/(app)/layout.tsx`, NOT middleware. Middleware (`middleware.ts`)
only checks `refresh_token` cookie presence to bounce logged-out users. The
layout fetches `GET /onboarding/status`; if `completed !== true` and route is
not `/onboarding` it redirects. The gate **fails open** if the status call
errors (never trap the user). `apiFetch({noOnboardingRedirect:true})` is used
by the layout + wizard so the 412 auto-redirect doesn't fight the gate.

### SocketProvider scoping
`SocketProvider` wraps only the `(app)` group (inside the layout, after auth +
gate pass). `auth: (cb) => cb({ token: getAccessToken() })` is invoked by
socket.io-client on every (re)connect, so a rotated access token is picked up
automatically with no manual reconnect. Transports `['websocket','polling']`.
`useSocket()` exposes `status` (connected/connecting/disconnected), `on()`
(returns unsubscribe), and `emit()`.

### 24hr window enforcement on the composer
`windowCountdown(window_expires_at)` (lib/utils) returns `{open,label}`.
`open===false` when the timestamp is null or in the past → free-form textarea
is replaced by a notice + template-only button. Open → textarea + send +
template picker + (disabled) attachment button. The backend independently
enforces this (403) — the UI is a UX mirror, not the source of truth.

### Agent collision detection
On thread mount: `emit('agent.viewing',{conversationId})`; on unmount:
`emit('agent.left',...)`. Incoming `agent.viewing` for the same conversation
from a different `userId` shows a yellow "another agent is also viewing"
banner; `agent.left` clears it. Incoming `typing.start/stop` rendered (we only
emit our own typing on textarea change/blur).

### Inbox realtime event handling
List (inbox layout): `message.received`→bump row unread (0 if active),
`message.read.bulk`→reset row unread, `conversation.assigned/updated`→refetch,
reconnect→refetch. Thread: append on `message.received`/`message.sent` (dedupe
by id), `message.status`→update ticks, `message.read.bulk`→mark inbound read,
`conversation.assigned/updated`→reload header, reconnect→reload convo+messages.
`broadcast.progress` is received by the socket but ignored in FE-1.

### Error code → UX mapping
401 → axios interceptor refresh+retry, then `/login`. 412 → redirect
`/onboarding`. 403 → toast backend `message`. 5xx → toast generic +
`console.error`. All via `ApiError` thrown from `apiFetch`.

### Library choices
Toast: internal `ToastProvider` (no external lib). Forms: react-hook-form +
zod. Charts: recharts. Icons: lucide-react. Styling: Tailwind only.

---

## Frontend patterns (FE-2a)

### CSV import — client-side column mapping
`POST /contacts/import` accepts **only** a multipart `file` (no mapping DTO;
the importer keys on literal column names `phone,name,email,tags` and ignores
custom_fields). The 3-step modal (`components/contacts/csv-import-modal.tsx`)
therefore: (1) parses headers + first 5 rows in-browser with a tiny inline
RFC-4180 parser — no papaparse dep added; (2) lets the user map each header to
`name|phone|email|tag|skip` (multiple `tag` columns merge, comma-split into
individual tags); (3) **re-exports a normalized CSV** (`phone,name,email,tags`
header) as a `Blob` and uploads it as `file` via `FormData`. Result step reads
the backend summary `{created, skipped, invalid, capped}`; `capped===true`
shows a plan-limit-reached upgrade notice (backend does not return X-of-Y or a
row number, so copy is generic). custom_fields mapping is intentionally NOT
offered (importer drops it).

### Super-admin route-group layout
`app/super-admin/layout.tsx` owns the dark chrome + nav for the whole
`/super-admin/*` group. It renders `/super-admin/login` bare and applies a
single token-presence gate (no `getAccessToken()` → `router.replace(login)`)
to all other routes. Real credential validation stays per-page: each page's
data load catches `ApiError` 401/403 and redirects. `/super-admin/dashboard`
was slimmed (header moved to layout) and now uses `apiFetch` like clients.

### Segment filter shape used by the UI
The segments drawer (`components/contacts/segments-drawer.tsx`) builds exactly
the backend `SegmentFilterDto`: `{ tags?: string[], status?:
active|blocked|archived, lastMessageAfter?: ISO, lastMessageBefore?: ISO,
hasEmail?: boolean }`. Date inputs are `YYYY-MM-DD` and converted to ISO on
save. The contacts page segment dropdown reads `GET /contacts/segments` and
filters server-side via `?segmentId=`.

### Contacts list filter reality
Backend `ListContactsDto` supports `search, tag (single), status, segmentId,
page, limit` only. The UI exposes single-select tag (not multi — backend takes
one), server status/segment/search/pagination. The "Last activity" filter has
**no backend support** and is applied client-side to the current page only
(documented limitation, surfaced via a tooltip).

### Optimistic super-admin actions
`/super-admin/clients` activate/suspend are **PATCH** (`/clients/:id/activate`
| `/suspend`) — the controller uses PATCH, not POST as some prompts state.
Row status is updated optimistically and rolled back on error with an inline
banner. List has no server search/status filter → both are client-side over
the server-paginated page. Owner email is NOT in the list response
(`getClients` includes only `subscription`) so the table shows plan instead;
owner email would need a per-row detail fetch (deferred).

## Frontend patterns (FE-2b)

### Broadcasts list pagination & live progress
`GET /broadcasts` returns a **plain array with no total count**. The list uses
prev/next where "Next" is enabled only when the returned page is full
(`rows.length === LIMIT`) — same approach as the inbox list. Live updates:
the page subscribes via `useSocket().on('broadcast.progress', …)` (payload
`{broadcastId,sent,failed,total,status?}`, emitted by `BroadcastWorker` every
25 jobs + on completion) and patches the matching row's counts/status in place.
A `rowsRef` mirror avoids resubscribing on every data change. Analytics is a
modal hitting `GET /broadcasts/:id/analytics` (the only place a real `total`
is available); there is no `/broadcasts/[id]` page (out of FE-2b scope).

### Audience builder
`components/broadcasts/audience-builder.tsx` is a controlled component emitting
either `{segmentId}` or `{filter: SegmentFilter}` (same `SegmentFilterDto`
shape as FE-2a segments). Manual contact-id selection is intentionally not
offered (no contact-picker endpoint). `/broadcasts/new` doubles as the draft
editor via `?id=` (read from `window.location.search`, not `useSearchParams`,
to avoid the Next 14 prerender/Suspense requirement) — backend only allows
editing while status is `draft`.

### Bot action builder
`components/bots/bot-form-modal.tsx` builds the `actions[]` array (1–10) to the
exact `BotActionDto` union. Per-type required-field validation runs client-side
before submit and empty optional fields are stripped. `assign_agent.userId`
and `fire_webhook.webhookEndpointId` are raw numeric inputs (no team-list
endpoint exists; webhook management UI is FE-3) with inline notes. Bot
`DELETE` is a **hard delete** (no soft-delete column) — the confirm copy says
so. Toggle is `PATCH /bots/:id/toggle` with optimistic status flip + rollback.

## Frontend/runtime patterns (FE-2c hardening)

- **Media serving:** WhatsApp media is written by `MediaService` to
  `<cwd>/../storage/media/<companyId>/<yyyy>/<mm>/<uuid>.<ext>`.
  `messages.media_url` stores the **web path** `/storage/media/...` (NOT the
  absolute fs path). `main.ts` mounts `express.static(<cwd>/../storage)` at
  `/storage` **before** the Next/backend router (registered on the raw
  Express instance, fallthrough:false). `/storage` is in `BACKEND_ROOTS` and
  excluded from the `/api` prefix. Filenames are random UUIDs (capability
  URLs); per-tenant media auth is a known future hardening. `mediaUrl()`
  resolves `window.location.origin` at runtime (root origin, not `/api`).
- **Session restore:** root `/` redirects to `/dashboard` (NOT `/login`) so
  the `(app)` silent-refresh gate can restore the tenant session; only a
  cookieless visitor is bounced to `/login` (middleware). `/login`
  auto-forwards an already-authenticated user. Super-admin mirrors this:
  `POST /super-admin/auth/refresh` (IP-guarded) rehydrates from the
  `sa_refresh_token` cookie; the super-admin layout calls it before
  bouncing to login (access token is memory-only by design).
- **Inbox realtime list:** on `message.received` the conversation is moved
  to the top with an updated `last_message`/`updated_at` (client-side
  re-sort — render is array-ordered); unknown conversation → `load()`
  (server sort+filters). List uses **infinite scroll** (append next page on
  scroll, dedupe by id), not prev/next; filter/search reload from page 1.
- **New-message notification:** the `(app)` shell shows a toast + a short
  WebAudio beep on `message.received`, suppressed when the active path is
  that conversation's thread. No audio asset; no-ops if audio is blocked.
- **Onboarding self-service:** `webhook_key` AND `webhook_verify_token` are
  auto-generated once (immutable) by `ensureWebhookConfig`; step 2 shows
  both read-only (copy buttons) and only collects the app secret. Step 3
  token + step 2 app secret are optional on re-submit (blank = keep);
  step 4 pre-fills — re-editing one step never forces re-entering secrets.

## Multi-tenant webhooks — Option B (per-tenant Meta app) + Option A fallback

The platform is **not** yet a verified Meta Tech Provider, so each client uses
**their own Meta app**. Meta signs inbound POSTs with the *subscribing app's*
secret and the GET handshake uses the verify token configured in *that* app —
so a single platform `META_APP_SECRET`/`META_VERIFY_TOKEN` cannot validate
many clients. Resolution:

- `companies.webhook_key` — immutable, company-name-seeded unique slug
  (`<slug>-<4hex>`, generated once in `OnboardingService.ensureWebhookKey`,
  never recomputed on rename). Each tenant's callback URL is
  `https://apps.codentra.pk/webhooks/meta/{webhook_key}`.
- `companies.webhook_verify_token` is **auto-generated** server-side
  (`vt_<16 bytes hex>`) by `ensureWebhookConfig`, alongside `webhook_key`,
  on first `getStatus`/step 2 — generate-once, never overwritten (same
  immutability rule as the key; preserves any pre-existing manually-set
  token). The client only copies it into Meta; step 2 no longer asks them
  to invent one. `webhook_app_secret_encrypted` (AES-256-GCM) is the only
  secret captured in **onboarding step 2** (`Step2WebhookDto.appSecret`,
  optional on re-submit → keeps stored value; 503 if `ENCRYPTION_KEY` is
  the placeholder, same guard as step 3).
- `MetaWebhookController.resolveSecrets(key?)`: with a key → that company's
  stored verify token / decrypted app secret, **each falling back to the
  platform `META_*` env when null**; without a key (legacy `/webhooks/meta`)
  → env only. Both `@Get()/@Post()` (keyless) and `@Get(':key')/@Post(':key')`
  routes exist; `webhooks/meta/(.*)` is already excluded from the `/api`
  prefix in `main.ts`, so the param route needs no routing changes.
- Inbound is still demultiplexed to the right tenant by `phone_number_id`
  in the payload (unchanged) — the key only selects which secrets validate.

**Forward-compatibility to Option A (Tech Provider / Embedded Signup):** when
verified, new tenants onboard via Embedded Signup and store **no** per-company
secret → `resolveSecrets` automatically uses the platform env. Legacy Option-B
tenants keep working on their own secrets. Switching a tenant to A = clear its
per-company secret columns + re-onboard (one client action); no schema teardown,
no CRM data migration (token/WABA/phone storage shape is identical).

## Outbound media + reply (FE-2d)

**Meta pre-upload flow.** Outbound media is a *new* path, never folded into
`sendMessage`. `InboxController POST /inbox/conversations/:id/send-media`
(multipart, `FileInterceptor` memory storage, 25MB hard cap) →
`InboxService.sendMedia`. Order inside `sendMedia`: `assertOnboarded` (412) →
conversation+company scope check → 24hr window (403, same message as
`sendMessage`) → per-type mime/size validation against `MEDIA_RULES` (400) →
save the buffer to disk under the **inbound convention**
(`<cwd>/../storage/media/{companyId}/{YYYY}/{MM}/{uuid}.{ext}`), persist the
**web path** `/storage/media/...` on `messages.media_url` (never the absolute
fs path — FE-2c regression guard) → `MetaClientService.uploadMedia` POSTs
multipart `messaging_product/type/file` to `/{phone_number_id}/media` and
returns `{ mediaId }` → the `/messages` send references `{ id: mediaId }`
(`caption` only on image/video, `filename` only on document). `uploadMedia`
uses native `https` (10s timeout, hand-built multipart boundary) and on a
non-2xx parses Meta's `{error:{message,code}}` (`extractMetaError`) so the
real reason surfaces (same policy as the FE-2c onboarding step-5 fix).
Worker count is unchanged — there is no new queue/worker; the upload+send is
synchronous within the request.

**context.message_id resolution.** Reply uses one nullable self-FK
`messages.context_message_id` (`ON DELETE SET NULL`).
- *Outbound* (`sendMessage` optional `contextMessageId`, and `sendMedia`):
  `resolveContext` looks up the quoted message scoped to `company_id`, and if
  it has a `meta_message_id` mutates `payload.context = { message_id: wamid }`.
  Lookup miss or null wamid → send WITHOUT context, log `warn`, never throw;
  the internal id is still persisted as `context_message_id` only when the
  row was found.
- *Inbound* (`MetaWebhookService.handleInbound`): if Meta's payload has
  `context.id`, look up our message by `meta_message_id` scoped to
  `company_id` and store its internal id as the new inbound row's
  `context_message_id`. Wrapped in try/catch — best-effort, never throws.

**Best-effort policy (why).** A reply must never block a send: Meta wamids
can be unknown to us (message predates a backfill, sent out-of-band), and a
quoted message can be hard-deleted. Degrading to a plain (un-quoted) message
is strictly better than a 5xx.

**Additive socket/fetch contract.** `message.received`/`message.sent` payload
shapes are unchanged; the embedded `message` object simply gains
`context_message_id` plus a hydrated `context_message` object. Message fetch
(`listMessages`) and both creates `include` `context_message` selecting only
`{ id, direction, message_type, content, media_url }`. **One level deep
only** — `context_message` is never itself hydrated with its own
`context_message` (no recursive chains, bounded query cost).

## Frontend patterns (FE-2d)

- `lib/api.ts postMultipart<T>` posts a `FormData` via the shared axios
  instance (no explicit `Content-Type` — the browser sets the boundary),
  reusing the envelope unwrap + `ApiError` mapping (incl. 412→/onboarding).
- `components/inbox/attachment-picker.tsx` owns `RULES` (mirrors backend
  `MEDIA_RULES`) + exported `validateFile`/`ACCEPT_ATTR`; bad type/size →
  toast + clear, good → `onPick({file,kind})`. `disabled` greys it out with
  a "Send a template first" tooltip (parent decides via `windowCountdown`).
- Composer order in `inbox/[id]/page.tsx`: picker | reply-quote-strip (when
  replying) | attachment-preview (when a file is staged, replaces the
  textarea row, has its own spinner-guarded Send) | textarea | send. Two
  send paths: no file → existing JSON `/send` (+ optional `contextMessageId`);
  file → `postMultipart /send-media`. Success clears reply + staged file
  (object URLs revoked on unmount/clear). Per-message Reply is a hover icon
  (desktop) on both inbound/outbound bubbles; an existing `context_message`
  renders a clickable quote strip above the bubble that scrolls to
  `#msg-{id}` (with a transient ring) if the original is loaded.

## Voice notes (FE-2d follow-up)

WhatsApp only renders a real PTT voice note when the audio is
`audio/ogg;codecs=opus`. The browser `MediaRecorder` produces
`audio/webm;codecs=opus` (Chrome/Edge — Meta **rejects** webm) or
`audio/mp4` (Safari), and Hostinger shared hosting cannot transcode (no
ffmpeg, no native compile). Resolution: **`opus-recorder`** (WASM) encodes
microphone input straight to ogg/opus in the browser.

- `components/inbox/voice-recorder.tsx` — mic button → record bar (timer,
  pause/resume, cancel, send). `streamPages:false` so `ondataavailable`
  fires once on `stop()` with the full OGG; we wrap it in a
  `File('voice-note-*.ogg','audio/ogg')` and POST it through the **existing**
  `/inbox/conversations/:id/send-media` path (audio is already in
  `MEDIA_RULES`; `MIME_EXT['audio/ogg']='ogg'`). No backend change.
- The encoder worker is **vendored** at `frontend/public/opus/encoderWorker.min.js`
  (opus-recorder 8.x inlines the WASM into that file — no separate `.wasm`).
  `scripts/sync-web.js` already copies `public/` into `dist/web/public`, and
  Next serves it at `/opus/encoderWorker.min.js` (not a backend root → Next
  handler). `Recorder({ encoderPath:'/opus/encoderWorker.min.js' })`.
  `opus-recorder` is a build-time dep only (bundled into the page chunk);
  production needs no frontend node_modules.
- 5-min safety auto-stop (Meta audio cap is 10MB; opus ≈ tiny). Mic
  permission denial / unsupported → toast, recorder resets. Voice send
  carries the staged reply context (`contextMessageId`) like other media.

## Frontend patterns (FE-3)

All five FE-3 pages are frontend-only, built strictly to the existing
Phase-3 controllers (contracts verified before coding — the recurring
prompt-vs-controller lesson). Reuse `apiFetch`/`apiFetchEnvelope`,
`components/ui/modal`, `lib/crm-types`, recharts, ToastProvider.

- **/analytics** — `GET /analytics/{overview,funnel,agents,conversation-cost,usage}`.
  `funnel`/`agents`/`conversation-cost` take `from`/`to` ISO query params
  (DateRangeDto, 90-day cap); 7/30/90d range buttons. Deeper than the
  dashboard: adds agent bar chart + leaderboard table. `usage` never cached.
- **/billing** — `GET /billing/subscription` (plan + period usage) and
  `GET /billing/invoices` (status filter + page/limit, envelope `meta.total`),
  invoice detail in a Modal. View-only: mark-paid/generate are super-admin /
  cron endpoints, intentionally not surfaced to tenants.
- **/webhooks** — two tabs. Endpoints: CRUD via `POST/PATCH/DELETE
  /webhooks/endpoints`, `PATCH …/toggle`, `POST …/test`. Secret is **never
  returned** (`'(set)'`), so the edit form leaves it blank = keep; create
  enforces ≥16 chars client-side mirroring the DTO. Event checkboxes are a
  **static list mirroring the dispatcher's emitted events** (no list
  endpoint exists). Logs tab: `GET /webhooks/logs` (status filter +
  pagination) + `POST /webhooks/logs/:id/retry` on failed rows.
- **/settings** — one tabbed page (not `/settings/*` sub-routes). WhatsApp
  tab reads `GET /onboarding/status` (`noOnboardingRedirect`) and shows the
  per-tenant callback URL `${origin}/webhooks/meta/{webhookKey}` + verify
  token (copy), links to `/onboarding` to edit, owner-only `POST
  /onboarding/reset` behind ConfirmDialog. Security tab = `POST
  /auth/2fa/setup` → QR + manual key, `POST /auth/2fa/verify`. Profile tab
  is **read-only** from `useAuth()` — there is no profile-update / team /
  in-app password endpoint (real backend gap; password change points to the
  forgot-password flow).
- **/super-admin/plans** — `GET/POST/PATCH /super-admin/plans` (Subscription
  rows: plan_name + 3 limits + monthly_price + setup_fee + webhook_enabled).
  Lives in the existing super-admin route-group layout (dark chrome); a
  Plans nav item was added. Each page still self-handles 401/403 → redirect
  to `/super-admin/login` (layout only does the token-presence gate).

Sidebar: Webhooks/Analytics/Billing enabled; Settings is now a live link.

## Team / Profile / Shopify settings (FE-3b)

- **Profile/password** (auth module, additive): `GET /api/auth/me`,
  `PATCH /api/auth/profile` (name only — email is `@unique` and would need
  re-verification, intentionally out), `POST /api/auth/change-password`
  (bcryptjs cost 12, verifies current). All `AuthGuard('jwt')` only.
- **Team** (new `TeamModule`, imports `AuthModule` for the JWT strategy):
  `@Controller('team')` guarded `AuthGuard('jwt') + TenantGuard + RolesGuard`
  `@Roles('owner','admin')`. `GET` list, `POST` create, `PATCH :id`
  role/status, `DELETE :id` = **soft-suspend** (status='suspended', never a
  hard delete — preserves audit/assignment FKs). Invariants enforced in the
  service: the `owner` row and the actor's own row are immutable; only an
  `owner` may create or promote to `admin`; `user_limit` is enforced by a
  live `count(status != suspended)` vs `company.subscription.user_limit`
  (the Phase-1 PlanGuard hardcodes users `current:0`, so it is deliberately
  NOT used here — count is authoritative). New members are created
  `status:'active'` with an admin-set temporary password (no email invite —
  Hostinger SMTP is unreliable, see ERRORS.md).
- **Shopify settings**: a SECOND controller `@Controller('settings/shopify')`
  (under `/api`) reusing the existing `ShopifyService`. The original
  `ShopifyController` (`/integrations/shopify/*`) stays excluded from the
  `/api` prefix so the OAuth **callback** + **webhook** keep the fixed root
  URLs registered in the Shopify app — we did NOT touch `main.ts`
  exclusions. New: `GET` status (returns null when unlinked, vs the old
  endpoint that 404s), `GET connect` (returns the `{shop}`-templated OAuth
  URL — the UI substitutes the store subdomain and redirects), `PATCH
  events` (whitelist-filtered `active_events`), `DELETE` disconnect. The
  order→WhatsApp-template dispatch is still the Phase-2 backend TODO; the UI
  only toggles which order events are active.
- **/settings UI**: Team + Shopify tabs added; Team tab is owner/admin-only
  (gated on `useAuth().role`); Profile tab is now editable (name +
  change-password). Profile rename doesn't refresh the in-memory auth
  context — copy tells the user to reload (name in nav is cosmetic).

## Shopify per-tenant order-confirmation (phased)

Each client uses their OWN custom Shopify app (not a single platform app),
so — exactly like Meta Option B — the signing secret differs per client and
a per-tenant callback URL is required.

- **Phase 1 (done):** `companies.shopify_webhook_key` (immutable
  `<slug>-sh-<hex>`, generate-once) + `shopify_webhook_secret_encrypted`
  (AES-GCM). `GET /api/settings/shopify` → `{integration,webhookKey,
  webhookSecretSet}`; `PATCH /api/settings/shopify/webhook-secret`. Settings
  → Shopify tab shows the per-client URL + secret capture, independent of
  the legacy OAuth read-only connect.
- **Phase 2 (done):** `POST /webhooks/shopify/:key` — public, at root
  (excluded from the `/api` prefix AND added to `BACKEND_ROOTS` so it
  reaches Nest, not Next). Resolves company by key, decrypts that company's
  secret, verifies `X-Shopify-Hmac-Sha256` = base64(HMAC-SHA256(rawBody,
  secret)) constant-time, parses `orders/create`. No JWT — authenticity is
  the per-company HMAC. Non-order topics / bad JSON → 200 ignored;
  unknown-key / no-secret / bad-HMAC → 401. Only validates+logs in P2.
- **Phase 3 (done):** `shopify_order_configs` (per company) — chosen
  approved template, Shopify-field→`{{n}}` map (validated against the fixed
  `SHOPIFY_ORDER_FIELDS` allowlist), Confirm/Cancel tag names; Settings UI.
- **Phase 4 (done):** `companies.shopify_admin_token_encrypted` (Settings →
  Shopify) + `shopify_order_messages` link table + a new **`shopify` job
  queue** (concurrency 3, registered in `ShopifyService.onModuleInit`). The
  `/webhooks/shopify/:key` receiver enqueues a `{kind:'send'}` job and
  returns 200 immediately (Shopify 5s ack). The worker: resolves/creates
  contact+conversation (mirrors `MetaWebhookService.handleInbound`), fills
  the template variables from the order, sends via
  `InboxService.sendMessage` (templates bypass the 24h window), and records
  a `shopify_order_messages` row (message→order GID + shop domain).
  `MetaWebhookService` detects a quick-reply **button** reply whose
  `context` points to that sent message, derives confirm/cancel from the
  button label (contains "confirm"/"cancel", case-insensitive), and
  enqueues a `{kind:'tag'}` job — no module cycle (it only needs prisma +
  jobQueue, which it already has). The tag worker decrypts the Admin token
  and calls Shopify Admin GraphQL `tagsAdd` (native https, 10s). All
  best-effort: missing token / no phone / disabled config → logged, never
  throws, webhook still 200s. Module wiring: `ShopifyModule` imports
  `InboxModule` + `UsageMeteringModule` (one-way → no cycle).

The webhook RECEIVE direction (Shopify→us, Settings→Shopify tab) is distinct
from the outbound Webhooks page (us→client systems, `/api/webhooks/*`) —
opposite directions, unrelated modules, only the word "webhook" is shared.

## Production Hosting — VPS + Docker (2026-06-16, current)

**PROD IS NOW A VPS. Hostinger shared hosting is retired. All shared-hosting workarounds (committed dist/, hPanel restart, phpMyAdmin migrations, bcryptjs, connection_limit=1) are superseded.**

- **Host:** Hostinger KVM2 VPS at IP 72.62.127.176; domain apps.codentra.pk resolves via Cloudflare DNS.
- **Container stack:** `codesapp-app` (single Node.js process: NestJS + embedded Next.js; same single-process architecture as before), `codesapp-mysql` (MariaDB 11.4 container, named service `mysql` on the internal `codesapp_internal` Docker network).
- **Reverse proxy:** n8n's pre-existing Traefik instance on the VPS, shared across services. Traefik handles TLS (Let's Encrypt), routes `Host:apps.codentra.pk` to `codesapp-app:3001`.
- **DB pool:** `connection_limit=18` (was 1 on shared hosting). Prisma connection string: `mysql://app:<password>@mysql:3306/codes_app` (container-to-container, no external port).
- **DB viewer:** codesapp-adminer container (adminer:latest), protected by Traefik basicauth middleware. URL: https://db.srv1519870.hstgr.cloud — basic auth `admin / CodesDB@2026`; then in Adminer: System=MySQL, Server=mysql, User=app, DB=codes_app.
- **Storage:** `/data/storage/` on the VPS host, bind-mounted into the container at `<cwd>/../storage`. Same web-path convention (`/storage/media/...`) — unchanged.

### Deploy procedure (VPS)
```bash
# On dev machine:
git archive HEAD --output /tmp/codesapp-src.tgz
scp /tmp/codesapp-src.tgz root@72.62.127.176:/tmp/
ssh root@72.62.127.176 'bash /tmp/codesapp-deploy.sh'

# codesapp-deploy.sh does:
# 1. Untar to /opt/codesapp
# 2. docker build -t codesapp-app .
# 3. docker compose up -d
```

### Migrations (VPS)
Migrations run **automatically** on container start via `prisma migrate deploy` in the container CMD. No manual phpMyAdmin import. No committed dist/. The build is fully inside Docker (no OOM risk, no bcryptjs workaround needed — use real `bcrypt` or `bcryptjs` as available).

### Health check
`curl https://apps.codentra.pk/health` → 200 `{success:true,data:{status:'ok'}}`.

**Do NOT follow any "phpMyAdmin Import" or "hPanel restart" instructions in this codebase — those applied to the old shared-hosting setup only.**

---

## Enterprise Hardening Layer (2026-06-14)

The AI agent pipeline has a deterministic safety overlay composed of guard services in `backend/src/common/services/`. All guards are feature-flagged via `FeatureService` (4-layer resolver: PLAN → PLATFORM → OVERRIDE → TENANT). Guards can be toggled per-tenant in the super-admin client page, and platform-wide in the super-admin Settings page.

### Guard pipeline (order in `AiAgentService.process()`)
1. **Kill-switch (`KillSwitchService`)** — 7 hard brakes (rate, spend, error-rate, compliance, fraud, frustration, content). Fail-open/closed asymmetry: safety brakes fail closed (stop); quality brakes fail open (allow). Checked first, before any LLM call.
2. **Compliance guard (`ComplianceGuardService`)** — medical/supplement risk classification. Flags queries about health claims, dosage, side effects. Always-on for Sois (supplement tenant). Outputs a risk score that can trigger handoff before the LLM call.
3. **Fraud detector (`FraudDetectorService`)** + **Frustration detector (`FrustrationDetectorService`)** — weighted signal scoring from local DB counters (`FraudSignalCollectorService`). No Shopify on the hot path. Escalates to handoff when thresholds exceeded.
4. **LLM call** (model invocation via `LlmService` / `AnthropicProvider` / `OpenAiProvider`).
5. **Tool validator (`ToolValidatorService`)** — 4 per-tool validators run on tool-call results before the model sees them. STATUS_PLACEHOLDER is narrow (n/a, na, none, null, nil, unknown, dashes — "pending"/"unfulfilled" pass as real states). PLACEHOLDER for tracking numbers is broad (includes pending/tbd/0).
6. **Response confidence (`ResponseConfidenceService`)** — grounding score on the final reply. Checks: (a) no price claims without `search_products` or order-status lookup, (b) no stock claims without product search, (c) no hedge phrases implying the agent will follow up asynchronously (NOT: normal service phrasing like "let me check"). Fail → handoff. **Tune conservatively on high-volume tenants** — a false-positive handoff on an auto-pilot tenant with an unworked human queue = customer silence.
7. **Image router (`ImageRouterService`)** — classifies images into 4 types and routes to a specialist prompt.
8. **Observability (`ObservabilityService`)** — appends an event to the `events` table on every significant transition (tool call, guard trigger, handoff, reply sent). Metrics available at `GET /api/ai/metrics` (super-admin).

### Feature flags
`FeatureService` resolves a flag in priority order:
1. `PLAN` — from `subscriptions` table (highest priority for safety flags that can't be overridden by tenant)
2. `PLATFORM` — from `platform_settings` table (super-admin default)
3. `OVERRIDE` — from `companies.feature_overrides` JSON (super-admin per-tenant override)
4. `TENANT` — from `companies` table fields (tenant self-configuration, lowest priority)

Super-admin endpoints: `GET/PATCH /api/super-admin/clients/:id/features` (individual flag), `/bulk` (all flags at once), `GET /clients/:id/metrics`, `GET/PATCH /api/super-admin/hardening-defaults` (platform defaults), `/bulk`.

---

## Engagement Engine (2026-06-14)

The engagement engine is an intent-tracking + work-item layer that runs on top of the AI agent. Currently active for company_id=3 (Sois) via `platform_settings` row `engagement_engine_company_ids=3`.

### Key components
- **RouterService** — classifies inbound messages into intent types (SALES, ORDER, TRACKING, DISPUTE, SUPPORT) and manages routing to the right specialist agent.
- **WorkItemService** — creates and manages `work_items` rows. A work item tracks a customer intent lifecycle (OPEN → SNOOZED → RESOLVED / CANCELLED / EXPIRED).
- **Per-conversation serial execution** — jobs for the same conversation use `serial_key='conv:{id}'` so they execute strictly in order (no race conditions on fast-typing customers).
- **SLA sweep** — runs via `/cron/handoffs/sla-sweep` (daily). Fires `work_item.handoff.sla_breach` events for unresolved handoffs past their SLA window. Re-fires every sweep window for unpicked handoffs — intentional (signals the backlog to super-admin), but causes `events` table noise when the human queue is unworked.

### Tables added
- `work_items` — see SCHEMA.md
- `handoffs` — see SCHEMA.md
- `conversation_states` — shadow FSM, SHADOW mode only (not authoritative)
- `events` — append-only audit log (observability)
- `pending_order_hashes` — order idempotency dedup

---

## Single-process: Next.js mounted inside NestJS (deployment)

The PRD mandates one Node process at one origin (`apps.codentra.pk`). The
NestJS process serves the API **and** the prebuilt Next.js frontend:

- `backend/src/main.ts` creates an Express instance, registers a prelim
  middleware FIRST, then `NestFactory.create(AppModule, new
  ExpressAdapter(server))`. Because the middleware is on the Express stack
  before Nest wires its router, page requests never reach Nest's JSON 404.
- Prelim rule: if the path starts with a backend root
  (`/api /health /webhooks/meta /integrations /cron /socket.io /storage`) →
  `next()` (NestJS handles it); otherwise → Next.js request handler.
  NOTE: the root is `/webhooks/meta`, NOT `/webhooks` — the FE-3 Next page
  is `/webhooks` and must fall through to Next; only the Meta webhook is at
  the root (endpoint CRUD is under `/api/webhooks/*`). Backend roots must
  stay as specific as possible so they never shadow a frontend route.
- `app.setGlobalPrefix('api', { exclude: [...] })` moves all app modules
  under `/api`. Excluded (stay at root, public URLs unchanged): `health`,
  `webhooks/meta(/*)`, `integrations/shopify(/*)`, `cron(/*)`. Socket.io
  uses its own `/socket.io` path and is unaffected by the prefix.
- Next is loaded via `require('next')({ dev:false, dir: backend/web })`
  (`__dirname/../web`) and `await nextApp.prepare()` before `app.listen()`.
  Hostinger deploys ONLY `backend/`, so the built frontend is synced into
  `backend/web/` (`.next`+`next.config.js`+`package.json`) by
  `backend/scripts/sync-web.js`. `next/react/react-dom` are in **backend**
  `dependencies`; Next + react resolve from `backend/node_modules`.
- If Next init fails, non-API routes return a 503 JSON with diagnostics
  (resolved dir + existence probes + error stack) so prod issues are
  diagnosable without log access; API/health/webhooks stay up.
- Same origin ⇒ no CORS/cookie cross-site issues; the refresh cookie and
  Socket.io `auth.token` work unchanged.
- Verified locally: `/`→Next, `/login`→Next 200, `/health`→backend JSON,
  `/api/inbox/conversations`→401, `/webhooks/meta?...`→403.

### Module Decisions (single-process)
- API base for the frontend is `${origin}/api` (set in `lib/api.ts`);
  `NEXT_PUBLIC_API_URL` env is origin-only. Socket URL stays origin.
- Backend route names are unchanged in code — `setGlobalPrefix` applies the
  `/api` transparently; controllers/services/guards/DB logic untouched.
- No database/schema/migration impact from the single-process change.

## Shell-Polish-A: company branding + device-local notification tones

**Logo storage convention.** One nullable column `companies.logo_url`
(VARCHAR(500), additive). Files are written by `MediaService.saveBrandingLogo`
to `<cwd>/../storage/branding/{companyId}/logo.{ext}` — a **deterministic
filename** (not a UUID like media), so a re-upload overwrites in place and
prior-extension copies are pruned: zero orphan accumulation, no cleanup cron
needed. `companies.logo_url` stores the **web path**
`/storage/branding/{companyId}/logo.{ext}` (never the absolute fs path —
same FE-2c rule as media). Served by the **existing** `/storage`
express.static mount in `main.ts` — `/storage` is already a backend root,
so **no main.ts / BACKEND_ROOTS change**. Endpoints live in a new
`SettingsModule` (`@Controller('settings/company')`, under `/api`):
`POST logo` (`FileInterceptor` memory storage, 2MB hard cap, mimes
jpeg/png/webp/svg) + `DELETE logo`. Guards
`AuthGuard('jwt') + TenantGuard + RolesGuard @Roles('owner','admin')` —
agents cannot rebrand. Tenant-scoped strictly by JWT `companyId` (file dir
+ DB row). Capability-URL caveat: branding files are world-readable like
media (deterministic path is guessable) — acceptable for a logo; revisit if
logos ever carry confidential content.

**/auth/me shape extension (additive).** `getMe` now returns
`company: { id, name, logo_url, activation_status }` alongside the existing
bare user fields (`company_name` mapped → `name`). Existing callers are
unaffected (additive field). The login/refresh responses still carry only
the bare user; the frontend `AuthProvider` fetches `/auth/me` once after a
token is set (mount-refresh and login) and merges `company` into the
in-memory user. `setCompanyLogo(url)` patches `company.logo_url` in place so
a branding change reflects in the navbar with **no full reload**.

**Tones as localStorage (rationale).** Notification tone selection is a
**device/browser preference**, not account state — different machines want
different volumes/sounds, and it must work offline-instant with no network
round-trip. So it is pure-client: `lib/notification-sound.ts` keeps the
selected id in `localStorage.notification_tone_id` (default `chime`) and the
5 tones are bundled static assets in `public/sounds/` (synced into
`dist/web/public/sounds` by the existing `sync-web` step — Next serves
them, not a backend root). `playNotification()` replaces the old inline
WebAudio oscillator beep in the `(app)` layout's `message.received` →
toast path (timing/text unchanged — only the audio source changed). No
backend, no env, no migration, no new worker. Audio files are **WAV**
(generated locally, ~0.25–0.7s, 16-bit PCM mono) — generating valid
OGG/MP3 from scratch without an encoder is not feasible offline; WAV is
universally supported by `new Audio()` and tiny at these durations.

## Admin-Console: super-admin Billing / Usage / Audit + impersonation

**Frontend-only completion of pre-built endpoints.** The super-admin
controller already exposed `GET /invoices`, `GET /usage`, `GET
/audit-logs`, `GET /clients/:id`, `DELETE /clients/:id`, `POST
/impersonate/:companyId` — they had no UI. This session added the pages
only; built strictly to the controller's real response shapes (the
recurring prompt-vs-controller lesson — service was read first). No
backend, schema, env, or socket change.

**Read-only billing.** Super-admin invoices is **view-only by design** —
invoice generation + mark-paid live in the billing cron / tenant billing
module and are intentionally NOT surfaced to super-admin (mirrors the FE-3
decision that mark-paid is not a tenant action either). The page filters
status client-side over the server page and shows only a page-scoped paid
total (there is no aggregate-revenue endpoint; do not invent one).

**Usage is current-period only.** `GET /super-admin/usage` returns the
`usage_metering` rows for `new Date().toISOString().slice(0,7)` with
`company.subscription` joined — a single array, no pagination. The page
flags contacts/templates amber ≥80% / red ≥100% vs the plan limits. No
historical periods (backend exposes none).

**Impersonation handoff (the only shared-auth touch).** `POST
/super-admin/impersonate/:companyId` returns a 1-hour tenant JWT
(`role=owner`, `companyId`, `impersonated:true`) and writes a
`super_admin.impersonate` audit row. Wiring constraint: the tenant SPA's
`AuthProvider` (root layout) does `POST /auth/refresh` on mount using the
tenant `refresh_token` cookie — a super-admin has no such cookie, so a
naive token-set would be wiped by that refresh (→ /login). Solution
(additive, contained): the Impersonate button writes the token to
`sessionStorage.ca_impersonation_token` and opens `/dashboard` in a **new
tab**. `auth-context`'s mount effect gets ONE leading branch — if that key
is present it is consumed+removed, `setAccessToken` is called, the user is
bootstrapped from `/auth/me`, and the normal `/auth/refresh` is **skipped**.
Key absent ⇒ the effect is byte-identical to the prior flow (zero risk to
the live tenant). The new tab is a separate browsing context so the
super-admin's own session (`sa_refresh_token`) stays intact in the
original tab. Token expiry (1h) is the natural impersonation timeout.

## Shell-Polish-B: conversation pin / clear / block

> **Superseded for pins (Nov-2026):** pins are per-user (max 3) in `conversation_pins`; `conversations.pinned_at` is retired. See "Chat pinning v2" at the end of this file. The clear/block parts below still apply.

**Additive, two nullable columns (no new table).** Pin scope is
**company-wide** (decided with the user — multiple conversations may be
pinned, no cap): one `conversations.pinned_at` column shared by all agents,
not a per-user pin join table. `clear` is a **server soft-marker**
(`conversations.cleared_before`), not client-side localStorage — it must be
consistent across the agent's devices and survive a cache clear, and it is
reversible (no message rows are deleted; clearing again just moves the
marker forward; new inbound messages after the marker still appear). Block
**reuses the existing `contacts.status='blocked'` enum** (already present
since FE-2a) via the existing `PATCH /api/contacts/:id { status }` — no new
column, no new inbox endpoint for block.

**Endpoints (additive, existing guards `AuthGuard('jwt') + TenantGuard`,
scoped via `requireConversation(companyId,id)`):** `POST
/api/inbox/conversations/:id/pin`, `/unpin`, `/clear`. Pin/unpin/clear emit
the **existing** `conversation.updated` socket event with its **existing
shape** `{ conversationId }` (all other fields of that event were already
optional) — **no socket payload shape change, no new event**. The inbox
list already calls `load()` on `conversation.updated`, so every agent's
list refetches and re-sorts pinned-first with no new wiring.

**Ordering / filter (live inbox path).** `listConversations` orderBy is
`[{ pinned_at:'desc' }, { last_message_at:'desc' }, { updated_at:'desc' }]`.
MySQL sorts NULL last in DESC, so non-null `pinned_at` (pinned) precedes
NULL (unpinned), most-recently-pinned first among pins. `listMessages`
adds `where.timestamp = { gt: cleared_before }` only when the conversation
has a marker. The frontend `message.received` optimistic handler re-sorts
with the same comparator (pinned-first, then recency) so a new message on
an unpinned chat never jumps above a pinned one before the next refetch.

**UI.** Inbox list rows show a green pin glyph when pinned (ordering comes
from the server). Thread header gains Pin/Unpin (toggle), Clear chat
(`ConfirmDialog`, danger — copy states it is the agent's inbox view only,
the customer still sees the chat on WhatsApp), and Block/Unblock contact
(`ConfirmDialog`, calls the existing contacts PATCH; copy states WhatsApp
has no server-side block so inbound still arrives — it flags the contact
for the team). No change to message bubbles, media, replies, templates, or
the OG/quick-reply chips.

## Shell-Polish-C: inbound URL OG previews + autolink

**Cache-only, no migration (rationale).** OG metadata is derived, public,
re-fetchable data — not tenant state. At n=1 tenant scale the fetch volume
does not justify a table; an `ogcache` table would add a migration + a
cleanup concern for zero benefit. State lives **only** in the existing
`CacheService` (node-cache, single process): key
`og:<sha1(canonicalUrl)[:16]>`, TTL **86400s on `ok:true`**, **3600s on
`ok:false`**. The split TTL stops retry storms against a dead/blocked URL
while still letting a transient failure recover within an hour. If fetch
volume ever warrants persistence, promote to a table then — not now.

**Regex-only parsing (no cheerio/jsdom).** Adding an HTML parser to backend
`dependencies` for one screen is the wrong trade on Hostinger (devDeps are
stripped; OG tags are flat `<meta property … content …>` key/values). Parse
is windowed to the first 64KB (OG lives in `<head>`), tags matched
case-insensitively, with `<title>` / `meta[name=description]` fallbacks
only (no Twitter Card, no JSON-LD, no favicon — explicitly out of scope).

**SSRF model.** `GET /api/og?url=` takes an authed user's URL → a free SSRF
without protection. `OgService.hostBlockReason` runs **before every
connect** and again on **every redirect hop** (a 302 → 169.254.169.254 is
the cloud-metadata attack): scheme allowlist (http/https only), explicit
private/loopback/link-local/ULA/multicast/reserved ranges for both IPv4 and
IPv6 (incl. v4-mapped v6), `localhost*` name block, and DNS-resolved-IP
checks (blocked if **any** resolved A/AAAA is private — DNS-rebinding
posture). Hard limits: 5s total deadline, 1MB body (stream aborted on
exceed), max 3 redirect hops, Content-Type must be `text/html` /
`application/xhtml+xml`. Native `node:https`/`http` + `dns/promises` +
`URL` + `crypto` only — no new dependency.

**Endpoint contract.** `GET /api/og?url=<encoded>` — `AuthGuard('jwt')`
only (NOT `TenantGuard`: OG data is not tenant-scoped; auth is purely the
abuse gate). Response is always the standard envelope; `data` =
`{ url, title, description, image (absolute), site_name, fetched_at, ok }`.
**400 only** for missing / malformed / blocked-scheme / blocked-host on the
*initial* URL. A redirect hop to a blocked host, a timeout, non-html,
oversize, too many hops, or a parse miss returns **200 with `ok:false`**
and all OG fields null — never a 5xx. Same best-effort policy as FE-2d
reply-context: an OG failure must never degrade the calling UX.

**Frontend dedup + scope.** `lib/url-detect.ts` is the single regex source
of truth (`extractUrls` — cap 3, dedup; `autolinkText` — text/url
segments; `exec`-loop, not `matchAll`, for the project's TS target).
`OgPreviewCard` keeps a module-level `Map<url, Promise>` so the same URL in
two on-screen messages fires one network call (complementary to the backend
cache). It renders a **static skeleton** (bare URL, no spinner/dots —
spinners were called out as banned-feeling UI), and renders the card only
on `ok:true && (title || image)`; otherwise it returns `null` and swallows
any `apiFetch` error (no toast). Cards render **only for inbound text
messages** (`message_type==='text' && direction==='inbound'`); outbound
text is autolinked but gets no card (the agent sent it — no self-preview),
and template/media/reply/quick-reply-chip bubbles are untouched.

## Inbox-Polish: socket auto-refresh, sticky unread, quick replies, Shopify create-order

**Socket token refresh (the "offline" loop fix).** The access token is
memory-only and lives ~15m; the HTTP layer auto-refreshes on 401 but the
socket had no equivalent. On expiry every reconnect handshake was rejected
by `WsJwtGuard`, so the live indicator stuck flipping connecting→
disconnected. `socket-context.tsx` now: (1) `auth` is an **async** callback
that decodes the JWT `exp` and, if expiring within 60s, awaits
`refreshSocketToken()` (single-flight `/auth/refresh`, mirrors the axios
interceptor) before handing the token to the handshake; (2) `connect_error`
fires one refresh then `socket.connect()`; (3) status shows `connecting`
(not `disconnected`) while recovering. No new dependency, no backend change.

**Sticky unread tab.** Under the Unread filter the server excludes a chat
the moment it's marked read — which made the open chat vanish mid-read. The
list keeps it via `displayRows = rows.filter(unread_count>0 || id===activeId)`
plus a `load()` re-insert of the cached active row, so the open chat stays
until the *next* unread chat opens (WhatsApp behavior). `activeIdRef`
decouples `load()`/realtime from `activeId` (depending on it would refetch
the whole list on every chat open). Active-tab label = `unread (N)` from the
server `meta.total`.

**Mobile thread header.** ~9 controls (assign/resolve/pin/clear/block/notes/
order) overflowed the `overflow-hidden` shell off-screen on phones. They are
now `hidden md:flex` on desktop and collapse into a `MoreVertical` kebab
dropdown on mobile (outside-click + route-change close). Any new header
action must be wired into both the desktop row and the mobile menu.

**Swipe-to-reply / image lightbox.** Swipe is touch-only (`onTouchStart/
Move/End` in `Bubble`, horizontal-dominant detection, ≥56px trigger, clamped
0–80px with a fading reply glyph) so desktop hover-reply is unchanged. The
image lightbox is a self-contained in-app overlay (`ImageLightbox`: Esc /
backdrop / X close, body-scroll lock) — deliberately not a new browser tab.

**Canned/quick replies.** `CannedRepliesModule` mirrors `SettingsModule`
(imports only `AuthModule`; Prisma is global): `@Controller('canned-replies')`,
guards `AuthGuard('jwt') + TenantGuard`, every query scoped by `company_id`.
Replies are **company-wide** (shared across agents) and have no Meta
involvement — the body is plain text inserted into the composer textarea.
The composer's old single "Send template" `FileText` button became a `Plus`
2-option menu (Quick reply → `QuickReplyPicker`; Send template → existing
`TemplatePicker`); the picker doubles as the management UI (add/edit/delete
via `Modal`/`ConfirmDialog`). Only surfaced inside the 24h window (the
composer textarea is hidden once the window closes).

**Shopify create-order from chat.** A NEW authed controller
`ShopifyOrdersController` (`@Controller('shopify')` → `/api/shopify/orders`,
`AuthGuard('jwt') + TenantGuard`) — deliberately separate from the root
`integrations/shopify` controller (which is excluded from the `/api` prefix
so its OAuth/webhook URLs stay fixed). `ShopifyService.createOrder` resolves
the company's stored Admin token + `shopify_order_configs.{shop_domain,
api_version}`, then runs `draftOrderCreate` → `draftOrderComplete(
paymentPending:true)` to yield a real **unpaid** order (suits COD/WhatsApp
confirm flows) and supports arbitrary custom line items without touching the
product catalog. Custom line-item price uses the deprecated-but-functional
`originalUnitPrice` Money scalar (works across the supported API versions).
Errors are clean: `BadRequestException` carrying Shopify `userErrors` for
rejects, `ServiceUnavailableException` for transport — never silent. The
thread-header `ShoppingBag` trigger is gated on a once-per-mount
`/settings/shopify` `adminTokenSet` fetch so non-Shopify tenants never see
it. Frontend `create-order-modal.tsx` collects repeatable line items +
contact-prefilled customer fields and shows a success screen with the order
name + admin link.

## Inbox-Polish round 2: instant chat open, dvh, slash replies, Shopify order rework

**The gate-unmount bug (root cause of several symptoms).** `(app)/layout.tsx`
gates the shell behind an auth → billing → onboarding check. The onboarding
effect listed `pathname` in its deps and called `setGateState('checking')`,
so **every navigation** (every chat open) flipped the layout back to a
full-screen spinner — which **unmounts `<SocketProvider>` and the inbox list**.
On remount the socket reconnects ("Reconnecting" → "Live"), the onboarding
status re-fetches (flicker), and `inbox/layout.tsx` re-initializes its `status`
filter to the `'all'` default (Unread tab snapping back). The fix runs the
onboarding check **once per session**: `onboardingCheckedRef` short-circuits
re-runs, `pathnameRef` lets the single run read the path without being a
dependency, and the deps drop to `[loading,user,billing,router]`. The shell
(socket + list) now stays mounted across all in-app navigation, so opening a
chat only swaps the right pane — instant, no reconnect, no flicker, and the
sticky-unread `displayRows` logic finally works because the list isn't torn
down. **Guardrail: never re-add `pathname` to that gate.**

**Mobile viewport height.** The shell switched from `h-screen` (100vh) to
`h-[100dvh]`. On mobile 100vh includes the strip behind the browser's
address/nav bar, so the bottom of the column — the composer — sat below the
visible viewport and `<main>` had to scroll to reach it. `100dvh` tracks the
*visible* viewport, so the composer stays pinned and only the message list
scrolls.

**Slash quick-reply autocomplete.** Trigger is a single `/token` with no
space (`/^\/\S*$/`) — once the agent types a space it's a normal message, so
no Escape-dismiss state is needed. `slashMatches` filters the canned list
(fetched once into the thread page via `loadCanned`, refreshed by the
picker's `onChanged`) by title/body; `showSlash` gates an inline popup above
the composer with ↑/↓/Enter/Esc handled in the textarea `onKeyDown` (before
the Enter-to-send branch). Selecting replaces the whole `/token` with the
reply body. The same `QuickReplyPicker` (now reachable from the `+` menu)
remains the management UI.

**Shopify order rework (Phase 1).** Two endpoints on the authed
`ShopifyOrdersController`: `GET /shopify/products?query=` (`searchProducts`)
and `POST /shopify/orders` (`createOrder`). Both resolve credentials via the
new `requireAdminApi` (throws clean `BadRequest`/`ServiceUnavailable` for the
UI — distinct from the worker's null-returning `resolveShopifyApi`).
`searchProducts` runs an Admin `products(query)` GraphQL query and flattens
variants with live prices — this is the one call that needs the token's
**`read_products`** scope (a GraphQL `errors` array, typically a missing
scope, is surfaced as a 400 telling the agent to add it). `createOrder` now
builds **variant-based** line items (`{variantId,quantity}` — price comes
from Shopify; the old `{title,originalUnitPrice}` custom line is the
fallback), threads `countryCode` into the shipping address (fixes the wrong
default province), passes `tags` (the frontend pre-seeds the assigned agent's
name), and chooses `draftOrderComplete(paymentPending: !prepaid)` so a
prepaid order is marked paid while COD stays unpaid. The Shopify
`orders/create` webhook flow (`processOrderSend`) additionally captures
`order.email`/`customer.email` onto the contact (create, and backfill when an
existing contact has none). Frontend `create-order-modal.tsx` is a product
search + picker, a −/+ quantity stepper, a country `<select>`
(`lib/countries.ts`, default PK), tag chips, and a COD/Prepaid toggle.
**Shopify shipping rates (Phase 2).** `POST /shopify/shipping-rates`
(`getShippingRates`) runs the non-persisting `draftOrderCalculate(input)`
mutation against the same `buildDraftBase` input (line items + shipping
address) the order will use, and returns the store's own
`calculatedDraftOrder.availableShippingRates` as
`{handle,title,amount,currencyCode}`. An empty list (store offers no rate for
that destination) is a normal `[]`, not an error. The frontend modal
auto-recalculates rates (debounced) whenever items/country/city/address
change and renders a radio list (plus a "No shipping" option); the selected
rate is sent on order creation as `shippingLine: {title, price}`.
`createOrder` adds it as `input.shippingLine` — passed as **title + price**
(exactly what the agent picked) rather than the calculated rate handle, which
is more reliable across API versions and avoids stale-handle context errors.
`draftOrderCalculate` needs the same `write_draft_orders` access the order
create already requires (no new scope beyond Phase 1's `read_products`).

## Shopify order tag flow fix + discounts + attribution

**Mind-change tag bug.** The confirm/cancel decision job is enqueued in
`meta-webhook.service.ts` when a template button reply arrives. It was gated
on the linked `shopifyOrderMessage.status === 'pending'`, so once the first
decision flipped the row to `confirmed`/`cancelled`, a second (mind-change)
tap found no row and never re-tagged. The lookup now matches `message_id +
company_id` only; `processOrderTag` is already idempotent (removes the pending
tag + the opposite decision tag, adds the chosen one, and touches only our
three tags), so unlimited confirm↔cancel flips work and nothing else on the
order is disturbed. The pending tag is an independent delayed job
(`pendingTag`, fires after the decision window) and was correct as-is.

**`⚠ NO WhatsApp` (hardcoded).** `handleStatus` inspects failed delivery
statuses; when the error is a no-WhatsApp / undeliverable failure (Meta code
`131026`, or the title/message matches `undeliverable`/`not a whatsapp`) and
the failed message is an order-confirmation template, it enqueues a
`noWhatsapp` shopify job. `processNoWhatsappTag` adds the constant
`⚠ NO WhatsApp` tag and sets the order-message row to `'undeliverable'` so the
later pending-tag job no-ops. Not client-configurable.

**Manual discounts.** `mapDiscount` converts `{type,value}` →
`appliedDiscount {value, valueType: PERCENTAGE|FIXED_AMOUNT, title}`. Applied
per line item in `buildDraftBase` and at order level in `createOrder`. The
frontend modal adds a compact value + %/flat toggle on each line and an
order-level discount near the subtotal; Shopify computes the authoritative
final total.

**No order custom attributes (reverted).** An earlier iteration stamped
`Source: CodesApp` + `Payment method: COD` `customAttributes`, but they showed
up in the order's "Additional details" and were unwanted — reverted. COD just
stays the draft order's default **manual** payment method (the correct,
expected behavior for draft orders); prepaid is marked paid via
`draftOrderComplete(paymentPending:false)`.

**Tag mutation: two sequential requests (the real pending/flip fix).**
`shopifyTagMutate` now issues the remove and the add as **separate** GraphQL
requests via `runTagOp` (remove first), each declaring only the one variable
it uses. The previous single combined `tagsAdd`+`tagsRemove` mutation always
declared both `$add` and `$rem`; an **add-only** call (the pending tag and the
`⚠ NO WhatsApp` tag pass an empty remove list) therefore shipped an unused
variable, and **Shopify rejects any mutation that declares an unused
variable** — so those add-only tags silently never applied. The combined
request also didn't reliably drop the opposite tag on the confirm↔cancel flip.
Splitting fixes both. Guardrail: don't recombine into one mutation.

**Customer check + create.** `searchCustomer` (`GET /shopify/customers`,
needs `read_customers`) queries `customers(query: "email:… OR phone:+… OR
phone:…")` — phone is tried with and without the leading `+` since Shopify
stores E.164 and our contacts store digits. `createCustomer` (`POST
/shopify/customers`, needs `write_customers`) normalizes phone to `+E.164`.
`createOrder` links the chosen customer via `input.purchasingEntity = {
customerId }` (the cross-version way to attach a B2C customer to a draft
order) so orders are no longer "no customer". The modal auto-searches
(debounced) on phone/email, links the first match, or surfaces a Create
button when none — check-then-create avoids duplicates — and prefills email
from the contact.

## Meta Ads → product ROAS report (Nov-2026)

A per-product daily report combining Meta ad spend with Shopify sales (ROAS,
targets, run-rate projections). Spend does NOT arrive via the WhatsApp webhook —
it is PULLED from the Meta Marketing API (Ads Insights).

**Ingestion.** `MetaMarketingClientService.getCampaignSpend` calls
`/act_<id>/insights?level=campaign&time_increment=1` (native https, cursor-paged)
and returns per-campaign-per-day spend. `MetaAdsSyncService` registers a `meta-ads`
job-queue worker (concurrency 2); `syncAllCompanies()` (called by
`GET /cron/meta-ads/sync-spend`, CronGuard, run daily by the external scheduler)
enqueues one pull per company with an ad account connected, deduped per day. The
worker upserts into `ad_spend_daily` (one row per campaign per day) and stamps
`companies.meta_ads_sync_last_at`. Connect kicks a 30-day backfill; the daily run
re-pulls the last 3 days so figures firm up.

**Token.** One token for WhatsApp + Ads. `resolveAdsToken` = encrypted override
(`companies.meta_ads_token_encrypted`) ?? the onboarding token ?? the primary
WhatsApp number token — same lookup order as the WhatsApp client. The ad account
id (not the token) marks Ads connected. Settings → Meta Ads manages it.

**Report.** `AnalyticsService.productRoasReport` (`GET /api/analytics/product-roas`,
owner/admin). Sales shredded from `shopify_orders.line_items` via `JSON_TABLE`,
net of cancelled + physically-returned (RTO) orders, bucketed by order date;
spend grouped from `ad_spend_daily`; spend→product matched by campaign NAME in TS
(longest product-title substring; unmatched → "Unmapped"). "Today" = tenant day,
"Till Date" = MTD; projection = MTD ÷ days-elapsed × days-in-month. Targets from
`product_targets` (manual monthly, per product title). Tenant-scoped raw SQL
(manual `company_id = ?`), `cached` 5 min. Frontend: `/ad-report`.

## Inventory Product Analytics (Nov-2026)

`AnalyticsService.inventoryProductAnalytics` (`GET /api/analytics/inventory-product`,
owner/admin) powers the **Analytics tab** of the inventory module (`/inventory/analytics`).
No schema change — reuses the same `JSON_TABLE` line-item shred + the exact
`li.variantId → inventory_variants.shopify_variant_gid` join (both sides `COLLATE
utf8mb4_general_ci`) + COGS `COALESCE(cost_price, shopify_unit_cost, 0)` as the Ad
Report, but adds a **universe pass** over `inventory_variants JOIN inventory_products`
so on-hand stock drives retail KPIs no other method computes: sell-through, inventory
turnover + days-on-hand, GMROI, ABC/Pareto, star-product quadrant (revenue×margin),
dead-stock, return rate (gross−net via `shipments.received_at` fan-out), reorder
suggestions. Net excludes cancelled + RTO'd orders; `compare=true` adds a previous equal
window for sales-flow KPIs + per-product deltas (stock KPIs have no historical snapshot).
Backend sits in AnalyticsService (not InventoryService) to keep InventoryModule a leaf.
`cached` 5 min. Frontend: `/inventory/analytics` (recharts + copied KpiCard/Delta/Card).

## Orders board redesign (Nov-2026)
Frontend-only. `orders/layout.tsx` is the module shell (header + one tab bar; board views are `?view=` on `/orders/fulfillment`). The 6k-line `orders/fulfillment/page.tsx` keeps its state/data wiring; presentational pieces moved to `components/orders/board/` (`header-slot`, `toolbar`, `row-menu`). Page actions portal from the mounted board into the layout header. No API, socket or schema change — every action still calls the same `lib/couriers.ts` / `lib/orders.ts` functions.

## Growth module (Nov-2026) — supersedes the "Meta Ads / Ad Report" section above
```
 Meta / Google / TikTok / Snap ──(AdPlatformAdapter)──► AdSyncService ──► ad_entities, ad_insights_daily (+FX → spend_base)
 Shopify orders webhook ─► fetchOrderJourney ─► order_touchpoints
 orders · shipments · confirmations · touchpoints · CTWA chats ─► GrowthFactsService ─► growth_order_facts + growth_attribution
                                                                     │                       │
                                                       CapiService (DeliveredPurchase)   GrowthMirrorService ─► ClickHouse (optional)
 GrowthQueryService / Forecast / Opportunity / AI  ◄── GrowthStore (ClickHouse when mirrored+healthy, else MariaDB)
          │
 /api/growth/* ──► /growth (ECharts dashboards) ◄── socket growth.updated (version bump → cache invalidation)
```
Every number on every Growth surface is an aggregate over `growth_order_facts` / `growth_attribution` / `ad_insights_daily`,
so a definition changes in exactly one place (`GrowthFactsService.build` + `kpisOf` + `metrics/catalog.ts`).



## AI Agent v2 (Nov-2026)
```
inbound → meta-webhook → BotEngine ──(5 s burst, 1 pending turn/chat)──▶ queue 'ai-agent'
                                                                       │
                                AgentRuntimeService.process (worker container)
   preflight (auto-reply resolver · mute · pause · human replied · 24h · cap · kill switch)
   → engine? v1/shadow → legacy v1 (+ v2 dry run logged as ai.shadow)
   → v2: merged turn → deterministic rules (slip · keywords · asks human · no progress · hours)
        → store resolve → AgentProfile (+ store override) → prompt (cached stable + volatile)
        → ONE tool loop (LlmService: catalogue model, failover, thinking replay, tool_choice none)
             skills: knowledge · products · orders (code-gated) · status · payments · bookings · leads · store · handoff
        → handoff v2 | system summary | sanitized reply (sentByAi) → memory → ai.reply trace
```
- AiModule (no Inbox dependency): LlmService + providers, metering/caps, RAG (store-scoped) + pgvector, knowledge (import/test), AiProfileService, PromptRegistryService, copilot (suggest/rewrite/translate/summarize/draft-order).
- AiAgentModule (leaf): runtime, skills, handoff, bookings, insights (state/trace/feedback/performance), maintenance (nightly re-sync), super-admin AI Control Center, evals.

## Chat pinning v2 (Nov-2026)

Per-user pins (`conversation_pins`, cap `MAX_PINS_PER_USER = 3`). A pin counts only while its owner can still see the chat; `setPinned` prunes dead pins and checks the cap in one transaction that locks the user row, so concurrent tabs can't exceed the cap or hit the unique key. Pins are dropped at the source when a chat is reassigned to another agent (`releasePinsAfterReassign`) or the member is suspended/deleted. Unpinning your own pin needs no chat access. The list prepends the viewer's pins on page 1 and returns `meta.pins {used,max}` plus `team_pinned_by` for owners/admins. Order is user-controlled (drag → `PUT /inbox/pins/order`, stored as rewritten `pinned_at`). Owners/admins get a Team pins side sheet built on `GET /inbox/pins/by-agent`, where waiting time (first customer message after our last reply) and staleness (≥ 3 days with no reply since the pin, or resolved) are computed on the server, plus clear-stale / restore for Undo.

## Sending API (Dec-2026)
A tenant's own server signs a request with its key's secret. `SendApiPublicController` → `SendApiService.authenticate` finds the key by signature, blocks repeats (Redis) and checks the grant and workspace. Codes go straight to `MetaClientService`; other templates go through `InboxService.sendMessage` into the customer's chat. Delivery updates for codes land in `api_sends` through `MetaWebhookService.handleStatus`. Details: CLAUDE.md, "Sending API".
