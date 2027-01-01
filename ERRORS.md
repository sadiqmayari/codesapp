# ERRORS.md — CodesApp Known Issues & Workarounds
> Log every bug encountered and how it was solved.
> Claude Code reads this to avoid repeating the same mistakes.
> Add entries during sessions when bugs are found and fixed.

---

## [Deploy] `next build` fails: "An error occurred in `next/font`" / "Cannot read properties of null (reading '1')" (2027-01-01)
- Cause: for a Google font asked with a list of weights, Google sometimes answers with `/l/font?kit=…` addresses (no `.woff2`), which Next 14.2.5 cannot read. Not a network failure, so retrying does not help.
- Fix: no `weight` list in `layout.tsx` (the variable font is served with normal addresses).

## [Orders] Item edits gave too much discount and undercharged bundles (2027-01-01)
- Symptom: 10% on a line of 2 took off 20%; a Rs 500 order discount took off 1,000; Kids Duo was added at 4,300 instead of 4,649. Found on live test order #3002709.
- Cause: Shopify's order-edit `fixedValue` discount is per unit, CodesApp sent the whole line's amount. Quantity 1 was right, which hid it.
- Fix: `perUnitDiscount` in `order-edit.ts`. Edits saved before this date keep their wrong amounts in Shopify.
- Follow-up, same day (found live on #3002709): raising a bundle that already had a discount gave the added set a share of that old discount, so the total was too low. `buildChanges` in `lib/order-edit.ts` now keeps an untouched discount on its own units; only a discount typed in the form covers the added units.
- Second follow-up: Shopify's `discountAllocations` also cover units already REMOVED from a line, so after taking an item out the form, the order page and the order mirror showed too much discount (and a new discount would have been built on it). `discountOnUnits` in `common/utils/order-lines.ts` keeps only what belongs to the units still there, from Shopify's `discountedUnitPriceAfterAllDiscountsSet`: a plain share is wrong once the discount is changed, because removed units keep their old one. (The bulk import still uses the plain share.)

## [Orders] A bundle could not be added when one of its products was on the order (2027-01-01)
- Symptom: "... was not added because it's already on the order", also after removing the product in the same edit.
- Cause: `orderEditAddVariant` refuses a second line of a variant unless `allowDuplicates` is true.
- Fix: always sent.

## [Tickets] Replacement form items spilled out of their box, content showed under the footer (2026-12-31)
- Symptom: long product names pushed the quantity buttons and "Same as sending" out of sight; text scrolled past below the Book button.
- Cause: (1) a Tailwind `grid` with no column template has an `auto` column, which grows to the longest `truncate` line; (2) a `sticky bottom-0` footer inside `Modal`'s padded scroll area stops at the padding, 16px above the edge.
- Fix: `grid-cols-[minmax(0,1fr)]` on any grid holding truncated text, and `Modal`'s `footer` prop for dialog buttons (never a sticky bar in the body).

## [TikTok ads] Creating a TikTok ad was impossible; copies failed (2026-12-29)
- Symptom: the builder showed no pixel, no TikTok account and no videos, with no reason; "Make a paused copy" failed with "Start time can't be earlier than the current time."; every TikTok budget was blank in Campaigns.
- Cause: (1) the CodesApp TikTok app was approved without Creative management and Pixel management, and code 40001 (no permission) was logged as "token rejected" and hidden from the page; (2) the copy reused the old start time; (3) only BUDGET_MODE_DAY was read, TikTok's default is BUDGET_MODE_DYNAMIC_DAILY_BUDGET; (4) ads were created switched on inside a switched-off campaign; (5) TikTok dropped custom identities and never had city exclusion, both offered in the builder; (6) from 2027-01-01 TikTok refuses new Sales campaigns on the classic endpoints.
- Fix: see CLAUDE.md "TikTok create". The scopes must be added on business-api.tiktok.com and the account connected again.

## [PayFast] A payout listed twice in the summary broke the whole day's split (2026-12-29)
- Symptom: 21 Dec showed two "not matched" lots (cards 17, wallets/bank 7 = Rs 26,891) although every payment was in the file.
- Cause: PayFast's summary repeated two lines (1 x 3,499 and 6 x 23,392). The split needs every summary row to have payments, so the copies made the day fall back to a plain card / other grouping. Totals were right.
- Fix: exact copies are ignored only when the payments don't cover them, and the preview + statement name them.

## [Tracking page] WooCommerce orders had no tracking page link (2026-12-29)
- Symptom: "Open tracking page" missing on every Woo order; `tracking_page_url` was sent as "-" in delivery-update templates.
- Cause: new workspaces never got a `companies.public_slug`; the public page only understood Shopify order ids; the link's secret was only created when a WhatsApp confirmation went out.
- Fix: `TrackingLinkService` builds the link for both platforms on first use (Woo path = `<store>-<order>`); signup sets a free slug. A workspace created before this sets its address once in Settings -> Tracking page.

## [WooCommerce] Booking, address edit, mark paid, archive and manual fulfil failed for Woo orders (2026-12-29)
- Symptom: "No Shopify store domain set" (found by reading the code before any Woo tenant booked).
- Cause: `ShopifyFulfillmentClient` and several `ShopifyService` order methods always resolved a Shopify token.
- Fix: Woo branches by order gid; see CLAUDE.md "WooCommerce orders".

## [WooCommerce] Store orders never reach CodesApp; discounts and email-less orders fail (2026-12-28)
- Symptom: Woo webhooks "delivered" but no order appeared; an order without an email failed with "Something went wrong"; discounts were lost; the form subtotal showed 0.00; COD orders never reduced store stock.
- Cause: `/webhooks/woocommerce` was not in `BACKEND_ROOTS` (main.ts), so Next answered 307 -> /login. `createOrder` sent `billing.email: ''` (Woo 400), ignored line/percentage discounts, price locks and advances, and used status `pending`. The preview priced lines from a field the form never sends.
- Fix: route added; `commerce/woo-order.ts` prices the preview and the order from live store prices. Check a Woo delivery in WooCommerce -> Status -> Logs -> webhooks-delivery (response code).

## [New design] Settings page title squeezed to one letter per line (2026-12-28)
- Symptom: Knowledge base on a laptop with five header buttons showed the title as a narrow column ("Kn owl edg e").
- Cause: settings buttons were made nowrap + no-shrink (to stop mid-word breaks), so the flex-1 title absorbed all the squeeze.
- Fix (design-new-settings.css): title block min-width min(100%, 320px); the actions block may shrink and wraps to its own line.

## [New design] Green bar above and below the app on phones (2026-12-28)
- Symptom: with the new design the phone's status bar stayed the old green and the strip under the app did not match.
- Cause: one fixed `viewport.themeColor` (#16a34a) for every page and design, and no background on `<html>`.
- Fix: `lib/browser-bars.ts` sets both per page, theme and design. `<html>` having a background means the body's no longer fills the screen by itself, so the new design's body has `min-height: 100dvh`.

## How to Add an Entry
```

### [Module] — Short description of the bug
**Error message:** paste exact error
**Cause:** what caused it
**Fix:** what solved it
**Date:** YYYY-MM-DD
```

---

## Entries

### [Attendance] Check-in inside the grace time marked late — FIXED 2026-12-28
- **Symptom:** shift 09:00 with 15 min grace; a check-in shown as 09:15 was marked late.
- **Cause:** `minutesSinceShiftStart` used `Math.round`, so 09:15:30–09:15:59 became minute 16 (> 15).
- **Fix:** `Math.floor` — the whole 15th minute is on time, late starts at 09:16:00. Payroll late minutes and the check-in window use the same helper.

### [New design] Re-attempt / Return to shipper looked dead on the order page — FIXED 2026-12-23
- **Cause:** the next step is pinned at the bottom in the new design, but the remarks form it opens still rendered at the top of the page, off screen.
- **Fix:** the form (`data-nko="advice"`) takes the place of the pinned next step while open (`design-new-orders.css`).
- **Lesson:** when a block is moved by CSS (`order`, sticky), check where the panels its buttons open appear.

### [New design] Huge rotating bar while Webhooks loads — FIXED 2026-12-23
- **Cause:** `[data-nks-tool-list] > div > div:first-child { flex: 1 1 200px }` also matched the loading spinner, so it stretched to the row width and span.
- **Fix:** the rule skips `.animate-spin`, and `design-new.css` gives every spinner `flex: none` in the new design.

### [New design] Settings showed its menu and heading twice on laptops — FIXED 2026-12-23
- **Symptom:** `/settings` had the full settings list on the left AND again in the page, with "Settings" as a heading in the rail, the list and the page.
- **Fix:** `/settings` shows only the page list (full width); a section keeps the left list, headed by an "All settings" back link; the rail has one Settings link. Webhooks opens from Settings, Integrations and still lights Settings in the rail (`placeOfPath`).

### [New design] White gap on row hover, squeezed address on phones — FIXED 2026-12-23
- **Symptom:** hovering an Orders table row left a white block under the city; on phones the order page showed the address one word per line and the ⋯ button wrapped to its own line.
- **Cause:** `display:flex` on a `<td>` (it stops stretching to the row height); city code, address and COLLECT box shared one phone-width row.
- **Fix:** flex moved to a `div` inside the cell; below 640px the name + address take their own full-width line and the action buttons stay on one line (`design-new-orders.css`).
- **Lesson:** never put flex/grid on a `<td>`; check new layouts with a long, mixed Urdu/English address at 360px.

### [Calls] WhatsApp Calling dead for every tenant since 2026-12-04 — FIXED 2026-12-12
- **Symptom:** call button / softphone dead for Sois and Bin Ali; agents never registered; Asterisk log every ~33 s `res_odbc: Unknown server host 'invalidIP'` + `No database handle available with the name of 'asterisk'`.
- **Cause:** after the 2026-12-04 VPS reboot, `odbc-ip-heal.sh` ran while `codesapp-mysql` was still booting, read an empty/invalid bridge IP and wrote `Server = invalidIP` into `odbc.ini`. A later run fixed the host file with `sed -i`, which REPLACES the inode — `odbc.ini` is a single-file bind mount, so the container kept the old file with `invalidIP`. No ODBC = no PJSIP realtime endpoints = no agent could register.
- **Fix:** `deploy/asterisk/odbc-ip-heal.sh` now (1) refuses anything that isn't an IPv4, (2) rewrites the file IN PLACE (`cat tmp > odbc.ini`, same inode), (3) compares the Server the CONTAINER sees and `docker restart codesapp-asterisk` when it differs. Ran it → restart → ODBC 2 connections, agents registered.
- **Lesson:** never `sed -i` a single-file bind mount; always check the value inside the container, not just on the host.

### [Shopify] Inventory/product webhooks never processed for any tenant — FIXED Dec-2026
- **Symptom:** zero `levelWebhook`/`productWebhook` jobs ever; store stock changes only seen by the hourly reconcile; product edits never re-synced.
- **Cause:** `handleTenantOrderWebhook` verified the HMAC with ONE secret (the store's webhook secret = admin-notifications secret), but subscriptions CodesApp creates via the Admin API are signed with the app's API secret. Every such webhook got a 401, which the global filter doesn't log.
- **Fix:** `matchShopifyHmac` tries webhook secret + client secret (Dev Dashboard stores) + `app_secret_encrypted` (legacy custom apps, Settings → Stores); failures logged once per store+topic per 10 min. `ensureInventoryWebhook` logs userErrors.

### [Inventory] Sales never reduced CodesApp stock; returns kept adding — FIXED Dec-2026 (v3)
- **Symptom:** Sois stock deeply negative (Ashwagandha −16,424), 0 `sale` movements, +2,887 units from returns.
- **Cause:** 108/170 items have Shopify "Track quantity" OFF → store deltas skipped for untracked items, but `restockReturn` still added returns; webhooks were also rejected (above).
- **Fix:** inventory v3 — CodesApp deducts at booking from its own events (FIFO), returns go back to their batch, store numbers are only recorded; uncounted items are "Not counted yet" until the opening count switches Shopify tracking on.

### [Growth] TikTok ad spend ~6% lower than TikTok Ads Manager — FIXED Dec-2026
- **Symptom:** Sois November TikTok spend 1,167,246 in CodesApp vs 1,246,308 in TikTok (every day 4–6K short). Owner caught it while checking the new P&L.
- **Cause:** (1) the ad-level report (`AUCTION_AD`) doesn't carry spend TikTok books on the campaign without an ad row (Spark / boosted posts, deleted ads); (2) `AdSyncService` writes with `createMany({skipDuplicates})` on unique `(account, date, ad_id)`, so a second row for the same ad/day was silently dropped.
- **Fix:** `mergeInsightRows` sums duplicates before the write (all platforms); TikTok also pulls `AUCTION_CAMPAIGN` and stores the difference as `ad_id 'c:<campaign>'` (`campaignResiduals`, shared with Google). Re-pull the account to correct history.
- **Date:** 2026-12-01

### [Billing] Free (Rs 0) tenants auto-suspended ~10 days after activation — FIXED Nov-2026
- **Symptom:** a workspace on the free starter plan was suspended "for non-payment" with nothing owed.
- **Cause:** `InvoiceGeneratorService` raised an invoice every cycle even when the amount was 0; `enforceCron` marked it overdue after 7 days and suspended 3 days later — it never checked the amount.
- **Fix:** 0-total cycles raise no invoice (`billing-math.ts shouldRaiseInvoice`); enforce/reactivate/account-status ignore `amount <= 0`. Repair old rows with `POST /api/super-admin/billing/invoices/void-zero` (dry-run first).

### [Billing] Plan edits / approvals took up to 5 min (and longer on the worker) — FIXED Nov-2026
- **Cause:** only `subscription:{id}` (or only `public:pricing`) was deleted, and only in the web process; `webhook-feature:`, `broadcast-plan:`, `usage-action:` were never cleared.
- **Fix:** `FeatureService.invalidate / invalidatePlan` clears all of them and broadcasts over Redis. Use it after any plan/override write.

### [Billing] Mark-paid returned `amount` as `{s,e,d}` — FIXED Nov-2026
- `BillingService.markPaid` returned the raw Prisma row (Decimal). Now `numifyDecimals`.

### [Signup] Unverified emails could be activated; verify page offered "Register again" (409 dead end) — FIXED Nov-2026
- `activateClient` now requires `users.email_verified_at` (or `force:true`); the verify page offers "Send a new link" (`POST /auth/resend-verification`). In dev, React StrictMode used to POST the one-time token twice and show "failed" — the page now guards with a ref.

### [Orders] Returned / cancelled orders printed with NO items (returns sheet, restock picklist) (2026-11-27)
**Cause:** the 2026-11-26 order-edit fix made every mirror writer keep only lines with current quantity > 0. Receiving a return cancels the Shopify order with refund + restock, which sets EVERY line's current quantity to 0 → the next webhook/reconcile mirrored `line_items = []` and the Returns Received sheet, restock picklist and order drawer showed no items.
**Fix:** `order-lines.ts` `mirrorLines()` — when every line is at current 0 (cancelled / fully refunded; Shopify never lets an edit remove the last line) keep the ORIGINAL lines and quantities, same as the money rule. Used by the webhook, import/reconcile, backfill and `refreshOrderMirror`. One-shot heal on worker boot: Shopify orders updated since 2026-11-25 with empty `line_items` are re-read from Shopify (`healEmptyLines` shopify job, 60 per job, chained).

### [PayFast statements] Net received overstated; 23-Nov payouts collapsed; refunds ignored (2026-11-27)
**Cause (from the 10–25 Nov Sois files):** (1) card regex matched `union` → the UNIONPAY payment (settled by PayFast with the HMB wallet lot) broke that day's split → fallback lots "Cards"/"Wallets / Bank" with WHT 0 (+2,583.76). (2) Summary `Refund/Adj` / `Deductions` / `Wrong Debit Adjustment` not read and transaction-file `Refund` rows dropped (+8,668.81 on 12-Nov). (3) per-order WHT = file WHT while the payout used the summary WHT → order rows didn't add up to the subtotal (10 payouts). (4) busy days (17 of 57 card payments) split Rs 0.50 off — the DFS ran out of budget. (5) new transaction-date format `2026-11-24 21:13:39` read as UTC.
**Fix:** UNIONPAY/PAYPAK/AMEX = ambiguous schemes tried in both lots before giving up; fallback lots still apply WHT/adjustments and are flagged "not matched"; summary adjustments parsed + deducted (`PayfastBatch.adjustments`, refund rows shown inside their payout, never reconciled); split matches merchant + adjustments; per-order WHT scaled to the payout WHT with the residual on the last order; exact paisa-level DP split (`pickTxnSubsetExact`, state-capped) before the tolerant DFS; ISO dates parsed as +05:00. Result on the Sois file: 26/26 payouts, net 1,247,102.70 vs PayFast 1,247,102.34 (residual = PayFast rounding wallet lots to whole rupees).

### [Shopify] Order confirmations sometimes never sent — Meta 131008 / 132018 (2026-11-26)
**Error message:** `(#131008) Required parameter is missing … Parameter of type text is missing text value` and `(#132018) There's an issue with the parameters in your template … Param text cannot have new-line/tab characters or more than 4 consecutive spaces`.
**Cause:** 14-day audit (Sois, 50 failed `shopify` `send` jobs out of ~4,560). (1) slot `customer_full_name` read ONLY `order.customer.first/last_name`; orders created from CodesApp and some checkouts have no customer profile name → empty slot → Meta rejects the whole template (9 orders). (2) an address padded with ~30 spaces → 132018 (1 order). The other 39 were blacklisted (RTO `black list` → `status=blocked`) contacts, refused since Inbox v2 (`Contact is blocked`) — a policy question, not changed here.
**Fix:** `extractOrderValue` name slots fall back to the shipping-address `name`/`first_name`/`last_name`; every template slot (confirmation + delivery notifications) goes through `cleanTemplateParam` (collapse all whitespace, trim, cap 900, empty → `-`). Never send a raw order field as a template param.

### [Orders] "Fulfil manually" form opened at the bottom of the drawer (2026-11-26)
**Cause:** the form rendered inside the Shipping card, below Customer + Items — user had to scroll to find the inputs.
**Fix:** rendered as its own card directly under the next-step callout (like the shipper-advice form), auto-focus on the tracking input, `scrollIntoView` on open.

### [Roles] Locked roles could use the inbox/broadcast/bot APIs; admins could remove other admins (2026-11-21)
**Error message:** none — found in the roles audit.
**Cause:** (1) `broadcasts`, `bots`, `templates`, `canned-replies`, `tickets`, `ai`, `workspace`, `inbox`, `contacts` and `calls` controllers had no `RolesGuard`, so a `member`, `finance` or `videographer` login could send a broadcast, edit bots or read chats with a direct API call — only the frontend redirect stopped them. (2) `TeamService.update/suspend/remove` only protected the owner, so an admin could demote, suspend or delete another admin. (3) Suspend / role change / password change left live sockets and other sessions running.
**Fix:** class-level `@Roles(...INBOX_ROLES)` (+ fulfillment where the order drawer needs it) on those controllers; bot/template/broadcast writes → `PRIVILEGED`. One rule `teamManageError` in `common/auth/roles.ts` (owner manages admins; HR manages non-privileged staff). `users.token_version` (JWT `tv`) is bumped on password change / suspend / role change and `InboxGateway.disconnectUser` drops sockets. `JWT_SECRET` missing now fails boot.
**Rule:** every authenticated controller declares `@Roles` from `common/auth/roles.ts`. Never rely on the frontend allow-list for access.

### [Couriers] M&P push webhooks all dropped as "Unrecognized mnp webhook payload shape" (2026-11-20)
**Error message:** `Unrecognized mnp webhook payload shape (company 3): {"comments":"","tracking_number":"565714810000683","timestamp":"…","status":"Hold in Operations"}` — 234 in one morning.
**Cause:** M&P's push now uses snake_case `tracking_number`; `normalizeEvent('mnp')` only accepted `TrackingNumber`/`trackingNumber`/`ConsignmentNumber`/`CN`, so every push was discarded and parcels only moved on the tenant's status poll (Sois = every 12 h) — delivered parcels sat "in_transit" for hours. Two pushed statuses were also unmapped: `Hold in Operations` and numbered `Attempt:1/2/3`.
**Fix:** accept `tracking_number` / `tracking_no`; map `hold in operations` → in_transit and `^attempt:N$` → attempted (`Return - Attempt` stays failed). `normalizeEvent` is now exported and covered by `adapters/mnp.adapter.spec.ts` (every status seen in prod that day). Queued a one-off `courier-status-sync` for company 3 to catch up.
**Rule:** when a courier's "Unrecognized … payload shape" warning appears, add the new key spelling instead of assuming the old shape — the warning means 100% of that courier's pushes are being lost.

### [Templates] Creating a template Meta refuses → "Something went wrong" (2026-11-20)
**Error message:** `Invalid prisma.template.update() invocation: The provided value for the column is too long for the column's type. Column: rejection_reason` (after Meta 400 `Component HEADER is not supported for AUTHENTICATION templates…`).
**Cause:** `TemplatesService.create` stored the RAW Graph error ("Meta template POST /v25.0/… → 400 {json}", ~400 chars) in `templates.rejection_reason` (VARCHAR(191)) → the update threw a 500, so the user saw a generic error, and the row was left stuck "pending" with no Meta id. The form also offered Authentication in the free-form builder, which Meta never accepts (auth templates use Meta's fixed passcode format).
**Fix:** `readableMetaError()` extracts Meta's `error_user_title: error_user_msg`; on an outright refusal `create` deletes the draft row and throws 400 with that reason (form stays open, toast shows it); `clampReason()` caps every `rejection_reason` write (also template sync) at 191. Form now explains Authentication and blocks submitting it (create those in WhatsApp Manager). The orphan Sois row #14 was soft-deleted.
**Rule:** never write an external error string into a VARCHAR column without clamping it.

### [Ops] Bulk-cancel progress bar stuck + sync-suppress flag ignored after the web/worker split (2026-11-15)
**Symptom:** Cancel-booking popup's bar never finished although the booking WAS cancelled at the courier, in CodesApp and Shopify (found on the first RapidXpk cancel).
**Root cause:** progress lived in an in-process `Map` on `ShipmentService`. Since APP_ROLE web/worker (2026-11-13) the WEB container creates the batch + answers polls, the WORKER runs the job and updated its own copy. Same class of bug: `shopify-sync-suppress` (CacheService) was set by status-sync / statement-apply in the worker and read by the Shopify fulfillment webhook in web — so backfilled courier statuses could WhatsApp customers again.
**Fix:** new `SharedStateService` (Redis, memory fallback) for both; bulk-cancel worker saves progress after every order + emits `orders.changed` when done.
**Rule:** anything a web request and a queue job both touch goes through `SharedStateService`, never an in-process map/cache.

### [Search/Filter] App-wide audit — phone formats, stale responses, page-only filters, clobbered filters
**Symptoms:** (1) Searching `0300…` / `+92300…` found nothing in the inbox, calls, Orders board and payments (only Contacts normalised). (2) Fast tab/filter/search changes sometimes showed the PREVIOUS lane's / courier's rows (pending payments could then settle the wrong rows); the calls tab spinner could stick forever. (3) Super-admin Clients/Audit/Billing filtered only the current page ("Pending 3" = 3 on this page); tickets were capped at 200 with a client-side overdue sort. (4) On the Orders board, To-book → Confirmed silently dropped the courier filter; Select-all ignored the Confirmed/Awaiting sub-tab (bulk-book hit unconfirmed orders); shipment-status tabs capped gids at 20,000 unordered so rows vanished; paging skipped/repeated rows. (5) Attendance grid started one day early for UTC+ tenants; analytics/leaderboard custom ranges used UTC / browser clocks. (6) "No products yet — Sync from Shopify" / "No templates yet" shown for a zero-result FILTER.
**Cause:** Each page hand-rolled its own search: raw `contains` on phone, no request-seq/abort guard, client filters over paginated pages, Prisma where-objects SPREAD (later `shopify_order_gid` key overwrote the earlier), `.toISOString().slice(0,10)` / `T00:00:00Z` date math, unescaped LIKE.
**Fix:** Shared backend `common/utils/search.ts` + frontend `SearchInput` / `filter-bar` / `NoResults` / `use-list-query` + `apiFetch({signal})`; server-side filters for every paginated list; `AND: [...]` + `resolveShipmentStatusGids` (SQL EXISTS) + id tie-breakers in `buildQueueWhere`; `zonedDayRange` + tenant-zoned `periodRange`; `AttendanceService.dayRange`. See CLAUDE.md "Search & filter — app-wide audit". Audit preview: https://claude.ai/artifact/6T3CxvftQxCorKtBuervK5
**Date:** 2026-11-13

### [Couriers] Dispatch-list Payment column changes after courier settlement
**Symptom:** A loadsheet's **Dispatch list** PDF printed the correct payment methods at dispatch (COD → "Pending", prepaid → "Online"/"Gateway"), but **reprinting the same list after the courier settlement was applied** showed different payment methods for the same orders — so tenants couldn't use the list as a reference.
**Cause:** `LoadsheetService.buildDispatchList` → `classifyPayment` recomputed the Payment column from the **LIVE** `shopify_orders` mirror on every reprint (`total_outstanding`, `financial_status`, `payment_gateway`). Applying a courier settlement statement calls `markOrderPaid` on each delivered COD order (`courier-invoice.service.ts`), which marks it paid in Shopify → the `orders/updated` webhook refreshes the mirror to `total_outstanding=0` + `financial_status='paid'`. The live classifier then returns "Online"/"Gateway" for an order that was "Pending" (COD) at dispatch. Every settled COD order flipped.
**Fix (Option A — snapshot at dispatch):** migration `20261111000000_shipment_payment_at_dispatch` adds nullable `shipments.payment_at_dispatch VARCHAR(16)` (real Prisma migration, auto-applies on container start). `stampDispatchPayments(companyId, batchId)` freezes each parcel's classification the moment it's pinned to a loadsheet batch (called from `createBatchFor` — both generate paths — and `importLoadsheet`; write-once on NULL rows, best-effort/never throws). `buildDispatchList` reads the snapshot and falls back to the live `classifyPayment` only when NULL (legacy batches). The dispatch list is now an immutable record. No perfect backfill for pre-existing batches — they keep using the live classifier.
**Date:** 2026-11-11

### [Couriers] Manual fulfilment stuck in dispatch (Booked lane) AND courier payments
**Symptom:** Order #51005 (company 3, prepaid/PAID, fulfilled, delivered, **archived**, outstanding 0) kept showing in the Orders **Booked** dispatch lane and in **courier pending-payments** (transit bucket), even though the order itself was completely closed.
**Cause:** It was **manually fulfilled** (`courier_type='manual'`). A `manual` shipment has NO courier adapter, so nothing (no status webhook, no courier sync) ever advances it from `status='booked'`. `'booked'` is an in-flight lane status that is NOT in `buildQueueWhere`'s `hideArchived` list → it shows in the Booked tab even for archived orders; and `'booked'` ∈ `PAYMENT_ACTIVE_STATUSES` with `received_at`/`cancelled_at` null → it passes `PAYMENT_DEAD_EXCLUSION` and shows in `listPendingPayments` transit. So every manual fulfilment got stranded in both views permanently. Real courier shipments never hit this because webhooks/sync drive them to `delivered` → received/settled.
**Fix:** `ShipmentService.manualFulfill` now closes the manual shipment at fulfil time — `status='delivered'` + `delivered_at` + `courier_settled_at` (instead of `'booked'`). There's no courier leg to track or settle, so it's terminal immediately; `courier_settled_at` drops it out of pending-payments regardless of COD amount, and `'delivered'` leaves the in-flight dispatch lanes. One-off data fix for the existing stuck row: `UPDATE shipments SET status='delivered', delivered_at=COALESCE(delivered_at,booked_at), courier_settled_at=NOW() WHERE courier_type='manual' AND status='booked';`
**Date:** 2026-10-31

### [Couriers] Cancel-booking a manual fulfilment → "No courier adapter for 'manual'"
**Error message:** `gid://shopify/Order/…: No courier adapter for 'manual'.`
**Cause:** `manual` fulfilments have no courier adapter, but a manual shipment can carry a hand-typed `courier_tracking_number`. `CourierOpsService.cancelBooking` (bulk "Cancelling bookings" / unbook) and `ShipmentService.cancelOrderFully` (full order cancel) entered the courier-cancel branch on `courier_tracking_number` and called `registry.getAdapter('manual')`, which throws. `getTrackingHistory` had the same unguarded `getAdapter` call.
**Fix:** short-circuit all three on `courier_type === 'manual'` before `getAdapter` — a manual unbook/cancel runs only the Shopify unfulfill + tag-strip + row handling (no courier cancel); tracking history returns `supported:false`.
**Date:** 2026-10-31

### [Shopify] Order item-edit can't add a bundle — "Bundles can't be added to orders" (2026-10-30)
**Symptom:** In the order item editor (`OrderItemsEditor`), adding a bundle product (e.g. "Yummy Gummy | Pro Max") showed **"Shopify won't accept part of this edit · Bundles can't be added to orders"** and the live total dropped (e.g. to PKR 0 after a swap), blocking Save.

**Root cause:** This is a Shopify **platform** limitation, not a CodesApp bug. The Order Editing API's `orderEditAddVariant` rejects a bundle variant outright — it has no bundle-expansion machinery (unlike the storefront checkout's bundle cart-transform, which expands a bundle into component line items and proportionally allocates the bundle price across them). The `userErrors` message was surfaced verbatim as a warning. Shopify's own admin order editor hits the same wall.

**Fix:** Replicate the checkout's result in `stageOrderEdit` (so preview AND commit behave identically). New `ShopifyService.expandBundleAdds(api, adds)` runs before the add loop: batch-queries each added variant's `requiresComponents` + `productVariantComponents { quantity, productVariant { id, price } }` + the bundle's own `price` via `nodes(ids:)`; for each bundle add it emits one **component** add per component (`qty × bundleQty`) and sets a per-line discount so the components' net **sums EXACTLY** to the bundle price × qty (proportional-to-gross allocation, rounding residual on the last line). Any caller-supplied discount on the bundle line (e.g. its share of a whole-order discount) is folded into `bundleNet` first. Non-bundle adds pass through untouched; best-effort (lookup failure → add as-is, Shopify surfaces its own error). `searchProducts` now also returns `isBundle`, and the editor badges the added line "bundle" with a note that it's added as components. **Limitation:** the cosmetic **"Part of: <bundle>"** group label can't be reproduced — the order-edit API has no field for it. Inventory deducts correctly per component. No migration/schema change.

**Date:** 2026-10-30

**Follow-up (2026-11-11) — bundle add still failed when components couldn't be resolved.** `expandBundleAdds` only expanded a bundle **when `comps.length > 0`**; in every other path it **failed open** and passed the raw bundle variant to `orderEditAddVariant` → the same "Bundles can't be added to orders" rejection in the red "Shopify won't accept part of this edit" box, aborting the whole edit (reproduced by removing an order's bundle and re-adding it ± another item). Two fall-through cases: (a) the `nodes(ids:)` lookup **threw** (`catch → return adds` raw); (b) `requiresComponents === true` but **zero** components came back (deleted/draft component, app-made "fixed" bundle, truncation). **Fix:** `expandBundleAdds` now returns a **tagged** `ExpandedAdd[]` (`{kind:'variant'…}` | `{kind:'custom',title,price…}`) and classifies a variant as a bundle via `requiresComponents` **OR** components-present — a bundle is **NEVER** raw-added. Resolvable bundle → component `variant` adds (unchanged allocation math); **unresolvable bundle → one priced `custom` line** (`orderEditAddCustomItem` at the bundle's own unit price) so the edit always commits (Shopify's own admin can't expand components during an order edit either; trade-off = no per-component inventory deduction for that line). `stageOrderEdit` branches on `kind` (`orderEditAddVariant` vs `orderEditAddCustomItem`); discount reconciliation is identical. A lookup throw now falls back to plain `variant` adds (no worse than before). No migration/schema change.

### [Couriers] Two agents double-booked the same order (booking race) (2026-10-28)
**Symptom:** Two agents in separate locations clicked **Book** on the same order at nearly the same time and BOTH bookings went through → a double courier consignment.

**Root cause:** `ShipmentService.bookShipment` was a non-atomic **check-then-act**: it `findUnique`'d for an existing shipment, then wrote with `prisma.shipment.upsert`. Two concurrent requests both read "no shipment", both proceeded, and because the write was an `upsert` (not `create`) the loser silently took the **update** branch instead of tripping the `@@unique([company_id, shopify_order_gid])` constraint — so both enqueued a courier booking job. There was also **no cross-screen signal**: booking emitted no socket event, so the only in-flight guard (`bookingGid`) disabled the Book button on the *clicking* user's screen only. Bulk booking was worse — the old `processBulkBookJob` fan-out created each row only when the worker *reached* that order, so selected orders lingered in the To-book lane for minutes, grabbable by another agent.

**Fix:** Three layers.
1. **Atomic claim** — new `ShipmentService.claimShipment` runs inside `prisma.$transaction` with `SELECT … FOR UPDATE`; when no row exists the `@@unique` constraint makes the loser's INSERT throw **P2002**, caught and re-thrown as a **409 `ConflictException`** ("already being booked by someone else"). Exactly one booking ever wins — process-count-independent.
2. **In-process per-order mutex** — `withBookLock` (promise-chain, keyed `${companyId}:${gid}`, mirrors `AiAgentService.withOrderLock`) serializes concurrent attempts in the single Node process so the DB P2002 path is rarely even hit.
3. **Real-time lock** — `bookShipment`/`bulkBook` emit socket `order.locked {orderGid,byUserId,byName}` at start and `order.unlocked {orderGid}` at end (via injected `InboxGateway`, non-throwing). The fulfillment board (`orders/fulfillment/page.tsx`) keeps a `lockedGids` map (30s TTL safety sweep), greys the Book button to "Being booked by {name}…" on every OTHER screen, and excludes locked orders from Select-all. A successful book also fires `emitOrdersChanged` so other boards drop the order.

**Bulk** now RESERVES every selected order up front in one atomic `createMany({skipDuplicates})` (so they leave the To-book lane instantly on all screens), then enqueues the SAME per-shipment `COURIER_BOOKING_QUEUE` job single booking uses. The old `COURIER_BULK_BOOK_QUEUE` worker + `processBulkBookJob` were retired. **Ops:** purge any leftover rows once — `DELETE FROM jobs WHERE queue_name='courier-bulk-book'`. No migration, no schema change (reuses the existing unique constraint + status values).

**Date:** 2026-10-28

### [Shopify multi-store] Secondary store's abandoned carts never appear in the list (2026-10-28)
**Symptom:** For tenant Sois (multi-store), abandoned carts from the **second** Shopify store never showed in Orders → Abandoned Checkouts. The primary store's carts arrived fine.

**Root cause:** `ShopifyService.registerCheckoutWebhooks(companyId)` subscribed `CHECKOUTS_CREATE`/`CHECKOUTS_UPDATE` on the **primary store only** — it called `requireAdminApi(companyId)` with no `storeId` (resolves `is_primary desc` → first store) and pointed the callback at the **company-level** URL (`tenantWebhookUrl`). The secondary store's Shopify app was therefore never subscribed to the checkout topics, so Shopify never delivered its `checkouts/*` webhooks → `handleAbandonedCheckout` never ran for it → no row recorded → nothing to list. The record + list paths were already fine (`handleAbandonedCheckout` stamps `shopify_store_id`; `listAbandonedCheckouts` is company-wide, not store-filtered). The gap was purely webhook registration. (Contrast `ensureInventoryWebhook`, which already registered per-store at `/webhooks/shopify/{store.webhook_key}`.)

**Fix:** Rewrote `registerCheckoutWebhooks` + `checkoutWebhookStatus` to iterate **every active Shopify store**, registering/checking the two topics against each store's **own** per-store URL (`/webhooks/shopify/{store.webhook_key}`) via `requireAdminApi(companyId, storeId)`. Legacy single-store companies (no `shopify_stores` rows) fall back to the company URL. Status reports GREEN only when every active store has both topics. **Ops:** the tenant must click **Settings → Shopify → Register checkout webhooks** again (re-registers across all stores), and each store's webhook signing secret must equal that store's app API secret key for HMAC to verify.

**Date:** 2026-10-28

### [Confidence Guard] False-positive handoffs ghosting customers (2026-06-21)
**Symptom:** On the Sois (company 3) tenant, 13+ customer chats per 24h were parked with `ai_autoreply=0` (conversation set to `pending`, no auto-reply, customer ghosted). Chats were being handed off even when the AI had a correct, grounded answer ready. Human queue was unworked, so customers received no reply at all.

**Root cause:** `response-confidence.service.ts` had two flaws:
1. `HEDGE_PHRASES` included common service-language phrases: "let me check", "i'll check", "will get back", "get back to you", "confirm kar ke bata", "check kar ke". These are polite service phrases indicating the agent IS helping — not uncertainty. A reply containing these was incorrectly scored as uncertain and triggered a handoff.
2. `UNGROUNDED_PRICE` check: if the intent was an order lookup and the reply mentioned a price/total, but the tool used was `get_order_status` (not `search_products`), the price was flagged as ungrounded. But order-status tool lookups ground the total as reliably as a product search.

**Fix (commit `10ba0a61`):**
1. Removed the 6 false-positive hedge phrases from `HEDGE_PHRASES`.
2. Added `priceGrounded = used.has('search_products') || (intent === 'order' && used.has('get_order_status'))` so that an order total returned by `get_order_status` is treated as grounded.
3. Added 3 regression tests to the hardening spec suite (15/15 green).

**Lesson:** On an auto-pilot tenant where the human queue is unworked, a false-positive handoff = the customer receives total silence (no AI reply, no human reply). The consequence is worse than an imperfect AI reply. **Tune the confidence guard conservatively.** Review the production chat logs before adding new hedge phrases — most "let me check" type phrases in Pakistani customer service are genuine service language, not hedging uncertainty. If unsure whether to add a phrase to HEDGE_PHRASES, don't.

**Date:** 2026-06-21

---

### [Order-Status Validator] "pending"/"unfulfilled" incorrectly treated as placeholder values
**Symptom:** Order status lookups where Shopify returned `status: "pending"` or `status: "unfulfilled"` were being treated as placeholder values and suppressed, causing the AI to report "I couldn't retrieve the order status" for orders that genuinely had those statuses.

**Root cause:** The old `STATUS_PLACEHOLDER` regex was too broad and matched real status values.

**Fix:** `STATUS_PLACEHOLDER` is now narrow — matches only `n/a`, `na`, `none`, `null`, `nil`, `unknown`, and pure-dash strings. "pending" and "unfulfilled" are real order states and PASS. `PLACEHOLDER` (used for tracking numbers) remains broad (includes pending/tbd/0) because a tracking number of "pending" is genuinely a placeholder.

**Date:** 2026-06 (shipped with enterprise hardening batch)

---

### [Webhook] Unknown WhatsApp message types logged as blank text
**Symptom:** Unknown inbound WhatsApp message types (e.g. reaction, poll, location) created message rows with empty `content`, and these appeared as blank bubbles in the inbox. Some also incorrectly triggered bot engine matching on empty string.

**Fix:** `meta-webhook.service.ts` `handleInbound` now catches unknown message types, logs `warn` with the raw type + payload keys, and sets `textContent = '(unsupported: <type>)'` so the row is identifiable without crashing or creating a silent blank.

**Date:** 2026-06 (shipped with enterprise hardening batch)

---

### [VPS Deploy] Health check reads 000 (curl) — internal localhost check is wrong
**Symptom:** Running `curl http://localhost:3001/health` from inside the VPS (or inside the container) returns `000` (no response / connection refused).

**Cause:** The app is inside a Docker container. `localhost:3001` from the VPS host does not reach the container — the container's port is only exposed to the Traefik Docker network, not to the host's loopback interface. There is no `-p 3001:3001` publish in the compose config (Traefik connects via the internal network).

**Fix:** Always verify via the public URL: `curl https://apps.codentra.pk/health` → 200. This goes through Cloudflare + Traefik → container. Do NOT add `-p 3001:3001` to the compose file to "fix" this — it would bypass Traefik and expose the port directly.

**Date:** 2026-06-16

---

### [Adminer] MS SQL error on login — wrong System dropdown
**Symptom:** After opening https://db.srv1519870.hstgr.cloud and entering the password, Adminer shows an error about MS SQL or the login fails.

**Cause:** Adminer's default System dropdown is set to "MS SQL" or another database type, not MySQL.

**Fix:** On the Adminer login page, change the **System** dropdown to **MySQL** (first field). Then enter: Server = `mysql`, Username = `app`, Password = `<app db password>`, Database = `codes_app`. The basic auth credentials (admin / CodesDB@2026) are separate from the DB credentials — they protect the Adminer page itself.

**Date:** 2026-06-16

---

### [Shopify] Orders created from chat left with NO customer even when the customer already existed
**Symptom:** An order created via the inbox Create-order form completed in Shopify with **"No customer" / "No email" / "No phone"** in the Customer panel, even though a customer with the **same name + phone already existed** in the store. Intermittent — some orders linked/created the customer fine, others didn't.

**Cause:** Customer lookup (`searchCustomer` → `findOrCreateCustomer`) used `customers(first:5, query: "phone:+92… OR phone:92…")`. That goes through Shopify's **eventually-consistent search index**, which frequently fails to match an existing customer by phone (regardless of quoting the term). When the search missed, the fallback `createCustomer` was rejected by Shopify's **unique-phone constraint** ("Phone has already been taken"), `findOrCreateCustomer` swallowed the error and returned `null` → the order completed with no `purchasingEntity`. So the bug bit precisely in the worst case: the customer existed but the index didn't return them. (Verified live: `customerByIdentifier(identifier:{phoneNumber:"+92…"})` returned the exact customer instantly with cost 1, while the index search returned nothing.)

**Fix:** Use **`customerByIdentifier`** (Admin API 2024-10+) — an exact, index-free match against the customer record — as the primary lookup:
1. New `lookupCustomerByIdentifier(api, {phoneNumber}|{emailAddress})` (best-effort, null on miss/error).
2. `searchCustomer()` now tries the exact phone-then-email identifier lookup FIRST and only falls back to the legacy `customers(query:)` index search as a safety net. This fixes both the order auto-link and the modal's customer search.
3. `findOrCreateCustomer()` recovers the existing id via the exact lookup when `createCustomer` is rejected for an already-taken phone/email (regex `/taken|already exist|in use/i`), instead of returning `null`. All paths stay best-effort — a lookup/link failure never blocks order creation.

**Rule:** For Shopify customer matching, prefer `customerByIdentifier` (deterministic) over `customers(query:"phone:…")` (search index — unreliable for phone). Existing pre-fix orders do NOT auto-backfill; link them manually once.
**Date:** 2026-06-02

### [super-admin] Dashboard spins forever (NOT the old router-deps bug — a slow DB query)
**Symptom:** `/super-admin/dashboard` shows the nav chrome but the content area spins indefinitely. Looks identical to the old Phase-1a router-in-deps loader bug, but that was already fixed and this page's effect has clean `[]` deps.

**Diagnosis (how we proved it's server-side, not the effect loop):** A spinner means `loading` is still `true`, i.e. the request promise is **pending** — a 5xx/network error would fall through to `.finally(setLoading(false))` and render a blank page, not a spinner. Probing prod: `/health` 200 in ~1s, `/api/super-admin/dashboard` **401 in ~0.8s** (fast — but that's the guard rejecting BEFORE the handler runs), `/api/public/pricing` 200 (deploy is current). So the *authenticated* handler was the only untested path, and it was hanging.

**Cause:** `SuperAdminService.getDashboard()` ran, inside a `Promise.all`, `SELECT COUNT(DISTINCT conversation_id) FROM messages WHERE created_at >= <todayStart>`. **`messages` has no index on `created_at`** (its indexes lead with `conversation_id`/`broadcast_id`/etc.), so that was a **full table scan of the entire `messages` table**. On a busy tenant (hundreds of thousands of rows) the scan is slow, and under Hostinger's `connection_limit=1` + `pool_timeout=0` (wait forever) it held the single DB connection while the other 11 dashboard queries queued — the request never returned, and the frontend axios has no timeout, so the spinner ran forever. It worked when `messages` was small and silently degraded as data grew.

**Fix:** Count "active conversations today" from the small `conversations` table instead of scanning `messages` — `conversation.count({ where: { deleted_at: null, last_message_at: { gte: dayStart } } })` (last_message_at is maintained on every inbound/outbound message; far fewer rows, no `DISTINCT`). No new migration. Plus a safety net: `apiFetch` gained an optional per-request `timeout` (NOT a global axios timeout — that would break large uploads/CSV imports), and the dashboard now passes `timeout: 30000` and renders an **error + Retry** state, so a slow/hung query can never again present as an infinite spinner.

**Rule:** Never filter a large, fast-growing table (esp. `messages`) by a non-indexed column in a hot read path. Prefer deriving aggregates from a smaller maintained table (`conversations.last_message_at`) over scanning `messages`. With `connection_limit=1`, ONE slow query in a `Promise.all` blocks the whole batch.
**Date:** 2026-06-01

### [Plans] `webhook_enabled` plan flag was never enforced — webhooks worked on plans that didn't include them
**Symptom:** A super-admin unticks **Webhooks** on a plan, but a tenant on that plan can still create a webhook endpoint, the **Test** button succeeds, and live events keep delivering. The flag was display-only.

**Cause:** `subscriptions.webhook_enabled` was stored + editable in the super-admin Plans editor and shown on the plans table, but **nothing in the webhooks module ever read it** — not the tenant routes (`POST /webhooks/endpoints`, `…/test`, `…/toggle`, `…/retry`) and not `WebhookDispatcherService.dispatch()` (the fan-out used by inbox/bots/contacts/templates/billing). So the feature was ungated end-to-end.

**Fix:** Gate the feature on `subscriptions.webhook_enabled` in TWO layers:
1. **Fan-out** — `WebhookDispatcherService.isWebhookFeatureEnabled(companyId)` (cached 5m, fail-CLOSED when no subscription resolves) is checked at the top of `dispatch()`; a disabled plan delivers nothing, even for endpoints created while a previous plan allowed it.
2. **Tenant actions** — `WebhooksService.assertWebhookFeature()` throws `403` on `createEndpoint` / `testEndpoint` / `retryLog` and on re-activating an endpoint (`toggle`→active, `update {status:'active'}`). Read-only list endpoints stay open so a downgraded tenant can still see/clean up old config. The 403 maps to a toast on the frontend.
Also additively exposed `features.webhookEnabled` on `GET /api/billing/subscription` so the tenant `/webhooks` page renders a "not included in your plan" notice instead of letting the user hit a 403.

**Staleness note:** the feature cache (like the PlanGuard subscription cache) is 5m and is NOT invalidated on a super-admin plan edit — a webhook on/off change takes effect within 5 minutes. Acceptable + consistent with existing behavior.

**Audit of sibling toggles (the user asked to check "any other options"):** `webhook_enabled` was the ONLY unenforced super-admin/plan flag. Verified enforced: plan **limits** (PlanGuard, now via live counts), **usage_limit_action** (PlanGuard block/warn_only), per-company **limit overrides**, **grace_until/activation_status** (billing cron + TenantGuard), Shopify **order-config `enabled`** (`shopify.service` worker bails at line ~263) and **active_events** whitelist. No other display-only flags found.
**Date:** 2026-06-01

### [Usage] contacts/templates "usage" reset every month — showed 8/5000 for a tenant with 2,399 contacts
**Symptom:** On the 1st of a new calendar month, a tenant's contact (and template) usage collapsed to a tiny number on the super-admin Usage page, the client-profile limit bars, the tenant /billing + /analytics usage cards, and the dashboard — e.g. a store with **2,399 stored contacts** showed **8** against a 5,000 cap. PlanGuard also effectively stopped enforcing the contact/template caps across month boundaries, and 80/90/99/100% limit warnings reset each month.

**Cause:** `usage_metering.contacts_stored` and `templates_used` are **per-month counters** — the row is keyed by `period = YYYY-MM` and a fresh row starts at 0 every calendar month. They only ever tracked "added this period". But **contacts and templates are cumulative/stored resources** — the plan cap (e.g. 5,000 contacts) limits the *total stored*, not monthly additions. Every consumer was reading the monthly counter as if it were the cumulative current usage:
- `PlanGuard.getCurrentUsage` (enforcement; `users` was even hardcoded `current:0`)
- `LimitWarningService.loadSubAndUsage` (80% webhook)
- `LimitNotifierService.evaluate` + `snapshot` (90/99/100 + in-app banner)
- `BillingService.getSubscription` (tenant /billing)
- `AnalyticsService.usage` (tenant /analytics + the dashboard, which reuses `usage()`)
- `SuperAdminService.getClientDetail` (client-profile limit bars read `usage.contacts_stored`)
- `SuperAdminService.getUsage` (super-admin Usage page) — *also* only listed companies that had a metering row this month, so a tenant with no current-month activity vanished entirely
- `CsvImportService` cap base

**Fix:** Treat contacts/templates as **live counts of what is stored**, never the monthly counter. New single-source helper `common/utils/usage-counts.ts` → `getStoredUsage()` = `contact.count` + `template.count` + active `user.count`, all `deleted_at:null` (mirrors the `effective-limits.ts` single-source pattern). Rewired all consumers above to it (or to inline `contact.count`/`template.count` where a helper import was awkward). `getUsage` was rebuilt **company-driven** (groupBy contacts/templates over all companies + merge the current-month consumption counters) so live totals show and no tenant disappears. `messages_sent`/`webhook_calls`/`conversations_opened` legitimately stay per-month and were left alone. The monthly `contacts_stored`/`templates_used` columns are still incremented (now meaning "added this period") and still anchor the `thresholds_notified` fire-once ledger — but nothing *displays* them anymore. No schema change; full jest suite stayed green (the limit-warning spec mock moved from `usageMetering.findUnique` → `contact.count`/`template.count`).

**Rule:** A *cumulative* capped resource (contacts, templates, users) must be enforced/displayed from a **live COUNT**, never from a `period`-keyed `usage_metering` counter. Only true per-period consumption (messages, webhook calls, conversations opened) belongs in `usage_metering`. If you add a new capped cumulative dimension, extend `getStoredUsage` — do not read the monthly counter.
**Date:** 2026-06-01

### [super-admin] Page renders, loader keeps spinning, page flickers (Phase 1a/1b regression)
**Symptom:** After the super-admin redesign deploy (commits ff9840a + dd6863d), every super-admin page would render briefly, then the loader on top would kick back in, then re-render, repeating endlessly. The browser's loading indicator was stopped (network done) but the in-page spinner never stopped.

**Cause:** Every super-admin page I wrote in Phase 1a/1b had `router` in the `useEffect` deps array:
```ts
useEffect(() => {
  apiFetch(...).then(setData).finally(() => setLoading(false));
}, [router]);  // <-- this
```

`useRouter()` from `next/navigation` returns a **new object reference on every render** in some Next 14 minor versions (the methods inside are stable, but the wrapper is not memoized). With `router` in the deps array, React sees a fresh identity every render → effect re-fires → setLoading(true) → fetch → setData → render → effect fires AGAIN → loop.

The visible symptom is exactly "loader keeps spinning + page flickers" because between fetch trips the data IS rendered, then loading immediately flips true again.

**Fix:** Remove `router` from every super-admin useEffect deps array. The methods inside `router` (`router.replace`, `router.push`) are stable function refs — calling them from inside the effect body without including the wrapper in deps is safe. Add `// eslint-disable-next-line react-hooks/exhaustive-deps` above each affected closing dep array.

Affected files (all fixed): `super-admin/{layout,login,dashboard,clients,clients/[id],plans,billing,usage,audit,settings}/{page,layout}.tsx`. The super-admin layout also dropped `pathname` from its deps — `isLogin` is derived from it and is the only thing that needs to re-trigger the gate.

**Rule:** Never put `useRouter()`'s return value in a `useEffect` deps array. If you need the router inside the effect, call it directly — its methods are stable.

**Date:** 2026-05-23

### [Phases4+4.5] — Boot crash #2 (silent on Hostinger): SuperAdminModule missing BillingModule import
**Symptom:** After the fix for the InboxModule cycle (commit 0e70f1f) and a fresh `npm install` + `prisma generate` on the host, the app still 503'd on every request. Hostinger's Runtime log showed only red error bars with no readable stack trace ("nothing in the log").

**Cause:** The Phases 4+4.5 commit added `LimitNotifierService` (lives in `BillingModule`) as a constructor dependency on `SuperAdminService` — but I forgot to add `BillingModule` to `SuperAdminModule.imports`. Nest's DI couldn't resolve the dep at bootstrap, the factory threw, and Hostinger's process manager just marked the process unhealthy without surfacing the message in the per-line log (only the "red bar" indicator).

**Fix:** Add `BillingModule` to `SuperAdminModule.imports`. No cycle introduced — `BillingModule` does NOT import `SuperAdminModule` back.

**Diagnostic rule:** "503 with no readable log on Hostinger after a feature deploy" = Nest DI failure during bootstrap 99% of the time. When this happens with no stack trace:
1. Read every constructor change in the commit.
2. For each newly-injected dependency, confirm the providing module is in the consuming module's `imports` array (or transitively via a globally-imported module).
3. If you can't get a runtime log, this static review is faster than fighting Hostinger's log buffering.

**Date:** 2026-05-23

### [Phases4+4.5] — Boot crash: "module at index [1] of the InboxModule imports array is undefined"
**Error message:**
```
Nest cannot create the InboxModule instance.
The module at index [1] of the InboxModule "imports" array is undefined.
Scope [AppModule -> UsageMeteringModule -> BillingModule]
```
Boot fails immediately after the Phases 4+4.5 deploy (commit 4aca086). Production down.

**Cause:** I added `import { InboxModule } from '../inbox/inbox.module'` at the top of `billing.module.ts` plus `forwardRef(() => InboxModule)` in the imports array. `forwardRef()` defers the **Nest DI** resolution but does NOT defer the JavaScript top-level `import` — that's eager.

That created a 3-way **file-eval** cycle (not just a Nest deps cycle):
```
billing.module.ts → inbox.module.ts → usage-metering.module.ts → billing.module.ts
```

When `app.module.ts` loaded UsageMeteringModule, the require chain pulled `billing.module.ts` → `inbox.module.ts`. Mid-load of inbox.module.ts, its `imports: [AuthModule, UsageMeteringModule, ...]` was evaluated synchronously — but `UsageMeteringModule` was still in the middle of being initialized (its export not yet written), so `imports[1]` was `undefined`. Nest's scanner reported the exact index.

`forwardRef()` only solves 2-cycles where one side wraps a class reference at runtime. A top-level `import` cycle through 3 module files still evaluates eagerly and breaks.

**Fix:** drop the top-level `import { InboxModule }` from `billing.module.ts` and use `require()` lazily INSIDE the `forwardRef` callback:
```ts
imports: [
  AuthModule,
  WebhooksModule,
  forwardRef(() =>
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    require('../inbox/inbox.module').InboxModule,
  ),
],
```
The `require()` only runs at Nest's module-scan phase — AFTER every `.module.ts` has finished evaluating — so by the time it executes, `InboxModule` is fully defined.

**Rule:** when adding a circular module dependency, if the cycle is **3+ files long**, `forwardRef()` alone is not enough. Either (preferred) use lazy `require()` inside the forwardRef callback on the side that closes the cycle and add a `CYCLE WARNING` comment, OR add `forwardRef()` on multiple edges so no edge is eager.

See the comment block at the top of `billing.module.ts` for the canonical example.
**Date:** 2026-05-23

### [CacheService] — node-cache is not a constructor
**Error message:** `TypeError: node_cache_1.default is not a constructor`
**Cause:** `node-cache` is a CommonJS module. TypeScript compiled `import NodeCache from 'node-cache'` to `node_cache_1.default` which doesn't exist — the package exports the class directly as `module.exports`.
**Fix:** Use `const NodeCacheCtor = require('node-cache') as typeof NodeCacheType` with a separate `import type` for the type annotation. Never use `import NodeCache from 'node-cache'` in this project.
**Date:** 2026-05-15

### [Prisma+Hostinger] — PrismaClientRustPanicError: timer has gone away
**Error message:** `PANIC: timer has gone away` from `futures-timer-3.0.2/src/native/delay.rs:112` on every Prisma query
**Cause:** Hostinger uses CloudLinux LVE which periodically kills idle threads. Prisma's library query engine spawns a Tokio runtime with timers; when LVE kills the timer driver thread, the next query panics. Affects all queries.
**Fix:** Append `?connection_limit=1&pool_timeout=0` to DATABASE_URL. Example: `mysql://user:pass@127.0.0.1:3306/db?connection_limit=1&pool_timeout=0`
**Date:** 2026-05-15

### [Prisma+Hostinger] — `localhost` auth fails, `127.0.0.1` works
**Error message:** `Authentication failed against database server at 'localhost'` even though `mysql -h localhost -u USER -p` succeeds with the same creds.
**Cause:** Node/Prisma resolves `localhost` to IPv6 `::1` by default; MariaDB user is only granted via IPv4. The `mysql` CLI uses Unix socket for `localhost` so it sidesteps the issue.
**Fix:** Always use `127.0.0.1` (not `localhost`) in DATABASE_URL on Hostinger.
**Date:** 2026-05-15

### [Hostinger Cloud Apps] — Build succeeds but state reports "Build failed"
**Error message:** Dashboard shows "Build failed" while the build log has no errors. Domain returns 404 from `Server: hcdn`.
**Cause:** Cloud Apps verifies that the Entry File exists at runtime AFTER wrapping output. With Output directory = `dist` and our committed `backend/dist/main.js`, Hostinger creates `backend/dist/dist/main.js` (nested) when it copies the workspace into the output dir.
**Fix:** Set `Output directory = dist` AND `Entry file = main.js` (not `dist/main.js`). Hostinger `cd`s into the Output directory before running Entry File.
**Date:** 2026-05-15

### [Hostinger Cloud Apps] — Build runs `nest build` twice → OOM kill
**Error message:** Build log cuts off at "> nest build" with no further output.
**Cause:** Hostinger's NestJS preset runs `npm run build` AFTER `npm install`. With `postinstall` also running `nest build`, the build runs twice and the second hits Hostinger's per-process memory cap and is silently killed.
**Fix:** Pre-compile `dist/` locally, commit it, and set `build` script to `echo "skipped"`. Use `build:local` script (`nest build`) for laptop rebuilds.
**Date:** 2026-05-15

### [Hostinger] — bcrypt native binary fails to compile
**Error message:** `npm install` errors building `bcrypt` from source (no prebuilt + no C compiler available).
**Cause:** Hostinger shared hosting has no C compiler for `node-gyp`. `bcrypt` requires a native compile if no prebuilt binary matches the target.
**Fix:** Use `bcryptjs` (pure JS, drop-in replacement). API identical to `bcrypt`.
**Date:** 2026-05-15

### [SuperAdminIpGuard+Hostinger] — req.ip returns proxy IP, not real client
**Error message:** `403 Forbidden — Access denied: IP not whitelisted` even after adding the caller's public IP to `SUPER_ADMIN_IP_WHITELIST`.
**Cause:** Express's `req.ip` returns the immediate connection IP — on Hostinger that's the reverse proxy's edge, not the real user. Whitelist match always fails.
**Fix:** In `main.ts`, `app.getHttpAdapter().getInstance().set('trust proxy', true)`. Express then reads `X-Forwarded-For` and resolves `req.ip` to the real client.
**Date:** 2026-05-15

### [Next.js 14] — Prerender error on /verify-email and /reset-password
**Error message:** `Error occurred prerendering page "/verify-email"` (and `/reset-password`) during `next build`
**Cause:** Both pages use `useSearchParams()` which can't be statically pre-rendered without a Suspense boundary in Next.js 14.
**Fix:** Wrap page body in `<Suspense>` AND add `export const dynamic = 'force-dynamic'`.
**Date:** 2026-05-15

### [Hostinger Cloud Apps] — `npm install --omit=dev` strips build tools
**Error message:** `sh: nest: command not found` or `sh: prisma: command not found` during postinstall.
**Cause:** Cloud Apps installs with `--omit=dev`, so devDependencies are missing at build time. `@nestjs/cli`, `prisma`, `typescript`, etc. were all unavailable.
**Fix:** Move all build-chain packages into `dependencies`. devDependencies kept only true dev-only tools (jest, eslint, prettier, ts-jest, ts-node, @nestjs/testing).
**Date:** 2026-05-15

### [Hostinger Cloud Apps] — Stale processes block new deploys → app appears down after redeploy
**Error message:** `curl https://apps.codentra.pk/health` hangs forever (no response) or returns `307 → /health` self-redirect from `Server: hcdn`. Runtime log shows only `[env-check]` and nothing else (no `CodesApp backend running on port 3001`).
**Cause:** After a successful build, Hostinger Cloud Apps does NOT automatically kill old Node processes from the previous deploy. The old crashed/stuck process keeps holding port 3001, so the new build's `app.listen(3001)` either silently fails or hangs before NestJS finishes booting. There is no "Restart" button in Hostinger Cloud Apps — only **Stop all running processes**.
**Fix:** After every deploy that changes module wiring or workers:
1. Hostinger hPanel → Websites → Advanced → Node.js → click **"Stop all running processes"**
2. Wait ~10 seconds
3. Send any request to the domain (`curl https://apps.codentra.pk/health`) — Hostinger lazy-starts the app on first request
4. Expect a 30–60s cold start, then `200 OK`
The trick: there is no separate "Start" button. Hostinger auto-starts on first inbound request, but only after the old process is fully dead.
**Date:** 2026-05-15

### [Hostinger] — Build/runtime stdout is separate from access log
**Error message:** N/A — diagnostic note. When debugging a crash, "Access log" only shows HTTP requests reaching the edge (`GET /health HTTP/1.1`) and tells you nothing about why the Node process is failing.
**Cause:** Hostinger Cloud Apps splits logs into three places: (a) Build log — `npm install` / `prisma generate` output, (b) Runtime log / Application output — `console.log` from the Node process (where `[env-check]` and `CodesApp backend running on port 3001` appear), (c) Access log — every HTTP request hitting the edge proxy.
**Fix:** When the app appears dead, read in this order: Runtime log first (look for the line right after `[env-check]`), then Build log (look for `prisma generate` errors), then Access log only to confirm requests are reaching Hostinger at all. Stderr from the Node process is NOT visible in any of these logs — to see stderr you need SSH access (Business plan only) and `node dist/main.js 2>&1 | head -100`.
**Date:** 2026-05-15

### [Hostinger Node.js] — Entry file must be `main.js`, not `dist/main.js` when Output directory = `dist`
**Error message:** Build "succeeds" but the app never starts; runtime log is empty; requests time out.
**Cause:** Hostinger's Cloud Apps `cd`s into the Output directory before running the Entry file. With `Output directory = dist` and `Entry file = dist/main.js`, it tries to load `backend/dist/dist/main.js` (nested) which doesn't exist → silent failure. (This is the same root cause as the Phase 1 entry as well — re-documented because the panel UI does NOT auto-correct the value and the deploy "succeeded" misleadingly.)
**Fix:** Build configuration → Output directory: `dist`, Entry file: `main.js` (NOT `dist/main.js`).
**Date:** 2026-05-15

### [Phase 2 Migration] — `ALTER TABLE ADD COLUMN IF NOT EXISTS` unsupported on MySQL 8
**Error message:** N/A (preventive note)
**Cause:** MySQL 8 does not support `IF NOT EXISTS` on `ALTER TABLE ADD COLUMN` (MariaDB does, but the Prisma migration file targets MySQL syntax). The Phase 2 migration `20260516000000_phase2_inbox/migration.sql` uses straight `ADD COLUMN` for `messages.read_at`, `messages.read_by_user_id`, `messages.broadcast_id`, and `conversations.unread_count`. The file is **one-time-import only** — re-running on a DB that already has these columns will fail with "Duplicate column name".
**Fix:** Run the migration exactly once via phpMyAdmin → Import. If a column already exists, comment that line out before re-running. Future schema changes go in a new migration directory dated later than `20260516000000`.
**Date:** 2026-05-15

### [Prisma+TypeScript] — Record<string, unknown> not assignable to InputJsonValue
**Error message:** `TS2322: Type 'Record<string, unknown>' is not assignable to type 'JsonNull | InputJsonValue | undefined'`
**Cause:** Prisma's generated `InputJsonValue` is a recursive union and TypeScript refuses to widen `Record<string, unknown>` (or DTOs typed that way) into it. Hits any place where a free-form `custom_fields`/`variables`/`filter` JSON DTO is passed to `prisma.X.create({ data })`.
**Fix:** Cast at the assignment site: `custom_fields: (dto.customFields ?? {}) as Prisma.InputJsonValue`. Don't cast the entire `data` object — TypeScript will then miss real field-type errors.
**Date:** 2026-05-15

### [Prisma] — Migration command fails: schema engine "OS can't start..."
**Error message:** `Could not parse schema engine response: SyntaxError: Unexpected token 'O', "OS can't s"... is not valid JSON`
**Cause:** Hostinger LVE kills the Prisma schema-engine subprocess as soon as it spawns. Same root cause as the Rust panic — process limits.
**Fix:** Bypass `prisma migrate` entirely on Hostinger. Generate migration SQL locally (`prisma migrate diff --from-empty --to-schema-datamodel ... --script`), commit it, then run via phpMyAdmin → Import. `@prisma/client` still works at runtime (with the `connection_limit=1` fix) — only the schema engine is broken.
**Date:** 2026-05-15

### [Phase 3 Webhooks] — Phase 2 webhook job backlog drained as `failed (reason='stale')`
**Error message:** N/A (preventive note). On first boot after the Phase 3 deploy you will see many `webhook_logs` rows with `delivery_status='failed'` and `reason='stale'`.
**Cause:** Phase 2's `BotEngineService` enqueued `'webhook'` jobs for the `fire_webhook` bot action, but no `'webhook'` worker existed yet, so they accumulated as `pending`. Those legacy payloads have no `enqueuedAt` field. The Phase 3 `WebhookWorker` treats a missing or >7-day-old `enqueuedAt` as **stale**: it writes a `failed`/`stale` log row and **consumes** the job (returns without throwing) instead of attempting delivery or burning retry attempts. This is intentional — it drains the backlog cleanly on first boot.
**Fix:** Nothing to do. The `stale` rows are expected one-time noise from the Phase 2 → 3 transition. New dispatches always carry `enqueuedAt` and deliver normally.
**Date:** 2026-05-16

### [Phase 3 CronGuard] — cron endpoints now return 403 (was 401) on bad/missing secret
**Error message:** N/A (behavioral note). `/cron/*` without a valid secret returns **403 Forbidden** (Phase 2 returned 401).
**Cause:** `CronGuard` was rewritten to accept `X-Cron-Secret` header OR `?secret=` query fallback (UptimeRobot free tier custom headers are flaky) and now throws `ForbiddenException` with a constant-time compare. UptimeRobot only needs HTTP 200 for "up", so the status code change is safe; smoke checks expect 403.
**Fix:** None — expected. Use `?secret=$CRON_SECRET` for UptimeRobot monitors.
**Date:** 2026-05-16

### [Phase 3 Migration] — invoices ALTER is one-time-import; verify idx_messages_media_expires first
**Error message:** N/A (preventive note).
**Cause:** `20260517000000_phase3/migration.sql` uses straight `ADD COLUMN` (MySQL 8 has no `IF NOT EXISTS`). The `idx_messages_media_expires` line is **commented out** because the Phase 1 init migration already created `messages_media_expires_at_media_expired_idx` from the schema `@@index`. Re-running, or uncommenting that line on the prod DB, will fail with "Duplicate column"/"Duplicate key name".
**Fix:** Run once via phpMyAdmin → Import. `SHOW INDEX FROM messages;` before uncommenting the media index line — leave it commented on the production DB.
**Date:** 2026-05-16

### [Phase 3 Onboarding] — step-3 returns 503 until ENCRYPTION_KEY is set
**Error message:** `503 Server encryption key is not configured — refusing to store secrets.`
**Cause:** `EncryptionService.isUsingPlaceholderKey()` is true when `ENCRYPTION_KEY` is missing or equals the insecure placeholder. `POST /onboarding/step-3-access-token` refuses to encrypt/store a Meta token under the placeholder key (it would be unrecoverable + insecure). A single `Logger.warn` is emitted at startup when the placeholder is active.
**Fix:** Set a real 32-char `ENCRYPTION_KEY` in Hostinger env vars and redeploy before completing onboarding.
**Date:** 2026-05-16

### [FE-1 Hostinger] — frontend/.next must be committed (build OOM) — .gitignore negation
**Error message:** N/A (preventive note). Same root cause as the backend `nest build` OOM.
**Cause:** Hostinger shared hosting OOM-kills a clean `next build`. The frontend `.next/` output must be pre-built locally and committed (same pattern as `backend/dist/`). The repo `.gitignore` had a blanket `**/.next/` rule.
**Fix:** `.gitignore` now negates it: `!frontend/.next/` + `!frontend/.next/**`, while still excluding `frontend/.next/cache/` (machine-specific, large). Run `npx next build` locally and commit `frontend/.next/` before deploy. Do NOT commit `.next/cache`.
**Date:** 2026-05-16

### [FE-1 Onboarding] — wizard endpoint/verify-token expectations vs actual backend
**Error message:** N/A (preventive note for future frontend work).
**Cause:** The FE-1 prompt referenced `/onboarding/step-2-webhook-verify-complete` and `/onboarding/step-4-waba`, and expected `/onboarding/status` to return the webhook verify token. The actual controller exposes only `step-2-webhook-verify` (single endpoint, stamps `webhookVerifiedAt` + advances) and `step-4-waba-phone`; `getStatus()` sanitizes and never returns the token (it redacts the access token to `(set)` and returns no verify token at all — `META_VERIFY_TOKEN` is a server env var).
**Fix:** UI calls the real endpoints and explains the verify token is admin-configured server-side. Step 5 sends `{toPhone,templateName,languageCode}` (DTO requires all three) with `hello_world`/`en_US` defaults. Future sessions: read the controller, not the prompt, for exact endpoint names.
**Date:** 2026-05-16

### [Single-process] — `apps.codentra.pk/` returned backend JSON 404 (frontend not served)
**Error message:** Browser at `https://apps.codentra.pk/` shows `{"success":false,"data":null,"message":"Cannot GET /"}`
**Cause:** Only the NestJS backend was deployed (Hostinger Root dir `backend`, entry `main.js`). The Next.js frontend was never hosted. The JSON is the backend's global `HttpExceptionFilter` formatting a NotFound for `/`.
**Fix:** Mount the prebuilt Next.js app inside the NestJS process and add an `/api` global prefix (see ARCHITECTURE.md "Single-process"). After deploy: `npm install` (pulls new `next/react/react-dom` backend deps), then Hostinger "Stop all running processes" + first request lazy-start. Backend routes are now `/api/*`; `/health`, `/webhooks/meta`, `/integrations/shopify/*`, `/cron*` stay at root (excluded from prefix) so Meta/Shopify/UptimeRobot need no changes.
**Date:** 2026-05-16

### [Single-process] — adding next/react to backend; frontend/node_modules absent in prod
**Error message:** N/A (preventive). Risk: `Cannot find module 'next'` at runtime on Hostinger.
**Cause:** Hostinger installs deps only in the `backend` root dir. `frontend/node_modules` does not exist in production. Next is invoked with `dir: ../../frontend` but must resolve `next/react/react-dom` from `backend/node_modules`.
**Fix:** `next@14.2.5`, `react@^18.3.1`, `react-dom@^18.3.1`, `express` added to backend **dependencies** (not devDeps — Hostinger strips devDeps). App code is prebuilt in committed `frontend/.next`, so `frontend/node_modules` is not needed at runtime. Memory note: two frameworks in one process raises RAM — watch Hostinger runtime memory; the no-host-build rule (committed dist + .next) is what keeps it within limits.
**Date:** 2026-05-16

### [Single-process] — Next "Could not find a production build in '.next'" — Hostinger deploys only backend/
**Error message:** `[next] FAILED ... Could not find a production build in the '.next' directory` ; browser diag showed `frontendExists:false`, `dirname:/home/.../apps.codentra.pk/nodejs/dist`.
**Cause:** Hostinger Cloud Apps deploys ONLY the Root directory (`backend`) into `…/apps.codentra.pk/nodejs/`. The sibling `frontend/` is never on the server, so `path.join(__dirname,'..','..','frontend')` did not exist. (`next` itself WAS resolvable from `nodejs/node_modules` — backend deps were fine.)
**Fix (attempt 1, INSUFFICIENT):** Shipped at `backend/web/` — still `frontendExists:false`. Hostinger deploys ONLY the **Output directory (`dist`)** + node_modules + package.json into `…/nodejs/`, NOT sibling `backend/` folders. `backend/web` was never on the server.
**Fix (attempt 2, WORKS):** Ship the prebuilt frontend INSIDE `dist`: **`backend/dist/web/`** (`.next`+`next.config.js`+`package.json`) via `npm run sync:web`. Next mounts with `dir = <deploy>/dist/web`. Because `nest build` has `deleteOutDir:true`, the order is build backend → build frontend → `sync:web` → commit `backend/dist`. `backend/dist/web/.next` committed via gitignore negation. react/react-dom/next resolve from `backend/node_modules`.
**Date:** 2026-05-16

### [SuperAdmin] — super-admin login 401 "Invalid credentials" after changing SUPER_ADMIN_PASSWORD
**Error message:** `POST /api/super-admin/auth/login` → 401 `Invalid credentials` (after the IP whitelist was fixed; not a 403).
**Cause:** `SuperAdminBootstrap.onModuleInit()` was create-only: `if (existing) return;`. The super-admin row was seeded once (Phase 1, `admin@codentra.pk`); later changes to `SUPER_ADMIN_PASSWORD` in Hostinger env were never written to the DB, so `bcrypt.compare(currentEnvPassword, oldHash)` always failed.
**Fix:** Bootstrap now treats env as the source of truth: if the row exists but the env password doesn't match (or role/status drifted), it re-hashes and `update`s `password_hash`/`role`/`status` on every boot. Changing `SUPER_ADMIN_PASSWORD` + redeploy now actually takes effect. (Diagnosed by probing prod: `/api/super-admin/auth/login` went 403→401 once `SUPER_ADMIN_IP_WHITELIST` was set, isolating it to credentials.)
**Date:** 2026-05-16

### [Frontend] — prod calling http://localhost:3001/api (ERR_CONNECTION_REFUSED)
**Error message:** Browser console: `POST http://localhost:3001/api/super-admin/auth/login net::ERR_CONNECTION_REFUSED`
**Cause:** `NEXT_PUBLIC_*` env vars are inlined into the bundle at **build time**. The frontend build is produced off-host (Hostinger never builds — committed `dist/web`). The local build read `.env.local` (`NEXT_PUBLIC_API_URL=http://localhost:3001`), so `localhost:3001` was hard-baked into production JS. Login requests never reached the server.
**Fix:** Resolve the API/socket base at **runtime** from `window.location.origin` (single-origin deployment), not from a build-time env var. `lib/api.ts` → ``typeof window !== 'undefined' ? `${window.location.origin}/api` : <ssr fallback>``; `socket-context.tsx` → `window.location.origin`. The committed build is now host-agnostic. (A `localhost` literal still appears in the bundle as the unreachable SSR-fallback branch — harmless; the browser always takes the origin branch.)
**Date:** 2026-05-16
> Pre-filled based on known Hostinger Node.js shared hosting quirks

### App crashes silently after deploy
**Cause:** Usually a missing env var or wrong entry point  
**Fix:** Check Hostinger error logs in panel. Ensure `package.json` start script is `"node server.js"` and all env vars are set in Hostinger panel

### Socket.io connection refused
**Cause:** Hostinger proxies WebSocket connections — needs sticky sessions  
**Fix:** Add `transports: ['websocket', 'polling']` on client. If still failing, check if Hostinger plan supports WebSocket upgrades on the Node.js app hosting (it does on Business plan)

### Prisma migration fails on deploy
**Cause:** DATABASE_URL not set or wrong format  
**Fix:** Verify `DATABASE_URL=mysql://user:pass@localhost:3306/dbname` — use `localhost` not `127.0.0.1` on Hostinger MySQL

---

### [SuperAdmin] — dynamic client IP makes exact-match whitelist unusable
**Error message:** Recurring `403 Access denied: IP not whitelisted` with a different `Detected IP` each time (observed 223.123.107.103 → 39.38.120.112).
**Cause:** `SuperAdminIpGuard` did exact-string match only; the owner's ISP hands out dynamic IPs, so any whitelisted value goes stale fast.
**Fix:** Guard now supports in `SUPER_ADMIN_IP_WHITELIST` (comma-separated): exact IPs, IPv4 CIDR (e.g. `39.38.0.0/16`), and `*` (explicit owner opt-out that disables the check + logs a warning). IPv4-mapped IPv6 normalized. Prefer a CIDR over `*`; tighten once IP is stable.
**Date:** 2026-05-16

### [Frontend] — infinite reload loop on /login & /super-admin/login; super-admin bounced to /login
**Error message:** Page auto-refreshes continuously; `/super-admin/login` immediately redirects to `/login`.
**Cause:** Root-layout `AuthProvider` calls `/auth/refresh` on mount on EVERY page (incl. public ones). For an unauthenticated visitor it 401s; the axios response interceptor caught that 401, attempted a second refresh, failed, and ran `window.location.href='/login'`. On `/login`/`/super-admin/login` that hard reload remounts `AuthProvider` → refresh → 401 → redirect → infinite loop. Pre-existing since FE-1, only exposed once the pages actually loaded (after the localhost-API-base fix).
**Fix:** `lib/api.ts` interceptor now (a) skips the refresh/redirect path entirely when the failing request is itself an auth endpoint (`/auth/refresh`, `/auth/login`), and (b) no longer does a hard `window.location` redirect — it just clears the token and rejects; the `(app)` layout already does a client-side `router.replace('/login')` when there's no user, and public pages need no redirect.
**Date:** 2026-05-17

### [Frontend] — dashboard infinite fetch/refresh loop + repeating error toasts
**Error message:** `/dashboard` continuously reloads/refetches; error toast keeps reappearing.
**Cause:** `ToastProvider` exposed a NON-memoized context value (`const api = {success,error,info}` rebuilt every render). A toast → `items` state change → provider re-render → new `api` identity → every `useToast()` consumer's deps change → dashboard `load` (`useCallback([params, toast])`) recreated → its `useEffect([load])` re-fires → fetch → error → toast → loop.
**Fix:** Wrap the toast api in `useMemo([push])` (`push` already `useCallback`-stable) so the context value is stable. Any context Provider value consumed in effect deps MUST be referentially stable.
**Date:** 2026-05-17

### [Auth] — browser refresh on an (app) page bounces to /login
**Error message:** N/A — refreshing the page while logged in redirects to `/login`.
**Cause:** `AuthService.refresh()` returned only `{ accessToken }`. `auth-context` sets `user = res.data.data.user ?? null`; with no `user` in the response, `user` became `null` on every silent refresh → `(app)` layout auth gate `router.replace('/login')`.
**Fix:** `refresh()` now returns `{ accessToken, user: { id, name, email, role } }` (same shape as `login()`), so the session/user survives a page reload.
**Date:** 2026-05-17

### [Auth/Email] — Hostinger SMTP 535 auth failed despite correct webmail creds
**Error message:** `/api/_debug/mail` → `EAUTH Invalid login: 535 5.7.8 Error: authentication failed`, while the SAME `noreply@codentra.pk` password logs into Hostinger webmail fine. Diagnostic showed env value clean (`passLength:22`, no whitespace/quotes).
**Cause:** Hostinger shared-hosting SMTP submission (smtp.hostinger.com:465) rejects AUTH for this mailbox even with the correct credential — a Hostinger SMTP-policy/credential-edge, not a code or env-formatting bug (verified: code passes the exact 22-char string to nodemailer; connection reaches AUTH so SMTP is not network-blocked).
**Fix:** Added a provider-pluggable mailer in `AuthService.send()`: if `RESEND_API_KEY` is set it sends via the Resend HTTPS API (native `https`, no SMTP, no escaping/port issues — works on shared hosting); otherwise it falls back to nodemailer SMTP. `/api/_debug/mail` reports `provider` and tests the active one. Requires a Resend account + verified `codentra.pk` domain (or `onboarding@resend.dev` for testing) and `SMTP_FROM` set to a verified sender. Quick non-Resend test: reset the mailbox password to alphanumeric-only and retry SMTP.
**Date:** 2026-05-17
**Error message:** Every endpoint (incl. `/health`) times out (curl `000`) right after deploy; browser spins.
**Cause:** No auto-restart; Hostinger lazy-starts on first request. Next+Nest in one process → cold start 60–90s+, everything times out meanwhile.
**Fix:** Not a bug. After deploy: "Stop all running processes" → hit `/health`, poll up to ~90s (don't conclude it's dead at 25s). Confirmed: successive polls returned `000,000,200` then served normally.
**Date:** 2026-05-16

---

### [FE-2a] — prompt endpoint/contract assumptions vs actual backend
**Error message:** N/A (preventive note — same lesson as the FE-1 onboarding entry).
**Cause:** The FE-2a prompt made several assumptions the controllers contradict. Building to the prompt would have shipped broken calls.
**Fix (controller wins, applied):**
- Super-admin activate/suspend are **PATCH** `/super-admin/clients/:id/{activate,suspend}` (prompt said POST). Clients list `GET /super-admin/clients?page&limit` returns `{items,meta}` (no server search/status filter; no owner email — only `subscription` is included). FE filters/searches client-side over the paged rows; column shows plan, not owner email.
- `POST /contacts/import` accepts **only** a multipart `file` — there is NO mapping DTO and the importer ignores custom_fields and keys on literal `phone,name,email,tags`. FE does the column mapping client-side and re-uploads a normalized CSV. Import summary is `{created,skipped,invalid,capped}` (no X-of-Y / row N).
- `GET /contacts/:id` returns the contact **only** — there is no per-contact message-timeline endpoint. The profile page omits the timeline and links to the Inbox instead. Block/Unblock/Archive are done via `PATCH /contacts/:id { status }` (enum active|blocked|archived).
- Tenant `/login` returns **401 "Account not active. Contact support."** for VALID-but-inactive credentials (not a 403 "pending approval" as the prompt assumed); wrong password returns 401 "Invalid credentials". Login page surfaces a pending-approval message only when the message matches `/not active/i` (does not leak account existence).
- `POST /templates` body is `{name, category, language, components[]}` (Meta `components` array), not discrete header/body/footer fields. FE builds the components array; preview renders it.
**Date:** 2026-05-17

### [FE-2b] — broadcasts/bots prompt assumptions vs actual backend
**Error message:** N/A (preventive note, same lesson as FE-1/FE-2a).
**Cause/Fix (controller wins, applied):**
- `GET /broadcasts` returns a **plain array, no `meta.total`** → list pagination is prev/next by "full page" heuristic, not total-based.
- Broadcast lifecycle: `POST :id/send|cancel`, `POST :id/schedule {runAt}` (all 200), `PATCH :id` edits only while `draft`. Create/update body is `{name, templateId, segmentId?|filter?|contactIds?, variables?}` — `filter` is the FE-2a `SegmentFilterDto`. `variables` is `Record<string,string>` keyed by placeholder number ("1","2"…).
- `broadcast.progress` socket payload is `{broadcastId,sent,failed,total,status?}` on the company room (every 25 jobs + completion) — FE-1 received but ignored it; FE-2b consumes it.
- Bots: `DELETE /bots/:id` is a **hard delete** (no `deleted_at`); toggle is **`PATCH /bots/:id/toggle`** (not POST). `actions` array is 1–10 of the `BotActionDto` union. `assign_agent` needs a raw `userId` and `fire_webhook` a raw `webhookEndpointId` — there is still **no users-list endpoint** and the webhook UI is FE-3, so both are numeric inputs with notes (the inbox assignee dropdown remains "Assign to me", unchanged).
**Date:** 2026-05-17

### [FE-1 Onboarding] — webhook callback URL showed http://localhost:3001
**Error message:** Onboarding step 2 displayed Callback URL `http://localhost:3001/webhooks/meta` in production instead of `https://apps.codentra.pk/webhooks/meta`.
**Cause:** `onboarding/page.tsx` had a module-level `const APP_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'`. `NEXT_PUBLIC_*` is inlined at build time and the build is produced off-host, so `localhost` was baked into the bundle — exact same bug class as the earlier `lib/api.ts` localhost issue. A tenant would have pasted the localhost URL into Meta.
**Fix:** Replaced with a runtime `publicOrigin()` that returns `window.location.origin` in the browser (SSR fallback only for the unreachable branch). Callback = `${publicOrigin()}/webhooks/meta` (webhook is excluded from the `/api` prefix, so it stays at root origin). Rebuilt + synced `dist/web`. Future: never derive a user-facing URL from `NEXT_PUBLIC_*` — always `window.location.origin` at runtime.
**Date:** 2026-05-17

### [Multi-tenant] — single META_APP_SECRET can't validate clients' own Meta apps
**Error message:** N/A (architecture). Symptom would be: webhook verify handshake passes but every inbound POST is dropped with 401 "HMAC verification failed", inbox stays empty.
**Cause:** Meta signs inbound webhooks with the **app secret of the subscribing Meta app** and the GET handshake uses **that app's** verify token. When each client uses their own Meta app, a single platform `META_APP_SECRET`/`META_VERIFY_TOKEN` env can only ever validate one of them.
**Fix:** Option B — per-tenant `companies.webhook_key` (unique callback URL `/webhooks/meta/{key}`), `webhook_verify_token`, encrypted `webhook_app_secret_encrypted`, captured in onboarding step 2. `MetaWebhookController.resolveSecrets(key)` uses the company's secrets, falling back to platform env when null (keeps the future Tech-Provider/Embedded-Signup path working). Migration `20260518000000_option_b_webhooks` is **one-time phpMyAdmin import** (MySQL 8, no `IF NOT EXISTS`); re-running fails on duplicate column/index. Immediate single-tenant unblock without the migration: set `META_APP_SECRET` to the one client's app secret in env.
**Date:** 2026-05-18

### [Onboarding UX] — re-editing an earlier step forced re-pasting the access token
**Error message:** N/A (UX). Symptom: every Reset or re-edit of step 1/2 regressed `status.step`, and step 3 required the token again even though it was already stored encrypted (never returned), so clients entered the access token twice.
**Cause:** `Step3AccessTokenDto.accessToken` was required and `step3()` always overwrote the encrypted token. Step 4 form had no prefill.
**Fix:** Same pattern as step 2's app secret — `accessToken` now optional; `step3()` keeps the existing encrypted token when blank (errors only if none stored and none provided). `getStatus` now also returns `wabaId`/`phoneNumberId` so step 4 pre-fills. Step 3 UI shows "(already saved — leave blank to keep)". Re-editing earlier steps no longer forces re-entering token/WABA/phone.
**Date:** 2026-05-18

### [Inbox media] — images/audio/video not displaying (3 bugs)
**Error message:** N/A. Media rows exist in `messages` but don't render in the inbox.
**Cause:** (a) `meta-webhook.service` stored `downloaded.path` — the **absolute filesystem path** (`/home/u633194943/.../storage/media/...`) — in `messages.media_url`; a browser can't load that. (b) **No static server** was mounted for `/storage` (it was only in `BACKEND_ROOTS`, routed to Nest, but nothing served the files → 404). (c) Frontend `mediaUrl()` used build-time `NEXT_PUBLIC_API_URL` (bakes `localhost` in prod — same class as the lib/api.ts bug).
**Fix:** (a) store the **web path** `/storage/media/<rel>` (relative to `STORAGE_ROOT`, forward slashes). (b) `main.ts` mounts `express.static(<cwd>/../storage)` at `/storage` before the Next/backend router (random-UUID filenames = capability URLs; tenant-scoped media auth is a known future hardening). (c) `mediaUrl()` resolves `window.location.origin` at runtime (root origin, not `/api`). **Existing rows** written before the fix keep absolute paths and won't render — one-time backfill:
```sql
UPDATE messages SET media_url = CONCAT('/storage/media/', SUBSTRING_INDEX(media_url, '/storage/media/', -1))
  WHERE media_url LIKE '%/storage/media/%' AND media_url NOT LIKE '/storage/media/%';
```
**Date:** 2026-05-18

### [Frontend] — "logged out on every visit" was root `/` → `/login`
**Error message:** N/A. Visiting `apps.codentra.pk` always showed the login page even with a valid session; same feeling for super-admin.
**Cause:** `app/page.tsx` did `redirect('/login')` unconditionally — it never attempted session restore. Super-admin had a real gap: access token is memory-only and there was **no** SA refresh endpoint, so every reload forced re-login.
**Fix:** root `/` → `/dashboard` (the `(app)` layout silent-refreshes from the `refresh_token` cookie; middleware bounces only cookieless visitors). `/login` auto-forwards authed users. Added `POST /super-admin/auth/refresh` (IP-guarded, `sa_refresh_token`) + super-admin layout rehydrate.
**Date:** 2026-05-18

### [Inbox] — conversations re-sorted by last *click*, not last message
**Error message:** N/A. Opening any conversation moved it to the top of the list and it stayed there; order reflected click recency, not message recency.
**Cause:** list `orderBy: { updated_at: 'desc' }`, but `markRead` (and label/assign/resolve) do `conversation.update(...)` and Prisma `@updatedAt` auto-bumps `updated_at` on every write — so opening a chat (→ markRead) made it the "newest".
**Fix:** added `conversations.last_message_at` (migration `20260518100000_conversation_last_message_at`, backfilled from `updated_at`), set it ONLY on inbound (`meta-webhook.service`) and outbound (`inbox.service.sendMessage`) message writes; list now `orderBy: [{ last_message_at: 'desc' }, { updated_at: 'desc' }]`. Frontend displays/sorts on `last_message_at`. Read/label/assign no longer reorder.
**Date:** 2026-05-18

### [Inbox] — new message didn't float the conversation to the top
**Error message:** N/A. A new inbound message only bumped the unread badge; the row didn't move to the top until a refetch (click/navigation).
**Cause:** the `message.received` handler updated the row in place but never re-sorted the array, and the list renders in array order. Server sort (updated_at desc) only re-applied on `load()`.
**Fix:** handler now moves the conversation to index 0, refreshes `last_message` from the payload, and `load()`s if the conversation isn't on the current page. (Also: list is now infinite-scroll, not prev/next.)
**Date:** 2026-05-18

### [Shopify per-tenant — Phase 4b] — `20260523000000_shopify_config_domain_apiversion` one-time import
**Error message:** N/A (preventive note).
**Cause:** Adds `shopify_order_configs.shop_domain` + `api_version` (no IF NOT EXISTS — re-run fails on dup column). The Admin API tag call now resolves the store domain as `webhook X-Shopify-Shop-Domain header → else configured shop_domain` and uses the configured `api_version` (default = newest in `SHOPIFY_API_VERSIONS`, currently `2025-04`). If neither domain source is present the tag is skipped with a warn.
**Fix:** Apply once via phpMyAdmin, redeploy WITH `npm install` (regenerates Prisma client — see the stale-client entry below), restart. Add new Shopify API versions to `SHOPIFY_API_VERSIONS` in `shopify.service.ts` as Shopify ships them (newest first = default).
**Date:** 2026-05-19

### [Deploy] — schema change without re-running `prisma generate` → authed 5xx "Something went wrong"
**Error message:** Authenticated pages (e.g. Settings→Shopify, Dashboard) show the toast "Something went wrong" (our mapping for HTTP 5xx). `/health` is 200 and routes return 401 unauthenticated, so the app looks "up".
**Cause:** SQL migrations were applied to the DB, but the **deployed Prisma client wasn't regenerated** for the new models/columns (e.g. `shopifyOrderConfig`, `shopifyOrderMessage`, `companies.shopify_admin_token_encrypted`). On Hostinger `prisma generate` only runs via `postinstall` during `npm install`; a code-only redeploy leaves a stale client, so any query selecting a new field/model throws → 5xx. `prisma generate` can't be added to the `start` script as a safeguard because `prisma/schema.prisma` is NOT in the deployed Output dir (`dist` only) — it would fail every boot.
**Fix:** On a schema change the deploy MUST run `npm install` (triggers `postinstall: prisma generate`) — or SSH in and run `npx prisma generate` in the backend dir — then Stop all processes → first request lazy-restarts. Verify a Phase route returns 401 (not 500) for an authed user. Always pair "apply migration" with "redeploy WITH install".
**Date:** 2026-05-19

### [Shopify — UI] — removed OAuth "Connect store" from the Shopify settings tab
**Error message:** Shopify connect redirected to `…/oauth/authorize?client_id=undefined…`.
**Cause:** The legacy OAuth "Connect store" used a single *platform* Shopify app via `SHOPIFY_CLIENT_ID`/`SHOPIFY_CLIENT_SECRET` env (unset → `undefined`). The product model is **per-client custom Shopify apps + webhook**, which never uses OAuth — the box was leftover/misleading.
**Fix:** Removed the OAuth "Connect store" box + the OAuth-driven "Order events" checkboxes + disconnect from the Shopify settings tab. The tab now only shows the per-tenant flow: webhook URL + signing secret + Admin API token + order-confirmation config. Backend OAuth endpoints (`/settings/shopify/connect`, `/events`, DELETE) are left in place but unused by the UI. No shared env var is required for the Shopify order-confirmation feature.
**Date:** 2026-05-19

### [Shopify per-tenant — Phase 4] — `20260522000000_shopify_phase4` one-time import; new `shopify` job queue
**Error message:** N/A (preventive/behavioral note).
**Cause:** Migration adds `companies.shopify_admin_token_encrypted` + table `shopify_order_messages` (no IF NOT EXISTS — re-run fails). Phase 4 also registers a NEW job queue worker `'shopify'` (concurrency 3) in `ShopifyService.onModuleInit` — on first boot after deploy you'll see `Registered shopify worker`. The Shopify webhook now ENQUEUES a `'shopify'` send job and returns 200 immediately (Shopify's 5s ack budget); the template send + the Confirm/Cancel→`tagsAdd` both run on that worker. Order-tagging needs the client's Admin API token (Settings→Shopify) AND the custom app's `write_orders` scope — without the token, sends still work but tagging logs a warn and no-ops.
**Fix:** Import the migration once via phpMyAdmin, redeploy (Stop all processes → first request lazy-starts; worker registers on boot). Decision (confirm vs cancel) is derived from the tapped button's label containing "confirm"/"cancel" (case-insensitive) — name the template's quick-reply buttons accordingly.
**Date:** 2026-05-22

### [Shopify per-tenant — Phase 3] — `20260521000000_shopify_order_config` is one-time phpMyAdmin Import
**Error message:** N/A (preventive note).
**Cause:** `CREATE TABLE shopify_order_configs` has no IF NOT EXISTS guard. Re-running fails with "Table 'shopify_order_configs' already exists".
**Fix:** Import exactly once via phpMyAdmin (NOT `prisma migrate` on Hostinger). Phase 3 (config persistence + Settings UI) is shipped; the actual send + Shopify order tag-back is Phase 4 — until then the UI saves config but no message is sent (copy says so).
**Date:** 2026-05-21

### [Shopify per-tenant — Phase 1] — `20260520000000_shopify_per_tenant_webhook` is one-time phpMyAdmin Import
**Error message:** N/A (preventive note).
**Cause:** MySQL 8 has no `ADD COLUMN IF NOT EXISTS`. Migration adds `companies.shopify_webhook_key` + `shopify_webhook_secret_encrypted` and a UNIQUE index `companies_shopify_webhook_key_key`. Re-running fails on duplicate column / duplicate key.
**Fix:** Import exactly once via phpMyAdmin (NOT `prisma migrate` — Hostinger LVE kills the schema engine). `/webhooks/shopify` was added to `BACKEND_ROOTS` in `main.ts` now (Phase 1) so the Phase-2 receiver routes to NestJS; there is no Next page at `/webhooks/shopify` so this does not shadow any frontend route (unlike the earlier `/webhooks` collision).
**Date:** 2026-05-20

### [FE-3 / Single-process] — `/webhooks` page returned backend JSON 404 ("Cannot GET /webhooks")
**Error message:** Browser at `/webhooks` shows `{"success":false,"data":null,"message":"Cannot GET /webhooks"}`.
**Cause:** `main.ts` `BACKEND_ROOTS` listed `'/webhooks'`, so the single-process prelim middleware routed the ENTIRE `/webhooks` prefix to NestJS. The FE-3 Next.js page is `/webhooks`, so it never reached Next — Nest's HttpExceptionFilter formatted a 404 for the unmatched GET. Only the Meta webhook actually lives at the root (`/webhooks/meta` + `/webhooks/meta/:key`, excluded from the `/api` prefix); the endpoint-CRUD API is under `/api/webhooks/*` (covered by the `/api` root).
**Fix:** Narrow the root from `'/webhooks'` → `'/webhooks/meta'` in `BACKEND_ROOTS`. Now `/webhooks` (and any non-meta subpath) falls through to Next, while `/webhooks/meta` + `/webhooks/meta/<key>` stay backend. Verified locally: `/webhooks` → 307 (Next auth redirect, like `/analytics`); `/webhooks/meta?...wrong` → 403 (Meta handler intact); `/api/webhooks/endpoints` → 401 (API intact). **Lesson:** any future Next page route must not collide with a `BACKEND_ROOTS` prefix — keep backend roots as specific as possible.
**Date:** 2026-05-19

### [FE-2d follow-up] — voice notes must be ogg/opus; MediaRecorder webm is rejected by Meta
**Error message:** Would surface as `(131053) Media upload error — Unsupported ... mime type audio/webm` if webm were sent.
**Cause:** WhatsApp Cloud API only renders a PTT voice note for `audio/ogg;codecs=opus`. Browser `MediaRecorder` yields `audio/webm;codecs=opus` (Chrome/Edge, Meta rejects) or `audio/mp4` (Safari). Hostinger can't transcode (no ffmpeg).
**Fix:** `opus-recorder` (WASM) encodes mic input directly to ogg/opus in-browser. Worker vendored at `frontend/public/opus/encoderWorker.min.js` (8.x inlines the wasm — single file), shipped via `sync-web` copying `public/`, served by Next at `/opus/...`. Sent through the existing `send-media` path. If you upgrade `opus-recorder`, re-copy `dist/encoderWorker.min.js` to `frontend/public/opus/` (it is NOT auto-synced from node_modules).
**Date:** 2026-05-19

### [FE-2d follow-up] — new conversation never showed an unread badge
**Error message:** N/A. Some chats showed no unread count even with unread inbound messages.
**Cause:** `MetaWebhookService.handleInbound` incremented `conversations.unread_count` only when the conversation already existed; a brand-new conversation was created with the default `0` and never bumped, so the first inbound message of any new conversation had no badge (frontend `message.received` with `idx===-1` refetches and trusts the DB value).
**Fix:** create new conversations with `unread_count: 1`.
**Date:** 2026-05-19

### [FE-2d follow-up] — outbound media shows "failed", reason was invisible
**Error message:** Outbound image/media flips to `failed` (Meta async status webhook) with no surfaced reason.
**Cause:** `handleStatus` never read Meta's `statuses[].errors[]`, so the real cause (e.g. `(#131053)` media format, re-engagement window, etc.) was lost. The send POST itself returns 2xx (Meta accepts, then fails delivery asynchronously) so the upload/send code path looked fine.
**Fix:** `handleStatus` now extracts `errors[]` (`(code) title — details`), `Logger.error`s it, and adds an optional `error` to the additive `message.status` socket payload; the thread shows it on the `failed` tick (title + ⓘ) and toasts it. `sendMedia` also logs `mediaId` + accepted `metaMessageId`. This is diagnostic — to root-cause a specific failure, read the surfaced Meta error/code (Hostinger runtime log line `Message N (meta=…) FAILED: …`).
**Date:** 2026-05-19

### [FE-2d Migration] — `20260519000000_message_context_and_caption` is one-time phpMyAdmin Import
**Error message:** N/A (preventive note).
**Cause:** MySQL 8 has no `ADD COLUMN IF NOT EXISTS` / `ADD CONSTRAINT IF NOT EXISTS`. The migration does `ALTER TABLE messages ADD COLUMN context_message_id INT NULL`, adds the self-FK `fk_messages_context` (`ON DELETE SET NULL`), and `CREATE INDEX idx_messages_context`. Re-running on a DB that already has them fails with "Duplicate column name 'context_message_id'" / "Duplicate key name 'fk_messages_context'" / "Duplicate key name 'idx_messages_context'".
**Fix:** Run exactly once via phpMyAdmin → Import (NOT `prisma migrate` — schema engine is killed on Hostinger LVE). If a partial run occurred, comment out the statements that already applied before re-importing. Future schema changes go in a migration dated later than `20260519000000`.
**Date:** 2026-05-19

### [FE-2d] — outbound media / reply best-effort policy (do not "fix" into a throw)
**Error message:** N/A (behavioral note).
**Cause:** `InboxService.resolveContext` and `MetaWebhookService` inbound reply detection are intentionally best-effort: a missing quoted message, a quoted message with no `meta_message_id`, or a lookup error logs a `warn` and the message is sent/stored WITHOUT context — it never throws. A reply must never block a send (wamids can be unknown to us; a quoted row can be hard-deleted).
**Fix:** None — expected. Do not convert these warns into exceptions. Socket/fetch `context_message` is hydrated ONE level deep only — never add recursive hydration (unbounded query cost).
**Date:** 2026-05-19

### [Shell-Polish-A Migration] — `20260525000000_company_logo` is one-time phpMyAdmin Import
**Error message:** N/A (preventive note).
**Cause:** MySQL 8 has no `ADD COLUMN IF NOT EXISTS`. The migration does `ALTER TABLE companies ADD COLUMN logo_url VARCHAR(500) NULL`. Re-running on a DB that already has the column fails with "Duplicate column name 'logo_url'".
**Fix:** Apply exactly once via phpMyAdmin → Import (NOT `prisma migrate` — Hostinger LVE kills the schema engine). Pair with a redeploy WITH `npm install` so `postinstall: prisma generate` regenerates the client for the new `companies.logo_url` field (see the stale-client entry — a code-only redeploy → 5xx on `/auth/me` and branding endpoints). Branding logo files live at `<cwd>/../storage/branding/{companyId}/logo.{ext}` (served by the existing `/storage` express.static mount — no main.ts change). Notification tones are pure-client (localStorage + bundled WAVs); no DB/env impact.
**Date:** 2026-05-25

### [Billing/Plans] all prices render $0 — Prisma Decimal mangled by global ClassSerializerInterceptor
**Error message:** N/A. Symptom: `monthly_price`, `setup_fee`, invoice `amount` show `$0.00` everywhere — super-admin Plans, super-admin Billing + client Detail modal, tenant `/billing` — even though the DB values are non-zero.
**Cause:** `main.ts` registers a global `ClassSerializerInterceptor`. On every response it runs class-transformer `instanceToPlain()`, which recursively decomposes a Prisma `Decimal` (decimal.js) **instance** into its internals (`{ s, e, d }`) instead of a value. The frontend price helper (`num()` in plans, `money()` in billing) does `typeof v === 'string' ? parseFloat(v) : v` then `Number.isFinite(...)`; an object is neither string nor finite → falls back to **0**. The interceptor cannot simply be removed — it is what strips `password_hash` via `@Exclude` (CLAUDE rule #4).
**Fix:** New `backend/src/common/utils/decimal.ts` → `numifyDecimals()` deep-converts `Prisma.Decimal` → `number` (Dates/other instances passed through). Applied at every service boundary that returns a Decimal **before** the interceptor sees it: `super-admin.service` (`getPlans`, `getClients`, `getClient`, `createPlan`, `updatePlan`, `getInvoices`, `getUsage`) and `billing.service` (`listInvoices`, `getInvoice`, `getSubscription`). `invoice-generator` already `.toString()`s its snapshot. Spec: `decimal.spec.ts`. **Rule:** any NEW endpoint returning a Prisma Decimal MUST wrap its return in `numifyDecimals()` — the global interceptor will otherwise zero it out. Do not "fix" by deleting ClassSerializerInterceptor (password leak).
**Date:** 2026-05-19

### [Admin-Console] impersonation token handoff via sessionStorage — do not "simplify" into a direct setAccessToken
**Error message:** N/A (behavioral note). Symptom if broken: clicking Impersonate flashes the dashboard then bounces to `/login`, OR the super-admin gets logged out of their own tab.
**Cause:** The tenant SPA `AuthProvider` (root layout) runs `POST /auth/refresh` on mount. A super-admin has only an `sa_refresh_token` cookie (not the tenant `refresh_token`), so that refresh 401s and clears any token set directly in memory → redirect to `/login`. Setting the impersonation token in the *same* tab also clobbers the super-admin session.
**Fix:** Impersonation is a **new-tab `sessionStorage` handoff**: button → `sessionStorage.setItem('ca_impersonation_token', token)` → `window.open('/dashboard','_blank')`. `auth-context` mount effect has ONE leading branch: if the key exists, consume+remove it, `setAccessToken`, bootstrap user from `/auth/me`, and `return` BEFORE the `/auth/refresh` call. Do NOT remove that early `return`, do NOT move impersonation into the same tab, do NOT replace the sessionStorage handoff with a direct context mutation — each reintroduces the bounce/logout. Key absent → flow unchanged (live tenant safe).
**Date:** 2026-05-19

### [Shell-Polish-B Migration] — `20260526000000_conversation_pin_clear` is one-time phpMyAdmin Import
**Error message:** N/A (preventive note).
**Cause:** MySQL 8 has no `ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`. The migration does `ALTER TABLE conversations ADD COLUMN pinned_at DATETIME(3) NULL`, `ADD COLUMN cleared_before DATETIME(3) NULL`, and `CREATE INDEX conversations_company_id_pinned_at_idx`. Re-running on a DB that already has them fails with "Duplicate column name" / "Duplicate key name".
**Fix:** Apply exactly once via phpMyAdmin → Import (NOT `prisma migrate` — Hostinger LVE kills the schema engine). Pair with a redeploy WITH `npm install` so `postinstall: prisma generate` regenerates the client for the two new `Conversation` fields (a code-only redeploy → 5xx on inbox list/thread routes, same class as the stale-client entry). Both columns are nullable + additive — no backfill, no row deletes. "Clear chat" is a soft marker (`cleared_before`); it never deletes message rows. Block reuses `contacts.status='blocked'` (no schema change for block).
**Date:** 2026-05-19

### [Shell-Polish-B] pin/clear emit existing `conversation.updated` — do not add a new socket event
**Error message:** N/A (behavioral note).
**Cause:** Pin/unpin/clear deliberately reuse the **existing** `conversation.updated` event with its **existing** payload shape `{ conversationId }` (the event's other fields — `status?`, `addedLabel?`, `removedLabel?` — were already optional/additive). The inbox list already refetches on `conversation.updated`, which re-sorts pinned-first. This satisfies the Shell-Polish-B guardrail "must NOT change socket payload shapes".
**Fix:** None — expected. Do NOT add an `og.ready`-style new event or new payload fields for pin/clear; the refetch-on-`conversation.updated` path is intentional and sufficient.
**Date:** 2026-05-19

### [Shell-Polish-C] OG fetch must never throw — best-effort policy (do not "fix" into a throw)
**Error message:** N/A (behavioral note, same class as the FE-2d reply-context entry).
**Cause:** `OgService` is intentionally best-effort. Every transport failure mode — connect/read timeout (5s total), blocked host on a redirect hop, non-html Content-Type, oversize body (>1MB, stream aborted), >3 redirect hops, or a parse miss — resolves as **HTTP 200 with `{ ok:false }`** and all OG fields null, logged at **warn** (never error), and cached for **1 hour** (vs 24h on success) so a dead/blocked URL does not trigger a retry storm. The React `OgPreviewCard` additionally swallows any `apiFetch` rejection and returns `null` (no toast) so a failed preview never breaks the message bubble. **Only** a missing/malformed/blocked-scheme/blocked-host *initial* URL throws (400) — a redirect hop to a blocked host does NOT throw, it degrades to `ok:false`.
**Fix:** None — expected. Do not convert the warns into exceptions, do not 5xx the endpoint, do not surface a toast from the card. SSRF host validation runs before every connect and is re-validated on every redirect hop — do not remove the per-hop re-validation (a 302 → 169.254.169.254 is the cloud-metadata SSRF).
**Date:** 2026-05-19

### [Inbox-Polish Migration] — `20260528000000_canned_replies` is one-time phpMyAdmin Import
**Error message:** N/A (preventive note).
**Cause:** MySQL 8 has no `CREATE TABLE IF NOT EXISTS` used here by design. The migration runs `CREATE TABLE canned_replies (...)`. Re-running on a DB that already has it fails with "Table 'canned_replies' already exists".
**Fix:** Apply exactly once via phpMyAdmin → Import (NOT `prisma migrate` — Hostinger LVE kills the schema engine). Pair with a redeploy WITH `npm install` so `postinstall: prisma generate` regenerates the client for the new `CannedReply` model (a code-only redeploy → 5xx on `/api/canned-replies`, same class as the stale-client entry). New table only — no change to existing tables, no backfill.
**Date:** 2026-05-22

### [Inbox-Polish] socket stuck "offline" after token expiry — fixed by async auth refresh (do not revert)
**Error message:** N/A. Symptom: the live/connection indicator flips reconnecting→offline and never recovers after ~15 minutes idle.
**Cause:** the access token is memory-only and lives ~15m. The socket `auth` callback handed the (now expired) token to every reconnect handshake; `WsJwtGuard` rejected it, so the socket never reconnected — unlike the HTTP layer, which auto-refreshes on 401.
**Fix:** `socket-context.tsx` `auth` is now async — it decodes the JWT `exp` and awaits a single-flight `/auth/refresh` when the token is expiring/expired before the handshake; `connect_error` triggers one refresh + reconnect; status shows `connecting` (not `disconnected`) while recovering. Do NOT revert to the synchronous `cb({ token: getAccessToken() })` — that reintroduces the stuck-offline loop. (The user's console log of the original symptom never arrived; root-caused from the code path — if it recurs, capture the socket `connect_error` reason.)
**Date:** 2026-05-22

### [Inbox-Polish] Shopify create-order — draftOrder flow + `originalUnitPrice` is intentional
**Error message:** N/A (behavioral note). A failed create surfaces as a 400 with the Shopify `userErrors` message, or 503 on transport failure.
**Cause/decision:** `ShopifyService.createOrder` uses `draftOrderCreate` → `draftOrderComplete(paymentPending:true)` (not `orderCreate`) so it works across all supported API versions and yields a real **unpaid** order suited to COD/WhatsApp confirm flows. Custom (non-product) line items set `originalUnitPrice` — deprecated in newer API versions in favor of `priceSet`, but still functional; chosen to avoid catalog/variant lookups. The endpoint lives at `/api/shopify/orders` (new `ShopifyOrdersController`), NOT under the root-excluded `integrations/shopify` path.
**Fix:** None — expected. If a future API version removes `originalUnitPrice`, switch the line-item input to `priceSet { shopMoney { amount currencyCode } }`. Do not fold this into the root `ShopifyController` (its URLs are excluded from the `/api` prefix for OAuth/webhook).
**Date:** 2026-05-22

### [Inbox-Polish r2] every chat open showed "Reconnecting" + flicker + Unread tab reset to All
**Error message:** N/A. Symptom: clicking any conversation flashed "Reconnecting…" in the header (then back to "Live"), the thread flickered once, and if the Unread filter was active it snapped back to "All" and the open chat vanished.
**Cause:** `(app)/layout.tsx`'s onboarding gate effect listed `pathname` in its dependency array and called `setGateState('checking')` on each run. Every navigation (every chat open changes the URL to `/inbox/:id`) re-ran it → `AppLayout` returned `<FullScreenSpinner>` → the entire shell, **including `<SocketProvider>` and `inbox/layout.tsx` (the conversation list)**, unmounted. Remount = a fresh socket handshake ("Reconnecting"→"Live"), a re-fetch of `/onboarding/status` (flicker), and the list re-initializing its `status` filter to the `'all'` default.
**Fix:** Gate runs **once per session** — `onboardingCheckedRef` short-circuits re-runs, `pathnameRef` reads the path without being a dep, deps reduced to `[loading,user,billing,router]`. The shell now stays mounted across navigation; opening a chat only swaps the right pane. **Do NOT re-add `pathname` to that gate or reset `gateState` on navigation** — it reintroduces the full teardown. Note: the sticky-unread `displayRows` logic was already correct; it only *appeared* broken because the list kept remounting.
**Date:** 2026-05-22

### [Inbox-Polish r2] Shopify product search returns 400 / "make sure the Admin token has the read_products scope"
**Error message:** `Shopify could not return products (…). Make sure the Admin token has the read_products scope.`
**Cause:** the create-order product picker calls `GET /api/shopify/products` → `searchProducts` → Admin `products(query)` GraphQL. The client's custom-app Admin token historically only carried `write_orders` (for order tagging), so the products query comes back with a GraphQL `errors` array (access denied).
**Fix:** Not a bug — the client must add **`read_products`** to their Shopify custom app's Admin API scopes and **re-paste the Admin token** in Settings → Shopify. `searchProducts` surfaces the GraphQL error as a 400 with that guidance rather than a silent empty list. Order creation itself needs `write_orders`/`write_draft_orders` (already required for tagging). Shipping-rate fetch (Phase 2) will additionally need shipping read scope.
**Date:** 2026-05-22

### [Inbox-Polish r2] mobile composer sat below the screen / had to scroll to reach it
**Error message:** N/A (layout).
**Cause:** the app shell used `h-screen` (= 100vh). On mobile, 100vh includes the area behind the browser's address/nav bar, so the bottom of the flex column (the chat composer) rendered below the visible viewport and `<main>` scrolled.
**Fix:** shell height is now `h-[100dvh]` (dynamic viewport height) which tracks the *visible* viewport. Composer stays pinned; only the message list scrolls. dvh is supported on all current mobile browsers.
**Date:** 2026-05-22

### [Inbox-Polish Phase 2] Shopify shipping line sent as title+price, not the rate handle
**Error message:** N/A (design note).
**Cause/decision:** `getShippingRates` returns `availableShippingRates` from `draftOrderCalculate` (handle + title + price). When the agent picks one, `createOrder` sets `input.shippingLine = { title, price }` — NOT `shippingRateHandle`. A calculated rate handle is context-specific to the calculate call and can error or silently mismatch on the subsequent create if the input differs slightly; sending the exact title+price the agent saw creates a shipping line that always matches what was shown. `draftOrderCalculate` is a non-persisting mutation that needs the same `write_draft_orders` access order creation already uses (no new scope). An empty `availableShippingRates` (store has no rate for that destination) returns `[]` and the UI shows "No shipping rates…" — the order still creates with no shipping line.
**Fix:** None — expected. If a future need requires Shopify's own rate accounting, switch `shippingLine` to `{ shippingRateHandle }` and re-test that the handle from calculate is still valid at create time.
**Date:** 2026-05-22

### [Shopify tag flow] mind-change (confirm↔cancel) never re-tagged — `status:'pending'` filter on the enqueue
**Error message:** N/A. Symptom: first Confirm/Cancel tags the order; tapping the other button afterwards does nothing (and the "pending" tag also seemed absent).
**Cause:** `meta-webhook.service.ts` enqueued the decision job only when the linked `shopifyOrderMessage.status === 'pending'`. After the first decision, `processOrderTag` sets the row to `'confirmed'`/`'cancelled'`, so the second tap's lookup returned no row → no job → no swap. The swap logic in `processOrderTag` (remove pending + opposite, add chosen, touch only our 3 tags) was correct but never invoked again.
**Fix:** Match the order row by `message_id + company_id` only (no status filter). `processOrderTag` is idempotent (`if (row.status === targetStatus) return`), so re-enqueuing for an already-decided order is safe and enables unlimited confirm↔cancel flips. The pending tag itself is a separate delayed job (`pendingTag`, +decision-window minutes) and was always correct in code — if it doesn't appear, verify the full window elapsed with no reply, the order-config tag names are set, and the Admin token has `write_orders`.
**Date:** 2026-05-22

### [Shopify] COD as a payment method can't be set on draft-completed orders
**Error message:** N/A (API limitation note).
**Cause:** `draftOrderComplete(paymentPending:true)` creates an unpaid order but exposes no field to set the gateway/payment-method name, so Shopify won't label it "Cash on Delivery (COD)". Setting a real COD gateway requires creating the order via `orderCreate` with a pending COD transaction — which abandons draft orders and loses their automatic tax/shipping/discount calculation that the product picker + shipping rates + discounts all rely on.
**Fix (chosen):** keep draft orders; COD stays the draft order's default **manual** payment method. (An interim version stamped `Source: CodesApp` + `Payment method: COD` `customAttributes`, but they cluttered the order's Additional details and were **reverted** at the user's request.) The financial state is already correct (COD = payment pending, prepaid = marked paid). If a true COD gateway is ever required, scope an `orderCreate`-based path separately and re-implement tax/shipping/discount math.
**Date:** 2026-05-22

### [Shopify tags] pending / ⚠ NO WhatsApp never applied + confirm↔cancel flip left the old tag — combined add+remove mutation
**Error message:** N/A (silent). Symptom: the pending tag and the `⚠ NO WhatsApp` tag never appeared; flipping confirm→cancel added the new tag but didn't remove the old one.
**Cause:** `shopifyTagMutate` built ONE GraphQL mutation that always declared `mutation($id, $add: [String!]!, $rem: [String!]!)`. For an **add-only** call (pending tag, ⚠ NO WhatsApp — empty remove list) the `$rem` variable was declared but unused, and **Shopify rejects any operation that declares an unused variable**, so the whole mutation failed and the tag never applied. The combined add+remove in one request also didn't reliably remove the opposite tag on the flip. (The earlier mind-change "fix" — removing the `status:'pending'` enqueue filter — was necessary but insufficient; this was the deeper cause.)
**Fix:** `shopifyTagMutate` now runs the remove and the add as **two separate sequential requests** (`runTagOp`, remove first), each declaring only `$tags`. Add-only calls are now valid (pending + ⚠ NO WhatsApp apply), and the flip reliably drops the opposite tag. **Do NOT recombine into a single mutation.**
**Date:** 2026-05-22

### [Shopify tags] pending tag not removed + flip left old tag — combined `ok` flag blocked DB update
**Error message:** N/A (silent). Symptom: after the 2-minute window elapses and the pending tag is applied, customer presses Confirm/Cancel but the pending tag stays. Also: flipping confirm→cancel (or vice versa) adds the new tag but the old decision tag is not removed.
**Cause:** `shopifyTagMutate` returned a single combined `ok = removeOk && addOk`. If `tagsRemove` failed for any reason, `ok=false` — but `tagsAdd` still ran and succeeded (chosen tag appears on Shopify). Back in `processOrderTag`, `if (!ok) return` prevented the DB status update. With DB still showing `'pending'`, every subsequent button press retried from the same broken state: add kept succeeding, remove kept failing, DB never updated → perpetual stale state. The flip bug had the same root: DB never updated to `'confirmed'`/`'cancelled'` so the idempotency guard (`if row.status === targetStatus return`) couldn't protect the subsequent call either.
**Fix:** `shopifyTagMutate` now returns `{ removeOk, addOk }` separately. `processOrderTag` gates the DB update on `addOk` only (the decision tag was applied — that's what matters). If `removeOk` is false a warn is logged but the process continues and DB is updated. `runTagOp` now logs the tag list alongside errors for diagnosis. `processPendingTag` + `processNoWhatsappTag` updated to destructure `{ addOk }`. No schema/migration change — standard redeploy only. Committed `073ab17`.
**Date:** 2026-05-22

### [Shopify] customer check/create needs read_customers + write_customers scopes
**Error message:** `Shopify could not search customers (…). Make sure the Admin token has the read_customers scope.` / `…create the customer: … write_customers scope.`
**Cause:** the order modal now links orders to a Shopify customer — `GET /shopify/customers` (search) needs `read_customers`; `POST /shopify/customers` (create) needs `write_customers`. The client's custom-app token didn't carry these.
**Fix:** add `read_customers` + `write_customers` to the Shopify custom app and re-paste the Admin token (same pattern as `read_products`). Customer phone is normalized to `+E.164` for create, and searched both with/without `+` (Shopify stores E.164, our contacts store digits). The order links the customer via `purchasingEntity.customerId`.
**Date:** 2026-05-22

### [Admin-Console] impersonation crashes before token returned — audit log FK violation
**Error message:** `prisma:error Invalid prisma.auditLog.create() invocation: Foreign key constraint violated: user_id` (in Hostinger runtime log). Symptom: clicking "Impersonate owner" always redirects the new tab to the login page.
**Cause:** `SuperAdminService.impersonate()` wrote to `audit_logs` BEFORE calling `jwt.sign()`. `audit_logs.user_id` is `NOT NULL` with an FK to `users.id`. The super-admin's `actingAdminId` was valid in DB but the write threw anyway (exact FK cause not confirmed — possibly MariaDB stricter enforcement). The exception propagated, the `jwt.sign()` line was never reached, and the endpoint returned 500 — so no token was ever put in storage, and the new tab had nothing to consume.
**Fix:** Wrap `auditLog.create()` in `.catch()` to make the audit log non-fatal. The token is issued regardless. Log the failure as a `Logger.warn` for visibility. Commit `598a891`.
**Date:** 2026-05-22

### [Admin-Console] `window.open` + `noopener` causes new tab to have an empty sessionStorage
**Error message:** N/A. Symptom: new impersonation tab opens `/dashboard` but immediately redirects to `/login` (the impersonation token set in sessionStorage was never readable).
**Cause:** `window.open(url, '_blank', 'noopener')` creates a new browsing context without a reference to the opener. Browsers treat the new tab as a fresh top-level context — `sessionStorage` is NOT copied from the opener to the new tab when `noopener` is set (or when the tab is opened with no opener relationship). The `auth-context` mount effect looked for `ca_impersonation_token` in sessionStorage, found nothing, fell through to `/auth/refresh`, and the super-admin had no tenant refresh cookie → 401 → `/login`.
**Fix (step 1):** Removed `noopener` from `window.open` (commit `925ab00`). sessionStorage STILL wasn't reliably inherited. **Fix (step 2):** Switched the entire handoff to `localStorage` — it is always shared across same-origin tabs regardless of opener relationship. `window.localStorage.setItem('ca_impersonation_token', token)` in `clients/page.tsx`; `window.localStorage.getItem/removeItem` in `auth-context.tsx` (commit `1b7faf8`). Do NOT revert to sessionStorage.
**Date:** 2026-05-22

### [Admin-Console] 401 interceptor called wrong refresh endpoint for super-admin — logout on token expiry
**Error message:** N/A. Symptoms: (a) super-admin session drops after ~2h (access token lifetime) when the interceptor fires; (b) on new-tab open, a page-data fetch before the SA layout's rehydration runs → 401 → interceptor → tenant refresh 401 → `setAccessToken(null)` racing with the layout's correct refresh.
**Cause:** `lib/api.ts` response interceptor always called `${API_BASE}/auth/refresh` (tenant endpoint) on any 401, regardless of the currently-loaded user's role. Super-admins carry an `sa_refresh_token` cookie (not a tenant `refresh_token`), so the tenant refresh endpoint always 401'd → interceptor cleared the access token and super-admin was forced to re-login. Additionally, when a new SA tab opened and page data fired before the layout mounted, no access token was in memory yet — the interceptor still ran and raced with the layout's correct rehydration.
**Fix:** Two guards added to the interceptor (commit `ed43e98`): (1) if `getAccessToken()` returns null, skip entirely — layout-level rehydration handles recovery; (2) decode the JWT `role` claim from the in-memory token and use `/super-admin/auth/refresh` for `role === 'super_admin'`, else the tenant endpoint. Super-admin access token expiry now correctly refreshes via the SA endpoint.
**Date:** 2026-05-22

### [Admin-Console] ROOT CAUSE FOUND — Next.js middleware bounced the impersonation tab to /login before any client code ran
**Error message:** "still same" — new impersonation tab still lands on the login page, despite all 4 prior fixes.
**Cause:** The four earlier fixes (`925ab00`, `598a891`, `ed43e98`, `1b7faf8`) were all correct AND verified present in the committed `dist`/`dist/web` AND pushed to `origin/main` (HEAD = `1b7faf8`). They were never the problem. The real blocker is **`frontend/src/middleware.ts`** — a server-side gate on every `(app)/*` route (`/dashboard`, `/inbox`, …). It does a presence check for the **`refresh_token`** cookie and `NextResponse.redirect('/login')` if absent. An impersonation tab has NO tenant `refresh_token` cookie — the super-admin browser only holds `sa_refresh_token`, and the impersonation credential is a 1h access token handed off via `localStorage` (in-memory only, no refresh cookie). So the middleware redirected the new tab's `GET /dashboard` to `/login` **server-side, before React/AuthProvider ever mounted to read `ca_impersonation_token`**. The token was correct and sitting in localStorage the whole time — the request just never reached the code that consumes it. This is why none of the client/backend fixes moved the needle.
**Fix:** Middleware can only read cookies, not localStorage. So the opener now sets a short-lived, JS-readable **marker cookie** alongside the localStorage token, and the middleware honors it:
- `clients/page.tsx` impersonate(): `document.cookie = 'ca_impersonation_handoff=1; path=/; max-age=30; samesite=lax'` set immediately before `window.open('/dashboard','_blank')` (token still goes in localStorage — do NOT move the credential into the cookie).
- `middleware.ts`: allow the request when `req.cookies.has('refresh_token') || req.cookies.has('ca_impersonation_handoff')`.
- `auth-context.tsx`: after consuming the localStorage token on mount, clear the marker cookie (`max-age=0`); the 30s max-age is a fallback auto-cleanup. The (app) layout's React-level gate still enforces a valid user, so a stale marker can't grant real access — middleware is only a cheap pre-check (per its own header comment). **Do NOT remove the `ca_impersonation_handoff` branch from the middleware** or the impersonation tab will bounce to /login again.
**Date:** 2026-05-22

### [Super-Admin] new tab to /super-admin/login shows the form even with a valid session
**Error message:** N/A. Symptom: super-admin signs in, opens `/super-admin/login` in a second tab, and is asked to sign in again despite a valid `sa_refresh_token` cookie.
**Cause:** `super-admin/login/page.tsx` rendered the login form unconditionally. The `(app)`-style rehydration (`POST /super-admin/auth/refresh` from the cookie) only ran in `super-admin/layout.tsx`, and the layout renders the login route **bare** (`isLogin` short-circuits the gate) — so the login page never attempted to restore an existing session.
**Fix:** Added a mount-time `useEffect` to `super-admin/login/page.tsx`: if an in-memory token already exists OR `POST /super-admin/auth/refresh` succeeds (valid `sa_refresh_token` cookie), set the access token and `router.replace('/super-admin/dashboard')`; only on refresh-failure show the form. A `checking` state renders "Loading…" first to avoid flashing the form for an authenticated admin. The refresh URL contains `/auth/refresh`, so the `lib/api.ts` interceptor treats it as an auth endpoint and won't loop. Frontend-only, no backend/migration.
**Date:** 2026-05-22

### [Bots] bot.executed audit log dropped — user_id = 0 violated FK to users.id
**Error message:** (logged, non-fatal) `bot.executed audit failed (non-fatal): Foreign key constraint ...` — the audit row was silently never written.
**Cause:** `audit_logs.user_id` was `NOT NULL` with an FK to `users.id`. The keyword bot engine is a system actor (no user), so it wrote `user_id: 0`; no `users` row has id 0, so the FK threw. The write was wrapped in `.catch()` so it didn't crash, but every `bot.executed` audit entry was lost.
**Fix:** Made `user_id` nullable end-to-end: `schema.prisma` `user_id Int?` + `user User?`; `bot-engine.service.ts` writes `user_id: null`; migration `20260529000000_audit_log_user_nullable` (`ALTER TABLE audit_logs MODIFY user_id INT NULL;`, one-time phpMyAdmin Import). **Redeploy WITH `npm install`** so the Prisma client regenerates for the now-nullable column (else the new `user_id: null` write 5xxes against a stale client).
**Date:** 2026-05-22

### [Super-Admin] logout didn't end the session — wrong endpoint, sa_refresh_token survived
**Error message:** N/A. Symptom: clicking Logout in the super-admin area appeared to do nothing — the admin stayed signed in (and, with the cross-tab rehydration fix, the login page bounced straight back to the dashboard).
**Cause:** The layout's Logout button called the **tenant** `POST /auth/logout`, which clears the tenant `refresh_token` cookie — but super-admins authenticate with `sa_refresh_token`. That cookie was never cleared, so `POST /super-admin/auth/refresh` kept rehydrating the session. The in-memory access token also wasn't cleared.
**Fix:** Added `POST /super-admin/auth/logout` (`SuperAdminIpGuard` only) → `SuperAdminService.logout()` calls `res.clearCookie('sa_refresh_token', { httpOnly, secure(prod), sameSite:'lax', path:'/' })` (same attributes used when setting it — required for the clear to match). Frontend layout now calls that endpoint, then `setAccessToken(null)` + `router.replace('/super-admin/login')`. Backend change → redeploy (no migration, no `npm install`).
**Date:** 2026-05-22

### [Shopify Create-Order] dropped order/line discount was invisible — userErrors swallowed
**Error message:** N/A. Symptom: an order created from chat with an order-level (or per-line) discount applied silently arrives in Shopify with no discount.
**Cause:** `draftOrderCreate` can return field-level `userErrors` (e.g. a rejected `appliedDiscount` shape) **while still creating the draft**. The service only inspected `userErrors` on the failure path (`!draftId`), so any non-fatal field rejection — including a dropped discount — was completely silent.
**Fix:** Surface them in the log even on success: `this.logger.warn('draftOrderCreate userErrors (company X, draft created anyway): ...')`. Doesn't auto-fix the payload, but makes the dropped-discount cause diagnosable from the Hostinger Runtime log instead of invisible.
**Date:** 2026-05-23

### [Shopify Create-Order] order had no customer record — order ↔ customer wasn't linked
**Error message:** N/A. Symptom: orders created from chat showed as "no customer" in Shopify even when name/phone/email/address were entered. Customer-lookup UI was buggy and being deferred.
**Cause:** `createOrder` only linked a customer when an explicit `customerId` was passed from the (now-deferred) lookup. With the UI removed, no `customerId` ever arrived → no `purchasingEntity` set → orderless customer. Additionally `billingAddress` was never set (only `shippingAddress`), so the customer/order address was incomplete.
**Fix:** New private `findOrCreateCustomer(companyId, dto)` — best-effort search-then-create by phone/email, returns the GID or null; called when `!dto.customerId` and the result wired into `input.purchasingEntity`. Also `input.billingAddress = base.shippingAddress` so the order has a complete billing/shipping address pair. **Both are best-effort**: if Shopify scopes are missing or the customer create fails, the order itself still goes through (logged, never thrown).
**Date:** 2026-05-23

### [Inbox] socket stuck "offline" after backgrounded tab — no visibility/focus reconnect
**Error message:** N/A. Symptom: the live indicator goes red after a few minutes on another tab / file; only a manual page refresh recovers.
**Cause:** Browsers throttle background-tab timers and the socket's ping/pong. The socket drops silently, socket.io's reconnect backoff timers are also throttled (so they barely fire), and there was no event-driven reconnect path on return — the connection just sat dead.
**Fix:** `socket-context.tsx` now also listens for `document.visibilitychange` (when `visible`), `window.focus`, and `window.online`. Each calls `ensureConnected()` which forces an immediate `socket.connect()` if the socket isn't already connected. Status shows `connecting` during recovery. Don't remove these listeners or backgrounded tabs go dead again.
**Date:** 2026-05-23

### [Inbox] "Open" tab filtered the workflow `status` column instead of the 24h window
**Error message:** N/A. Symptom: the "Open" tab showed conversations whose workflow status was `open` (a different concept), missing chats that were still within their 24-hour WhatsApp service window and including ones outside it.
**Cause:** `listConversations` mapped every non-special `dto.status` straight to `where.status = dto.status`. Agents read "Open" as "can I still send a free-form reply?" — i.e. the 24-hour customer service window — which is the `window_expires_at` column, not the workflow status.
**Fix:** `if (dto.status === ConversationListStatus.open)` branches to `where.window_expires_at = { gt: new Date() }`. `pending`/`resolved` still hit the workflow `status` column (mixing concepts, but matches the WhatsApp mental model for "open"). Don't fold `open` back into the status-column branch.
**Date:** 2026-05-23

### [Inbox] mobile keyboard popped the instant a chat opened
**Error message:** N/A. Symptom: tapping a conversation on mobile immediately raised the on-screen keyboard (jarring; you have to dismiss it to read).
**Cause:** The thread page's mount effect unconditionally called `composerRef.current?.focus()` on `!loading`. Focusing a `<textarea>` on touch devices raises the soft keyboard.
**Fix:** Gate that auto-focus on `window.matchMedia('(pointer: fine)').matches` — i.e. desktop mouse. Touch devices skip the focus entirely; the agent taps the field when they want to type. The reply-staged focus effect (focus when a reply context is set) is unchanged — that's a deliberate user action.
**Date:** 2026-05-23

### [Inbox] auto-assign on agent reply — only when unassigned (never steal)
**Note:** Implementation note, not a bug.
**Behavior:** `sendMessage` and `sendMedia` now call `autoAssignOnReply(companyId, conversationId, convo.assigned_user_id, userId)` after the conversation update. It is **a no-op if the conversation already has an `assigned_user_id`** — manual or earlier auto-assignment is never overridden by a later agent's reply. Failure to assign is non-fatal (the message already sent). `userId` is threaded from the controller via `@CurrentUser() user: { companyId; userId }` — required for the helper to do anything.
**Date:** 2026-05-23

### [Shell] sidebar collapse — toggle visible on all breakpoints, default open on desktop only
**Note:** Implementation note.
**Behavior:** The hamburger in the navbar is no longer `md:hidden`; clicking it toggles `sidebarOpen` on every breakpoint. The aside's desktop in-flow `md:static md:z-auto` classes are now **conditional on `open`** — when closed, the aside is `fixed -translate-x-full` and off-canvas at every breakpoint, so desktop content reflows to full width. The (app)/layout's mount effect seeds `sidebarOpen = matchMedia('(min-width: 768px)').matches` (effect, not lazy-init, to avoid an SSR hydration mismatch). Nav-link clicks use `handleNavClick` which only calls `onClose` on `window.innerWidth < 768` — don't change this or every desktop navigation will collapse the sidebar.
**Date:** 2026-05-23

### [Analytics] old patchwork: KPI strip ignored the date range; "avg response time" wasn't response time; agent stats misattributed
**Error message:** N/A — design-level "doesn't add up."
**Cause:** The old page had four endpoints (`/overview /funnel /agents /conversation-cost`) all reporting different things. **(a)** `/overview`'s KPI strip (Delivered/Read/Reply/Bot-handled) was lifetime + "this month" and took NO date range — but the page had a 7d/30d/90d toggle, so changing the toggle visibly did nothing to the KPIs. **(b)** `agents.avgResponseTimeMin = AVG(TIMESTAMPDIFF(MINUTE, c.created_at, c.updated_at))` is the conversation's age, not response time; it grew the longer a chat lingered. **(c)** `agents.messagesSent` was `SUM(m.direction='outbound')` over `LEFT JOIN messages m ON m.conversation_id = c.id` joined to conversations whose CURRENT `assigned_user_id` was the agent — so every outbound message on a reassigned chat (or broadcast / bot send) attributed to whoever was currently assigned, not who actually composed it. The schema had no `messages.user_id` so it couldn't be done correctly without one. **(d)** Two endpoints used two different definitions of "reply" (overview = unique conversations, funnel = raw inbound count).
**Fix:** Added `messages.user_id` (migration `20260530000000_message_user_id`; `sendMessage`/`sendMedia` write it from `@CurrentUser().userId`). New `GET /api/analytics/dashboard?from&to&granularity&compare` returning everything in ONE range-aware payload (KPIs with previous-period `deltaPct`, trend, funnel, status breakdown, hourly heatmap, agent leaderboard from real `messages.user_id`, top contacts, cost, usage). Real avg first-response latency = AVG of `TIMESTAMPDIFF(SECOND, prev_inbound, this_outbound)` on the same conversation. Cache 60s (was 5 min). Old `/overview /funnel /agents /conversation-cost /usage` routes are kept untouched for backward compat — the new UI just doesn't call them.
**Open after deploy:** apply migration + redeploy WITH `npm install` (Prisma client regen for `user_id`). Without it, `inbox.service` writes `user_id` on every outbound message → unknown-column error at the client layer → 5xx on send.
**Date:** 2026-05-23

### [Analytics dashboard] empty agent leaderboard + inflated bot-handled in first patch
**Error message:** N/A. Symptoms post-rebuild: (1) the agent leaderboard rendered no rows even though the old page had been showing rows; (2) bot-handled % could exceed the real share of inbound that triggered a bot.
**Cause:**
1. The new leaderboard joined `users` to `messages` on `m.user_id = u.id` — but `messages.user_id` was added by the just-applied `20260530000000_message_user_id` migration, so **every historical outbound row has `user_id = NULL`** and the JOIN excluded them all. The OLD leaderboard joined on `conversations.assigned_user_id` (always populated), which is why it always rendered something — even if misattributed.
2. Bot-handled numerator was `COUNT(*) FROM audit_logs WHERE action='bot.executed'` in window. The bot engine writes ONE audit row **per matched rule**, so two bots matching the same inbound counted that inbound twice. The 0–100% clamp hid it but the math was still wrong.
**Fix:**
1. Attribute via `COALESCE(m.user_id, c.assigned_user_id)`: new messages get real per-agent attribution; historical messages fall back to the conversation's current assignee (same as the old leaderboard). The subquery groups `messages JOIN conversations` by the coalesced id, then LEFT JOINs back to `users`. As `user_id` accumulates on new sends the data quietly becomes more accurate without losing the back-catalog.
2. Numerator now: `COUNT(DISTINCT JSON_UNQUOTE(JSON_EXTRACT(metadata,'$.messageId')))` filtered on `JSON_EXTRACT(metadata,'$.messageId') IS NOT NULL`. The bot engine writes `metadata.messageId = msg.id` on every `bot.executed` row, so each handled inbound is counted exactly once regardless of how many rules matched.
**Date:** 2026-05-23

## Meta WhatsApp API Known Quirks
> Pre-filled based on common integration issues

### Webhook verification fails
**Cause:** Response not sent fast enough or wrong challenge returned  
**Fix:** Return `hub.challenge` as plain text (not JSON) with 200 status within 3 seconds

### Media download returns 403
**Cause:** Media URL from Meta expired (they expire in ~10 min)  
**Fix:** Download media immediately in the `message.received` webhook handler, before any async processing

### Template rejected with no reason
**Cause:** Meta sometimes rejects without a clear message  
**Fix:** Check template name for special characters, verify variables use correct `{{1}}` format, ensure category matches content

---

## Billing-Lifecycle Known Quirks

### [Billing-Lifecycle] Invoices stop generating / generate twice per cycle
**Cause:** Billing is **activation-anchored 30-day cycles**, not calendar-month. The `/cron/billing/auto-invoice` 1st-of-month gate was removed — it now MUST be scheduled **daily**. If the external scheduler still runs it monthly, most tenants never get billed (their cycle boundary rarely lands on the 1st). Idempotency is the unique `invoice_number INV-{co}-{cycleStartYYYYMMDD}`, NOT the old `period` (`YYYY-MM`) check — two 30-day cycles can fall in one calendar month, so the old check would wrongly skip the 2nd.
**Fix:** Scheduler: `/cron/billing/auto-invoice` daily **and** `/cron/billing/enforce` daily (both `X-Cron-Secret`). Never reinstate a `period`-based idempotency check.

### [Billing-Lifecycle] Suspended owner sees blank app / bounced to /onboarding
**Cause:** `TenantGuard` 403s **every** tenant route for a suspended company, so any normal endpoint (incl. `/onboarding/status`) fails for a billing-suspended owner. If a new "is this company OK" check is added under `TenantGuard` it will 403 and the owner can never learn why.
**Fix:** `GET /api/billing/account-status` is intentionally `AuthGuard('jwt')` **only** (no `TenantGuard`). The `(app)/layout.tsx` billing gate runs **before** the onboarding gate and renders `<BillingBlocked>`. Do not move account-status under TenantGuard; keep the gate order billing→onboarding.

### [Billing-Lifecycle] Company never re-activates after payment / cycle drifts
**Cause:** `activated_at` is the cycle anchor and must be set **once** (first activation only). Overwriting it on every `activateClient` would shift the 30-day cadence each reactivation. Auto-reactivation keys off `suspended_at` being set — a super-admin *manual* suspend (no `suspended_at`) is deliberately NOT auto-lifted by `markPaid`.
**Fix:** `activateClient` sets `activated_at` only when null. `markPaid` → `maybeReactivate` only lifts cron-suspensions (`suspended_at != null`) with zero remaining `pending|overdue` invoices.

---

## Shopify Known Quirks

### Webhook arrives with no body
**Cause:** Body parser consuming raw body before HMAC verification  
**Fix:** NestJS is created with `rawBody: true` option in `NestFactory.create()`. The Shopify webhook controller uses `RawBodyRequest<Request>` and reads `req.rawBody`. This is already implemented correctly in Phase 1.

### HMAC verification fails
**Cause:** Using API secret instead of webhook secret  
**Fix:** Use `SHOPIFY_WEBHOOK_SECRET` (from Shopify Partners dashboard webhook settings), NOT the API secret key

### [Shopify] Dev Dashboard store token "revoked" ~every 24h (looked like 12h)
**Symptom:** A store's Admin API token (pasted once) starts returning 401 "Invalid API key or access token" roughly every 12–24h; re-pasting fixes it for another cycle. Nothing/nobody changed it in Shopify.
**Cause:** Shopify **deprecated store-admin custom apps**; the store's app is a **Dev Dashboard app**, whose token comes from the **client-credentials grant and EXPIRES** (`expires_in: 86399` ≈ 24h). The minted token is `shpat_`-prefixed — identical to a permanent custom-app token — so it looks static but isn't. A pasted client-credentials token can never last.
**Fix (shipped 2026-10-27):** set that store's `auth_mode = 'client_credentials'` (Settings → Shopify → edit store → Auth method) and enter the app's **Client ID + Client secret**. CodesApp then mints + auto-refreshes the token (`ShopifyTokenService`), so it never needs re-pasting. A genuine permanent token still works on `auth_mode='legacy'`. See CLAUDE.md "Runtime conventions (Shopify auth modes — client-credentials)".
**Gotcha:** client credentials only work when the app is **installed on the store AND in the same Shopify org** — a mismatch returns `application_cannot_be_found` (NOT `shop_not_permitted`) from the token endpoint. Verify with: `POST https://{shop}/admin/oauth/access_token` form `grant_type=client_credentials&client_id&client_secret` → expect 200 + `access_token`/`expires_in`/`scope`.

---

## AI RAG Known Quirks (learned the hard way — 2026-06)

### [Deploy] A fix is pushed + "deployment Completed" but the old behaviour persists
**Cause:** Hostinger auto-deployment copies the new files but does **NOT restart the running Node process** — the old code stays in memory. This wasted hours of debugging (we kept testing the previous build).
**Fix:** After EVERY deploy, hPanel → Websites → apps.codentra.pk → Node.js → Dashboard → **Running ▾ → Restart**. Only then is new `dist/` live. (A migration/Prisma-client change additionally needs a redeploy WITH `npm install`.)

### [RAG] `prisma.*.create()` / `$executeRaw` → "unexpected end of hex escape"
**Two distinct causes, both fixed:**
1. Storing the embedding as Prisma `Bytes`/`LONGBLOB` (passing a Buffer) breaks the query protocol → store the vector as **base64 TEXT** instead (`embedding LONGTEXT`), encode/decode in `AiRagService`.
2. A string parameter containing a **lone UTF-16 surrogate** (an emoji cut in half by `.slice()` on a product title/description/metafield) breaks parameter serialization → `sanitizeText()` strips lone surrogates; **slice THEN sanitize** before embedding + insert. Also: each insert is wrapped in try/catch (one odd row can't abort the whole sync).

### [RAG] Sync returns 500 "Request Timeout" / only part of the catalogue indexed
**Cause:** A full catalogue sync (paginated Shopify fetch + embeddings + 100+ inserts) runs longer than Hostinger's HTTP request timeout, which kills the request mid-run — leaving a partial index (we saw "only 75 of 108").
**Fix:** `POST /api/shopify/sync-knowledge` enqueues a **background job** (`kind:'syncKnowledge'` on the `shopify` queue) and returns `{started:true}` immediately; the worker runs the full sync with no request limit. Never run the full sync inline.

### [RAG] Shopify policies query "Field 'shippingPolicy' doesn't exist on type 'Shop'"
**Cause:** Policies are not individual Shop fields. They live under `shop { shopPolicies { type title body } }`.
**Fix:** Fetch policies in a **separate, try/catch'd** query so a missing field / missing `read_legal_policies` scope never breaks product indexing.

---

## Team-chat Known Quirks

### [Team-chat] Voice note "doesn't go through" (sends but plays as a broken/unplayable attachment)
**Symptom:** Recording a voice note in Team chat (DM or broadcast) appears to send, but the bubble is broken — it won't play, or downloads as an unknown `.bin` file.
**Cause:** The inbox voice path **transcodes** the device recording to `audio/ogg` (ffmpeg) before saving, but `InternalChatService.sendMedia` saves the raw recorder output as-is. The browser's `MediaRecorder` reports `audio/webm;codecs=opus` (Android/Chrome) or `audio/mp4` (iPhone), and `MediaService.extFromMime` had **no mapping for those container types** (and didn't strip the `;codecs=…` parameter), so the file was written as `<uuid>.bin` and served as `application/octet-stream` → the `<audio>` element can't decode it.
**Fix:** `MediaService.extFromMime` now normalizes the mime (lowercase + drop parameters) and maps the native recorder containers (`audio/webm`→`weba`, `audio/mp4`/`audio/x-m4a`→`m4a`, `audio/aac`→`aac`, `video/webm`→`webm`, `audio/wav`→`wav`). Team-chat is internal (no WhatsApp), so native in-browser playback is all that's needed — no transcode added to that path.

## [Ad Report v3] /analytics/ads-summary 500 "No data" — MariaDB 1267 Illegal mix of collations
The COGS query joins a JSON_TABLE-extracted `variantId` to `inventory_variants.shopify_variant_gid`. On MariaDB 11.4 the JSON_TABLE output collation (utf8mb4_general_ci) differs from the table column (utf8mb4_uca1400_ai_ci) → error 1267 on `=`, crashing the whole endpoint (frontend showed "Something went wrong" + "No data for this period"). FIX: coerce BOTH sides — `iv.shopify_variant_gid COLLATE utf8mb4_general_ci = li.variantId COLLATE utf8mb4_general_ci` (278d6897). Plain column=column joins on shopify_order_gid are fine (same collation); only JSON-extracted vs column needs coercion. Same family as the multistore-backfill 1267 note.

## [Inventory] Stock/cost edits save locally but never reach Shopify (silent)
**Symptom:** Editing a quantity (or now cost) on the Inventory board toasts "queued push to Shopify" but Shopify never changes; no error anywhere.
**Cause:** The push is an async `shopify`-queue job (`pushQty`/`pushCost`). When the Admin token lacks the **`write_inventory`** scope, `inventorySetQuantities`/`inventoryItemUpdate` return a userError → the job throws, retries once (`maxAttempts:2`), then dead-letters. It was fire-and-forget, so the failure was invisible. (Secondary silent causes: the variant has no `shopify_inventory_item_gid` because it was never synced; a bundle has no own stock to push.)
**Fix (Nov-2026):** every push now persists `qty_push_status`/`cost_push_status` (+`*_error`) on each exit; the board renders a synced/pending/**failed** chip (error text in the tooltip). `GET /api/settings/shopify/inventory-push-health` checks `currentAppInstallation.accessScopes` for `write_inventory` and drives a red banner when it's missing. **The underlying grant is a merchant action** — reissue a legacy custom-app token with Products+Inventory *write*, or add the scope to a client-credentials Dev Dashboard app. Code can surface it; it cannot grant it.

## [Inventory] Qty push fails on 2025+ stores — `ignoreCompareQuantity` removed
**Symptom:** `write_inventory` IS granted, yet every stock push fails with: *"Variable `$input` of type `InventorySetQuantitiesInput!` was provided invalid value for `ignoreCompareQuantity` (Field `ignoreCompareQuantity` is not defined by type `InventorySetQuantitiesInput`)"* (seen on Sois, stores on API 2026-04 / 2026-10).
**Cause:** `InventorySetQuantitiesInput.ignoreCompareQuantity` existed in the 2023/2024 API but was **removed** in the 2025+ versions. `pushVariantQty` still sent it, so current stores reject the whole mutation — nothing to do with scope. The per-item optimistic-concurrency field was also renamed `compareQuantity` → `changeFromQuantity` (now optional on `InventoryQuantityInput`).
**Fix:** drop `ignoreCompareQuantity` (removed) AND provide the renamed per-item compare field **`changeFromQuantity`** — which 2025+ makes **REQUIRED** (omitting it → "InventoryQuantityInput must include the following argument: changeFromQuantity"; the schema lists it as nullable `Int` but the mutation validates it as mandatory). There is no blind-set flag anymore, so `pushVariantQty` first READS the live `available` at the location (`inventoryItem(id).inventoryLevel(locationId, includeInactive:true).quantities(names:["available"])`) and passes it as `changeFromQuantity` (falls back to our last-mirrored `shopify_qty` if the read fails). A read→write race just conflicts and the job retries (re-reads). Final input: `{name:'available', reason:'correction', quantities:[{inventoryItemId, locationId, quantity, changeFromQuantity}]}`.
**THIRD change (same mutation):** as of **API 2026-04 the `@idempotent` directive is REQUIRED** on `inventorySetQuantities` (and `inventoryActivate`/`locationActivate`) — omitting it → *"The @idempotent directive is required for this mutation but was not provided."* It's a **field-level** directive placed after the `input` arg: `inventorySetQuantities(input:$input) @idempotent(key:"<uuid>") { … }`. We generate a fresh `crypto.randomUUID()` per attempt (a set is naturally idempotent, so cross-retry dedup isn't needed). **Lesson:** the three failures were ALL mutation-shape/API-version changes, NOT scope — our error text used to always append "needs write_inventory", which mislabelled them; `scopeHint()` now appends a scope note ONLY when the message actually reads like a permission error.

## [Couriers] Large Leopards/Trax loadsheet "stuck indefinitely" in `awaiting_pdf`
**Symptom:** A two-phase (Leopards/Trax) loadsheet with many parcels never produces a downloadable PDF — the batch sits in `awaiting_pdf` forever and the "Fetch PDF" button appears to do nothing. Small loadsheets (a few dozen parcels) work fine. Reported on Sois (company 3): batch 515, Leopards, 111 parcels, loadsheet id 8053292.
**Cause:** The loadsheet IS fully created on the courier (number allotted, parcels on it) — only the PDF retrieval fails. A big manifest is rendered **on-demand server-side** by the courier and is slow to start streaming: measured live on Leopards at **45–65s** for the 111-parcel sheet, with intermittent **502**s. Every courier HTTP call (including the PDF download) went through `COURIER_HTTP_TIMEOUT_MS = 30_000`, so the fetch aborted ("This operation was aborted") on EVERY attempt. The two-phase auto-fetch does first+2 retries (~5+3+3 ≈ 11 min) and then leaves the batch `awaiting_pdf` — so a slow-rendering large sheet exhausted all retries and was stranded. (Verified: a raw `fetch` with no timeout returned a valid 1 MB %PDF with all 111 rows.)
**Fix:** Added `COURIER_LOADSHEET_PDF_TIMEOUT_MS = 90_000` (http.util.ts) and used it for the loadsheet/receiving-sheet PDF downloads in the Leopards (`downloadLoadsheet` + `fetchLoadsheetById`) and Trax (`fetchLoadsheetPdf`) adapters — so a slow render completes instead of aborting at 30s. Also widened the two-phase auto PDF-fetch window from **3 → 5 attempts** (`LOADSHEET_PDF_MAX_ATTEMPTS`, ~17 min) to absorb slow renders + transient 502s. The JSON/create calls keep the 30s default (they're fast). **Recovery for an already-stuck batch:** just re-run the download phase ("Fetch PDF", or enqueue a `courier-loadsheet` `{phase:'download'}` job) on the new code — the number already exists, so it only re-fetches the PDF and flips to `ready`.

## [Inbox] No live updates after a hard load of /inbox or /inbox/<id>
**Symptom:** Opening the inbox directly (refresh / deep link) showed no new messages, ticks or list re-ordering until the agent navigated once.
**Cause:** `SocketProvider` created the socket in its own effect, but React runs CHILD effects first — every `useSocket().on()` in the inbox ran while `socketRef` was null and returned a no-op unsubscribe. Status starts (and stays) `'connected'`, so nothing re-rendered to re-subscribe.
**Fix (Inbox-v2):** the socket also lives in `useState` and `on` is `useCallback([sock])`, so consumers re-subscribe the moment it exists. Applies app-wide.

## [Inbox] Messages missing after a short network blip
**Symptom:** A message sent during a brief disconnect never appeared until reload.
**Cause:** the reconnect catch-up watched the DEBOUNCED `status`; drops shorter than `STATUS_GRACE_MS` (2.5s) never left `'connected'`, and socket.io doesn't replay missed events. When it did run, it reloaded page 1 non-silently (lost older pages + scroll).
**Fix:** `reconnectSeq` (bumped on every raw reconnect) → silent multi-page refetch in the list, thread and calls tab.

## [Inbox] Every agent got "Message failed" toasts for other chats
**Cause:** `message.status` is company-wide and had no `conversationId`; the thread toasted any failure. **Fix:** payload carries `conversationId`; the thread only reacts to its own messages; the reason is persisted in `messages.error_reason`.

## [Billing] Template/user plan limits silently bypassed (shared cache key, 3 shapes)
**Symptom:** A tenant at its template or user cap could keep creating templates/users for up to 5 minutes at a time; the CSV import cap sometimes never triggered.
**Cause:** `PlanGuard`, `LimitWarningService` and `CsvImportService` all cached under `cache.subscriptionKey(companyId)` but stored different objects (`{contact_limit,template_limit,user_limit}` vs `{contacts,templates}` vs `{contact_limit}`). Whoever ran first won for 300s; PlanGuard then read `template_limit` as `undefined` and `current >= undefined` is `false` → no block.
**Fix (Contacts 360):** single loader `common/utils/effective-limits-loader.ts` (`loadEffectiveLimits`, versioned `__v:2`) is the only reader/writer of that key. Invalidation unchanged (`cache.del(subscriptionKey)`).

## [Contacts] Tag filter returned short/empty pages and a wrong total
**Cause:** tags were filtered in JS AFTER `skip/take` while `meta.total` counted before the tag filter; the "Last activity" filter was client-side on the current page only; segment resolution was capped at 10,000 (broadcast audiences silently truncated) and its preview checked only the first 20 rows.
**Fix:** all contact filtering moved to SQL in `modules/contacts/contact-query.ts` (`contactWhereSql`), shared by list/export/bulk/segments/broadcasts; segments resolve in id-cursor batches with no cap.

## [Contacts] Same customer twice (92300… vs +92300…)
**Cause:** WhatsApp/Shopify/calls stored bare digits; the UI form + CSV stored the typed `+E.164`; lookups were exact-string with no unique constraint. A manual/CSV contact never matched the inbound one → two contacts, two chats.
**Fix:** canonical digits-only phone on every write (`canonContactPhone`) + variant lookups (`phoneVariants`) everywhere; 409 on duplicate create; `/contacts/duplicates` + transactional merge to clean existing rows. Follow-up: unique index once prod is deduped.

## [Contacts] CSV import: every row "invalid" from Excel / half-imported files
**Cause:** no BOM handling (`\uFEFFphone` header), exact-case headers only, `0300…` rejected, and a malformed row threw out of the `for await` → 500 after earlier rows were committed.
**Fix:** rewritten importer (BOM strip, `;` detect, relaxed parsing, aliases, local→international phones, per-row errors, batched writes, background run > 2000 rows).

## [Contacts] JSON_TABLE tag names came back as "?" for emoji tags
**Cause:** a `JSON_TABLE` string column without an explicit charset can fall back to a non-utf8mb4 charset. **Fix:** declare `tag VARCHAR(100) CHARACTER SET utf8mb4 PATH '$'` (`ContactsService.distinctTags`; it also falls back to an in-process count if JSON_TABLE errors). Note: seeding emoji via the Windows `mysql` CLI also stores `?` — seed through Prisma when testing.

## [Growth / Ad Report] audit fixes (Nov-2026, Growth rebuild)
The old `/ad-report` had these defects; each is fixed by the Growth module (see CLAUDE.md "Growth module"):
- **Refresh did nothing** — it enqueued a sync then re-read the same 5-min cache key. Fix: per-tenant data version in every cache key, bumped after each sync/build (+ `growth.updated` socket).
- **"Synced X ago" lied** — `meta_ads_sync_last_at` was stamped at enqueue. Fix: `last_attempt_at` / `last_success_at` / `last_error` per account.
- **"Net = delivered & kept" included unfulfilled + in-transit COD** and returns counted only on `received_at`. Fix: one lifecycle per order (RTO = received OR returned/failed) + Realized / Pending / Expected (× delivery probability).
- **Funnel stages didn't nest** (cancelled orders' shipments + never-booked `address_issue` counted as fulfilled; delivered+returned double-subtracted; "confirmed" = not cancelled). Fix: exclusive lifecycle CASE + real confirmation.
- **Net margin ÷ gross vs gross margin ÷ net; AOV incl. cancelled; legacy rows mixed in shipping+tax.** Fix: margins ÷ net, AOV non-cancelled, `has_breakdown` coverage.
- **Missing cost → 0 silently, bundles 0; shipping 0 without an invoice; fees hard-coded 0.** Fix: bundle component cost, `units_no_cost` coverage, per-courier shipping estimate, PayFast fee share.
- **Spend currency never converted (hand-typed), ignored the store filter; inventory analytics also labelled store sales with the ad currency.** Fix: currency/timezone read from the platform + daily FX → `spend_base`; store mapping; inventory analytics uses the store order currency.
- **New customers by raw Shopify phone (`+92…` ≠ `03…`), incl. cancelled.** Fix: last-10-digit/email customer key, first non-cancelled order.
- **Trend keys from `String(Date)`** (MariaDB DATE → JS Date) risked weekday-alphabetical order; no zero-fill. Fix: `ymdCell()` normalisation + zero-filled day lists.
- **Stale spend** — insights omit zero rows and the sync only upserted; disconnect kept old spend. Fix: window delete-then-insert; disconnect deletes the account's data.
- **First vs last click impossible** — journey fetched only with a landing site and `utm_campaign` overwritten. Fix: every order's journey → `order_touchpoints` + six attribution models.

## [Ops] mariadbd OOM-killed repeatedly on the shared VPS (found 2026-11-13)
`dmesg` shows the kernel killing `mariadbd` at ~4–4.9 GB anon RSS on 2026-11-10 09:30, 11-12 12:04, 11-13 06:21 and 11-13 12:38 (buffer pool is only 1 GB → per-connection buffers / allocator fragmentation). Box at 40 MB free, swap 100 % used, load ~48, health ~18 s. This is why ClickHouse was NOT deployed with the Growth release. Remediation options: cap MariaDB (`--max-connections`, `tmp_table_size`/`max_heap_table_size`, `sort_buffer_size`, `performance_schema=OFF`), `MALLOC_ARENA_MAX=2` or jemalloc for the mariadb container, a `mem_limit`, and/or move ClickHouse (and later more) to a second small VPS.

**Root cause + fix (2026-11-13):** `information_schema.PROCESSLIST.MEMORY_USED` showed IDLE app connections at 55–141 MB each with 2,431 open prepared statements — Prisma's per-connection prepared-statement cache holding heavy raw analytics queries. Fixed by connection recycling (`max_connection_lifetime=300`, `max_idle_connection_lifetime=60`), smaller per-container pools (web 14 / worker 10), `max_session_mem_used` 640 MB, jemalloc, performance_schema off, `mem_limit` on every CodesApp container, the web/worker split and a host memory alert (CLAUDE.md "Web / worker split"). Available RAM went 40 MB → 4.3 GB; /health 18 s → 0.4 s.


## [Couriers/PostEx] Load sheet "failed" but PostEx actually created it (Sois, 2026-11-14)
**Symptom:** batch #537 (200 parcels) failed with `This operation was aborted`; every retry (#538–541) failed with `PostEx loadsheet generation failed: {}`; 200 parcels sat unpinned in To-dispatch.
**Cause:** `generate-load-sheet` for 200 parcels took longer than the 30s `COURIER_HTTP_TIMEOUT_MS`. PostEx had **already sheeted all 200** (track-order showed every parcel `Booked`, event code 0036 at 10:31 PKT), but we aborted, marked the batch failed and released the parcels. Retries then failed because PostEx won't sheet a parcel twice — and the non-JSON error body was logged as `{}`, hiding the HTTP status. PostEx's public API has **no download-load-sheet-by-id endpoint**, so the PDF can't be re-fetched.
**Fix:** (1) PostEx generate gets its own 110s timeout; worker lease 120→300s. (2) PDF accepted by `%PDF-` magic regardless of content-type; errors now carry `HTTP <status> (<ctype>) — <reason/body>`. (3) **Recovery:** new optional adapter method `listOnLoadsheet` (PostEx = track-order, on a sheet ⇔ `transactionStatus != 'Unbooked'`). On a failed one-shot generate, `LoadsheetService.recoverFromCourier` (waits 15s after an abort) asks the courier; parcels already on a sheet stay pinned, the batch becomes `ready` with the **CodesApp manifest** PDF + an amber note in `error` (original PDF only on the PostEx portal); parcels not on a sheet are released. (4) PostEx `Unbooked` mapped → `ready_for_pickup` (was ~200 unmapped warnings/day).
**Recovering an already-failed run:** just press Generate again for those parcels — the generate fails (already sheeted) and the recovery path turns it into a ready batch.

## [RTO] Returns undercounted app-wide + returned orders lost their value (fixed 2026-11-14)
**Symptoms:** Growth "Returned (RTO)" showed 285 orders / Rs 11.7 lakh while ~4,270 orders had really come back (3,984 were labelled "Cancelled"); Orders analytics "failed", per-courier failed, agent report, order report "returned" and contact panels also undercounted; the physical Returns sheet showed blank values for most November returns.
**Causes:** (1) receiving a return cancels + archives the Shopify order and the parcel ends with status `cancelled`, but every report either checked the order's `cancelled_at` first (Growth) or counted only `status='failed'`; (2) the Shopify order importer + reconcile stored the CURRENT total, which is 0 once an order is cancelled (VOIDED) — any re-import (the 90-day financial backfill run 2026-11-14) wiped 1,577 more returned orders' values (3,571 total since May).
**Fix:** `common/utils/shipment-outcome.ts` (`rtoSql` / `rtoAtSql` / `isReturned`) = the ONE RTO definition (received_at OR status returned/failed), used by Growth lifecycle (return checked BEFORE cancel), orders analytics, agent report, order report and the ContactOrder `returned` flag (contact + PR panels). Importer/reconcile keep `totalPriceSet`/`subtotalPriceSet` for cancelled orders. Data repaired by re-importing `status:cancelled created_at:>=2026-05-01` (3,571 → 9 zero-value orders; the 9 are prepaid orders Shopify itself reports at 0) + Growth full rebuild.
**Rule:** never test `status = 'failed'` or `cancelled_at` to decide a return — use `rtoSql()` / `isReturned()`.

## [Sales] Order drawer lines didn't add up / "Net +28%" inflated (2026-11-14)
- **Symptom:** drawer showed "Subtotal 3,398.30 − Discount 599.70 = Total 3,597.30" (#3001086). Growth "Net sales +28% vs previous period" while Realized was +3.8%. Expected net ~4–6 pts too optimistic for recent weeks.
- **Cause:** Shopify `subtotalPriceSet` is AFTER discounts and the card omitted shipping. Growth compared an unsettled period (returns not back yet) with a settled one. Delivery rates were learned from recent parcels where deliveries resolve in ~4 days but returns take ~14 (survivorship bias); returns (which also set cancelled_at) were double-counted in the confirm rate.
- **Fix:** `common/utils/sales.ts` single definition; drawer `OrderMoney` lines; settled-only rates (`SETTLE_DAYS`), confirm rate = not cancelled before booking; Forecast Model check + "still settling" note. Also ~19k orders had NULL subtotal/discounts (old 90-day one-shot backfill) → resumable `shopify-financials-backfill`.


## [AI] Auto-reply re-asked "which product?" right after the customer said "order kar do" (fixed 2026-11-20)
- Cause: v1 topic manager started a NEW episode on SALES→ORDER_CREATION and re-scoped the transcript to the "order" message — the product discussed seconds earlier vanished.
- Fix: v2 never cuts the transcript (working memory instead); v1 hotfix keeps the episode on sales→order.

## [AI] AI kept replying after a handoff / agent mute; 3 quick messages → 3 replies (fixed 2026-11-20)
- Cause: queued `ai-agent` jobs never re-checked `ai_autoreply` / handoff at run time; no burst merge.
- Fix: all gates re-checked when the job RUNS (`AgentRuntimeService.process`), 5 s burst window + one pending turn per chat (dedupKey), human-reply pause, follow-up job for mid-run messages.

## [AI] "We don't carry that" for products the store sells / policies never found (fixed 2026-11-20)
- Cause: `search_products` and `search_knowledge` dropped every result that didn't share a literal title word with the query (synonyms, Urdu words, "return policy" vs "Exchange & Refunds").
- Fix: rank, never drop; knowledge retrieval has no title filter; manual entries are embedded too.

## [AI] Syncing one store wiped another store's AI knowledge; Woo sync deleted all policies (fixed 2026-11-20)
- Cause: `indexSource` deleted by (company, source_type); Woo called `indexSource('policy', [])`; sync always used the primary store.
- Fix: `ai_knowledge_chunks.store_id` + store-scoped replace (atomic, per-row savepoints in pgvector); Woo skips empty policy lists; per-store / all-stores sync.

## [AI] Tenant could remove the platform spend cap (fixed 2026-11-20)
- Cause: `ai_monthly_cap_cents = 0` meant unlimited and overrode the platform default.
- Fix: cap = super-admin ceiling (per-tenant `ai_admin_cap_cents` ?? platform default) that the tenant can only lower; 0/blank = use the ceiling.

## [AI] pgvector bulk insert silently lost the whole sync (fixed 2026-11-20)
- Cause: one failed INSERT aborted the Postgres transaction; later inserts all failed and COMMIT rolled back, yet `replaceSource` returned true.
- Fix: per-row SAVEPOINT / ROLLBACK TO SAVEPOINT.

## [AI] Prompt cache never hit (fixed 2026-11-20)
- Cause: the stable KB and per-query RAG chunks shared one `cache:true` system block that changed every call (writes billed at 1.25×).
- Fix: stable tenant block cached; per-turn context (clock, memory, retrieved data via tools) uncached.

## [AI] Saving AI settings in super-admin reset the usage-limit policy to "block" (fixed 2026-11-20)
- Cause: controller defaulted a missing `usageLimitAction` to 'block' and the service always wrote it.
- Fix: only fields that were sent are written.

## [Growth] Creatives / campaign ROAS + CPA wrong for duplicated ads (2026-11-20)
- **Symptom:** "Dhamaka existing" showed ROAS 0.68×, CPA Rs 4,641 while Meta reported 30 purchases yesterday; a Rs 4,987 copy of it had 1,154 orders in 30 days vs Meta's 2.
- **Cause:** orders whose UTM carries the ad NAME were resolved through a name → id map that kept only the LAST ad seen; Sois has 25 names shared by 55 ads (copies inside the same campaign / ad set), so whole ads' orders landed on a paused or tiny copy.
- **Fix:** name maps keep all ids; `GrowthFactsService.pickLive()` chooses the copy that was spending in the 7 days before the click. New ads tag ids (`{{ad.id}}`); Opportunities flags shared names. Full facts rebuild re-attributes history.

## [Attendance] Every Sunday marked absent and deducted from salary (fixed 2026-11-21)
- Cause: the nightly sweep created an `absent` row for every member with no record, every day; there was no weekly-off or holiday calendar, so payroll deducted each Sunday.
- Fix: `companies/users.attendance_weekly_off` + `attendance_holidays`; the sweep and payroll only count scheduled work days (`schedule.ts dayKind`).

## [Attendance] Forgotten check-out = full pay, 0 hours, only an admin could fix (fixed 2026-11-21)
- Fix: worker auto-checkout (`auto-checkout.ts`), `checkout_source='auto'`, configurable payroll penalty, member "Fix my day" requests.
- Update 2026-11-27: the check-out was recorded at shift end even when the person left earlier (credit was max(shift end, activity)). Now `creditAt:'activity'` (default) records the real last activity; auto-checkout is off by default with a per-member override.

## [Attendance] Night shifts could not check out after midnight (fixed 2026-11-21)
- Cause: check-out looked up "today's" row and shift length was `max(0, end − start)` = 0 for 22:00–06:00.
- Fix: check-out uses the member's open row; `shiftMinutes` wraps; `workDayFor` assigns small-hours punches to the previous day.

## [Attendance] Office-network lock bypassable with a fake X-Forwarded-For (fixed 2026-11-21)
- Cause: `trust proxy: true` makes `req.ip` the LEFT-most XFF entry, which the client controls; a `10.0.0.0/` entry also matched every IP.
- Fix: `clientIp(req)` (right-most hop / verified Cloudflare) + stricter `ipInAllowlist`. Same fix applied to `SuperAdminIpGuard`.

## [Team chat] One broadcast message caused ~N² requests (fixed 2026-11-21)
- Cause: every recipient reloaded the thread list on `dm.message`, marked read, and every read fanned `dm.read` to every member, each of whom reloaded again; the server also ran N sequential upserts per send.
- Fix: coalesced list reloads, other members' reads don't reload your list, server-side read fan-out throttle, batched membership insert + per-process memo.

## [Team chat] Attachments downloaded as `.bin` (fixed 2026-11-21)
- Cause: `MediaService.extFromMime` fell back to `bin` for docx/zip/txt.
- Fix: `saveBuffer(…, originalName)` keeps the uploaded file's extension; links carry `download`.

## [Commissions] Re-clicking "confirm" counted a second confirmation; reordered carts erased the earlier agent's credit (fixed 2026-11-21)
- Fix: the `order_attributions` ledger (unique per order + kind); `markOrderConfirmed` writes agent_activity only on the first confirm; `reserve()` records the creator before reclaiming a stale fingerprint row.

## [Attendance] Auto-absent never ran in prod (fixed 2026-11-21)
- Cause: the sweep only ran when an external scheduler called `/cron/attendance/daily-sweep`, and that entry was never added to the VPS crontab (0 system-marked absent rows ever).
- Fix: the worker runs the sweep hourly (`AutoCheckoutService`); only tenants that use attendance; never earlier than 2026-11-20.

## [Courier statements] Leopards statement filed under the wrong date/month (fixed 2026-11-21)
- **Symptom:** an uploaded Leopards Cheque Detail statement showed the wrong statement date (e.g. 11 Aug shown as 8 Nov) or none, so it sat in the wrong month (history, monthly rollup, Courier payments statement date).
- **Cause:** `LeopardsInvoiceParser.parseDate` used `new Date(s)`. Leopards prints Pakistani DAY-FIRST dates; JS reads `11/08/2026` as US MM/DD (8 Nov) and `11-08-2026` as invalid (NULL). Same bug hit each row's booking date.
- **Fix:** explicit day-first parser (DD/MM/YYYY, DD-MM-YYYY, ISO, DD-Mon-YYYY), anchored to noon UTC; fallback to the date inside the invoice number (`20260811-…`). Migration `20261124000000_leopards_statement_dates` re-dates existing non-rollup Leopards statements from their invoice number. Rollups built before the fix may need re-generating for the affected months.

## [Courier statements] M&P marked delivered-no-COD parcels as paid in Shopify (fixed 2026-11-21)
- **Symptom:** an M&P IBFT report lists DELIVERED parcels with COD 0 (72 of 244 on the 2026-11-21 file). The app treated every delivered parcel as paid, so applying settled them, marked COD orders PAID in Shopify and archived them — even when their cash wasn't in that transfer, and they dropped out of Pending payments.
- **Fix:** `paid` = COD > 0; delivered-COD-0 → prepaid check against `shopify_orders.total_outstanding` at reconcile. Prepaid → settled; else `deliveredUnpaid` → marked delivered only. Statements uploaded (not applied) before the fix keep the old classification — re-upload them.

## [WhatsApp] Tenant receives no inbound messages and no delivered/read ticks (fixed 2026-11-23)
- **Symptom:** Bin Ali (company 9) onboarded on 2026-11-22, webhook verify passed, outbound templates sent, but zero inbound messages ever and every outbound stuck at `sent`. No webhook POSTs in the logs at all.
- **Root cause:** the WABA had no subscribed app (`GET /{waba_id}/subscribed_apps` → `{"data":[]}`). Meta only delivers webhooks to apps subscribed to the WABA; setting the callback URL and passing the GET verify does not subscribe it. Our onboarding never made the `POST /{waba_id}/subscribed_apps` call, so every tenant using their own Meta app could hit this.
- **Fix:** subscribed Bin Ali's WABA by hand, then added `WabaSubscriptionService` (auto-subscribe on token/WABA save, 6-hourly worker sweep, Settings card with "Fix now"). Old receipts are not resent; only events after the subscription arrive.

## [PayFast statements] Gateway statement PDF shows "—" for courier invoice numbers (fixed 2026-11-26)
- **Symptom:** the PayFast (gateway) settlement PDF and View modal showed no Invoice column / "—" for orders that do have `shopify_orders.courier_invoice_number`.
- **Cause:** invoice numbers were snapshotted into `payment_settlements.batches` at UPLOAD time. A statement uploaded before the courier invoice file was imported (or before invoice-import was enabled) kept null forever; the PDF and view read only that snapshot.
- **Fix:** `PayfastSettlementService.withLiveInvoiceNumbers` resolves invoice numbers live from the order mirror (by `orderGid`) in `generatePdf` and `getSettlement`; snapshot is fallback only. Still hidden when `invoice_import_enabled` is off. Re-download the PDF to pick them up (download always regenerates).

## [Orders] Edited order booked with the OLD items / COD / address (fixed 2026-11-26)
- **Symptom:** an order's items (or address) were edited in CodesApp, Shopify showed the edit, but the courier booking and slip still carried the pre-edit items, COD amount or address.
- **Causes (three):** (1) a fulfilment cancelled in Shopify flips the shipment to `cancelled` but kept its tracking number; on re-book `claimShipmentTx` reused the row and the booking job skipped the courier call because a tracking number existed — the OLD consignment shipped. (2) The REST webhook mapper and the GraphQL import/reconcile used each line's original `quantity` (and `total_price`), so after an edit they wrote the pre-edit cart back into the mirror; booking reads COD + items from the mirror. (3) Address edits had no booked-shipment guard, so an address changed after booking never reached the courier.
- **Fix:** shared `common/utils/order-lines.ts` (current quantities, removed lines dropped, current money for open orders) in every mirror writer; booking takes items + COD from live Shopify (`getOrderForBooking`, gid-checked) and heals the mirror; re-booking a cancelled row clears its courier leg (and best-effort cancels the old consignment); items AND address are locked once a courier holds the parcel (address-issue rows stay editable). Orders already booked with stale data must be cancelled and re-booked.



## [Google] Google syncs stop after exactly 7 days ("invalid_grant") (known gotcha, 2026-11-27)
- **Symptom:** Google Ads / YouTube connections work, then a week later every sync fails with "Google sign-in was revoked or expired" (`invalid_grant`).
- **Cause:** the Google Cloud OAuth consent screen is in **Testing**. Refresh tokens for sensitive scopes (`adwords`, `youtube.force-ssl`) issued to a Testing app expire after 7 days.
- **Fix:** OAuth consent screen → Publish app (Production). Then reconnect each account once (old tokens stay dead). Verification is separate: until Google verifies the app, users see an "unverified app" warning (100-user cap), but tokens no longer expire.

## [Google] Google Ads developer token no longer exists (2026-11-27)
- **Finding:** Google retired Google Ads API developer tokens on 2026-09-09. API access is now an access level on the Google Cloud project (Test → Explorer → Basic → Standard), managed at Cloud Console → Google Ads API → Overview. The old API Center token page only shows a notice.
- **Fix:** `GOOGLE_ADS_DEVELOPER_TOKEN` is optional (header sent only when set); Google is "available" with just the OAuth client id + secret. CodesApp's project `codesapp-516010` applied for Explorer on 2026-11-27; Basic needs brand verification of the project first.

## [Orders] Order shows "Cancelled" in CodesApp but is open + unfulfilled in Shopify (fixed 2026-11-28)
- **Symptom:** #60046 (Sois) showed a cancelled shipment while Shopify had the order open and unfulfilled. The agent's address-issue flag was lost.
- **Cause:** booked with Rocket (CN 1245148221) → agent pressed Cancel booking (Rocket cancel + Shopify unfulfil, row deleted) → flagged Address issue (new row, `address_issue`). Then (1) the courier status sync's `getFulfillmentTracking` fell back to the CANCELLED fulfilment (`fs.find(SUCCESS) ?? fs[0]`) and back-filled its dead CN + fulfilment gid onto the new row, and (2) a `fulfillments/update status=cancelled` webhook for that old fulfilment ran `cancelShipmentForOrder`, which matched every non-terminal row of the order — including the `address_issue` one — and set it `cancelled`.
- **Fix:** `getFulfillmentTracking` never uses a CANCELLED/ERROR/FAILURE fulfilment. The fulfilment-cancel webhook now passes the fulfilment gid: it skips `address_issue` rows and rows carrying a different fulfilment gid. An ORDER cancel still cancels every row. #60046's row was restored to `address_issue` and the dead CN + fulfilment gid cleared (2026-11-28).

## [Analytics] Any role could read company sales/cost/usage from the API (fixed 2026-11-28)
- **Symptom:** `AnalyticsController` had only `AuthGuard('jwt') + TenantGuard + ModuleGuard` — a member / finance / HR user could call `/api/analytics/orders`, `agent-orders`, `conversation-cost`, `usage`, `ad-attribution` directly (the UI hid them, the API did not).
- **Fix:** class `RolesGuard` + `@Roles(...INBOX_ROLES)`, money/plan/cost routes `PRIVILEGED`. Any new analytics route inherits INBOX_ROLES; mark money routes PRIVILEGED.

## [Billing/Dashboard] Usage bars showed the plan cap, not the super-admin override (fixed 2026-11-28)
- **Symptom:** a tenant with `contact_limit_override=50000` on a 25k plan saw "41,230 / 25,000" (over 100%) on the dashboard and billing page.
- **Cause:** `AnalyticsService.usage()` and `BillingService.getSubscription()` read `subscription.*_limit` directly instead of `resolveEffectiveLimits`.
- **Fix:** both use `resolveEffectiveLimits`; `getSubscription` also returns `planLimits`; the dashboard's Plan & access card marks overridden limits "Custom · plan N".

## [Dashboard] Order flow query took minutes (fixed 2026-11-28)
- **Symptom:** `GET /api/dashboard/manager` took ~140 s for Sois; the `orderFlow` section alone was ~190 s.
- **Cause:** `shopify_order_messages` had no index on `shopify_order_gid`, so a per-order `EXISTS` on it scanned all ~39k rows for each of ~9k orders. A derived-table rewrite was no better (MariaDB BNL-joined two key-less derived tables).
- **Fix:** shipments via correlated `EXISTS` (unique `(company_id, shopify_order_gid)` index), confirmations via `IN (SELECT …)` (materialised once), plus migration `20261201010000_order_messages_gid_index`. 2.4 s on the same data. Never join derived tables on a gid without a key; check `EXPLAIN` for `BNL join`.

## [UI] Dark-mode colours showing on the light theme (fixed 2026-11-28)
- **Symptom:** pale/low-contrast text (e.g. light-green links on white cards) for users whose computer is in dark mode while CodesApp is set to Light.
- **Cause:** `tailwind.config.ts` had no `darkMode`, so Tailwind used the default `'media'` — every `dark:` class (188 of them) followed the OS, not the app theme (`lib/theme.ts` toggles a `.dark` class).
- **Fix:** `darkMode: 'class'`. Never remove it.

## [Dashboard] Courier scorecard showed 1% for every courier (fixed 2026-11-28)
- **Cause:** `/shipments/performance` returns `deliveryRate` as a 0–1 fraction; the dashboard treated it as a percent. Multiply by 100 when displaying.

## [Dashboard] Ad spend counted one extra day (fixed 2026-11-29)
- **Cause:** `DashboardService.adSpend` turned the range instants into days with `toISOString().slice(0,10)` (the UTC day). The frontend sends tenant-midnight instants, and for UTC+ tenants (PKT) midnight is the previous UTC day, so "Today" summed yesterday + today and every period (and the comparison window) started a day early. ROAS was understated.
- **Fix:** `dashboard-math.ts tenantDay(at, tz)` (unit-tested) converts each instant to the tenant-local day before querying `ad_insights_daily.date` (which holds tenant-local days). Never slice an ISO string to get a tenant day.

## [Inbox] Pin cap stuck after a chat was reassigned (fixed 2026-11-29)
- **Symptom:** an agent got "You can pin up to 3 chats" with fewer than 3 pins visible; the hidden pin could not be removed (Unpin → 404).
- **Cause:** a pin outlived the agent's access. Reassigning the chat to another agent hid it from the agent's list (pool RBAC), but the `conversation_pins` row still counted toward the cap, and `/unpin` ran `assertConversationAccess` first.
- **Fix:** `/unpin` no longer needs access; `setPinned` prunes pins the user can't see before counting (in a locked transaction); `assign`/`reassignConversations` drop agents' pins on moved chats; suspend/delete removes the member's pins.

## [Meta social] Turning off Facebook & Instagram didn't stop DMs (fixed 2026-11-29)
- **Symptom:** super-admin switched `meta_inbox` off for Sois, but a Facebook message still arrived in the inbox.
- **Cause:** only the 5-min pull sync checked the grant. The webhook push (`handleWebhook` → `handleMessaging`) checked just the Page's status and owner; the Page stayed subscribed in Meta, so pushes kept landing.
- **Fix:** `handleMessaging` / `handleComment` drop events when the grant is off; sends, private replies and the list are gated too; the grant cache is invalidated across web + worker over Redis.

## [Security] One tenant could inject WhatsApp messages into another (fixed 2026-11-29)
- **Cause:** the keyed webhook route verified the signature with the tenant's OWN app secret but then routed by the payload's `phone_number_id` across all tenants.
- **Fix:** drop any change whose number belongs to a company other than the key's (`keyCompanyId`), like the social path already did.

## [Security] Locked roles received customer messages over the socket (fixed 2026-11-29)
- **Cause:** every socket joined `company:{id}` and unassigned-chat messages were emitted there, so finance/HR/creative users got message content (and inbox sounds).
- **Fix:** chat events go to `company:{id}:inbox` (INBOX_ROLES only). Order-drawer chats use `chat.watch`.

## [Inbox] Messages lost / unread double-counted on webhook retries (fixed 2026-11-29)
- **Cause:** the webhook answered 200 before saving the job (a DB blip lost the message for good), and inbound handling bumped `unread_count` before inserting the message, so a retry or a parallel duplicate counted twice.
- **Fix:** enqueue before 200 (500 on failure); insert the message first and apply unread/window only on a real insert.

## [Inbox] Double sends + bare 500s on Meta errors (fixed 2026-11-29)
- **Cause:** `client_id` was stored but never checked, so a double click / retry / notification reply sent twice; Meta rejections bubbled up as a plain `Error` → "Internal server error" with no failed row.
- **Fix:** unique `(company_id, client_id)` + lookup before sending; `MetaApiError` + `mapMetaSendError` → clear 4xx with a code and a stored failed row.

## [Inbox] Sends felt slow (fixed 2026-11-29)
- **Cause:** every Graph call opened a new TLS connection (Node's global agent drops idle sockets after 5 s), ~8 sequential DB reads ran before Meta was called and ~5 writes after it before the reply/socket event; statuses shared a queue lane with inbound media downloads and slept 1.5 s for unknown ids.
- **Fix:** shared keep-alive agent, 60 s send-setup cache, parallel reads, early `message.sent`, background metering/webhooks, `message-status` queue, delayed re-queue for unknown statuses, hot queues polled first.

## [Templates] Templates with a media header never sent (fixed 2026-11-29)
- **Cause:** no code anywhere built HEADER parameters; only body variables were sent, so Meta rejected media-header / header-variable templates (132012) and the inbox picker had no URL-button field.
- **Fix:** `template-components.ts buildHeaderBody` + picker fields for header link / header variables / button link ending.


## [UI] Avatars (and other helper colours) rendered with no background (fixed 2026-11-29)
- **Symptom:** inbox list / Team pins avatars showed white initials on nothing (light) or bare initials (dark); only green ones worked.
- **Cause:** `tailwind.config.ts content` scanned only `src/app`, `src/components`, `src/pages`. Class names that live only in `src/lib` (avatar palette in `lib/avatar.ts`, status tones in `lib/tickets.ts`, `lib/pr.ts`, `lib/content.ts`, …) were purged; `bg-green-700` survived only because it is also used in a component.
- **Fix:** content now also scans `src/lib`, `src/context`, `src/hooks`. Keep Tailwind class strings inside scanned folders.

## [Tickets] Any role could book a replacement parcel; double-click booked two (fixed 2026-11-29)
- **Cause:** `ShipmentsController` has no class-level `RolesGuard`, and the replacement routes had none either — member/finance/HR/creative could read a ticket's customer address and book a real courier parcel (and WhatsApp the customer), bypassing the ticket pool rule and the tickets module. `book()` booked at the courier, then inserted with `#R{count+1}`; two concurrent clicks booked twice and the second insert failed on the unique gid, orphaning a consignment.
- **Fix:** `@Roles(INBOX_ROLES, 'fulfillment')` + module + pool check in `requireTicket`; one in-flight booking per ticket + a 60 s duplicate window (409); synchronous ref guard in the modal.

## [Tickets] Ticket order "1042" didn't find order "#1042" (fixed 2026-11-29)
- **Cause:** the inbox form / AI stored the number without `#`; `loadOrderMirror` matched `order_name` exactly → no replacement prefill, no line items, gid fell back to `ticket:{id}#R1`, no inventory movement.
- **Fix:** `normalizeOrderName` on every write + `orderNameVariants` lookup (both spellings + `order_number`).

## [Tickets] Customer replies never reached the ticket after AI v2 (fixed 2026-11-29)
- **Cause:** only the legacy v1 agent wrote customer turns/photos to the ticket timeline; v2 and human-run chats wrote nothing, so `awaiting_customer` tickets sat until someone looked.
- **Fix:** `TicketHooksService.onCustomerMessage` from both inbound paths (WhatsApp + FB/IG).

## [Dashboard] Hero chart + Orders analytics chart showed "Invalid Date" (2026-11-29)
- Cause: `AnalyticsService.ordersTrend` day buckets used `DATE(...)`; Prisma returns a JS `Date`, so `String(r.bucket)` became "Sun Nov 22 2026 …" and the frontend's `slice(0,10)` produced garbage.
- Fix: bucket = `DATE_FORMAT(..., '%Y-%m-%d')` (a string); the hero chart also parses any format. Rule: raw-SQL date buckets sent to the frontend must be `DATE_FORMAT` strings, never `DATE()`.
- Also: brief money now carries the currency; "oldest unread waited" only counts chats inside the 24 h reply window (week-old unread chats showed 159 h).

## [Dashboard] "Today −32.8% vs previous period" while today was ahead (2026-11-29)
- Cause: `/analytics/orders` compared a partial window with the equal-length window just before it — "today 00:00–15:00" vs "yesterday 09:00–24:00" (yesterday's busiest hours).
- Fix: `DashboardDto.prevFrom/prevTo` (explicit compare window, must end ≤ `from`). The dashboard sends like-for-like windows (`compareRangeFor` in `manager-home.tsx`): Today = yesterday to the same time, Month = same days last month, 7D/30D = equal window before. Any new "partial period" compare must pass an explicit window.

## [Orders] Delivered + paid parcels received as returns; returns flipped back to delivered (fixed 2026-12-06)
- **Symptom:** Sois #48420 (and 7 more, Rs 26,894) was delivered and its COD settled by the courier, then scanned in on the Receive page as a return: marked failed, customer blacklisted, order cancelled. Separately 7 received returns were later promoted to delivered + settled by a statement apply, and 3 short-paid orders were marked fully paid.
- **Cause:** `processReturn` had no status guard (only `bulkReceive` checked); statement apply promoted any matched line regardless of `received_at`; apply marked every matched line paid even when `codMismatch` said the courier paid less.
- **Fix:** shared `couriers/return-rules.ts` guard (409 `NOT_A_RETURN`, owner/admin force), statement apply holds received-back parcels (`heldConflicts`) and leaves short-paid lines unpaid; `/orders/review` lists the old damaged rows for a person to fix.


## [Couriers] Failed / not-yet-delivered parcels booked as DELIVERED (fixed 2026-12-06)
- **Symptom:** Rocket #59901 showed "Return Out For Delivery" on the portal but sat in Courier payments → Delivered, waiting for settlement. Prod had 5 such unsettled parcels: Rocket #59901, #60025, #60563 (raw "Delivery Failed") and TCS BRF-1990, BRF-1972 (raw "Scheduled for the next delivery cycle (SD)").
- **Cause:** two "anything with *deliver* = delivered" catch-alls. (1) `RocketAdapter.mapStatus` ended with `includes('deliver') → delivered`, and its failed-attempt list had no "fail" → "Delivery Failed" = delivered. (2) The status sync's `normalize()` (used whenever an adapter throws Unmapped — Trax/PostEx/M&P/TCS pulls) also mapped any `/deliver/` text without a guard word to delivered; TCS code SD was not in `CODE_MAP`, so it reached that guesser. Delivered is terminal → never re-polled, so the mistake stuck. Also "Return Out For Delivery" was checked against `out for delivery` before the return rule.
- **Fix:** only the completed word `\bdelivered\b` counts (Rocket + `normalize`); unknown "delivery …" wording now throws / returns null (parcel left as is). Rocket: return rules before out-for-delivery, "fail"/"unsuccess"/"not deliver" → attempted. TCS `SD` → in_transit. Rocket times are Pakistan time (`parseRocketTime`) — they were stored 5 h late. The 5 parcels were reset to in_transit (delivered_at + mirror delivered cleared) and re-synced. Tests `rocket.adapter.spec.ts`, TCS spec.
- **Follow-up (same day):** after the reset, #60025/#60563 went back to delivered within a minute — a Shopify `fulfillments/update` webhook still carried `shipment_status=delivered` (the echo of the old wrong DELIVERED push) and `syncShipmentDelivery` applied it (attempted → delivered passes the forward-only rule). Fix: a parcel with a tracking number whose courier is connected (`courier_credentials.is_active`) takes its status ONLY from the courier; Shopify echoes are ignored. The status sync's Shopify `displayStatus` fallback likewise only runs for couriers we can't pull. Rocket's live tracking then: #60025 "Delivery Failed", #60563 "Refused Due to Order Cancellation".

## [Couriers] Rocket statuses frozen since 12-Dec — sync silently deduped forever (2026-12-16)
- **Symptom:** Sois Rocket parcels stopped moving to Delivered; 434 sat at "Out for Delivery"; courier status check (incl. manual Sync) did nothing for company 3. Log: `enqueue deduped on dedup_key=courier-status-sync:3` every tick, no `Status sync (company 3)` line after 12-Dec 16:09.
- **Cause:** a deploy restarted the worker mid-sync. The orphan reaper (`JobQueueService.reapOrphans`, also `CronMaintenanceService.cleanupOrphans`) marked the job `failed` (max_attempts 1) but did NOT clear `dedup_key` — unlike a normal terminal failure. The UNIQUE dedup key then made every later enqueue a no-op. Rocket has no webhooks, so nothing else updated those parcels. (Would only have freed when the 30-day purge deleted the row.)
- **Fix:** both reapers set `dedup_key = NULL` when they fail a job. One-off: `UPDATE jobs SET dedup_key=NULL WHERE status='failed' AND dedup_key IS NOT NULL` (3 rows: the sync + 2 old send-media).
- **Rule:** any code path that moves a job to `completed`/`failed` must clear `dedup_key`.
- **Same day:** Rocket moved its public tracker to `https://portal.rocketcourier.pk/track/<tn>` (booking reply `data.tracking_url`). `COURIER_TRACKING_URL.rocket` updated — every link (Shopify fulfilment, WhatsApp tracking, AI, drawer, PR, replacements) reads it.

## [Couriers] Rocket parcels handed to another courier stop updating (fixed 2026-12-17)
**Error message:** `No shipment found for rocket tracking KI7551719986 (company 3).` (also `LE…`, long-number refs)
**Cause:** Rocket hands some parcels to a partner courier and the parcel gets a NEW tracking ref. Rocket used to send a separate reroute event (`old_shipped_ref` → `current_shipped_ref`, handled by `handleRocketReroute`), but from early Dec-2026 it stopped arriving. Later pushes carried only the new ref → matched no shipment → ~20 parcels frozen "in transit" since 5–9 Dec.
**Fix:** every Rocket push carries Rocket's own order id `orders`, which survives the handover. `ShipmentTrackingService.relinkRocketByOrderId`: an unmatched Rocket push looks the shipment up by `courier_ref` = order id (or `raw_last_webhook.orders`, last 120 days), and only when exactly ONE matches it re-points `courier_tracking_number` to the new ref (`last_courier_status_raw = rerouted:old->new`) and processes the status. Every matched Rocket push also stamps `courier_ref` = order id. Stuck parcels heal on their next push.
**Date:** 2026-12-17

## [Growth] "Ads are selling products that are running out" never showed (error 1267) — 2026-12-20
- **Symptom:** the stock opportunity (`stock:ads`) never appeared for any tenant; the app log showed bare `prisma:error … Code: 1267 Illegal mix of collations (utf8mb4_uca1400_ai_ci) and (utf8mb4_unicode_ci) for operation '='` with no query text.
- **Cause:** `GrowthOpportunityService.stockRules` joined `shopify_orders.shopify_order_gid` (uca1400) to `growth_order_facts.order_gid` (unicode_ci) without COLLATE; the caller swallows the error (`.catch(() => [])`).
- **Fix:** COLLATE utf8mb4_general_ci on both sides + a 9-day window on the order so the un-indexed compare stays small.
- **How it was found:** MariaDB `sql_errlog` plugin (`INSTALL SONAME 'sql_errlog'`, on in prod since 2026-12-20) writes every failing statement to `/var/lib/mysql/sql_errors.log` inside `codesapp-mysql`. Read it first whenever Prisma logs an error without SQL. (Error 1158 lines there are normal connection recycling.)
- **Rule:** tables in prod have two collations (see `information_schema.TABLES`); any raw join on a string column across tables needs COLLATE on both sides.

## [Orders] Order arrives with no address, city or phone (Bin Ali BRF-2262) — 2026-12-23
- **Symptom:** one order showed blank address, city and phone while every other order of the store was fine.
- **Cause:** the product had "Physical product" switched off in Shopify (`requiresShipping: false`), so checkout collected only a billing address (`shippingAddress: null`). CodesApp read only the shipping address.
- **Fix:** `common/utils/order-address.ts` `deliveryAddress()` falls back to the billing address in the webhook, import, booking, templates and item editor. The tenant should still switch "Physical product" on.

## [Growth] Attributed sales higher than real sales, Google Ads credited with nothing (2026-12-23)
- **Symptom:** workspace 9 had 313 credited orders for 248 real ones; workspace 3's Google Ads showed 0 orders against 61 claimed.
- **Cause 1:** the facts build joined `shopify_order_messages`, one row per confirmation message, so an order with 3 messages was credited 3 times.
- **Cause 2:** Shopify's visit history returns landing pages without their query string. The gclid / ttclid was only in the order's `landing_site`, which was ignored whenever visit history existed. Google Ads orders were filed under Organic search.
- **Cause 3:** visits coming back from the store's own checkout, and Shopify's literal referrer text "direct", were counted as Referral.
- **Fix:** one message row per order, `mergeLandingSite()`, own-host and placeholder referrers = Direct. The nightly full rebuild (or Connections → Rebuild) repairs history.
- **Check:** `SELECT order_gid, SUM(credit) FROM growth_attribution WHERE model='last' AND win=28 GROUP BY 1 HAVING SUM(credit) > 1.01` must return nothing.

### [Orders] Ad attribution "Total value" shows 0 with orders listed (2026-12-28)
- Cause: the ad scope looked the order up through `pending_order_hashes.order_gid`, which is NULL for orders the shopper placed on the store.
- Fix: value comes from the mirror row already joined as `sord` (`netOrderSql('sord')`), hash total only when there is no mirror row.

### [Shopify] Abandoned-cart webhook 500 `shopify_abandoned_checkouts_company_id_checkout_token_key` (2026-12-28)
- Cause: Shopify sends checkouts/create and checkouts/update together; both passed the lookup, the second insert hit the unique key. Nothing was lost (Shopify retries).
- Fix: catch P2002 and use the row the other delivery made. Prisma `upsert` is NOT atomic on MariaDB, so it would not have fixed this.

### [Public pages] Dark boxes behind inputs and courier logos on a light page (2026-12-28)
- Cause: staff with the dark theme on. After sign-in the app also sets `data-design` on `<html>` on public pages, so the generated dark rules (`html[data-design='new'].dark …`) beat a normally scoped rule.
- Fix: `.ou.ou.ou` / `.nkr-root.nkr-root.nkr-root` resets in `outside.css` and `design-new-tracking.css`. Test public pages signed in AND dark, not only signed out. Customers always get light.

### [New design] Courier logo covered the Book button on the phone Orders card (2026-12-28)
- Symptom: on phones the courier picker on an order card shrank to 30px and its logo spilled over Book.
- Cause: `design-new-orders.css` defined `.nko-cpick` twice: the courier picker, then the Abandoned carts tick box (added in 32336e5a). The later rule won everywhere.
- Fix: the carts tick box is now `.nko-ctick`. Before adding a class to an area stylesheet, grep that file for the name.

### [Growth] Forecast page showed stopped campaigns as spending, and month-end 30-50% off early in a month (2027-01-01)
- Cause 1: the simulator averaged each campaign's last 14 ROWS, not days. A stopped campaign has no new rows, so its old spend stayed "now" for 60 days (47% of the spend shown on Sois). Status and store were never used.
- Cause 2: the forecast extended a 28-day slope, so the days after one sale event pulled the whole next month down.
- Cause 3: the page's net still held returns to come, while the target card counted them: two different month-ends side by side.
- Fix: calendar days + stopped list (`campaignSpend`), level-only forecast with a measured range, one net figure.
