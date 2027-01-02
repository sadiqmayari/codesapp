# PROGRESS.md — CodesApp Build Tracker
> Update this file at the end of every session using the handoff summary.
> Claude Code reads this to understand what exists before starting work.

---

## 2027-01-03 — Targets moved under Marketing plan
- Targets is now a tab in Marketing plan. Where that module is on, the Growth tab is gone and old links open the new place. Workspaces without the module keep Targets in Growth. Same data, no migration.
- Super-admin: the Marketing plan switch now sits right under Growth.

## 2027-01-02 — Marketing plan, stage 5: organic reach from Meta
- The reach goal can fill itself from the connected Facebook and Instagram accounts. Settings decide which of Meta's three numbers counts (people without ads, views without ads, people with ads) or that it stays typed (default). The scorecard shows all three per account and month.
- Migration `20270119000000_social_reach` (auto-applied). Tests: `npx jest -c jest.unit.config.js reach-math`; the service was also run against a throwaway database, and the questions to Meta against the live accounts.
- Not included: TikTok (CodesApp has no permission for organic numbers) and YouTube (its views mix in ads). Accounts on CodesApp's own Meta app need App Review for the two insight permissions.

## 2027-01-02 — Marketing plan, stage 4: weekly review, reasons, actions
- New Review tab: sales against the daily pace, split into parts that add up to the difference; products behind, ad cost over plan, short stock, stopped campaigns, unprepared campaigns, posts on quiet days, missing reach and learnings; competitor changes.
- Actions with a person and a date, made from a reason or by hand.
- Every Monday at 9:00 the review is stored and mailed to owners and admins (can be switched off).
- Growth Lab, Ask Growth and the Claude connector read the plan. Scorecard and calendar download as CSV.
- Migration `20270118000000_marketing_review` (auto-applied). Tests: `npx jest -c jest.unit.config.js "marketing-plan|plan-gap"`; the services were also run against a throwaway database.
- Not built: AI rewording of the summary (rules text is used), plan card on the Dashboard. Next: stage 5 (automatic organic reach).

## 2027-01-02 — Marketing plan, stage 3: calendar and campaigns
- New Calendar tab: campaigns beside Pakistan's 2027 occasions, as a year and as a month with planned content, broadcasts, posts and office days off.
- One campaign shows six steps (plan, brief, content, stock, live, result), what belongs to it, suggestions to add, and sales on its days against the days before.
- Extra sales typed on a campaign change the daily pace of the target. Broadcast and post forms warn on quiet days. Reorder shows unit targets.
- Migration `20270117000000_marketing_calendar` (auto-applied). Tests: `npx jest -c jest.unit.config.js marketing-plan`; the service was also run against a throwaway database.
- The agency's 22 campaigns are not loaded: the owner checks them first. Next: stage 4 (reasons, actions, Monday review).

## 2027-01-02 — Marketing plan, stage 2: scorecard and learnings
- New module "Marketing plan" (super-admin switch, off by default): six weighted goals a month with Hit / Close / Miss, month and year score, details per brand, learnings per person, settings for weights, limits, owners and the sales figure.
- Months close on the 5th of the next month; owner or admin can open them again.
- Content pieces can carry a brand. Content and PR roles see percentages, never rupees.
- Migration `20270116000000_marketing_scorecard` (auto-applied; fills the first approval date of existing content). Tests: `npx jest -c jest.unit.config.js scorecard-math`; the service was also run against a throwaway database.

## 2027-01-02 — Marketing plan, stage 1: targets per brand and per product
- New page Growth → Targets for owner, admin and marketer: a 12-month grid per brand (gross or net), ad budget, reach and content targets, a fair share per day, unit targets and ad budgets per product, stock shortfalls, changes with undo.
- Brands are product lists over one or more stores. The brands' net sum is the workspace's one sales target, which Growth and Dashboard already read.
- Ads that open no product page get a suggestion from the orders they brought; a person confirms.
- Migration `20270115000000_brand_targets` (auto-applied). Tests: `npx jest -c jest.unit.config.js target-plan`; the service was also run against a throwaway database.
- Next: stage 2 scorecard + learnings, stage 3 calendar + campaigns, stage 4 weekly review. Waiting on the owner: is Rs 850M gross or net, product targets, content split per brand.

## 2027-01-01 — Growth Forecast: simulator, forecast and coach fixed
- "Try a budget" lists running campaigns only, at their real spend over the last 7 days. Stopped campaigns moved to a closed list with why, when they last spent and what they brought back. Follows the store filter; shows the ad account; profit counts product cost, delivery and fees.
- Month forecast: new formula without a trend line, a measured range, and the real error of past months on the page. One net figure, same as the target card.
- Coach: no scaling advice on campaigns with under 14 days of data; tips follow the store; recent pace works on the 1st of a month.
- No migration. Tests: `npx jest -c jest.unit.config.js "forecast-math|growth-sim|target-math"`.
- Not built yet: plan to reach the target, sending simulator changes to Campaigns, sale-day calendar.

## 2027-01-01 — Edit order: money fixes and a new form
- Discounts and added bundles in an item edit now charge the right amount (see ERRORS).
- New "Edit order" form, also used by the Orders board: one card per product or bundle, take an item out of a bundle, line totals, problems shown on the item, new total always in view, one Save for items, address, note and tags.
- Bundles can be added, raised and re-added. Cancel and Archive moved to the order page's ⋯ menu.
- Order page totals add up after an edit. Product search accepts full names with "-" or "|".
- Migration `20270114000000_order_bundle_groups` (auto-applied). Tests: `npx jest -c jest.unit.config.js order-edit`.
- Not live-verified yet: editing an order that has a coupon or a whole-order discount.

## 2027-01-01 — Dashboard per store, second round
- Dashboard cards (courier cash, target, ads, delivery) no longer wait for the stock calculation, which went from 13-17 s to 0.3 s with identical results.
- The sales strip on the Orders page follows the store filter.
- Courier payments (Couriers owe) and courier performance have a store filter and keep the store picked on the dashboard. Actions that touch every store are hidden while one store is picked.
- Phones show "Your stores" as a side-by-side table for 2 or 3 stores.

## 2027-01-01 — Dashboard per store
- Workspaces with 2 or more stores get a store switch on the dashboard (All, or one store) and a "Your stores" card that puts the stores side by side: net sales and change, orders, to confirm, ready to book, delivered %, cash with couriers, ad spend. Both designs.
- One store picked: sales, parcels, courier cash, delivery, target and ads are that store's, and the links open Orders filtered to it. Chats, tickets, stock and team stay for the whole workspace and say "All stores".
- No migration. Workspaces with one store see no change.

## 2026-12-31 — Replacement parcel form layout
- Items in "Send new" / "Collect old" stay inside their box, so the quantity buttons and "Same as sending" can be used again. Full product names show.
- New ticket and parcel forms: the buttons sit in the dialog's own footer, nothing scrolls out below them.

## 2026-12-31 — "Attendance tracked" off now really switches attendance off
- A person switched off no longer sees the Attendance tab, the check-in chip or leave requests, and the server refuses their check-in. Managers keep the team's attendance screens.
- Locked roles (marketer, finance, creative…): plan price, plan usage warnings, AI settings and the store connection are now refused by the server; "Share chat / order" is hidden in team chat when they can't open them.

## 2026-12-31 — Absence cut per person for Relaxed and Flexible staff
- Person form → Work hours → "Cut pay for absent and half days", shown only for Relaxed or Flexible hours. Off (default) = full pay. Unpaid leave is always cut.
- Migration `20270113000000_member_cut_absence` (auto-applied). Replaces the two workspace switches that were live for a short time.

## 2026-12-31 — Two new roles: Employee and Performance marketer
- **Employee:** attendance only (check in/out, leave, own payslips). No team chat, no business data. Owner, admin or HR can add one.
- **Performance marketer:** Growth, Growth Lab and Competitors. Creates ads and changes budgets with no spend limit. Does not see chats, orders, product cost or profit; connections, Growth Lab limits, broadcasts and store edits stay with owner/admin.
- Migration `20270112000000_roles_employee_marketer` (auto-applied). Tests: `npx jest -c jest.unit.config.js profit access roles-modules`.

## 2026-12-30 — Sending API
- Any tenant's own website or app can send WhatsApp templates and one-time codes from its workspace's number, with its own key. First user: the Yummy Gummy quiz (`/api/public/otp`).
- Settings → Sending API: keys, test send, last messages, developer guide. Granted per workspace in super-admin, off by default.
- Not live-verified yet: a real code through Meta (waits for the `yg_quiz_code` template).

## 2026-12-30 — Turning ads on, and dollar budgets
- First ad from the library turned on for real (Meta, $5 a day).
- Fixed: the "Turn on" bar and the Campaigns table did not show newly made ads.
- Fixed: budgets of dollar ad accounts were labelled in rupees in Campaigns, the review and Activity, and the monthly estimate mixed the two.

## 2026-12-30 — Creatives library: one card per video
- The same video on Instagram, Facebook, TikTok and YouTube is one card with all its apps on it, and counts once. On the real library: 653 posts of the last 90 days became 330 cards.
- An ad on TikTok or YouTube now uses the post already there (keeping its likes and views) instead of sending the video again.
- "Different video?" splits a wrong match.
- Name and links carry over between the platform forms, suggested ad text ends at a sentence, and Google campaigns keep the typed name.

## 2026-12-30 — Creatives library: fixes after the first live test ads
- One test ad per platform made live, all switched off.
- Ads uploaded in Ads Manager are now matched to posts by picture; ads that show no post of ours are counted on their own line.
- Pixel, TikTok account, Page, logo and business name are no longer guessed from the first row; pixels are always shown; budget examples fit the currency; saves and reach are read again.

## 2026-12-30 — Creatives library step 4: Google Drive
- Files from the Content board join the library as "Ready, not posted", and "Add from Google Drive" opens Google's own file chooser for anything else in Drive. Each can become a new ad on Facebook + Instagram, TikTok and YouTube.
- Picked files stay private and are never changed or deleted.
- Needs: Google Picker API switched on in the Google Cloud project. Next: first live tests of all four steps.

## 2026-12-30 — Creatives library step 3: YouTube
- The channel's public videos join the library, play in YouTube's player and run as ads through Google Ads. Facebook and Instagram videos can be sent to YouTube, unlisted and off the shop's own channel.
- Fixed: the full Google form put country and language of YouTube campaigns in the wrong place.
- Next: first live tests (Meta, TikTok, YouTube), then Google Drive files.

## 2026-12-30 — Creatives library step 2: TikTok
- The shop's TikTok videos join the library, play inside CodesApp and run as ads as they are. Facebook and Instagram videos can be sent to TikTok as new ads (only as ads, never on the TikTok profile). Tick Facebook + Instagram and TikTok together: each gets its own budget and form.
- Made in the background, switched off, with Undo.
- Next: first live test on TikTok, then YouTube.

## 2026-12-30 — Growth → Creatives library (step 1: Instagram + Facebook)
- Creatives now opens on a Library: coverage %, a shelf of post pictures per category (faded = no ad yet), Facebook posts beside Instagram ones, days waiting, the tenant's own categories and product types (suggested from captions). The old Creatives page is "Ad results"; the Posts tab moved in.
- Videos play inside CodesApp, straight from Meta to the browser.
- Next: first live test (read posts, play, one ad from an Instagram post and one from a Facebook post), then TikTok, YouTube, Google Drive.

## 2026-12-29 — Growth → Posts: run existing Instagram posts as ads
- New tab beside Campaigns: the shop's own posts, strongest first, next to the running campaigns. Put a post (tap or drag) into a new campaign, a new ad set of a running campaign, or an existing ad set. One ad, on Instagram and Facebook together, from the post itself.
- Made switched off, logged in Activity with Undo; turning on asks first and can turn off the weakest ad there. Optional rule warns when an ad loses money.
- Next: first live test on Meta (which post numbers the token may read, one ad made from a post).

## 2026-12-29 — Campaigns: one ad account at a time
- New design: platform tabs and one card per ad account above the table; pick a card to see only that account. "All" shows a block per account with a subtotal, or one ranked list.
- Create campaign opens on the picked platform and account. Edit rights are checked per account. With a store picked, other stores' campaigns no longer appear.
- The builders no longer keep a pixel (Meta, TikTok) or video (TikTok) from another ad account.

## 2026-12-29 — TikTok ads: first live test and fixes
- Tested on Sois: campaign create works (switched off), city search works. Blocked: pixel, TikTok account and video lists (app scopes missing), so a full ad could not be created yet.
- Sales ads now use TikTok's Upgraded Smart+ endpoints; everything is created switched off; copies get a fresh start time; daily budgets show; the builder says why a list is empty; made-up identities and city exclusion removed.
- Later the same day: both permissions approved, SoisLife-Ad V1 reconnected, and the first full ad ("TEST CodesApp", switched off) was created from CodesApp. Ads go to the TikTok placement only; budgets under Rs 1,000 a day are caught in the page; a refused try no longer leaves an empty campaign.
- Next: test turning on / budget edits, video upload, and reconnect the other two TikTok accounts.

## 2026-12-29 — PayFast: payouts listed twice in the summary
- The importer ignores an exact repeat of a payout line when the payments are in the transaction file once, keeps the exact split for that day and shows an amber note. Split moved to `payfast-batches.ts` with unit tests.

## 2026-12-28 — New design, twelfth pass (rest of the public pages, phone bars, missed Orders views)
- Rebuilt for everybody: privacy, terms, data deletion, partner sign-in / apply / portal, creator (PR) form, app-connection page (`components/outside/pages.css`). Words of the legal texts and all form logic unchanged.
- Rebuilt for the new design: Orders → Courier performance, Replacements, Needs review. They had been missed because the Orders page branches per view and these three had no branch.
- Phone status bar and bottom strip follow the page, theme and design (`lib/browser-bars.ts`); they were a fixed old green. The old design keeps its green.
- Courier logos keep a white plate on the dark theme.
- Still colours and shared parts only: create-order dialog, onboarding, Growth YouTube, invoice print.

## 2026-12-28 — Payroll: absent and half days paid for Relaxed and Flexible
- Members on Relaxed or Flexible timing get full pay for absent and half days (still counted). Unpaid leave still deducts. Hint added in the person form.

## 2026-12-28 — Attendance: grace minute fix
- A check-in in the second half of the last grace minute (e.g. 09:15:45 with 15 min grace) was marked late. Minutes are now rounded down (`schedule.ts`), with a unit test.

## 2026-12-28 — New design, eleventh pass (public pages, for everyone)
- Owner said yes: landing `/`, sign-in and the bare `track.codentra.pk` page rebuilt in the parcel-slip look for everybody (no switch). The pages reached from sign-in (register, forgot, reset, verify email) got the same frame; all form logic unchanged.
- New `components/outside/` (`outside.css` prefix `ou-`, `frame`, `stage`, `samples`, `auth`). `feature-slider.tsx` deleted.
- Kept for search and AdSense: metadata, JSON-LD, section ids, server-side prices, status guide + FAQ text, the same two ad units on track.
- Not touched: privacy, terms, data deletion, partner pages, PR form, invoice print.

## 2026-12-28 — New design, tenth pass (chat report)
- `/analytics` rebuilt for the new design as "Chats and messages" (`components/new/chats/chat-report-new.tsx`). It never showed sales, so the menu entry "Sales report" under Money became "Chat report" under Chats.
- Today: the "Report" link beside Net sales opened this chat page; it now opens the Order report (`/orders/analytics`).
- Shared: `components/analytics/chat-dashboard-types.ts`, hook `useAdChats` in `ad-attribution.tsx`. Old design unchanged.

## 2026-12-28 — New design, ninth pass (order report, carts, orders from ads)
- Orders analytics, Abandoned carts and Ad attribution rebuilt for the new design (`components/new/orders/{report-new,carts-new,ad-orders-new}.tsx`, styles at the end of `design-new-orders.css`). Pages keep all state, requests and dialogs; old design unchanged (photo compare identical).
- Shared pieces: `components/orders/orders-analytics-types.ts`, `cartLines`/`parseItems` in `lib/orders.ts`. Mock `order-reports.mjs`.
- Still only restyled: Sales report (`/analytics`).

## 2026-12-28 — New design, live check of 85 pages and fixes
- Live sweep on a workspace that uses the new design: every page at laptop (1366) and phone (390) width, checked for sideways overflow, cut or squeezed text, endless loading and script errors.
- Fixed (new design): AI profile industry cards overlapped on phones; Forecast budget sliders ran off the card; hidden labels stretched the document and gave a second scrollbar (Contacts); loss sentence on Profit and loss; break-even text cut on Campaigns; squeezed comparison text on Orders analytics and "Select N stale" on Abandoned carts.
- Fixed (both designs): Ad attribution "Total value" was 0 for orders placed on the store (it only read the created-in-CodesApp row); abandoned-cart webhook returned 500 when Shopify sent create and update at the same moment.
- Orders analytics, Abandoned carts and Ad attribution are only restyled, not rebuilt.

## 2026-12-28 — New design, eighth pass (tracking page + super-admin theme)
- Customer per-order tracking page follows the store's design switch (public API field `design`); new view `components/new/tracking/track-order-new.tsx`, styles `design-new-tracking.css` (`.nkr-root`). Old page unchanged for stores on the old design (photo compare: only clock times differ).
- Super-admin: fourth theme "Parcel slip" in the theme picker (`sa-parcel.css`), default theme unchanged (photo compare identical on 6 screens). Tables become cards on phones in that theme.
- Fixed in the theme before release: client page ran off the phone screen; Sales autopilot + Creative studio had no page padding.
- Not done, waits for the owner's yes: landing, sign-in, bare track.codentra.pk front page.

## 2026-12-28 — New design, seventh pass
- Own new-design views for Roles & access, Facebook & Instagram, Competition, Stock settings and the Knowledge base dialogs.
- Checked: tsc, lint, build, 45 new-design photos + 9 legacy before/after pairs (unchanged apart from the new deep links).

## 2026-12-28 — New design, sixth pass
- Item sheet Stock + Batches tabs, attendance Settings tab and its dialogs, Settings sections one by one (WhatsApp, stores, order messages, courier sheet, AI pages, account).
- Checked: tsc, lint, build, 65 new-design photos + 17 legacy before/after pairs (unchanged).

## 2026-12-28 — New design, fifth pass
- Rebuilt the screens that were only restyled: Ask Growth, single-campaign sheet, the three new-ad builders as step-by-step wizards (state moved into shared hooks used by both designs), Connections leftovers, stock item sheet Pricing / Ledger / Details, Settings shared parts + courier grid cards on phones.
- Checked: tsc, lint, build, 93 new-design photos + 14 legacy before/after pairs (only clock times differ).

## 2026-12-28 — New design, fourth pass
- New-design views for the last skinned screens: Competitors (7 pages), Growth rules / playbooks / activity / connections, Ask Growth answers, Growth Lab memory / competitors / brand / settings tabs, bots + webhooks forms and delivery log, content dialogs + post composer. Inspector and ad builders restyled by hooks.
- Checked: tsc, lint, build, 83 mock photos (phone, laptop, dark, legacy unchanged). Legacy design untouched.

## 2026-12-23 — Billing address fallback on orders
- Orders with no shipping address (product not marked physical in Shopify) now use the billing address and phone. Found on Bin Ali BRF-2262.

## 2026-12-23 — New design, third pass + fixes
- New-design views for Team (contests, person profile, attendance settings, person form) and Stock / Tickets / Contacts (analytics, new product, new PO, ticket report, groups card, dialogs).
- Fixes: orders table hover gap, order page address on phones, settings menu shown twice, stretched loading spinner on Webhooks, stretched switches.

## 2026-12-16 — Redesign preview (look only, live app unchanged)
- Every screen of the app redrawn, mobile first, as a clickable preview with an invented shop: https://claude.ai/artifact/N6QZLACYpwBCuoRCgs2RnT (private to the owner). Look "Parcel slip", menu in 5 places, first screen per role, light + dark.
- Source in `design/redesign-preview/` (not part of the build or deploy): `KIT.md` guide, `build.mjs`, `check.mjs` (every screen at 4 widths + all app pages covered), `tools/jobs.mjs` (ten everyday jobs).
- NEXT: owner says yes or what to change; then a separate plan rebuilds the real app area by area.

## 2026-12-12 — Meta app live + Connect with Facebook + WhatsApp coexistence
- Meta app "CodesApp" (1899296380732173): WhatsApp App Review approved, app published; Messenger / Instagram / Pages use cases added (not reviewed); two Facebook Login configurations created (WhatsApp 1887359479278872, Page+Instagram 1423536282959478). Details: `META_APP_SETUP.txt`.
- Built "Connect with Facebook": WhatsApp Embedded Signup v5 (onboarding page + Settings → WhatsApp) and Page/Instagram login (Settings → Facebook & Instagram). Old own-app setup unchanged.
- Built WhatsApp coexistence: messages sent from the Business app phone, past-chat history (180 days) and contact names come into CodesApp. Migration `20261227000000_meta_connect`.
- TO SWITCH ON: VPS env `META_APP_ID`, `META_APP_SECRET` (CodesApp app secret), `META_VERIFY_TOKEN`, `META_WA_CONFIG_ID`, `META_SOCIAL_CONFIG_ID`; then in the Meta app set the WhatsApp (and Page/Instagram) webhook callback to `https://apps.codentra.pk/webhooks/meta` with the verify token and subscribe the fields listed in CLAUDE.md. Then test on our own number/Page and record the Messenger/Instagram review videos.

## 2026-12-09 — Attendance GPS check-in (office location lock)
- Tenant saves office sites (point + metres) in Team → Attendance → Settings → Office location (GPS); per-member switch "Must be at office location". Check-in passes on office WiFi OR GPS inside a site; check-out from anywhere.
- Each GPS check-in stores lat/lng, accuracy, metres from the site, site name, plus code and (background, OpenStreetMap) street address; admins see it as a map card on the Today board + grid day edit, members on their chip / My attendance.
- Permissions-Policy now allows geolocation for our own pages. Migration `20261223000000_attendance_gps` (auto-applies). Preview: https://claude.ai/artifact/8osA6vD8rzdqiVA6ox1XhW
- Refused check-ins are saved (where, distance, why) and shown on the Today board + a last-7-days list.
- Per-person locations: each member can be tied to some office locations (default all); deleting their only location falls back to all. Office WiFi still counts at any location.
- Not built: selfie at check-in, WiFi networks tied to locations.

## 2026-12-01 — DEX (Daraz Express) as the 8th courier
- Daraz Open Platform ERP app "CodesApp" (AppKey 506678) created; EPIS Logistics API wired: book (consign), ready-to-ship at loadsheet, AWB label, cancel, shipper advice (reattempt), tracking pull (history) + GLOBAL push webhook `/webhooks/couriers/dex` (api-token, routes by tracking number / eposSellerId).
- Tenant connects with an OTP from DEX + pickup details (Settings → Couriers → DEX). Migration `20261212000000_courier_type_dex` (enum only, auto-applies).
- PENDING from DEX IT: full status list (map is by meaning until then), `platformName` + warehouse solution codes, meaning of `eposSellerId`, sandbox. Owner must set `DARAZ_APP_SECRET` in the VPS `.env`.

## 2026-12-01 — Inventory v3 (CodesApp owns stock + FIFO cost) + inventory audit + repeating expenses
- Audit found: 108/170 Sois items untracked in Shopify (stock −18,194), sales never reduced CodesApp stock while returns added to it, store webhooks rejected for every tenant (wrong signing secret, silent 401), COGS used today's cost for past months, cross-workspace item ids accepted, double-receive, count double-counting, ledger history deleted with a listing. All fixed.
- Built: FIFO batches + frozen cost per parcel at booking, holds for unbooked orders (ready to sell), push-only store sync, opening count (starts stock, switches Shopify tracking on, keep selling at 0), dated costs, reorder planner (one formula, auto-drafted POs), stock alerts v2 (days of cover, cooldown, snooze, expiry, back-in-stock WhatsApp), nightly stock snapshots, product analytics v2 (item-grouped, batch-cost margins, lost sales, stock age, ads), dashboard stock tile + brief, Growth "ads on products running out", AI "only N left".
- Repeating expenses: start date editable (missing months filled); a generated row can't move to another month. Sois agency bill set to start May 2026.
- Migration `20261211000000_inventory_v3` (auto-applies). Mockups: https://claude.ai/artifact/W2sdCUg28zV2erA5dvu513
- NEXT for Sois: do the opening count (Inventory → Counts → Start the opening count), set suppliers + lead times, then purchases go through POs. Store webhooks: if Shopify stock/product updates still fail, paste the custom app's API secret key in Settings → Stores.

## 2026-12-01 — Google AdSense on public tracking pages
- Two responsive AdSense units on `/track/<slug>/<orderId>` (after the order summary, after Tracking). Config from server env `ADSENSE_CLIENT` / `ADSENSE_SLOT_TOP` / `ADSENSE_SLOT_BOTTOM`, returned as `ads` on `GET /api/public/track/...` (null = no ads). Per-tenant switch `companies.tracking_ads_enabled` (NULL = on) via super-admin `PATCH /api/super-admin/clients/:id/tracking-ads` (audited) + client-page card. `/ads.txt` (Next route, from env), robots allows `Mediapartners-Google` on `/track`.
- LIVE 2026-12-01: publisher `ca-pub-2796841497159367`, units top `5893441490` / bottom `1715357482` set in VPS `.env`; codentra.pk added + verified (ads.txt + meta tag on the codentra.pk site) and review requested. PENDING: Google site approval (ads stay blank until then); EEA/UK consent message in AdSense Privacy & messaging.

## 2026-11-29 — Super-admin Customers (registry v2) audit + fixes
- Data: one phone key per person using each workspace's own country (foreign numbers no longer get +92); LTV/orders sum every phone spelling with the shared net/kept rule (+ gross, returns, cancels, first order); returns/cancels re-snapshot via a 15-min worker sweep; empty values never overwrite known ones; bulk contact writes synced; `shopify_orders (company_id, phone)` index (snapshots were full-tenant scans). Snapshots now run on queue `customer-registry`.
- Rebuild in the panel (check first) replaces the retired backfill/dedupe scripts (backfill used the old key + gross).
- List/export: stable paging (id tie-break), phone search finds 0300…, filters (workspace, deleted, has orders/repeat, returns, city, last order), stats endpoint, CSV with BOM + formula guard + truncation flag + audit + rate limit.
- New: person view across workspaces + Erase (data-deletion requests). Page redesigned (KPIs, filters in URL, sortable headers, returns, side sheet).
- Migration `20261207000000_customer_registry_v2` (auto-applies). Audit page: https://claude.ai/artifact/7cdvSsyivGdc5mVhk73vyD
- After deploy: run Rebuild → Check, then Rebuild (re-keys old `+92…` rows to digits and merges).

## 2026-11-29 — Plans, signup, landing + codentra.pk audit
- Billing: free plans no longer get Rs 0 invoices that auto-suspend them (repair endpoint `void-zero`); every amount shown in the plan's own currency (AI converted at invoice time); setup fee charged on the first invoice; MRR per currency.
- Plans: validated editor (currency picker, 0 = unlimited, readable errors), included modules per plan (tenant override still wins), default signup plan, archive, client count, broadcasts as a plan flag, direct "Change plan" on the client page, plan-request approve with plan picker + note, tenant can withdraw a request; caches cleared everywhere on any change.
- Signup: default plan + transaction, plan picked on pricing carried through, UTM/referrer saved, email-verified stamp, resend link, clear login messages, activation blocked until the email is confirmed (Activate anyway option), "account is on" email; rate limits on all auth routes; security headers.
- Landing: server-rendered with live pricing, nav anchors, current module list, works-with strip, FAQ, contact, legal footer; new /privacy, /terms, robots, sitemap, OG image, 404/error pages.
- codentra.pk: /codesapp product page with live pricing + signup links, CodesApp in header/footer, contact-form leads copied into Codentra's CodesApp workspace (signed), legal pages point to the app's policies.
- Migration `20261206000000_plans_signup_audit` (auto-applies). Preview: https://claude.ai/artifact/8D5ZRh3Q61SL1CFd4VK5A6
- PENDING (ops): set `PUBLIC_LEADS_SECRET` + `PUBLIC_LEADS_COMPANY_ID` (+ optional `SALES_WHATSAPP`) in the VPS `.env`, same secret as `CODESAPP_LEADS_SECRET` in codentra.pk's `.env`; point the Meta app privacy/terms URLs at apps.codentra.pk/privacy + /terms; run `void-zero` dry-run then apply; deploy the codentra.pk repo.

## 2026-11-29 — Ticket parcels card upgrade
- Ticket cockpit "Parcels for this ticket": two choice cards (Re-ship / Replacement, Suggested by ticket type) open the form in that mode; booked parcels show courier logo, kind, status, progress incl. "Old item back", tracking copy, reference, sent/collect/COD, Label/Track/Full tracking; explains when no courier is connected. No migration.

## 2026-11-29 — Ticket forms redesign
- New ticket form (type cards + keys 1–8, order cards, open-ticket warning, chat photos, SLA priority, notify switch + message preview), Missing-item re-ship form (tick what was missing), Replacement swap form (Send new / Collect old lanes, photo, Trax rule up front), courier cards with Suggested + coverage, price-difference COD, parcel summary + customer message preview. Backend: `notifyCustomer` + `attachMessageIds` on ticket create, `suggested` courier + line-item photos in the replacement context. No migration.

## 2026-11-29 — Support tickets audit + overhaul
- Security: replacement booking/context routes were open to every role (member/finance/HR could read customer addresses and book parcels) — now inbox roles + fulfillment, tickets module required, agent pool rule enforced. Agents no longer see tickets assigned to another agent. Assignee must be an inbox teammate.
- Bugs: double-click on Book replacement no longer books two parcels; ticket order "1042" now matches "#1042" (prefill, items, inventory); AI can't open tickets when the module is off and only uses valid types; inbox chip hidden when the module is off; "added to the open ticket" instead of a false "Ticket created"; high priority sorts first; replacement returns no longer blacklist the customer.
- Wiring: full activity log for every change; customer replies/photos land on the ticket and flip Awaiting customer → In progress; live updates (`ticket.updated`) + alerts (assigned to you / AI opened / customer replied); customer messages from per-workspace templates (ack, replacement, re-ship); booking sets the outcome per kind; outcome required to close; first-response time.
- UI: Tickets page (Mine/Unassigned + counts, priority/AI/channel, filters, bulk, CSV, Report tab), cockpit (assignee dropdown, editable fields, recent chat + photos), Contacts 360 rows open tickets, Settings → Tickets (messages, SLA per priority, auto-close).
- Migration `20261205000000_ticket_audit` (additive, auto-applies). Preview: https://claude.ai/artifact/RzwFtpZYQHAs7Pkrajm3Y2

## 2026-11-29 — App lock countdown banner
- Members with "Lock app after shift end" now get warned before the logout: amber banner 10 min before (Check out now / Hide), red from 5 min, centre countdown box in the last minute (Check out & log out / Log out now), then the existing server lock logs them out. `myToday` returns `appReopensLabel`. No migration.

## Current Status

**Facebook & Instagram posts + setup checklist (2026-11-28, latest):** migration `20261203000000_social_posts` (auto-applies). Module grant `social_publish`.
- `/content/posts`: compose, publish now or schedule to Pages + Instagram (photo, album/carousel, video/Reel), retry failed, cancel/edit scheduled. Approved Content items get "Publish to Facebook & Instagram".
- Settings → Facebook & Instagram shows a live setup checklist (permissions by feature, Page subscription, Instagram access).
- PENDING: grant Sois `social_publish`; regenerate the token with `pages_manage_posts` + `instagram_content_publish`; first real test post only after the user approves.

**Facebook Messenger + Instagram DMs + FB/IG comments (2026-11-28, latest):** migration `20261202000000_meta_social_channels` (auto-applies). Module grant `meta_inbox` (+ `social_comments` for comments).
- Uses the tenant's own Meta app (same as WhatsApp, same callback URL). Settings → Facebook & Instagram: paste a system-user token, switch Pages on (CodesApp subscribes them).
- Messenger + Instagram chats in the main inbox (channel filter + badges), reply text/media within 24h, echoes from Business Suite, read ticks, ad referrals. No templates/calls/bots/AI on these chats yet.
- FB Page + Instagram comments arrive by webhook on /comments; reply, hide/unhide, Reply privately (opens a chat). 14-day backfill on enable / Check now.
- PENDING: grant Sois `meta_inbox` + `social_comments`, connect the Page, add the Page + Instagram webhook subscriptions in the Sois Meta app, live test DM + comment round-trip.

**Finance role — A-List + Returns tabs (2026-11-28, latest):** frontend only, no migration.
- `/finance` now has tabs Payments · Dispatch lists (A-List) · Returns (`?tab=`). A-List tab = read-only loadsheet batches by day with Loadsheet PDF + A-List downloads; Returns tab = the returns-received history (PDF/CSV per day/range) without Scan. `/orders/returns` now renders the shared `ReturnsHistoryView`; its custom range uses the tenant clock.

**Dashboard v3 — role-aware command centre (2026-11-28, latest):** migration `20261201000000_dashboard_layout` (auto-applies).
- Owner/admin: navy hero (net sales, monthly target ring, intraday vs yesterday, rules-based brief), Needs you now (unread + wait, confirm, shipper advice, book, old tickets), Business health KPIs with sparks, order flow + leaks, live activity, chats-by-hour heatmap + first-reply time, team today, courier scorecard, return hotspots, Plan & access with every super-admin override marked "Custom", Customise (per user + team default).
- Agent: "Next up" chat, own queue, my chats, my day vs 30-day average, commission / leaderboard / attendance when granted. No company money.
- Security: analytics API role-gated (was open to every role). Billing + usage now show effective (override) limits.

**Attendance auto-checkout — per tenant + per member, off by default (2026-11-27, latest):** migration `20261130000000_attendance_auto_checkout_user` (auto-applies).
- Briefly removed, then brought back under control: tenant switch (off unless saved), per-member Company default / On / Off, and a "Record the check-out at" choice — **last activity in the app** (new default; fixes wrong late check-out times) or shift end.

**PayFast statements accurate + returned orders keep their items (2026-11-27):** no migration.
- PayFast: refunds/deductions from the summary deducted (+ refund rows shown in their payout), UNIONPAY lot fixed, exact payout split, per-order WHT adds up, PKT transaction dates; preview shows refunds + "not matched" payouts. Sois 10–25 Nov file now matches PayFast's net to the rupee (was Rs 11,252.93 over).
- Orders: cancelled / fully-refunded orders mirror their ORIGINAL items again (returns sheet + restock picklist were blank since 2026-11-26); worker re-reads affected orders once on boot.

**UI audit — contact drawer overlap, double attendance, overlays (2026-11-26, latest):** frontend only, no migration.
- Inbox thread header now sizes to its own width (ResizeObserver): with the contact drawer open it collapses to Info + ⋮ instead of spilling over the drawer; chips/progress bar only when roomy; thread column clips.
- Attendance shown once: reminder bar removed, navbar chip carries the check-in / shift-over / app-lock nudges (amber + pulse); admin toasts kept (headless `attendance-admin-toasts.tsx`).
- One overlay z-scale (popovers 98 above order drawer/sheets/modals; softphone 96; bulk/save bars 30; mobile sidebar 50); call bar docks top in chat threads on phones; incoming call card clamped + below toasts.
- Navbar bell + account menu → anchored popovers (fixed covering navbar under banners / account menu under page content); mobile navbar trimmed; usage banner pulses icon only.
- City autocomplete, inbox label filter, replacement product search → anchored popovers (no clipping in modals); `dvh` modal heights; inventory new-product save bar above tab bar; header flex-wrap (content, tickets, calendar); knowledge table scrolls.

**Attendance follow-ups + mobile dropdown audit (2026-11-26):** migration `20261127000000_attendance_followups` (auto-applies). Preview: https://claude.ai/artifact/NXGqiw8CaXWXsNfdBcYb4w
- New timing mode **Relaxed** (fixed shift + grace, never marked late, no late deduction; overtime/early leave still apply) beside Fixed and Flexible hours.
- Auto-checkout now credits the later of shift end and the last app activity (heartbeat every ≤5 min while checked in) → extra hours count as overtime (`auto_activity`).
- Optional **lock app after shift end** (+ buffer): login/refresh/every request refused until the next check-in window; owner/admin/HR and flexible staff exempt; days off never locked; open tabs signed out; 15-min warning.
- Office IP lock → **named office networks** with "Add the network I'm on", label shown to staff ("On Office WiFi 2"); legacy CSV still read.
- Mobile: shared anchored popover (clamp + flip + scroll); fixed ~11 menus that ran off phones (attendance chip, orders date/sync/confirm/items/customer, message menu, thread kebab, Growth tooltip/columns, contacts More).

**TCS auth update (2026-11-26, latest):** TCS now issues a Bearer token directly. Connect TCS form = Bearer token · Username · Password · Account no · Cost center (+ service code / pickup details; Client ID/Secret moved to a collapsed Legacy section that generates the bearer once). Environment/sandbox removed (production only). Connect validates the bearer token (dummy tracking) and the login (e-com token) without booking, then stores the e-com token + expiry encrypted (`TcsTokenStore`); 401 "Invalid access token" re-mints once. Booking now always sends `middlename` "-", `costcentercode` and `skus[]`. Old Client-ID-only saves show "Reconnect required". Tokens/passwords masked in errors. No migration.

**TCS courier — 7th courier (2026-11-23, latest):** migration `20261126000000_courier_type_tcs` (auto-applies; enum only). Built from TCS's E-COM API guide + its live Swagger specs (the PDF shows GET bodies; the real API takes query params).
- Book (single + bulk queue), cancel/unbook, TCS label PDF per parcel (`print/label`, layout picked in Settings), in-app dispatch manifest (TCS has no loadsheet API), tracking timeline + status sync (no webhooks — pulled on the courier sync schedule), shipper advice (`shipperadvice/*`, ids resolved by name), city list seeded from TCS (`citylistbycountry`), cost centers prefill the pickup block.
- COD: statements are FETCHED from TCS by invoice number (`booking/paymentinvoice`) into the normal preview → apply flow (Courier payments → statement → pick TCS).
- Lost-reply guard: a booking timeout is NOT auto-retried (TCS has no lookup by order ref) — the error tells the agent to check the TCS portal first.
- Outside bookings (2026-11-26): parcels booked in the TCS portal (order fulfilled in Shopify without tracking) are matched to orders by reference from `inquiry/cnbulkinquiry` on every courier sync and get a TCS shipment row + tracking (shared-account safe).
- Pending: live verification with the tenant's production creds (status-code list, cost centers, one real booking + cancel).

**Inventory v2 (2026-11-22, latest):** full audit + rebuild of the inventory module. Migration `20261125000000_inventory_v2` (auto-applies). Preview: https://claude.ai/artifact/QScstyXHzTHCMHvbtt43fS
- Fixed: returns restocked twice (CodesApp + Shopify cancel), multi-location stock corruption, "Push changed" writing stale stock back, detail Save resetting stock, edits lost during a running push, sync silently capped at 2,000 products / reverting pending prices, orphan rows after removing a store, same product in two stores counted twice in stats/analytics/Growth COGS.
- New: master items + shared stock pool across stores (linked by SKU → barcode → title), per-location levels, ledger single writer, store webhooks per location, hourly reconcile, Woo stock; catalogue board + item sheet, ledger, conflicts review; stock counts (blind, scan), transfers, CSV import, suppliers, purchase orders + receiving (landed + weighted-average cost), reorder suggestions; create products + Active/Unlisted/Draft/Archived pushed to stores; selling guards (create-order, item editor, AI), waitlist + back-in-stock, alerts + webhooks + daily digest, shelf on pack/picklist.
- Sois: bootstrapped (178 listings → 170 items, 8 products shared across both stores via Head Office). Tenant sells below zero, so "allow selling when out of stock" defaulted ON. Not built: ads-OOS alert (needs ad↔product mapping), Woo product edit.

**Roles audit + HR manager + super-admin module grants (2026-11-21, latest):** migration `20261123000000_roles_hr_module_grants` (auto-applies: `hr_manager` enum, `users.token_version`, grandfathers module grants into `companies.feature_overrides`). Preview: https://claude.ai/artifact/V5aM79ah2faofcGQERytro
- Fixed: locked roles reaching inbox/contacts/broadcasts/bots/templates/tickets/calls/AI APIs; admin able to demote/suspend/delete another admin; sessions + sockets surviving suspend/role/password change; JWT_SECRET placeholder fallback; member delete leaving leave requests/thread memberships/pack/content refs.
- New role `hr_manager`: Team module admin (attendance, leave, payroll, commissions) + Settings → Team members (non-privileged roles only). Never sees/edits admin pay or own pay (masked rows + 403). Socket room `company:{id}:hr`.
- Super-admin Modules card (registry-driven): growth (+ publish ads), attendance (+ payroll), commissions, pack, calls (+ seat cap), leaderboard, couriers, tickets, content, pr, inventory. Enforced by `ModuleGuard` + `@RequireModule`, schedulers skip switched-off tenants, tenant nav updates live (`company.modules.updated`), blocked pages show "not enabled". Audited.
- One role vocabulary (`common/auth/roles.ts` + `frontend/src/lib/roles.ts`); `(app)/layout` 7 redirect effects → one `lockedAccessFor` rule in nav-config.

**Team module v4 — audit + auto-checkout + payroll runs + commissions + pack station (2026-11-21, latest):** migration `20261122000000_team_v4` (auto-applies). Plan + mockups: https://claude.ai/artifact/5am1R67WawmFJUr4m7ci1g
- Audit fixed ~60 issues across attendance, payroll and team chat (server-side check-in window, weekends/holidays no longer marked absent, night shifts, spoofable office-IP lock, self-approval, races, validation, tenant-clock times, CSV safety, broadcast request storm, `.bin` files, stuck optimistic bubbles, older messages, typing, presence across nodes).
- Auto-checkout (worker, 10 min) + flexible staff on a required-hours target with a navbar timer chip instead of the all-day bar.
- Payroll v2: work calendar, proration, paid/unpaid leave, OT rules + cap, statutory deductions, adjustments, Draft → Approved (locked snapshot) → Paid, member payslips + PDF.
- Commission engine: one attribution ledger (created/confirmed/booked/dispatched/packed/returned) with history backfill, plan builder (per unit / % / slabs / target bonus / team pool, earn on placed/confirmed/delivered, returns reverse) with live preview, my-earnings card, flows into payroll.
- Pack station `/orders/pack` (scan → checklist → packed by/at).
- Team UI rebuilt into `components/team/attendance/*` (Today board, My attendance calendar, Daily grid, Summary, Requests, Payroll, Commissions, Settings with one save bar).

**CodesApp logo — "Growth C" (2026-11-20, latest):** NO backend change. Concepts: https://claude.ai/artifact/Dgz7gY84NJ7JNtw1z169gE (user picked C).
- New favicon set (`src/app/icon.svg`, `apple-icon.png`, `favicon.ico`), PWA PNGs (`public/icons/`, maskable included; manifest updated), brand kit in `public/logo/` (SVG + PNG, outlined wordmark, 1024 Meta app icon).
- Shared `components/brand/codesapp-logo.tsx` used on login, register and the landing header (replaced the plain "CodesApp" text / generic chat icon).

**Meta Tech Provider — App Review prep (2026-11-20, latest):** NO migration, NO backend change. Runbook: https://claude.ai/artifact/JtbbxNVQ6siUVfnktNiwmV
- New public page `/data-deletion` (`frontend/src/app/data-deletion/page.tsx`, static, no login) = the "User data deletion → instructions URL" Meta needs: `https://apps.codentra.pk/data-deletion`. Contact `admin@codentra.pk`.
- Plan (one Meta app `Codentra - CAS` / `1899296380732173` onboards every client): Phase A = WhatsApp App Review (`whatsapp_business_messaging` + `whatsapp_business_management`) using two videos of the EXISTING app (inbox send + template create) — no dummy app. Then build Embedded Signup (v4) after Advanced Access; existing Option-B tenants keep working (NULL-secret fallback). Later rounds on the SAME app: Messenger, FB comments, IG DMs, IG comments, then Ads/Marketing API last.
- Still to do in the Meta dashboard (user): add App domains `apps.codentra.pk`, paste the data-deletion URL, set Category, record + submit the 2 videos, Publish.

**Settings redesign (2026-11-15, latest):** NO migration. One new read endpoint. Preview: https://claude.ai/artifact/H8poULan4mfykPgS5SHr3r
- The 5,486-line `settings/page.tsx` is split into `components/settings/*` (one file per section) behind `/settings/[section]` routes: grouped left nav + settings search (desktop), chip bar (mobile), role gating from ONE `components/settings/nav.ts`. `/settings?tab=` links still work.
- **Duplicates removed:** legacy single-store Shopify credentials (now shown only when a tenant has NO store, as a "Move to Connected stores" card), WhatsApp status grid (folded into the number's Manage sheet), abandoned-cart settings spread over 3 cards (one Abandoned carts page), password in Profile (→ Security), Ad accounts stub tab (→ Integrations tile).
- **Moved:** branding/timezone → General; tracking page → own page; notification sound → Notifications; knowledge base → own page (agents see only this + account); WhatsApp page is owner/admin only now.
- **New:** real brand logos (`components/icons/brand-logo.tsx` + `public/brands/*.png`), courier/store logo tiles with side sheets (`ui/side-sheet.tsx`), `ui/switch.tsx`, sticky `ui/save-bar.tsx`, store health (write_products/write_inventory), Calling "Check & re-sync", Billing + Attendance shortcuts, Integrations hub.
- **City → courier grid:** `GET /api/settings/couriers/city-performance` (`CityMappingService.performance`, settled parcels 21–180 d, rtoSql, 5-min cache) → delivery-rate cells, ★ best pick (≥30 parcels), "better available" (≥5 pts), unmapped value, review-&-apply sheet, bulk bar, CSV import/export.

**RapidXpk courier — 6th courier (2026-11-16):** migration `20261116000000_courier_type_rapidxpk` (auto-applies). Preview: https://claude.ai/artifact/QngvUEgUYsSPWpKkesNiKY
- Adapter: book with external_id = order # without '#' (adopt-or-suffix check), cancel, tracking + synthesised timeline, change feed; status map incl. rto→failed.
- Settings: key validated on save; CodesApp registers its webhook with RapidXpk and stores the signing secret; cities served → city mapping; TEST/LIVE badge + webhook status card + Re-register.
- Webhook receiver: HMAC + timestamp check on the raw body, delivery-id dedupe, immediate 200 + background processing. RapidXpk `order.cancelled` releases the order back to To-book.
- Catch-up sync via `GET /v1/orders?updated_since` cursor (`courier_credentials.sync_cursor`), per-parcel poll fallback.
- Label + loadsheet PDFs in RapidXpk's own sample format (COD vs "PREPAID - DO NOT COLLECT CASH"; one loadsheet per brand with totals).
- Not done: COD statement parser (no payout file yet), RapidXpk bulk endpoint (queue books one at a time). End-to-end test needs an `rxp_test_` key.

**Search & filter overhaul — app-wide (2026-11-13, latest):** NO migration. Audit (88 findings) + preview: https://claude.ai/artifact/6T3CxvftQxCorKtBuervK5
- **Foundation:** backend `common/utils/search.ts` (escaped LIKE, `classifySearch`, `clampQuery`, spec); frontend `SearchInput`, `filter-bar` (`StatusChips`/`FilterSelect`/`ActiveFilters`/`DateRangeFilter`), `NoResults`, `lib/use-list-query.ts`, `apiFetch({signal})`, `zonedDayRange` + tenant-zoned `periodRange`.
- **Bugs fixed:** phone search in every format (inbox, calls, tickets, Orders board, payments, abandoned, agent/ad orders, PR); Orders board courier+sub-tab clobber, 20k gid cap, unstable paging, Select-all ignoring the sub-tab, exact order # first, URL-persisted filters, stale-response guards, filtered empty state; pending payments search/store + stale guard; shortfalls full scan + "N cleared hidden"; super-admin clients/audit/billing server-side; tickets server pagination + search + agent pool RBAC; attendance/analytics/leaderboard/orders-list/agents tenant-clock dates; inbox label exact match + `unassigned=false` bug + × clear + single initial load; calls stuck spinner; Ctrl+F from the composer + transcripts; finance tracking lookup; multi-store duplicate order numbers; product search (store, drafts, partial words); bulk RTO receive store-ambiguity guard.
- **New search/filters:** tickets, templates (+category), broadcasts (+ template picker filter), webhook logs (event/date), content, PR submissions (+campaign) + influencers, settings team (+role) + AI KB, super-admin usage (+near/over limit), abandoned carts, attendance grid.

**Order drawer v2 (2026-11-13, latest):** Frontend + one additive backend field (no migration). Preview: https://claude.ai/artifact/GbHphZsJdq9JSHXyTxwHnj
- **Next-step callout** at the top (`drawer/next-step.tsx` `deriveNextStep`): confirm / fix address / shipper advice (inline re-attempt/return form) / book / track / settlement status, with the right buttons per state.
- **Header** reduced to Open chat · Call (softphone or tel:) · Edit · ⋯ menu (book, fulfil manually, mark paid, confirmation actions, log call, tracking page, Shopify, refresh); "Synced Xm ago" replaces the mirror/live badges; progress steps show dates.
- **Tabs** Overview · Payments · Activity. Overview: customer card with **copy buttons + call/chat + order history & RTO-risk**, items, shipping with **latest courier scans + shipper-advice alert**, **editable Shopify tags + inline internal note** + assignment. Payments: balance tiles, transactions/refunds, readable courier settlement. Activity: one merged feed (Shopify/courier/WhatsApp/team) with filters + add-note.
- **Previous/next order** from the Orders board (J/K, ↑/↓). One-click Book from the drawer when bookable.
- Backend `getOrderDetail` now returns `shipment.shipperAdviceRequiredAt/Raw` + `attemptedAt`. `tsc` + `nest build` + `next build` clean.

**Orders board redesign (2026-11-12):** Frontend-only — NO migration, NO backend/API change. Preview: https://claude.ai/artifact/69qmguG5KVWymieubHzVfU
- **One header + one tab bar** (`orders/layout.tsx`): Orders · Dispatch · Returns · Replacements · Abandoned · Agent orders │ Courier payments (owner/admin) · Insights ▾ (Analytics / Courier performance / Agent performance / Ad attribution), live badges (to-book, awaiting loadsheet). Replaced the stacked route tabs + `ViewTabs` pill switcher + loose link buttons. Board view now in the URL (`/orders/fulfillment?view=dispatch|replacements|performance|payments`). Page actions (Metrics, Scan, Sync ▾, Create order) portal into the header via `components/orders/board/header-slot.tsx`.
- **Queue:** pipeline lanes + status chips with counts (replaced the refine `<select>`), one filter bar (search + Courier/Store/Date/Sort chips + Saved views + `?` shortcuts) — `components/orders/board/toolbar.tsx`. Rows: one primary action + ⋯ `RowMenu` (`board/row-menu.tsx`, fixed-position), confirmation split-pill menu, tinted **exception strip** under a row (shipper advice / address flagged / courier reason / no WhatsApp), row click or **Enter** opens the order drawer. **Floating dark bulk bar** (Archive / Cancel booking / Cancel order moved under More). Mobile cards rebuilt (one big action + ⋯).
- Drawer: **progress timeline** (Placed → Confirmed → Booked → In transit → Delivered, red on cancel/return). Dispatch/Replacements/Performance: token pass (`brand-*`/`surface`/`line`/`ink`/`muted`). `tsc` + `next build` clean.

**UI/UX upgrade — Phases B + C (2026-11-12):** Frontend-only — NO migration, NO backend change.
- **B — navigation:** grouped + collapsible sidebar with workspace header/user card (nav from the shared `app-shell/nav-config.ts`); **Ctrl/⌘K command palette** (pages, actions, live chat/contact search, jump to order #); navbar **notification centre** (Chats + Alerts: shipper advice / needs attention / to book / usage limits); **mobile bottom tab bar** (+ More).
- **C — screens:** **dark mode** (Light/Dark/Auto in the account menu; tokens + generated `dark-overrides.css` via `scripts/gen-dark-css.mjs`); dashboard **"Needs you today"** strip; inbox **wait-time chips** + active-row accent; shared **`DataTable`** (sticky header, density, sort, selection + bulk bar) adopted on Tickets.
- `tsc` + `next build` clean; dark theme visually checked locally.

**UI/UX upgrade — Phase A, UI foundation (2026-11-12):** Frontend-only — NO migration, NO backend change. Audit + before/after mockup: https://claude.ai/artifact/1PQxXrW6TycuCssZgxQNiq
- **Design tokens** (`tailwind.config.ts` + `globals.css`): `brand-*` (= current green, no visual change) + semantic `surface/sunken/line/ink/muted` CSS vars, ready for dark mode. Manrope font via `next/font`.
- **Shared primitives** `components/ui/{button,card,badge,skeleton,empty-state,dropdown}.tsx`.
- **Skeleton loaders + empty states** replace the initial-load spinners on dashboard, analytics, inbox list, contacts, templates, broadcasts, tickets, inventory, orders (queue/shipments/loadsheets), team-chat thread.
- **12px text floor**: 318× `text-[11px]` + 36× non-chip `text-[10px]` → `text-xs` across 62 files. Global `:focus-visible` ring; aria on sidebar/navbar. `tsc` + `next build` clean.
- Next: Phase B (grouped sidebar, ⌘K, notification centre, mobile tab bar), Phase C (dashboard v2, inbox polish, shared table, dark mode).

**Attendance v3 — payroll, smart check-in bar, flexible staff, `member` role (2026-11-10):** Migration `20261110000000_attendance_payroll` (additive + nullable; auto-applies on container start, redeploy regenerates the Prisma client). Both builds type-clean.
- **Payroll** → new admin **Payroll** sub-tab (`attendance-panel.tsx`): per-member base + allowances + overtime − absence/late/half-day deductions = **net payable**, totals row, CSV, printable payslip modal. `GET /api/attendance/payroll?month=` → `AttendanceService.payroll` (self-contained; Decimals numified). Tenant-configurable **payroll policy** (`companies.attendance_payroll_policy` JSON via `payroll.ts resolvePolicy()`): late method = none/N-lates-absent/fixed-Rs/per-minute/half-day; overtime = off/hourly×mult/flat-Rs-hr/per-minute (off by default). Per-user `salary_amount`/`salary_allowances`/`salary_overtime_rate` edited in the Settings per-member table.
- **Flexible staff** → per-user `attendance_exempt_late` ("Flexible timing" checkbox): checks in/out + records hours but never marked late/early-leave and never penalized.
- **Smart check-in/out bar** (`attendance-reminder-banner.tsx`, rewritten) runs on tenant time (`tenantNowHHMM`): Check-in button only until the tenant `attendance_checkin_cutoff` (default 12:00); Check-out only from shift-end → 23:59; nothing to do → bar hidden (no "day complete"). **Fixed the "still shows after check-in" bug** via a shared `attendance:changed` window event (`emitAttendanceChanged`/`onAttendanceChanged`) that the bar + panel both subscribe to; the bar's buttons punch in place.
- **`member` role** → Team-only (sidebar = just Team; `/team-chat` + Settings Profile/Security only; everything else redirects). Registered in Prisma `UserRole`, both team DTOs, `crm-types.ts`, `sidebar.tsx`, `(app)/layout.tsx`, `settings/page.tsx`. No backend guard change (attendance + internal-chat are JWT+Tenant-only).

**Inventory — editable + pushable sale price & compare-at (2026-11-07):** Migration `20261108010000_inventory_price_fields` (additive nullable `compare_at_price` + `price_push_status`/`price_push_error`; auto-applies on container start).
- Board **Price** (sortable) + new **Compare at** columns are inline-editable; editing either auto-pushes to Shopify via `productVariantsBulkUpdate` (new `pushPrice` job) — a **product** field needing **`write_products`** (not write_inventory). `syncInventory` now also pulls `compareAtPrice`. Scope banner + `inventoryPushHealth` extended to report `writeProducts`; push-status chip folds qty+cost+price. Also on the `/inventory/<id>` detail form. Both builds type-clean.

**Inventory — Product Analytics dashboard (2026-11-07):** No migration/schema change — built on existing data.
- New **Analytics tab** inside the inventory module (`inventory/layout.tsx` Catalogue|Analytics, hidden on `/inventory/<id>`) → `inventory/analytics/page.tsx` + `lib/inventory-analytics.ts`. Backend `GET /api/analytics/inventory-product` (owner/admin) = `AnalyticsService.inventoryProductAnalytics`, reusing the JSON_TABLE line-item shred + `variantId→inventory_variants` COLLATE join + `cost_price ?? shopify_unit_cost` COGS.
- KPIs: net revenue, units, gross profit/margin, **sell-through, inventory turnover + days-on-hand, GMROI**, return rate, stock value, dead-stock, out/low-stock — each vs previous period (compare). Analysis: **ABC/Pareto**, **star-product quadrant** (revenue×margin → star/workhorse/niche/dog/dead), top sellers, biggest movers, reorder suggestions, category breakdown, sales trend, and a sortable/searchable/CSV product table. Both builds type-clean.

**Inventory — push visibility, editable cost, bundle components (2026-11-07):** Migration `20261108000000_inventory_push_status` (additive nullable `inventory_variants.{qty_push_status,qty_push_error,cost_push_status,cost_push_error}`; real Prisma migration, auto-applies on container start).
- **Qty/cost push is no longer fire-and-forget.** `pushVariantQty` + new `pushVariantCost` persist a status (pending/ok/error/skipped) + error on every exit; board `Sync` column shows a synced/pending/failed chip (Shopify error in the tooltip). Root cause of "push never worked" = Admin token missing **`write_inventory`** — surfaced via a red banner fed by `GET /api/settings/shopify/inventory-push-health` (checks `accessScopes`). Grant is a merchant action.
- **New editable Cost column** on the board (`CostCell`) — auto-pushes to Shopify's cost-per-item via `inventoryItemUpdate` (new `pushCost` job) when changed; mirrors into `shopify_unit_cost`. CodesApp is now the source of truth for cost.
- **Native-bundle components backfilled** after each sync (`backfillBundleComponents` via `nodes(ids:)`) so draft/archived components resolve → buildable/components/restock work. Upsert extracted to shared `upsertInventoryProductNode`/`upsertInventoryVariantNode`. No analytics/sales attribution (out of scope — no per-product sales UI). Both builds type-clean.

**Team tab for every role + rename to "Team" (2026-11-07):** Frontend-only, no migration/backend.
- The sidebar `/team-chat` item is renamed **"Team"** (was "Team chat") and now shows for ALL roles — a shared `teamItem` appended to every locked-role nav branch (finance/fulfillment/content/pr/creative/uploader) + the full nav. `(app)/layout.tsx` `SELF_SERVICE_PREFIXES` gained `/team-chat` so the per-role redirects no longer bounce restricted roles off it (every role can now use team chat + check in to attendance). `sidebar.tsx` + `layout.tsx`; `next build` clean.

**Team attendance — grace period (2026-11-07):** Migration `20261107010000_attendance_grace` (additive — `companies.attendance_grace_minutes` + `users.attendance_grace_minutes`, both nullable INT). phpMyAdmin Import once + redeploy WITH `npm install`.
- Grace minutes after shift start before a check-in counts Late: company default + per-user override (`resolveUser` grace = user ?? company ?? 0). `is_late = check-in local minutes > start + grace`. Settings General "Grace (min)" field + per-member Grace column; self-card shows "after HH:MM +Nm grace = Late". Both builds clean.

**Team attendance — enhancements (2026-11-07):** Migration `20261107000000_attendance_enhancements` — phpMyAdmin Import once + redeploy **WITH `npm install`** (Prisma regen for new cols + `attendance_leave_requests` + `LeaveRequestStatus`) + restart. **Add `/cron/attendance/daily-sweep` to the external daily scheduler.**
- **Per-individual timing:** `users.attendance_work_start/_end` override the company default (`AttendanceService.resolveUser`); admin edits per-member in Settings. **Owner excluded** from marking + from the report (`activeMembers` filters owner/super_admin; check-in/leave 403 for owner). **Office-network lock (optional):** company `attendance_office_ips` (CSV IPs/CIDRs) + per-user `attendance_require_office_ip` toggle; check-in/out 403 off-network with the detected IP (reuses new `common/utils/ip-match.ts`; `req.ip` via `trust proxy`).
- **Enhancements:** nightly `GET /cron/attendance/daily-sweep` (auto-absent + missed-checkout, idempotent); per-user shift end → **overtime / early-leave / attendance %** in the monthly summary; **dashboard tile** (`today-summary` → `attendance-today-tile.tsx`); **reminders** (not-checked-in banner `attendance-reminder-banner.tsx` in `(app)/layout` + `attendance.late` socket toast to admins); **leave-requests workflow** (`attendance_leave_requests`; approve auto-marks Leave days).
- Frontend: attendance panel rebuilt with sub-tabs (Check-in / Daily grid / Monthly summary / Leave / Settings; agents see Check-in + Leave only). Approved mockup: https://claude.ai/artifact/6FHfWYtLezXxCRpK4buCYd
- Backend `nest build` + frontend `next build` clean; all new files diagnostics-clean. See CLAUDE.md "Runtime conventions (Team attendance — enhancements)" + SCHEMA.md.

**Team-chat fixes — broadcast open to agents + chat-share + paste/drag + broadcast ticks (2026-11-06):** Code-only — NO migration, NO `npm install`; standard VPS redeploy + restart.
- Four requested fixes to the Team Chat: (1) **agents can now reply to the team broadcast** (removed the owner/admin-only guards in `sendText`/`sendMedia`/`sendOrder`; `canPost` = any active member). (2) **Paste + drag-drop** images/docs into the composer (DMs and broadcast) — `onComposerPaste` + thread-panel drag handlers with a "Drop to send" overlay, reusing `sendFile`. (3) **Chat attach option** (like Order) — new `message_type='chat'`, `POST /team-chat/threads/:id/chat`, `chat-picker.tsx` searches inbox conversations, bubble links to `/inbox/<id>`. (4) **Broadcast ticks** — "seen by N" on the sender's own broadcast bubbles: `getMessages` returns per-member read watermarks, `markRead` emits `dm.read` to all broadcast members, `TeamTicks` shows a blue double-check + live count.
- Files: `internal-chat.service.ts` (remove guards, `sendChat`, broadcast members in `getMessages`, broadcast `markRead` emit), `internal-chat.controller.ts` (`POST :id/chat`), `lib/team-chat.ts` (`ChatShare`/`parseChatCard`/`sendTeamChat`/`searchInboxConversations`/`BroadcastMember`), `components/team-chat/chat-picker.tsx` (new), `(app)/team-chat/page.tsx` (canPost, paste/drag, attach "Chat", `sendChatCard`, chat-card render, broadcast `TeamTicks`). Backend `nest build` + frontend `next build` both clean. See CLAUDE.md "Runtime conventions (Team-chat … Nov-2026 batch)".

**Team attendance system + report (2026-11-06):** Migration `20261106000000_team_attendance` — one-time phpMyAdmin Import + redeploy **WITH `npm install`** (Prisma client regen for the new `attendance_records` model + `AttendanceStatus` enum + `companies.work_start_time`, else 5xx) + Node restart.
- New **Attendance tab on the Team Chat page** (`/team-chat`). Every team member self **checks in / out** (idempotent; Late flag when check-in is after the tenant's `work_start_time`, default 09:30); owner/admin **override** any day and see the report. Self check-in card + personal history show for all roles; the daily grid / monthly summary / override / CSV / work-start setting are owner/admin only.
- Backend: new `modules/attendance/` (`@Controller('attendance')`, `AuthGuard('jwt')+TenantGuard`; admin routes add `RolesGuard @Roles('owner','admin')`). `AttendanceService` resolves the tenant day + lateness itself via `Intl` + `companies.timezone`. `attendance_records` = one row per user per tenant-local day; hours DERIVED (no stored column). Endpoints: `me/today`, `check-in`, `check-out`, `me`, `report`, `summary`, `report/export` (CSV), `settings`, `:userId/:date` (override). Registered in `app.module.ts`.
- Frontend: `lib/attendance.ts` (typed wrappers + `downloadAttendanceCsv`, reuses `lib/date-period.ts`); `components/team-chat/attendance-panel.tsx`; `(app)/team-chat/page.tsx` wraps the untouched chat layout in a `view: 'chat'|'attendance'` toggle. Approved mockup: https://claude.ai/artifact/NH6H4J9TXsrduQpPz3Et9S
- Backend `nest build` (+ `sync:web`) + frontend `next build` all clean; all new files diagnostics-clean. See CLAUDE.md "Runtime conventions (Team attendance)" + SCHEMA.md.

**PR module — card redesign + PR Orders tab (2026-11-03):** Code-only — NO migration, NO `npm install`; standard VPS redeploy + restart. (Ships together with the `20261103000000_pr_videos` migration below, which had not yet deployed.)
- **Submission card redesign** (the user's "too cluttered" screenshot): avatar + accent bar, a tidy one-line stat strip, clean social **handle chips** (strips `?igsh=…&wa_status_inline=true` junk → `@handle`), and the long About/Why/Content-plan/wishlist/address collapsed behind a `<details>` "Creator pitch & plan". New `lib/pr-format.ts` (`socialHandle`/`socialUrl`/`initials`); also applied to `influencers-tab.tsx`.
- **New "PR Orders" tab** — lists every shipped PR package with its **live courier tracking status**, reusing the existing shipment pipeline (no new courier logic). `GET /api/pr/orders` → `PrService.listPrOrders` hydrates each sent submission's `shopify_order_gid` from the order mirror + `shipment` inline (avoids importing ShopifyService), returning the `ContactOrder` shape so the existing `OrderTrackingModal` + `lib/contact-orders` helpers work unchanged. Summary tiles (sent/in-transit/delivered/issues), search, filter chips, Track ↗ modal; sent cards also get a per-order status strip. Approved mockup: https://claude.ai/artifact/9MUDbwwoveSnqREhPCxDrP
- Files: `pr.service.ts` (`listPrOrders`), `pr.controller.ts` (`GET /pr/orders`), `lib/pr.ts` (`PrOrderRow`+`listPrOrders`), `lib/pr-format.ts` (new), `(app)/pr/page.tsx` (card + tab), `influencers-tab.tsx`. Backend `nest build` + frontend `next build` both clean. See CLAUDE.md "Runtime conventions (PR module — card redesign + PR Orders tab)".

**PR module — influencer videos (2026-11-03):** Migration `20261103000000_pr_videos` (real Prisma migration; auto-applies on container start, redeploy regenerates the client in-build).
- **The fix for "multiple videos per influencer".** Before: the public form made an influencer commit to 2-3 videos, but a submission could hold only ONE `post_url` (a second "Mark posted" overwrote the first, captured via a raw `window.prompt`). Now a new `pr_videos` table holds MANY videos per submission, each `{url, platform, status(posted/approved/rejected), notes}`, with a copied `influencer_id` so a profile rolls up every video across campaigns. UI shows a delivered-vs-promised bar against `form_data.videosCount`.
- Backend: `PrVideo` model + reverse relations; `PrService.addVideo/updateVideo/deleteVideo` + private `recomputeOutcome` (submission `outcome` is now DERIVED — ≥1 video ⇒ `posted`, else keep manual `no_show`, else `pending`); routes `POST /pr/submissions/:id/videos`, `PATCH|DELETE /pr/videos/:videoId`; `include: { videos }` on list/get/influencer. Migration backfills each non-null `post_url` into one video row. `setOutcome` kept only for the manual no-show path.
- Frontend: shared `components/pr/video-manager.tsx` used in BOTH the Submissions cards and the influencer ProfileModal; `lib/pr.ts` types + API fns. Replaces the `window.prompt`. Backend `nest build` + frontend `tsc --noEmit` both clean. See CLAUDE.md "Runtime conventions (PR module — influencer videos)".

**Shipper-advice sync schedule (2026-10-31):** Migration `20261101010000_courier_sync_schedule` — Import + `npm install` redeploy + restart.
- Added a per-tenant **"Shipper-advice & tracking check"** schedule (Settings → Courier). Controls how often the courier status sync (which detects shipper advice + polls delivery status) runs for that tenant: Platform default (4h) / 30m / 1h / 2h / 4h / 6h / 12h / daily.
- Implemented as an in-process scheduler in `CourierStatusSyncService` (10-min `setInterval` tick) calling a now-GATED `syncAllCompanies()` (enqueue only when `now - courier_sync_last_at >= interval ?? 240min`, clamped [30,1440]). No VPS crontab edit needed; the external 4h `/cron/couriers/sync-status` becomes a gated safety net. New cols `companies.{courier_sync_interval_minutes, courier_sync_last_at}`; endpoints `GET|PUT /api/settings/couriers/sync-schedule`; `CourierSyncScheduleCard` in the Courier tab. **Sois configured to every 2h (120 min).** Both builds clean. See CLAUDE.md shipper-advice block (last bullet).

**Shipper-advice auto-detection + dedicated tab (2026-10-31):** Migration `20261101000000_shipment_shipper_advice` — one-time phpMyAdmin Import + redeploy **WITH `npm install`** (Prisma regen) + Node restart.
- Orders board now auto-detects, per courier, when a parcel is **awaiting shipper advice** and splits those into their own **"Shipper advice"** tab (removed from the Attempted tab, per request). Advice parcels stay `status='attempted'` under the hood — a display/triage flag only (payments/analytics/needs_attention/re-poll all unchanged).
- Detection is per-courier and reuses the EXISTING polls (no new infra): new adapter method `isAwaitingShipperAdvice` (Trax "Shipper Advise Requested", M&P "Hold for Advice", Leopards "…shipper advise…"/RN codes, PostEx "Delivery Under Review"; Rocket → aged fallback). A parcel with no explicit signal flags once it's been `attempted` ≥ **24h** with no advice sent. The shared resolver `resolveShipperAdviceRequired` is wired into BOTH `handleWebhookItem` (incl. its same-status dedup branch) and `CourierStatusSyncService.runSync` (incl. its no-change branch — the cron path that catches advice appearing later / the aged fallback). `sendShipperAdvice` clears the flag on action.
- New cols `shipments.{shipper_advice_required_at, shipper_advice_required_raw, attempted_at}` + index. Virtual `shipper_advice` queue token; `laneCounts.needsAttention.shipperAdvice`. Frontend: refine chip (with count) + amber "⚠ Awaiting shipper advice" row badge showing the triggering status. In-app alerting only (existing `orders.changed` socket).
- Files: `schema.prisma` + migration, `shipper-advice.util.ts` (new), `courier-adapter.interface.ts` + 4 adapters (trax/leopards/postex/mnp), `shipment-tracking.service.ts`, `courier-status-sync.service.ts`, `shipment.service.ts`, `shipments.controller.ts`, `lib/couriers.ts`, `orders/fulfillment/page.tsx`. Both builds clean; resolver + adapter detectors unit-verified. See CLAUDE.md "Runtime conventions (Shipper-advice auto-detection + dedicated tab)".

**Partial-payment (advance) orders (2026-10-30):** Code-only — NO migration, NO `npm install`; standard VPS redeploy + restart.
- Create-order modal now offers a 3-way payment choice: **COD · Partial (advance) · Prepaid**. Partial reveals an "Advance received (Rs)" field; the modal shows the balance as the COD amount and blocks submit unless `0 < advance < total`.
- Backend records the advance as a **real Shopify partial payment** (`orderCreateManualPayment` → order shows "Partially paid"); the remaining balance becomes `total_outstanding` = exactly what the COD courier collects. `advance ≥ total` → marked fully paid. Best-effort (a failed payment write leaves the order full-COD, never lost). No new column — the advance is derivable + visible as a live Shopify txn.
- Files: `create-order.dto.ts` (+`depositAmount`), `shopify.service.ts` (`recordPartialPayment` + createOrder branch), `commerce-provider.interface.ts`, `order-idempotency.service.ts` (dedup key), `create-order-modal.tsx`. All builds clean. See CLAUDE.md "Runtime conventions (Partial-payment / advance orders)".

**COD receivable per-parcel detail (2026-10-29):** Code-only — NO migration, NO `npm install` (all data already on `shipments`); standard VPS redeploy.
- Orders → Fulfillment → **COD receivable** per-courier drill-down now shows a **Tracking #** column (click to copy) and an **Age** chip in BOTH buckets — Receivable = days owed (since delivered), With courier = days in transit (since booked); grey `<15d` / amber `15–29d` / red `≥30d`.
- Added an **Oldest ↔ Highest value** sort toggle (backend `sort` param already existed, now surfaced), a **totals footer** (count + true summed total from the per-courier summary), and an **Export CSV** button.
- `ShipmentService.listPendingPayments` selects `courier_tracking_number`+`booked_at` → `tracking`/`bookedAt` on `PendingPaymentRow`. Both builds clean. See CLAUDE.md "Runtime conventions" → "COD receivable per-parcel detail".

**Orders/Finance/Inbox batch (2026-10-30, latest):** Migration `20261030000000_courier_type_manual` (one-time phpMyAdmin Import + redeploy WITH `npm install`) for item #4 only; the rest are code-only.
- **1. Courier scorecard drill-down** — received/in-return/delivered counts are now clickable → a modal listing those parcels (order#, tracking, customer, city, amount). `GET /api/shipments/performance/parcels` reuses `courierPerformance`'s bucket SQL.
- **2. Clear shortfalls** — per-row resolve (Disputed / Recovered / Written-off + note) on the Finance → Shortfalls list, with a "Show cleared" toggle. No table: stamped onto `courier_invoices.lines[]` JSON (mirrors `setAdjustment`). `POST /api/shipments/pending-payments/shortfalls/resolve`.
- **3. Order discount detail** — the order card ITEMS section now shows struck-through original prices, per-line discounts, and a Subtotal → Discount (with codes) → Order total breakdown, from the live Shopify path (`getOrderLiveDetail` + `discountAllocations`).
- **4. Manual fulfilment** — new `manual` CourierType; "Manual — fulfil without courier" option in the Book modal (optional tracking + notify toggle) marks the order fulfilled in Shopify with no courier booking, creating a `manual` shipment so it leaves To-book. `POST /api/shipments/manual-fulfill`.
- **5. Returns PDF wrapping** — `returns-sheet-pdf.util.ts` `drawTable` now wraps multiple columns (CUSTOMER/CITY on the manifest, PRODUCT/VARIANT on the picklist) instead of only ITEMS — fixes long values bleeding into the next column.
- **6. Contact tags ↔ Shopify** — the inbox contact drawer reflects the Shopify customer's tags and pushes any add/remove back (merged 2-way). `ContactsService.update` syncs via `ShopifyService.syncCustomerTags` (lazy `ModuleRef`, best-effort). `GET /api/shopify/customers/tags`.
- All six build clean (backend `nest build`, frontend `next build`, `sync:web`). See CLAUDE.md "Runtime conventions (Orders/Finance/Inbox batch)".

**Courier booking conflict lock (2026-10-28):** No migration, no `npm install` needed (reuses the existing `@@unique([company_id, shopify_order_gid])` + status values; standard VPS redeploy).
- **Problem:** two agents in separate locations booked the same order simultaneously → a double courier consignment. Root cause: `bookShipment`'s non-atomic check-then-`upsert` (loser silently took the update branch instead of hitting the unique constraint) + no cross-screen signal.
- **Fix (3 layers):** (1) `claimShipment` — atomic `$transaction` + `SELECT … FOR UPDATE`, loser gets a 409 `ConflictException`; (2) `withBookLock` in-process per-order mutex; (3) socket `order.locked`/`order.unlocked` (via `InboxGateway`) → the fulfillment board greys the Book button to "Being booked by {name}…" on every other screen and excludes locked orders from Select-all.
- **Bulk** now reserves all selected orders up front (atomic `createMany`) so they leave the To-book lane instantly, then enqueues the per-shipment `COURIER_BOOKING_QUEUE` job. Retired `COURIER_BULK_BOOK_QUEUE`/`processBulkBookJob` — purge once: `DELETE FROM jobs WHERE queue_name='courier-bulk-book'`.
- See ERRORS.md "[Couriers] Two agents double-booked the same order" + CLAUDE.md "Runtime conventions (Courier booking lock …)".

**Confidence guard false-positive fix (2026-06-21):** Commit `10ba0a61`. Backend-only — standard redeploy, **NO migration, NO `npm install`**.
- **Root cause:** The confidence guard (`response-confidence.service.ts`) was suppressing correct AI replies — hedging phrases like "let me check" were classified as uncertain and triggered handoff, parking 13+ chats/24h in the Sois tenant with `ai_autoreply=0` (customer ghosted, human queue never picked up).
- **Fix 1:** Removed "let me check", "i'll check", "will get back", "get back to you", "confirm kar ke bata", "check kar ke" from `HEDGE_PHRASES` — these are normal service-language phrases, not expressions of genuine uncertainty.
- **Fix 2:** Added `priceGrounded = used.has('search_products') || (intent==='order' && used.has('get_order_status'))` — order-status tool lookups ground the price/total as reliably as a product search does.
- 3 new regression tests; jest suite 15/15 (hardening suite) + full suite green.
- See ERRORS.md "[Confidence Guard] False-positive handoffs ghosting customers".

**VPS Migration (COMPLETE — prod is on VPS as of 2026-06-16):** apps.codentra.pk now runs on a Hostinger KVM2 VPS (IP: 72.62.127.176). **No more phpMyAdmin imports, hPanel restarts, or committed dist/.** Build happens inside Docker.
- **Stack:** codesapp-app container (NestJS + Next.js, single process) + codesapp-mysql (MariaDB 11.4) behind n8n's existing Traefik reverse proxy.
- **Deploy procedure:** `git archive HEAD | scp → /tmp/codesapp-src.tgz → ssh run /tmp/codesapp-deploy.sh` → Docker build + compose up.
- **Migrations:** run automatically on container start (`prisma migrate deploy` in container CMD) — no more manual phpMyAdmin import.
- **DB pool:** `connection_limit=18` (was 1 on shared hosting — MariaDB container handles multiple connections fine).
- **Adminer DB viewer:** https://db.srv1519870.hstgr.cloud (basic auth: admin / CodesDB@2026 → System: MySQL, Server: mysql, User: app, DB: codes_app).
- **Health check:** `curl https://apps.codentra.pk/health` → 200.

**Enterprise Hardening — 15-point spec (ALL SHIPPED, all flag-gated, super-admin toggle UI live):** All guard services in `backend/src/common/services/`. Feature flags resolved by `FeatureService` (4-layer: PLAN → PLATFORM → OVERRIDE → TENANT). Super-admin `/super-admin/clients/:id` has a Hardening metrics card + per-tenant feature-flag toggle grid. Super-admin Settings has platform defaults + bulk toggle.
- `order-idempotency.service.ts` — `pending_order_hashes` table, hash→reserve/finalize/release
- `compliance-guard.service.ts` — medical/supplement risk classification, always-on for Sois
- `kill-switch.service.ts` — 7 hard brakes, fail-open/closed asymmetry
- `fraud-detector.service.ts` + `frustration-detector.service.ts` — signal weights, escalation
- `fraud-signal-collector.service.ts` — local DB counters, no Shopify on hot path
- `tool-validator.service.ts` — 4 per-tool validators; STATUS_PLACEHOLDER narrow (pending/unfulfilled pass), PLACEHOLDER broad (tracking only)
- `image-router.service.ts` — 4 image types, routing to specialist
- `handoff-sla.service.ts` — `handoffs` table, priority/SLA table, cron sweep `/cron/handoffs/sla-sweep`
- `conversation-state.service.ts` + `conversation-state-machine.service.ts` — `conversation_states` table, 10 states, SHADOW mode only (not authoritative yet)
- `response-confidence.service.ts` — grounding score, send/handoff decision (false-positive fix 2026-06-21)
- `observability.service.ts` — append-only `events` table, metrics endpoint `/api/ai/metrics`
- `feature.service.ts` — 4-layer governance resolver
- 3 migrations deployed: `pending_order_hashes`, `handoffs`, `conversation_states`
- Endpoints: `GET/PATCH /api/super-admin/clients/:id/features(+/bulk)`, `GET /clients/:id/metrics`, `GET/PATCH /api/super-admin/hardening-defaults(+/bulk)`

**Engagement Engine — mode=on for Sois (company 3):** `engagement_engine_mode=on` in `platform_settings` for `company_ids=3`. Work items: RouterService, WorkItemService, `work_items` table (OPEN/SNOOZED/RESOLVED/CANCELLED/EXPIRED, type SALES/ORDER/TRACKING/DISPUTE/SUPPORT, owner AI/HUMAN/SYSTEM). Per-conversation serial job processing (serial_key=`conv:{id}`). SLA sweep fires `work_item.handoff.sla_breach` events — re-fires every window for unpicked handoffs (by design; can cause event-table noise when human queue unworked).

**AI multi-agent orchestrator + rules-accuracy + reliability batch (2026-06-07, latest):** **Schema → apply 3 migrations (one-time phpMyAdmin Import) + redeploy WITH `npm install` + hPanel restart.** Migrations: `20260611000000_ai_order_reorder_state` (`conversations.ai_last_order_signature` + `ai_awaiting_payment_at`), `20260612000000_message_reaction` (`messages.reaction`), `20260613000000_conversation_ai_closed` (`conversations.ai_closed_at`). **User confirmed all 3 applied.** Commits `3a591a49`..`3c282da2`. Replaces the single overloaded auto-reply agent with a coordinated multi-agent flow and fixes a cluster of real-world accuracy/reliability bugs found from tenant chat samples:
- **Multi-agent flow (`3a591a49`):** MAIN triage router (`AiService.classifyIntent`, fast-tier JSON, no tools) classifies each inbound → routes to ONE specialist (sales / order / logistics / resolution / general / closing / escalate) via `AiAgentService.runAgent` (bounded ≤4 tool steps, concurrency 2 on the `ai-agent` queue). Small focused prompts + restricted per-agent tools = far less hallucination than one mega-prompt. Tools: search_products, get_order_status, get_customer_history, search_knowledge, get_shipping_rates, create_order, get_payment_details.
- **Rules-accuracy (`fdb5aaab`):** templates excluded from the AI transcript (root of the repetition loops + phantom "payment pending"); **discounts precomputed at Shopify sync** and relayed verbatim ("{price} after {pct}% discount (original price {compareAt})") — AI never computes/invents; **COD vs prepaid split** (Rule 4: prepaid → summary + bank details + ask for slip → **never auto-creates**, hands off); **reorder-safe** (cart signature + 10-min window guard — no duplicate, no lost reorder); **absolute Hindi/Roman-Hindi ban** (English or Urdu/Roman-Urdu only).
- **24h recency cap (`a2435ec1`):** `loadTranscript` now time-bounds the **autonomous** context to the last 24h (combined with `cleared_before`, `CONTEXT_WINDOW_HOURS=24`) — stale old-order bleed gone. Human copilot (suggest/summarize) keeps message-cap only (no time cut).
- **WhatsApp reactions (`197ee568`):** inbound reactions render as a **badge on the target bubble** (not a new bubble); the AI never replies to stickers OR reactions (`bot-engine` early-return + `meta-webhook` `handleReaction` — no message row, no unread bump).
- **Per-chat mute restored (`95bde3fe`):** a human can mute/resume AI on a single chat even while workspace "answer all chats" is on (`effectiveOn` logic in `ai-copilot.tsx` + `conversations.ai_autoreply` override).
- **Chat closing + anti-repeat (`aeed80c0`):** a customer sign-off ("ok thanks") → AI sends ONE sign-off, resolves the conversation, stamps `ai_closed_at`, then goes silent (no more replying forever); global Jaccard anti-repeat net blocks near-duplicate replies.
- **No-fake-order + deterministic backstop (`4dbb3320`, `3c282da2`):** the model used to narrate "order placed successfully" without calling `create_order` → no order. Now (1) a no-fake-order guard blocks any "placed" claim unless an order was really created (else honest message + handoff), and (2) order summarisation + COD creation are **system-driven** (`runDeterministicOrder` from structured `AiService.draftOrder`, shared `placeCodOrder` with the same signature/window guard) — orders get created reliably regardless of whether the model calls the tool; the model still drives the conversation.
- **Status:** backend type-clean, jest **77/77**; frontend rebuilt + `sync:web`; `dist`+`dist/web` committed. **Open (go-live):** redeploy WITH `npm install` + **hPanel restart** so all of `fdb5aaab`..`3c282da2` run together; ensure both Settings → AI auto-order toggles are ON; tenant KB must hold bank details / delivery charges / >10k advance-payment policy (AI reads, never invents). Then re-test COD happy-path + reorder + prepaid + closing.

**AI Phase 2 (auto-responder) + Anthropic⇄OpenAI provider toggle (2026-06-02, latest):** **Schema change → apply migration `20260604000000_ai_autoreply` (one-time phpMyAdmin Import) + redeploy WITH `npm install`** (new `openai` dep + Prisma regen). New env `OPENAI_API_KEY` (set the key for whichever provider is active).
- **Provider abstraction:** `LlmService` gateway + `AnthropicProvider`/`OpenAiProvider` (`modules/ai/providers/`). Active backend = `platform_settings.ai_provider` (super-admin → **Platform settings** has an AI-provider radio). `PROVIDER_MODELS` (`ai.constants.ts`) holds per-provider model ids + per-token micro prices; metering prices by resolved provider+tier. Gateway 503s only if the ACTIVE provider's key is missing. OpenAI tiers: `gpt-4o-mini` (fast) / `gpt-4o` (smart).
- **Phase 2 auto-responder (fully automated, confidence-gated):** per-company `companies.ai_autoreply_enabled` (Settings → AI toggle). Orchestration in **BotsModule** (`AiAutoReplyService`) via a new **`ai` job queue** (concurrency 2) — keeps the slow model call off the `message` worker AND avoids an AiModule→InboxModule cycle. `BotEngineService.runForMessage` enqueues when inbound + no keyword bot replied + autoreply on + no human assigned; also a new **`ai_reply` bot action**. Worker: `AiService.autoReplyDecision` → structured `{handoff,reply,reason}` (fail-safe to handoff) → send via `InboxService.sendMessage` (24h window enforced; 403 → handoff) → **handoff = conversation `pending` + `needs-human` label**. Metered as feature `autoreply`.
- **Frontend:** Settings → AI gets the auto-reply toggle; super-admin Platform settings gets the provider radio; bot form gets the `ai_reply` action (with a note).
- **Status:** backend type-clean, jest **77/77**; `next build` clean; `sync:web` run; `dist`+`dist/web` rebuilt. **Open:** apply the migration + redeploy WITH `npm install` + ensure the active provider's key is set. Not hand-tested against a live provider yet.

**AI Copilot — Phase 1 (suggest-only) shipped (2026-06-02, latest):** **Schema change → apply migration `20260603000000_ai_copilot` (one-time phpMyAdmin Import) + redeploy WITH `npm install`** (Prisma client regen + new `@anthropic-ai/sdk` dep — else 5xx). New env `ANTHROPIC_API_KEY` (platform key; AI returns 503 until set, rest of app unaffected). World-class grounded AI assistant for agents, **human-in-the-loop (nothing auto-sends)**:
- **New `modules/ai/`** (`AuthGuard('jwt')+TenantGuard`): `POST /api/ai/{suggest-reply,summarize,rewrite,translate}`, `GET /api/ai/usage`, KB CRUD `/api/ai/knowledge`, settings `GET/PATCH /api/ai/settings` (PATCH owner/admin). `AnthropicClientService` (only `@anthropic-ai/sdk` caller, 503 if no key) — Haiku for suggest/rewrite/translate, Sonnet for summarize, prompt-caching on the KB block. `AiService.run` loads tenant-scoped context (last 25 msgs respecting `cleared_before` + contact + enabled KB) → **never holds a DB connection across the model call** → per-company in-process concurrency cap 3 (429) → records usage. Grounded on conversation + contact + the tenant **knowledge base** (`ai_knowledge_base`); brand-voice + default-language per company.
- **Post-paid metered billing.** `AiMeteringService` writes a per-call ledger (`ai_usage_log`) + monthly rollup (`usage_metering.ai_*`). Cost stored RAW in **micro-dollars**; markup `platform_settings.ai_price_multiplier` (seeded **1.5**) applied at billing. `InvoiceGeneratorService` folds the **previous** 30-day cycle's AI cost ×markup into the cycle invoice (`amount` + `plan_snapshot.ai_usage` + description); cycle 0 has none.
- **Gating:** effective = `subscription.ai_enabled && companies.ai_enabled`, then monthly spend cap (`companies.ai_monthly_cap_cents ?? platform default`, 0 = unlimited) → 403. `subscriptions.ai_enabled` toggled in super-admin Plans editor (whitelisted in `mapPlanData` + table "AI" pill). `GET /billing/subscription` now returns `features.aiEnabled`.
- **Frontend:** violet ✨ Copilot button in the inbox composer (`components/inbox/ai-copilot.tsx`, gated on `features.aiEnabled`) — suggest/rewrite(polite/shorten/expand/fix)/translate(English/Urdu/Roman Urdu) drop into the textarea, summarize opens a modal. Settings → **AI tab** (owner/admin): enable, brand voice, default language, self-imposed monthly cap, this-month usage card, knowledge-base editor. `lib/ai.ts` typed client.
- **Status:** backend type-clean, jest **77/77**; frontend `next build` clean; `sync:web` run; `dist`+`dist/web` rebuilt. **Open:** apply the migration on prod + redeploy WITH `npm install` + set `ANTHROPIC_API_KEY`; then flip `ai_enabled` on the desired plan(s). Phase 2 (fully-automated AI auto-responder via the bot engine) deferred. Not hand-tested against live Anthropic yet.

**Shopify order → customer link fixed via `customerByIdentifier` (2026-06-02, latest):** `923b9f3`, **backend-only, standard redeploy — NO migration, NO `npm install`.** Bug: orders created from the inbox Create-order form sometimes completed with **no customer attached** even when a customer with the same name+phone already existed in Shopify (intermittent). Root cause: lookup used `customers(query:"phone:…")` — Shopify's eventually-consistent **search index** that frequently misses an existing customer by phone; the fallback `createCustomer` then failed on the unique-phone constraint and the error was swallowed → `null` customer. Fix: new `lookupCustomerByIdentifier()` using **`customerByIdentifier`** (exact, index-free, API 2024-10+, verified live to return the customer with cost 1); `searchCustomer()` now does the exact phone-then-email identifier lookup FIRST (legacy index search kept only as a safety net — fixes both order auto-link and the modal's customer search); `findOrCreateCustomer()` recovers the existing id via the exact lookup when create is rejected for a taken phone/email instead of returning null. All best-effort — never blocks order creation. Pre-fix orders don't auto-backfill (link manually once). See ERRORS "[Shopify] Orders created from chat left with NO customer".

**Super-admin dashboard infinite-spinner fixed — slow `messages` full-scan (2026-06-01, latest):** **Backend + small frontend, standard redeploy — NO migration, NO `npm install`.** The dashboard hung (nav shown, content spinning forever) — NOT the old router-deps loader bug. Root cause: `getDashboard()` counted active-conversations-today via `SELECT COUNT(DISTINCT conversation_id) FROM messages WHERE created_at >= today`, but `messages` has no `created_at` index → full table scan; under `connection_limit=1`+`pool_timeout=0` it held the single DB connection and the request never returned (axios has no timeout). Fixed by counting from the small `conversations` table (`last_message_at >= dayStart`) instead — no `messages` scan, no DISTINCT. Safety net: `apiFetch` got an optional per-request `timeout` (not global — would break uploads/imports), dashboard uses `timeout:30000` + an **error/Retry** state so a slow query can never present as an infinite spinner again. See ERRORS "[super-admin] Dashboard spins forever".

**Dynamic pricing section on the landing page — super-admin controlled (2026-06-01, latest):** **Schema change → apply migration `20260602000000_plan_public_pricing` (one-time phpMyAdmin Import) + redeploy WITH `npm install`** (Prisma client regen for the new columns, else 5xx). Adds 8 additive/defaulted columns to `subscriptions`: `is_public BOOL`, `display_order INT`, `is_highlighted BOOL`, `tagline VARCHAR(160)`, `features JSON`, `cta_label VARCHAR(40)`, `currency VARCHAR(8) DEFAULT 'PKR'`, `billing_period VARCHAR(16) DEFAULT 'month'`. Pricing cards read straight from the real `subscriptions` rows (no price drift vs billing). New **public (unauthenticated) `GET /api/public/pricing`** (`PublicModule`, no guards, cached 5m, returns only `is_public` plans ordered by `display_order`). Super-admin **Plans editor** extended with the new fields (public toggle, highlight "Most popular", tagline, one-per-line features, currency/period, CTA label, display order) + a "Public" column; `createPlan`/`updatePlan` now whitelist fields via `mapPlanData` and bust the pricing cache. Landing `app/page.tsx` renders `components/landing/pricing-section.tsx` (fetches `/public/pricing`, **fail-graceful — hides if empty/error**, per-plan currency symbol, "+ setup" when `setup_fee>0`, CTA → `/register`). **Note:** signup → super-admin still assigns the plan on activation; the cards drive signups (CTA is generic, no plan preselect). Decisions: per-plan currency, manual feature bullets, show setup fee when >0. Backend type-clean, jest 77/77. See SCHEMA "Session Plan-public-pricing".

**Plan `webhook_enabled` flag now enforced (2026-06-01, latest):** **Backend + small frontend, standard redeploy — NO migration, NO `npm install`.** Bug: unticking Webhooks on a plan did nothing — tenants could still create/test webhooks and live events kept delivering (the flag was display-only). Fix gates the feature in two layers: `WebhookDispatcherService.isWebhookFeatureEnabled()` (cached 5m, fail-closed) short-circuits `dispatch()` so a disabled plan delivers nothing (incl. pre-existing endpoints); `WebhooksService.assertWebhookFeature()` throws 403 on create/test/retry/re-activate. `GET /billing/subscription` now additively returns `features.webhookEnabled` so the tenant `/webhooks` page shows a "not in your plan" notice instead of a bare 403. Audited sibling toggles — `webhook_enabled` was the only unenforced one (limits, usage_limit_action, overrides, Shopify order-config `enabled`/active_events all already enforced). See ERRORS "[Plans] webhook_enabled plan flag was never enforced".

**Usage/limit counter fix — contacts & templates now LIVE counts, not monthly counters (2026-06-01, latest):** **Backend-only, standard redeploy — NO migration, NO `npm install`** (no schema/Prisma change). **Bug:** at each new calendar month a tenant's contact/template "usage" reset to a tiny number (e.g. a tenant storing 2,399 contacts showed `8` with a 5,000 cap). **Root cause:** `usage_metering.contacts_stored`/`templates_used` are PER-MONTH counters (row keyed by `period=YYYY-MM`, starts at 0 each month, only ever counted "added this period"). Contacts/templates are *cumulative/stored* resources — the plan cap limits the TOTAL stored, so "current usage" must be a LIVE `COUNT`, not the monthly counter. **Fix:** new single-source helper `common/utils/usage-counts.ts` (`getStoredUsage` → live `contact.count`/`template.count`/active-`user.count`, all `deleted_at:null`). Rewired every consumer that treated the monthly counter as the cumulative current: **PlanGuard** (100% enforce — also fixes `users`, previously hardcoded `current:0`), **LimitWarningService** (80%), **LimitNotifierService** (`evaluate` 90/99/100 + banner `snapshot`), **BillingService.getSubscription** (tenant /billing), **AnalyticsService.usage** (tenant /analytics + dashboard, which reuses `usage()`), **SuperAdminService.getClientDetail** (client-profile limit bars), and **CSV-import** cap base. The **super-admin Usage page** (`getUsage`) was rebuilt company-driven: live cumulative contacts/templates AND now lists tenants with no current-month activity (previously a tenant with no current-month metering row vanished). `messages_sent`/`webhook_calls`/`conversations_opened` remain legitimate per-month consumption counters (unchanged). `usage_metering.contacts_stored`/`templates_used` are still incremented (now interpreted as "added this period") and still anchor the `thresholds_notified` fire-once ledger — no display reads them anymore. Backend type-clean; full jest suite 77/77 green. See ERRORS "[Usage] contacts/templates reset every month".

**Public marketing landing page at `/` (2026-06-01):** **Frontend-only, standard redeploy — NO migration, NO `npm install`, no new deps.** The bare domain previously redirected to `/dashboard` → login (visitors hit the login form). Now `app/page.tsx` is a full public landing: sticky nav (Sign In / Get Started, or **Go to Dashboard** when `useAuth()` has a session — adaptive, no forced redirect/flash), hero, 6-feature icon grid, a **"See it in action" features slider** (`components/landing/feature-slider.tsx` — dependency-free carousel with hand-built Tailwind UI mockups of Inbox/Broadcast/Analytics/Shopify-order using dummy data, no API/DB), a "why CodesApp" band, gradient CTA, Codentra footer. `/` is not a protected prefix in `middleware.ts` so it renders publicly; `/login`/`/register` still auto-forward authed users. (Live screenshot capture was ruled out — the backend `.env` `DATABASE_URL` is the Hostinger prod DB, not reachable/seeded locally; authed pages render from API calls so `next dev` alone shows empty shells.)

**DEFERRED — WhatsApp Business Calling API (voice) (researched 2026-06-01):** Build later (user: "we will do it later"). **Feasible on our stack without a media server** — the agent's **browser is the WebRTC endpoint** (`RTCPeerConnection`/`getUserMedia`), so media bypasses Hostinger; our `/webhooks/meta/{key}` (subscribe the **`calls`** field) + Socket.io relay handle SDP/ICE; call control = Graph **`/calls`** actions `pre_accept`→`accept`, `reject`, `terminate`, outbound `initiate`. Voice only (no video); up to 1000 concurrent; Opus. **One infra gap:** needs a **managed TURN** (Cloudflare Calls / Twilio NTS / metered / Xirsys) — can't self-host on Hostinger. **Prereqs:** enable calling (`POST {"calling":{"status":"ENABLED"}}`), WABA tier **≥2000** convos/24h, per-minute charges, outbound permission/opt-in, **no PSTN bridging** (answered in-app). **Phasing:** `MetaCallingService` + `calls` webhook + `calls` log table → Socket.io SDP/ICE relay → inbox call UI (ring/accept/decline/timer/mute/hangup) → TURN creds. Substantial multi-session build.

**Shopify Create-order modal refinements (2026-06-01, latest):** `cabe812` + `e51451c` + `8e604c9`, **frontend-only — standard redeploy**. (1) **Discounts now reflected in totals** — order summary computes per-line + order-level discounts (mirrors Shopify) and shows Subtotal → Item discounts → Order discount (input + applied −amount) → Shipping → **Total** (order discount was previously ignored in the total). Amounts show the rate currency when a shipping rate is picked. (2) **Per-item discount collapsed behind an inline `%` icon** on each item row (green when set) — click to reveal the discount input; discounted line price still shows. (3) **Section order is now: Items → Shipping → Order summary → Payment (COD/Prepaid) → Customer details → Tags → Notes** (shipping rates remain effect-driven so they recalc when the address/country are entered lower down).

**PWA install + desktop notifications (2026-06-01):** `7379b20`, **frontend + 1 additive backend field — standard redeploy, no migration/`npm install`**. (1) **Installable PWA** — `public/manifest.webmanifest` (standalone, `start_url=/dashboard`, theme `#16a34a`, `/icon.svg`) linked via root-layout `metadata.manifest` + `viewport.themeColor` + `appleWebApp`; `public/sw.js` service worker (install/activate/claim + no-op fetch for installability). (2) **WhatsApp Web-style OS notifications while the app is open** — `lib/notify.ts` (`registerServiceWorker`, permission, `showMessageNotification` coalesced per-conversation via `tag` + running "N new messages" count + inline **Reply**/**Open** actions, `clearConversationNotification`); `components/notification-gate.tsx` (SW register, routes SW→client `navigate` postMessage via `router.push`, dismissible "Enable notifications" prompt); `(app)/layout` fires an OS notification on `message.received` when the window **isn't focused** and you're not on that thread (sender name + text/media preview), and clears on open + `message.read.bulk`. (3) **Inline reply from the notification** — `sw.js` `notificationclick` handles the typed reply by minting a token via the httpOnly refresh cookie (`POST /api/auth/refresh`) then `POST /api/inbox/conversations/:id/send` (access token never stored); body/Open click focuses/opens the app to the chat. `meta-webhook` emit now includes `contactName`. **Scope note:** notifications fire only while a tab/PWA is open (no Web Push / closed-app delivery — deferred; would need VAPID + per-device subscription storage + server push).

**WhatsApp-style voice-note player (2026-06-01):** `e652f55`, **frontend-only — standard redeploy**. New `components/inbox/audio-message.tsx` replaces the default `<audio controls>` in the inbox bubble: play/pause + clickable & draggable **waveform scrubber** (deterministic pseudo-waveform per message, thumb dot, elapsed/total time; forces duration calc for ogg/opus that report `Infinity`). A **module-level audio bus** gives single-playback (starting one note pauses any other playing) + **auto-advance** to the next audio note on end. Green/white theming for outbound/inbound. Follow-up `9105d61`: auto-advance now fires ONLY when the immediately-next message is also audio (a text/image between two notes stops the chain — thread builds a `nextAudioMap` passed Bubble→AudioMessage; bus plays that exact id); waveform moved onto the play-button row so it's vertically centred.

**Inbox attachments + emoji + stickers (2026-06-01):** `b023671`, **frontend-only — standard redeploy, no migration/`npm install`** (inbound sticker download already existed in `meta-webhook.service`). (1) **Paste a screenshot/image** into the composer (`onPaste` → stages via `validateFile` + existing `/send-media`). (2) **Drag & drop** a file anywhere over the thread → full drop overlay → stages it (guarded to the 24h window + disabled mid voice-record; dragDepth counter avoids flicker). (3) **Emoji picker** — new dependency-free `components/inbox/emoji-picker.tsx` (categorized unicode grid), `Smile` button in the composer inserts at the cursor (plain text). (4) **Inbound stickers now render** — `Bubble` includes `sticker` in `isMedia` + renders the webp `media_url` as an image w/ lightbox (was previously invisible). Text emojis already rendered natively.

**Broadcast campaign builder + inbox/Shopify polish (2026-06-01):** Two commits, both **standard redeploy — NO migration, NO `npm install`** (no schema/Prisma change).
- `c696325` — (1) **Inbox search now matches message content**, not just contact name/phone (`inbox.service.listConversations` `where.OR` over contact name/phone + `messages.some.content contains`); placeholder → "Search name, phone or message". (2) **Shopify Create-order modal: Address + City are now REQUIRED** (button disabled until both filled, red field hint + inline note). (3) **Browser-autofill no longer bleeds into the chat/product search boxes** — chat search + product search are `type=search autoComplete=off` w/ explicit names; customer fields carry `autocomplete` tokens (name/tel/email/address-line1/address-level2).
- `5a02981` — **World-class broadcast campaign builder.** Backend additive (no schema): `POST /broadcasts/preview-audience` (live count + sample), `POST /broadcasts/test-send` (one real template msg, no counter touch), `POST /broadcasts/:id/duplicate` (clone→draft), **"All contacts"** audience (`audience.all` → all active contacts), and **per-recipient personalization** — variable values may be literals OR contact tokens `{{contact.name|phone|email}}` / `{{contact.custom.<key>}}`, resolved per contact at send time via shared `BroadcastsService.buildTemplateComponents` (worker + test-send). Frontend: `/broadcasts/new` rewritten as a **4-step wizard** (Details → Audience → Personalize → Review) with a sticky live WhatsApp-style `TemplatePreview`; `AudienceBuilder` extended to 4 modes incl. a searchable multi-select `ContactPicker`; personalization mapping UI + inline test-send; review step (send-now / schedule); **Clone** button on the list. New FE files: `components/broadcasts/{contact-picker,template-preview}.tsx`, `lib/broadcast-utils.ts`. New BE DTOs: `broadcasts/dto/{preview-audience,test-send}.dto.ts`.
- **Note:** webhook "test gives error" turned out to be a **404 from the user's own destination URL** (not a CodesApp bug); resolved by pointing the endpoint at a real POST handler.

---

## Prior status (Super-admin redesign batch)
**Phase:** Super-admin redesign batch COMPLETE (Phases 1a–6) — full client profile + invoice generator + Enterprise overrides + 90/99/100 usage notifier + per-tenant timezone + invoice PDF + legacy-invoice rewrite + Suspended-workflow polish (BillingBlocked itemized + Resume-access). First tenant ("Sois Life Sciences") LIVE end-to-end. All Frontend FE-1 → FE-3b + Shell-Polish-A/B/C + Admin-Console + Billing-Lifecycle + Inbox-Polish r1/r2 + Super-admin redesign 1a–5 shipped.  
**Last updated:** 2026-05-24 (Phase 5 — Suspended-workflow polish committed+pushed `9541ee4`. Frontend-only — standard redeploy, no migration, no `npm install`. Phase 6 docs sweep this commit.)  
**Previous:** 2026-05-23 (Super-admin redesign Phases 1a–4.5 + Stability + Timezone/PDF/Legacy-rewrite — culminating commit `0ca7cea`. TWO migrations to apply: `20260531000000_company_overrides_and_warnings` + `20260601000000_company_timezone` — both pair with redeploy WITH `npm install`.)  
**Previous:** 2026-05-22 (Admin-Console bug-fix session — 4 commits fixing impersonation flow + 401 interceptor role-awareness.)  
**Previous:** 2026-05-22 (Shopify tag-flow fix — pending tag now removed when customer presses after 2 min; flip confirm↔cancel now correctly removes old tag.)  
**Previous:** 2026-05-22 (Session Inbox-Polish — socket-offline fix + unread tab + mobile/swipe/lightbox UX + canned/quick replies + Shopify create-order; one new table `canned_replies`)  
**Auth session lifetime:** JWT access token expiry changed from `15m` → `7d` (matches refresh token). Users stay logged in for 7 days without silent token renewals. On logout the refresh cookie is cleared; access token lives in JS memory only so it's gone on tab/browser close. No schema/env change — standard redeploy only.  
**Shopify order default tags:** Every order created from the chat now pre-fills two default tags: the assigned agent's name + `CodesApp`. Both are removable by the agent before placing the order. Frontend-only change — standard redeploy.  
**Inbox-Polish:** shipped (type-clean) — 8 UX items. Socket auto-refresh (no more stuck "offline"), sticky Unread tab + count, mobile-header kebab, swipe-to-reply, image lightbox, canned/quick replies (`/api/canned-replies` + composer 2-option menu), Shopify create-order from chat (`/api/shopify/orders`). Round-1 committed+pushed `d9a14bd`; migration applied.  
**Inbox-Polish round 2:** shipped (type-clean, `next build` clean; NO schema change). Gate-unmount fix (instant chat open — no reconnect/flicker, Unread no longer resets), mobile `100dvh`, Shopify moved into the composer `+` menu with branded logo, slash (`/`) quick-reply autocomplete, Shopify order rework Phase 1 (product/variant picker, qty stepper, country, tags incl. auto agent name, COD/Prepaid, email capture) **+ Phase 2 Shopify shipping rates** (`POST /api/shopify/shipping-rates` → `draftOrderCalculate`; agent picks a rate → `shippingLine`). **Open: standard redeploy (no migration, no `npm install`); client must add `read_products` scope + re-paste Admin token for the product picker.**  
**Admin-Console:** shipped — `/super-admin/{billing,usage,audit}` pages + clients detail modal/delete/impersonate, wired to the 5 pre-existing super-admin endpoints. Impersonation originally used `sessionStorage` handoff; updated to `localStorage` (see below). No backend/migration/env. **Open: standard redeploy (no `npm install` needed).**
**Super-admin redesign — Phase 2 (2026-05-23, latest):** Full client profile page at `/super-admin/clients/[id]` — replaces the modal. New backend endpoint, new frontend route, list page trimmed.
- **Backend:** new `GET /api/super-admin/clients/:id/detail` (`SuperAdminService.getClientDetail`) returns the expanded payload in ONE call — company + subscription + users + a snapshot of current-month KPIs (active contacts / templates / users / messages / convos / window-open chats / open invoices / outstanding / MRR), current `usage_metering` row, full invoice history, Shopify integration row, last 50 audit-log rows. Effective `usage_limit_action` resolved (override `??` platform default). Sibling of the existing `GET /clients/:id` (kept intact for backward compat). Decimals wrapped in `numifyDecimals`.
- **Frontend `/super-admin/clients/[id]`:** header strip (logo + name + status pill + plan badge + MRR + Activate/Suspend/Reactivate/Impersonate); 8 snapshot tiles; Owner & users table; Integrations panel (WhatsApp / Meta webhook / Shopify connection cards); Webhook callbacks card with copy-to-clipboard chips (Meta `/webhooks/meta/{key}`, Shopify `/webhooks/shopify/{key}`, both resolved from `window.location.origin` at runtime); Plan & limits with per-limit progress bars (green/amber/red); Billing & lifecycle card (activated_at / suspended_at / grace_until / effective usage policy + override select + grace-date grant/clear + **per-row "Mark paid" buttons** wired to existing `POST /api/super-admin/billing/invoices/:id/mark-paid`); Activity log (last 50, action as tinted-green code chip); **Danger zone — Minimal variant only** (Delete client with **type-the-company-name** double-confirm; see "Phase 2 Danger-zone decision DEFERRED" below — reset-pw / force-signout / wipe-WA stay deferred).
- **Clients list:** Details button → `View profile` Link to the new page. Removed the Details modal + delete-confirm + grace/usage-policy controls (all moved to profile). Net `-300` lines.
- **Open:** standard redeploy (no migration, no `npm install`). Not hand-tested against live data yet.

**Super-admin redesign — Phase 3 (2026-05-23, latest):** Invoice generator UI + per-client one-off invoices + super-admin per-row Mark Paid. One small new backend endpoint; the other two actions reuse existing routes.
- **Backend:** new `POST /api/super-admin/clients/:id/invoices` (`SuperAdminService.createOneOffInvoice`). Creates an **off-cycle** invoice with a deliberately distinct number namespace `INV-{companyId}-OFF-{YYMMDD-HHMMSS}` — never collides with the cycle invoice numbers `INV-{companyId}-{cycleStartYYYYMMDD}` that `InvoiceGeneratorService.generateDueInvoices()` raises. `status='pending'`, `period=null`, `due_date` defaults to `now + 7d` (matches the cycle). BadRequestException on amount ≤ 0. No schema change — uses the existing `invoices` columns + a nullable `description`.
- **Frontend `/super-admin/billing`:** new **Run invoice generation** button (top-right, green CTA) → confirm dialog → calls existing `POST /api/super-admin/billing/invoices/generate` (the same routine the daily cron uses; idempotent — cycle invoices that already exist are skipped). Result toasted as `Generated N · skipped M`. Per-row **Mark paid** button on every pending/overdue invoice (was view-only; reuses existing `POST /api/super-admin/billing/invoices/:id/mark-paid` which auto-reactivates a cron-suspended company once all invoices are paid).
- **Frontend `/super-admin/clients/[id]`:** **+ New invoice** button next to the Invoices header in the Billing & lifecycle card → simple modal (amount, optional description, optional due date) → posts to the new endpoint and refetches the profile. Uses the same backdrop-click + Esc-safe modal pattern as the delete-confirm.
- **Open:** standard redeploy (no migration, no `npm install`). Not hand-tested against live data yet.

**Super-admin redesign — Phases 4 + 4.5 (2026-05-23, latest):** Enterprise plan + per-client editable limit overrides + 90/99/100% usage notifications + suspension email. **ONE migration in the whole batch.**
- **Migration `20260531000000_company_overrides_and_warnings`** (one-time phpMyAdmin Import; MySQL 8, no IF NOT EXISTS — re-run fails on duplicate column). Adds: `companies.{contact_limit_override,template_limit_override,user_limit_override} INT NULL` (Phase 4 — per-client editable caps) AND `usage_metering.thresholds_notified JSON NULL` (Phase 4.5 — fire-once ledger keyed `dim:threshold`, e.g. `["contacts:90","contacts:99","templates:90"]`). Pair with redeploy **WITH `npm install`** (Prisma client regen — else 5xx on inbox/billing/super-admin routes).
- **Effective limits resolver:** `common/utils/effective-limits.ts` returns `override ?? subscription.<field>`. Used by `PlanGuard` (100% enforce), `LimitNotifierService` (90/99/100 fire), `LimitWarningService` (legacy 80% webhook), and `SuperAdminService.getClientDetail` (UI).
- **PlanGuard:** now reads `companies.{contact,template,user}_limit_override` alongside the subscription and caches the resolved EFFECTIVE numbers (5m). Cache invalidated on override change.
- **New backend:** `MailService` (`common/services/`, Resend-or-SMTP, never-throws; auth keeps its own inline sender — not migrated this commit). `LimitNotifierService` (billing module — central 90/99/100 engine; fire-once via `usage_metering.thresholds_notified`; per threshold emits socket `usage.warning`, sends owner email, fires outbound webhook `subscription.limit.warning` / `subscription.limit.reached` at 100; non-throwing). `UsageMeteringService.increment` now calls both `LimitWarningService.check` (80%) AND `LimitNotifierService.evaluate` (90/99/100) after every metered increment. **Scope cut for v1:** only `contacts` + `templates` evaluated (the two metered + capped dimensions); `users` notifications deferred (users limit is a live count, not per-period).
- **New endpoint `GET /api/billing/usage-warnings`** (`AuthGuard('jwt')+TenantGuard`) — hydration for the in-app banner + navbar pulse on page load. Returns `[{dim,threshold,pct,current,limit,severity}]` for the currently-active warnings only.
- **New endpoint `PATCH /api/super-admin/clients/:id/limits`** (`{contact_limit?,template_limit?,user_limit?}`; field-level — `null` clears that override). Validates non-negative integers; invalidates the PlanGuard cache so new caps take effect next request.
- **Suspension email:** `LimitNotifierService.sendSuspensionEmail(companyId)` — fired (a) from `SuperAdminService.suspendClient` on the non-suspended → suspended transition only (no re-spam on double-click), (b) from `BillingService.enforceCron` for every auto-suspended company per run. Owner email shows outstanding balance + `admin@codentra.pk` contact.
- **Frontend banner (`components/usage-warning-banner.tsx`):** sticky above the navbar in `(app)/layout.tsx`. Hydrates from `/billing/usage-warnings` on mount, subscribes to `usage.warning` socket for live cross. **Per-session dismissal** (sessionStorage key `${companyId}:${period}:${dim}:${threshold}`) — re-appears next session while the condition holds. Yellow (90%) static / red (99%, 100%) **pulsing** gradient; "View usage" link to `/billing`, X to dismiss. Reports highest active severity up to the shell.
- **Frontend navbar:** pulsing `AlertTriangle` chip beside the company name when severity is `critical` (≥99%); static amber chip at `warn` (90%); hidden otherwise. Clicks through to `/billing`.
- **Frontend `/super-admin/clients/[id]`:** the **Plan & limits** card now shows progress bars against EFFECTIVE limits (override ?? plan default), each bar gets a `OVR` purple chip when an override is active and a `plan default N` footnote. **Edit overrides** modal (3 numeric inputs; blank = clear override) calls the new PATCH endpoint.
- **Open:** apply the migration on prod + redeploy WITH `npm install`. Not hand-tested against live data yet.

**Timezone + PDF invoice + Legacy-invoice rewrite (2026-05-23, latest):** Three features in one commit. ONE schema change (the timezone column); the others reuse existing endpoints.
- **`companies.timezone` (migration `20260601000000_company_timezone`)** — nullable `VARCHAR(64)` for the tenant's IANA name. Frontend `lib/utils.ts` has `setActiveTimeZone(tz)` that AuthProvider calls after `/auth/me`. `fmtDate`/`fmtDateTime` now build `Intl.DateTimeFormat` with `timeZone: activeTimeZone` so the WHOLE app renders timestamps in the tenant's clock. `null` = browser default. Auth-controller `PATCH /api/auth/company/timezone {timezone:string|null}` (owner/admin only) validates the IANA name via `Intl` before writing. Apply migration + redeploy **WITH `npm install`**.
- **Beautiful printable invoice (`/billing/invoice/[id]/print`)** — dedicated route under `(app)/` (JWT-gated). Hydrates from the already-existing `GET /api/billing/invoices/:id` (extended in this commit to include company logo, owner, plan snapshot). A4-portrait print stylesheet via `@page`; "Print / Save as PDF" button uses `window.print()` and the browser produces the PDF natively — no puppeteer, no new dep. Tenant `/billing` page has a `PDF` icon-link on every invoice row + a "Download PDF" CTA inside the existing detail modal. Super-admins reach it via the existing impersonate flow.
- **Legacy-invoice rewrite script (`backend/scripts/rewrite-legacy-invoices.ts`)** — one-shot CLI for pre-billing-lifecycle invoices. Dry-run by default; `--apply` writes; `--company=N` scopes to one tenant. Recomputes `invoice_number` to `INV-{companyId}-{cycleStartYYYYMMDD}`, `period` to the cycle-start month, `due_date` to `cycleStart + 7d`, `description`, and adds `cycle_index`/`cycle_start` to `plan_snapshot`. NEVER touches `status`, `paid_at`, or `amount`. Skips invoices whose company has no `activated_at` and any that would collide with an existing canonical number. Excluded from the nest build via `tsconfig.build.json` (the `scripts/` directory was shifting nest's rootDir; without the exclude `dist/main.js` ends up at `dist/src/main.js` and `server.js` can't find it).
- **Open:** apply migration on prod + redeploy WITH `npm install`. Legacy script is opt-in (`npx ts-node scripts/rewrite-legacy-invoices.ts --apply` after confirming dry-run output).

**Super-admin redesign — Phase 5 (2026-05-24, latest):** Suspended-workflow polish. Frontend-only — no migration, no `npm install`, no new backend endpoint.
- **`components/billing-blocked.tsx`:** the screen a suspended tenant sees instead of the app shell now (a) lists each outstanding invoice with **days-overdue** computed from `due_date`, (b) shows a separated **Total due** row, and (c) renders an **"Email billing support"** CTA — a `mailto:admin@codentra.pk` link with pre-filled subject `[Suspension] {company name} — settle outstanding $N` and a body that itemizes the invoices and totals. Pulls `company.name` from `useAuth()` (already on `/auth/me`). Sign-out button kept.
- **`/super-admin/clients/[id]`:** new **Resume access** amber panel rendered ABOVE the Danger zone, **only when `activation_status==='suspended'`**. One-click action: iterate every pending/overdue invoice and call the existing `POST /api/super-admin/billing/invoices/:id/mark-paid`, then `PATCH /api/super-admin/clients/:id/activate`. Each step is independent (no transaction available across these endpoints); toast summarizes the result (`Access resumed (3 invoices settled)` / `Access resumed (2 paid, 1 failed)` / `Marked N paid — reactivation failed`). Audit entries land automatically because `markPaid` and `activateClient` already log them. Uses the existing `ConfirmDialog`. No new endpoint, no new type.
- **Open:** standard redeploy (no migration, no `npm install`). Not hand-tested against live data yet.

**Super-admin redesign — Phase 2 Danger-zone decision DEFERRED (2026-05-23):** The Phase 2 client-profile page (`/super-admin/clients/[id]`) will include a bottom-of-page "Danger zone" section. The scope of that section is **deferred** — Phase 2 will ship with the **Minimal** variant only (just the existing `DELETE /api/super-admin/clients/:id` exposed via a type-the-company-name double-confirm). Reset-owner-password / force-sign-out / wipe-WhatsApp-creds are NOT in Phase 2; they can be added later as their own phase if a need arises. **Do not implement them in Phase 2 unless the user explicitly reopens the question.**

The three deferred items (all backed by NEW endpoints + 1 schema column for force-sign-out — none of which exist today):
- **Reset owner password** — `POST /api/super-admin/clients/:id/reset-owner-password` — generates a temp password, returns it once, forces change-on-next-login.
- **Force sign-out (revoke all sessions)** — needs a `users.refresh_token_invalidated_at` (or `token_version`) column the JWT strategy checks; invalidates every refresh token for the tenant.
- **Wipe WhatsApp credentials** — `POST /api/super-admin/clients/:id/wipe-whatsapp` — nulls encrypted Meta tokens + webhook secrets so the tenant must re-onboard. Useful if a token leaks.

Out of scope entirely (do not re-propose): hard-delete data while keeping the company (no use case); GDPR anonymize/export (deserves its own page, not a danger-zone button).

**Super-admin redesign — Phase 1b (2026-05-23, latest):** Repainted the 5 remaining dark pages (`/super-admin/{billing, plans, usage, audit, settings}`) to the new light Power-BI chrome so the whole super-admin area is visually consistent. Frontend-only, no backend/schema/env change.
- **Billing:** light white-card table, lighter status pills (paid=green, pending=amber, overdue=red, cancelled=slate), title with Receipt icon chip, filter chips matching the new design tokens.
- **Plans:** white card + light table; webhook column now uses a pill; edit button is a hover-tinted icon-button; New-plan CTA gets a shadow; form inputs got `focus:ring-green-600`.
- **Usage:** light card + plan-name pill; each capped cell now shows a **slim progress bar** under the number (green/amber/red), making at-a-glance limit pressure visible per row.
- **Audit:** light card + table; user shown with name/email stack; `action` rendered as a tinted-green code chip; metadata shown in a subtle code box; title with ScrollText icon chip.
- **Settings:** white card; selected radio gets a green ring + tinted bg; Save button shadowed; success state shows the CheckCircle.
- **Open:** standard redeploy (no migration, no `npm install`).

**Super-admin redesign — Phase 1a (2026-05-23):** Visual foundation + comprehensive overview.
- **Backend:** `getDashboard()` rewritten — single endpoint returning KPIs (totalClients/active/pending/suspended/totalUsers/MRR/invoiced-this-month/paid-this-month/outstanding/new-signups/active-conversations-today), 90-day signups trend, top 5 pending approvals (incl. owner email), top 5 overdue invoices (with days-overdue), last 10 audit events. No schema change.
- **Frontend:** super-admin shell repainted to a light Power-BI-style chrome (white card layout, sticky nav, gradient brand chip, mobile-friendly horizontal nav). New Overview page: 10 colored KPI tiles, signups area chart, three side-by-side widgets (Pending approvals / Overdue invoices / Recent activity), "Today" strip with active conversations. Clients list restyled to the same light design — table with avatar column, MRR column, status filter chips with live counts, in-place Details modal preserved.
- **Other super-admin pages (billing/plans/usage/audit/settings) still on dark styling** — they will visually clash with the new light chrome until Phase 1b restyles them (next commit). Functionally unaffected.
- **Open:** standard redeploy (no migration, no `npm install`).

**Analytics rebuild — Power-BI-style dashboard (2026-05-23, latest):** Full ground-up replacement of the analytics page + a new single-call backend endpoint.
- **Backend:** new `GET /api/analytics/dashboard?from&to&granularity&compare` returning one payload with everything: range-aware KPIs (sent, received, active convos, unique contacts engaged, new contacts, delivery %, read %, reply %, **real avg first-response latency**, bot-handled %), each carrying `prev` + `deltaPct` (previous-period comparison: same window length ending at `from`), plus a time-series trend (hour or day buckets), funnel totals (sent/delivered/read/replied), conversation status breakdown, hourly heatmap (DOW×hour), agent leaderboard (using NEW `messages.user_id` for true per-agent attribution), top-10 most-active contacts, conversation cost, and current-month usage vs plan. Cache 60s (was 5 min on the old patchwork). Old `/overview /funnel /agents /conversation-cost /usage` routes left in place for backward-compat.
- **Schema:** new migration `20260530000000_message_user_id` adds `messages.user_id INT NULL` (FK to users, ON DELETE SET NULL) + index. `messages.created` in `sendMessage`/`sendMedia` now writes `user_id`. **Open: apply migration on prod + redeploy WITH `npm install`** (Prisma client regen).
- **Frontend:** new `/analytics` page — sticky filter bar (1d/7d/30d/90d/custom + compare-to-previous toggle), 10 colored KPI tiles with ↑/↓ delta chips and previous-period values, smooth gradient area trend chart, custom horizontal funnel (with stage-to-stage conversion %), conversation-status donut, day-of-week × hour-of-day **heatmap** with green-intensity scale, agent leaderboard with real per-agent attribution + real response time, most-active contacts table, cost + usage cards. Tailwind only, recharts for trend/donut. Modern card layout with subtle gradients.
- **Fixes vs old analytics:** KPI strip now respects the date range (was lifetime); avgResponseTime is now real first-response latency (was conversation lifetime); `messagesSent` per agent now comes from `messages.user_id` (was "outbound messages on conversations currently assigned to that user" — wildly misattributed); reply rate vs replied-line definitions are now consistent within the dashboard.

**Inbox + shell + Shopify modal overhaul (2026-05-23, latest):** Two commits.
- `0167151` — **Shopify Create-Order modal**: floating **draggable** window with NO backdrop (chat behind stays selectable/copyable; closes only via X/Cancel); customer lookup UI deferred behind a small "under development" notice (order still auto-creates/links a Shopify customer server-side via new `findOrCreateCustomer()`); order now sends **billingAddress = shippingAddress** so customer records are complete; **`draftOrderCreate.userErrors` now logged even when the draft is created** so silently-dropped order/line discounts are diagnosable from the Runtime log; reworked discount controls (unified `DiscountInput` with %/flat segmented pill toggle); shipping section restyled as selectable rate cards and "No shipping" radio removed (auto-selects the first/cheapest rate); customer fields re-laid-out into standard pairs.
- `d4d0c30` — **Inbox/shell**:
  - **Socket auto-reconnect** on `visibilitychange` / `focus` / `online` — backgrounded tabs no longer get stuck "offline" until manual refresh.
  - **Message Copy** via WhatsApp-style Reply/Copy menu — caret button on desktop hover, long-press on mobile (cancels cleanly on horizontal swipe so swipe-to-reply is unaffected). Uses `navigator.clipboard` + toast.
  - **Mobile keyboard fix** — composer auto-focus on chat open is now gated on `matchMedia('(pointer: fine)')`; touch devices no longer pop the on-screen keyboard the instant a chat opens.
  - **"Open" inbox tab** now filters by `window_expires_at > now` (the 24h WhatsApp service window), not the workflow `status` column — matches the "you can still message freely" mental model. Pending/Resolved continue to use the status column.
  - **Sidebar toggle on all breakpoints**: hamburger always visible, default open on desktop / closed on mobile; toggling closed slides the sidebar fully off-canvas (mobile-style overlay with backdrop) on desktop too; nav clicks only auto-close on mobile.
  - **Auto-assign** — first agent to reply owns the chat **only when it's currently unassigned** (never steals manual/auto assignment); `autoAssignOnReply()` helper called from both `sendMessage` and `sendMedia`; userId threaded through the controller for `/send` and `/send-media`.

**Open:** standard redeploy (no migration, no `npm install`).
**Resolved:** `20260529000000_audit_log_user_nullable` migration applied on prod (bot audit-log FK fix is now live in DB).
**Super-admin logout fix (2026-05-22, latest):** Logout called the tenant `/auth/logout` (clears `refresh_token`), leaving the super-admin's `sa_refresh_token` cookie alive → session never ended (and the new login-rehydration bounced it back in). Added `POST /super-admin/auth/logout` (clears `sa_refresh_token`); frontend now calls it + `setAccessToken(null)`. Backend change — **redeploy (no migration, no `npm install`)**.
**Super-admin cross-tab session + bot audit FK (2026-05-22, latest):** Two fixes. (1) **SA login persists across tabs** — `super-admin/login/page.tsx` now rehydrates on mount via `POST /super-admin/auth/refresh` (the `sa_refresh_token` cookie); a valid session redirects straight to the dashboard instead of re-showing the form. Frontend-only. (2) **Bot audit-log FK fixed** — `audit_logs.user_id` made nullable (`schema.prisma` `Int?`/`User?`, `bot-engine.service.ts` writes `null` not `0`, migration `20260529000000_audit_log_user_nullable`). **Open: apply that migration (phpMyAdmin Import) + redeploy WITH `npm install`** (Prisma client regen for the nullable column); the SA-login fix needs only the standard redeploy. Impersonation confirmed WORKING live by the user.
**Admin-Console impersonation — ROOT CAUSE FIXED (2026-05-22, later session):** The four earlier commits were all correct (verified present in committed `dist`/`dist/web` + pushed; HEAD `1b7faf8`) but never the cause. The real blocker was **`frontend/src/middleware.ts`**: its `(app)/*` gate redirects to `/login` whenever the `refresh_token` cookie is absent — and an impersonation tab legitimately has none (super-admin holds only `sa_refresh_token`; the impersonation token is in-memory via localStorage). So `GET /dashboard` was bounced to `/login` server-side, before AuthProvider could consume `ca_impersonation_token`. **Fix:** opener sets a short-lived JS marker cookie `ca_impersonation_handoff` (max-age 30s) before `window.open`; middleware now allows the request when that cookie OR `refresh_token` is present; AuthProvider clears the marker after consuming the token. Token still travels via localStorage (unchanged). Frontend rebuilt + `sync:web` re-run; `dist/web` regenerated. See ERRORS "[Admin-Console] ROOT CAUSE FOUND". **Open: standard redeploy (no migration, no `npm install`) — then hand-test impersonation live.**
**Admin-Console bug-fix session (2026-05-22):** Four commits applied to fix impersonation + super-admin session issues (all correct, all kept — see root-cause note above).
- `925ab00` — removed `noopener` from `window.open` in `super-admin/clients/page.tsx` (noopener gives the new tab an empty sessionStorage)
- `598a891` — `super-admin.service.ts` `impersonate()`: wrapped `auditLog.create()` in `.catch()` so an FK violation doesn't crash before `jwt.sign()` and prevents the token from being returned
- `ed43e98` — `lib/api.ts` 401 interceptor: (a) skip if no token in memory (prevents race on new tab), (b) decode role from JWT and use `/super-admin/auth/refresh` for super-admins instead of always calling tenant `/auth/refresh`
- `1b7faf8` — switched impersonation token handoff from `sessionStorage` to `localStorage` in both `super-admin/clients/page.tsx` and `auth-context.tsx`; `auth-context` mount effect reads `localStorage` (not sessionStorage) as the first impersonation branch  
**Shell-Polish-B:** shipped — `conversations.pinned_at` + `cleared_before` (migration `20260526000000_conversation_pin_clear`), `POST /api/inbox/conversations/:id/{pin,unpin,clear}`, company-wide pin, server soft-marker clear, block via existing `contacts.status`. No socket shape change. **Open: apply migration on prod + redeploy WITH `npm install`.**  
**Shell-Polish-C:** shipped — `OgModule` (`GET /api/og`, JWT-guarded, SSRF-blocked, regex-parsed, in-memory cache 24h ok / 1h fail) + frontend `OgPreviewCard` + shared `extractUrls`/`autolinkText`; inbound text only. No schema/socket/dep/env change. Needs standard redeploy + hand-test.  
**`/login` pending-approval polish:** verified on live 2026-05-19 (user confirmed verified-green in the pre-session check) — no further work needed.  
**Shell-Polish-A open item:** apply migration `20260525000000_company_logo` on prod (phpMyAdmin Import) + redeploy WITH `npm install` (regenerates Prisma client for `companies.logo_url`) before logo upload/`/auth/me` company field work live. [Migration applied 2026-05-25.]  
**FE-2d open item:** apply migration `20260519000000_message_context_and_caption` on prod (phpMyAdmin Import) + redeploy before outbound media/reply is usable live.  
**FE-3 (2026-05-19):** all remaining pages shipped — `/analytics`, `/billing`, `/webhooks`, `/settings`, `/super-admin/plans` (frontend-only, no backend/migration). Needs redeploy + staging hand-test.  
**FE-3b (2026-05-19):** team management + profile/password + Shopify settings (backend + UI, additive, no migration). Needs redeploy + staging hand-test.  
**FE-2d follow-ups (2026-05-19):** new-convo unread badge fix; Meta failure reason surfaced on the failed tick; WhatsApp-style attach type menu; composer autofocus; dropped image/webp (Meta jpeg/png only); **voice notes** — `opus-recorder` ogg/opus in-browser, record bar (timer/pause/cancel/send) via existing `send-media`. No new backend/migration. Needs redeploy.  
**Last session:** FE-2a + FE-2b shipped, then a long live-bring-up of the first real client surfaced and fixed a chain of production issues (see "Session FE-2c"). Multi-tenant webhooks now run on **Option B** (each client uses their own Meta app; per-tenant callback URL `/webhooks/meta/{webhook_key}` + per-company app secret/verify token, env fallback) — forward-compatible with the future Tech-Provider/Embedded-Signup model (Option A) when Meta verification is obtained. Open items: apply migration `20260518000000_option_b_webhooks` on prod (phpMyAdmin) if not yet; run the media-path backfill SQL (ERRORS.md); `SUPER_ADMIN_IP_WHITELIST=*` still loose; reply/forward/delete inbox interactions deferred to the outbound-media/attachment phase.

**Phase 2 production verification (2026-05-15):**
- ✅ `GET /health` → 200 with `{success:true,data:{status:'ok'}}`
- ✅ `GET /inbox/conversations` → 401 (route mapped, guard active)
- ✅ `GET /bots`, `/contacts`, `/broadcasts`, `/templates` → all 401
- ✅ `GET /webhooks/meta?hub.verify_token=<valid>` → 200 plain text challenge
- ✅ `GET /webhooks/meta?hub.verify_token=wrong` → 403 forbidden
- ✅ Schema: `segments`, `conversation_labels`, `conversation_notes` tables created; `messages.broadcast_id`, `read_at`, `read_by_user_id` columns added; `conversations.unread_count` added; `broadcasts.status` enum extended with `cancelled`
- ✅ Meta env vars set: `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_GRAPH_VERSION=v19.0`
- ⏳ Meta Developer Console webhook registration — to be done in Meta panel (Callback URL = `https://apps.codentra.pk/webhooks/meta`)

**Deployment lessons (added to ERRORS.md):**
- Hostinger Cloud Apps has NO Restart button — use "Stop all running processes" then any HTTPS request lazy-starts the app
- Stale processes from a previous crash block the new deploy on the same port (silent boot hang)
- Entry file must be `main.js` (not `dist/main.js`) with Output directory `dist`
- Runtime log ≠ Access log ≠ Build log — three separate Hostinger panels

**Production verification:**
- ✅ `GET /health` → 200 with `{success:true,data:{status:'ok'}}`
- ✅ `POST /super-admin/auth/login` → 201 with JWT access token + refresh cookie
- ✅ Super admin row in MySQL (id=1, email=admin@codentra.pk, role=super_admin)
- ✅ All 16 tables present in `u633194943_codes_app` database
- ✅ JobQueueService polling every 2s without errors
- ✅ SuperAdminIpGuard correctly enforcing IP whitelist with real client IPs

**Production stack final config:**
- Host: Hostinger Business Web Hosting (Cloud Apps deploy)
- Node: 20.x (Hostinger's alt-nodejs20)
- DB: MariaDB 11.8.6 on `127.0.0.1:3306` (not `localhost` — IPv6 grant mismatch)
- DATABASE_URL has `?connection_limit=1&pool_timeout=0` to dodge Prisma Rust panics
- bcryptjs (not bcrypt — no native compile on shared hosting)
- dist/ pre-compiled and committed (Hostinger build OOMs on nest build)
- Express `trust proxy` enabled (real client IP behind Hostinger's hcdn proxy)
- Output directory: `dist`, Entry file: `main.js` (not `dist/main.js` — Hostinger wraps)

---

## Phase 1 — Foundation
| Task | Status | Notes |
|---|---|---|
| Prisma schema (all tables + jobs table) | ✅ Complete | 16 tables, all enums, all indexes; jobs table for MySQL queue |
| Prisma middleware (tenant scope) | ✅ Complete | Slow query logging >500ms in dev; $connect/$disconnect lifecycle |
| TenantGuard | ✅ Complete | Reads companyId from JWT, checks activation_status=active |
| PlanGuard | ✅ Complete | @PlanLimit decorator, CacheService (5min TTL) |
| CronGuard | ✅ Complete | X-Cron-Secret header check |
| SuperAdminIpGuard | ✅ Complete | Comma-split whitelist, bypassed in dev |
| RolesGuard | ✅ Complete | @Roles() decorator |
| EncryptionService | ✅ Complete | AES-256-GCM, random IV, base64 encoding |
| CacheService | ✅ Complete | node-cache wrapper, subscription/analytics namespaces |
| MediaService | ✅ Complete | saveBuffer, downloadFromUrl, deleteFile, getCompanyMediaDir |
| JobQueueService | ✅ Complete | MySQL polling, SKIP LOCKED, backoff, registerWorker |
| EncryptionService unit tests | ✅ Complete | 5 tests, all passing |
| Auth module (register, login, JWT) | ✅ Complete | All DTOs, JwtStrategy, bcrypt cost 12 |
| Email verification flow | ✅ Complete | nodemailer, UUID token, inline HTML templates |
| Refresh token flow | ✅ Complete | httpOnly cookie, 7d expiry |
| 2FA scaffold | ✅ Complete | /auth/2fa/setup and /auth/2fa/verify endpoints (not enforced) |
| Super admin seeder | ✅ Complete | Idempotent, bcrypt cost 12 |
| Super admin login (/super-admin/login) | ✅ Complete | SuperAdminIpGuard applied |
| Super admin panel (clients, plans, billing) | ✅ Complete | All 12 endpoints, impersonate with audit log |
| Usage metering engine | ✅ Complete | Atomic SQL increment, 80% warning with TODO for webhook |
| Shopify integration module | ✅ Complete | OAuth, HMAC verify, connect/disconnect, raw body handler |
| GitHub Actions CI/CD | ✅ Complete | SSH deploy to Hostinger, prisma migrate deploy |
| server.js entry point | ✅ Complete | Loads dist/main.js |
| .env.example | ✅ Complete | All vars, no REDIS_URL |
| Frontend auth pages | ✅ Complete | /login, /register, /verify-email, /forgot-password, /reset-password |
| Frontend super admin pages | ✅ Complete | /super-admin/login, /super-admin/dashboard |
| Auth context (token in memory) | ✅ Complete | React Context, axios interceptor for 401→refresh |

## Phase 2 — Core Modules
| Task | Status | Notes |
|---|---|---|
| Shared inbox (Socket.io, assignments) | ✅ Complete | InboxGateway with JWT handshake, room=`company:{id}` |
| 24hr conversation window enforcement | ✅ Complete | Non-template send throws 403 once window expires |
| Collision detection | ✅ Complete | `agent.viewing` / `agent.left` socket events |
| Meta inbound webhook + HMAC verify | ✅ Complete | sha256= prefix tolerated, plain-text GET challenge |
| Message worker (concurrency=3) | ✅ Complete | Streams media with per-type size cap, sets 7-day expiry |
| Contacts CRM (CRUD, tags, segments) | ✅ Complete | Segment filter→Prisma where, tag intersect in-memory |
| CSV contact import | ✅ Complete | `csv-parse` streaming, 5MB cap, plan-limit enforced mid-import |
| Templates (Meta sync, in-app creation) | ✅ Complete | `/sync` paginates Meta, `POST` submits + persists rejection_reason |
| Broadcasts (job queue, scheduling, throttle) | ✅ Complete | 10 msg/sec via `delayMs = i*100`, cancel deletes pending jobs |
| Keyword bot engine | ✅ Complete | exact/contains/regex; `fire_webhook` stub for Phase 3 |

## Phase 3 — Growth Layer
| Task | Status | Notes |
|---|---|---|
| Outbound webhooks (HMAC, retry, logs) | ✅ Complete | Dispatcher + worker (concurrency 3), HMAC-SHA256, status-code policy, stale-backlog drain |
| Analytics dashboard | ✅ Complete | $queryRaw aggregations, 5m cache (usage never cached), 90-day range cap |
| Billing module | ✅ Complete | Invoices + subscription + super-admin overview + auto-invoice cron + 80% limit-warning |
| Cloud API wizard | ✅ Complete | 5-step onboarding state machine, 503 on placeholder key, per-company Meta creds |
| Media cleanup cron (7-day deletion) | ✅ Complete | + job orphan release + 30-day purge; CronGuard header OR ?secret= fallback |

## Phase 4 — Future
| Task | Status | Notes |
|---|---|---|
| OpenAI integration | ⬜ Not started | |
| WooCommerce integration | ⬜ Not started | |
| Google Sheets integration | ⬜ Not started | |
| White label | ⬜ Not started | |

## Frontend Pages
| Page | Status | Notes |
|---|---|---|
| /login | ✅ Complete | |
| /register | ✅ Complete | |
| /verify-email | ✅ Complete | |
| /forgot-password | ✅ Complete | |
| /reset-password | ✅ Complete | |
| /super-admin/login | ✅ Complete | |
| /super-admin/dashboard | ✅ Complete | Placeholder with stats cards |
| /super-admin/clients | ✅ Complete | FE-2a: list (server pagination), client-side search/status filter, PATCH activate/suspend with optimistic UI + confirm; under new super-admin layout |
| /super-admin/plans | ⬜ Not started | |
| /dashboard | ✅ Complete | FE-1: KPI/%, funnel + daily-msg charts, usage bars, range filter, empty state |
| /inbox | ✅ Complete | FE-1: list panel (filters, search, label, mine, pagination) via inbox layout |
| /inbox/[id] | ✅ Complete | FE-1 + FE-2d: thread, inbound media, ticks, 24hr composer, template picker, notes, full socket wiring; **FE-2d** outbound media (attachment picker/preview, caption) + reply-with-context (quote strip, per-message reply, jump-to-original) |
| /contacts | ✅ Complete | FE-2a: table/cards, search, status/tag/segment filters, client-side last-activity, new/edit modal, CSV import (3-step), soft delete, segments drawer, server pagination |
| /contacts/[id] | ✅ Complete | FE-2a: profile, inline tag editor, custom-fields inline edit, block/unblock/archive, edit modal, soft delete (timeline omitted — no backend endpoint) |
| /templates | ✅ Complete | FE-2a: status filter, card grid, create form + live WhatsApp preview, Sync from Meta, detail modal w/ rejection_reason, soft delete |
| /broadcasts | ✅ Complete | FE-2b: status filter, list, send/schedule/cancel, analytics modal, live broadcast.progress socket |
| /broadcasts/new | ✅ Complete | FE-2b: create/edit draft (?id=), template select, audience builder (segment/filter), variables, Save / Save & send |
| /bots | ✅ Complete | FE-2b: keyword bot CRUD, action builder (5 types), optimistic toggle, hard-delete confirm |
| /webhooks | ✅ Complete | FE-3: endpoint CRUD modal (url/secret/events/status), toggle/test/delete, delivery logs tab (status filter, pagination, retry) |
| /analytics | ✅ Complete | FE-3: overview %, daily funnel line chart, agent bar + leaderboard, conversation cost, usage vs plan, 7/30/90d range |
| /billing | ✅ Complete | FE-3: plan + usage card, invoices list (status filter, pagination), invoice detail modal |
| /settings | ✅ Complete | FE-3 + FE-3b + **Shell-Polish-A**: tabs — WhatsApp, **Team**, **Shopify**, Security (2FA), **Profile** (editable name + change password + **Company branding** logo upload/remove owner/admin-only + **Notification sound** 5 device-local tones w/ preview) |
| /settings/shopify | ✅ Complete | FE-3b: Shopify tab inside /settings (connect→OAuth, order-event toggles, disconnect) |
| /super-admin/plans | ✅ Complete | FE-3: list + create/edit plan modal; nav link added to super-admin layout |
| /onboarding (Cloud API wizard) | ✅ Complete | FE-1: 5-step wizard, 503 handling, owner reset, status-driven |

---

## Completed Sessions Log

### Session 1 — 2026-05-15
**Built:** Complete Phase 1 Foundation  
**Files created:**
- `codesapp/backend/` — full NestJS app (packages, config, all source files)
- `codesapp/frontend/` — Next.js 14 app (packages, config, 7 auth pages)
- `codesapp/backend/prisma/schema.prisma` — 16 tables + all enums + all indexes
- `codesapp/backend/src/common/` — EncryptionService, CacheService, MediaService, JobQueueService, all guards, filter, interceptor, decorators
- `codesapp/backend/src/modules/auth/` — full auth module (DTOs, service, controller, JWT strategy)
- `codesapp/backend/src/modules/super-admin/` — full super admin module
- `codesapp/backend/src/modules/usage-metering/` — atomic increment engine
- `codesapp/backend/src/modules/integrations/shopify/` — OAuth + HMAC scaffold
- `codesapp/database/seeders/super-admin.seeder.ts`
- `codesapp/.github/workflows/deploy.yml`
- `codesapp/backend/.env.example`
- `codesapp/.gitignore`
- All docs updated in `chatcode-docs/`

**Key decisions:**
- ChatCode renamed → CodesApp everywhere
- Redis/BullMQ removed → MySQL `jobs` table + `node-cache`
- Job poller: `setInterval(2s)` + `SELECT ... FOR UPDATE SKIP LOCKED`
- Refresh token: httpOnly cookie, access token in JS memory only
- node-cache requires `require()` not ES import (CommonJS module)

**Smoke test results:**
- `npx tsc --noEmit` → clean (0 errors)
- `npm run build` → clean dist/ output
- `node dist/main.js` → all routes mapped, fails only on MySQL connect (expected)
- `npm test encryption.service.spec` → 5/5 passing

**Next task:** Start Phase 2 — Session 2 prompt in PROMPT_PLAYBOOK.md (Shared Inbox backend + Socket.io gateway)

---

### Session 2 — 2026-05-15 (Phase 2 Backend)
**Built:** Complete Phase 2 messaging core — backend only (frontend is a separate session)

**Files created:**
- `backend/prisma/migrations/20260516000000_phase2_inbox/migration.sql` — additive DDL for 3 new tables + 4 new columns + 2 new indexes + broadcast status enum extension
- `backend/src/modules/inbox/` — 13 files: controller, service, gateway, ws-jwt guard, MetaClient, Meta webhook controller, Meta webhook service (worker), 5 DTOs, spec
- `backend/src/modules/contacts/` — controller, service, csv-import service, segments controller, segments service, 4 DTOs, segments spec
- `backend/src/modules/templates/` — controller, service, meta-template-sync service, 2 DTOs
- `backend/src/modules/broadcasts/` — controller, service, worker, plan guard, 3 DTOs
- `backend/src/modules/bots/` — controller, service, bot-engine service, 2 DTOs, spec

**Files modified:**
- `backend/prisma/schema.prisma` — added `ConversationLabel`, `ConversationNote`, `Segment` models; `Conversation.unread_count`; `Message.broadcast_id`, `Message.read_at`, `Message.read_by_user_id`; new indexes; `BroadcastStatus.cancelled` enum value
- `backend/src/app.module.ts` — registered InboxModule, ContactsModule, TemplatesModule, BroadcastsModule, BotsModule
- `backend/.env.example` — added `META_GRAPH_VERSION=v19.0`
- `CLAUDE.md` — module tree updated, env var added
- `SCHEMA.md` — 3 new table sections, column additions, broadcast status enum
- `ARCHITECTURE.md` — added "Inbox real-time event reference", "Broadcast throttle implementation", "Bot engine — fire_webhook handoff", "Cross-module forward references"
- `ERRORS.md` — added "Phase 2 Migration one-time-import note" and "Prisma InputJsonValue cast"

**Key decisions:**
- MetaClientService uses Node 20 native `https` module (no axios dep added) with 10s timeout
- Meta access tokens stored encrypted inside `companies.onboarding_status.metaAccessToken` JSON — no schema change required
- InboxGateway authenticates at `handleConnection()` so unauthenticated sockets disconnect at handshake, not per-event
- Bot `fire_webhook` enqueues to `'webhook'` queue (no worker yet) — Phase 3 will register the handler
- Cycle between `InboxModule` and `BotsModule` resolved with `forwardRef` on both sides
- Broadcast cancel uses `DELETE FROM jobs WHERE JSON_EXTRACT(payload, '$.broadcastId') = ?` — works on MariaDB 11
- Segment tag filter is post-fetch (MySQL JSON array containment requires raw SQL)
- CSV import polls usage_metering.contacts_stored against plan limit and stops mid-stream when capped

**Smoke test results:**
- `npx tsc --noEmit` → 0 errors after Prisma generate
- `npm run build:local` → clean `nest build`
- `node dist/main.js` → all new routes mapped (`/inbox/*`, `/webhooks/meta`, `/contacts/*`, `/contacts/segments/*`, `/templates/*`, `/broadcasts/*`, `/bots/*`), 'message' and 'broadcast' workers registered, gateway subscriptions logged
- `npm test` → **4 suites, 20 tests, all passing** (encryption ×5, bot-engine ×5, segments ×5, meta-webhook ×5)

**Next task:** Phase 2 frontend session (inbox UI, contacts UI, broadcasts UI, bots UI) — OR jump to Phase 3 (outbound webhooks, analytics, billing, Cloud API wizard). See `PROMPT_PLAYBOOK.md` for Session 3+ prompts.

---

### Session 3 — 2026-05-16 (Phase 3 Backend)
**Built:** Outbound Webhooks, Analytics, Billing, Cloud API Onboarding Wizard, Maintenance Cron — backend only

**Files created:**
- `backend/prisma/migrations/20260517000000_phase3/migration.sql` — invoices columns + 3 indexes (media index commented, already exists)
- `backend/src/modules/webhooks/` — module, controller, service, webhook-delivery.service (+spec), webhook-dispatcher.service (EXPORTED), webhook.worker, 3 DTOs
- `backend/src/modules/analytics/` — module, controller, service, date-range DTO
- `backend/src/modules/billing/` — module, billing.controller, billing-super-admin.controller, billing-cron.controller, billing.service, invoice-generator.service, limit-warning.service (+spec), list-invoices DTO
- `backend/src/modules/onboarding/` — module, controller, service (+spec), 4 step DTOs
- `backend/src/modules/cron/` — module, cron-maintenance.service, media-cleanup.controller, job-maintenance.controller

**Files modified:**
- `backend/prisma/schema.prisma` — Invoice columns/indexes, webhook_logs composite index
- `backend/src/common/services/encryption.service.ts` — `isUsingPlaceholderKey()` + single startup `Logger.warn`
- `backend/src/common/guards/cron.guard.ts` — header OR `?secret=` fallback, constant-time, 403
- `backend/src/modules/inbox/meta-client.service.ts` — reads `metaAccessTokenEncrypted`, `assertOnboarded()` (412)
- `backend/src/modules/inbox/inbox.service.ts` — assertOnboarded + `message.sent` dispatch
- `backend/src/modules/inbox/meta-webhook.service.ts` — `message.received/delivered/read/failed` dispatch
- `backend/src/modules/bots/bot-engine.service.ts` — `fire_webhook` → dispatcher `keyword.triggered`
- `backend/src/modules/contacts/contacts.service.ts` — `contact.created/updated` dispatch
- `backend/src/modules/templates/meta-template-sync.service.ts` — `template.approved/rejected` dispatch + assertOnboarded
- `backend/src/modules/broadcasts/broadcast.worker.ts` — assertOnboarded before send
- `backend/src/modules/usage-metering/usage-metering.service.ts` + module — calls `LimitWarningService.check`
- inbox/bots/contacts/templates `.module.ts` — import `WebhooksModule`
- `backend/src/app.module.ts` — registered 5 new modules
- `backend/.env.example`, all 5 docs

**Key decisions:**
- `WebhookDispatcherService.dispatch()` is the single exported fan-out; never throws to callers; 60s endpoint cache invalidated on mutation
- Stale-job rule keyed on `enqueuedAt` in payload (legacy Phase 2 jobs lack it → drained as `stale`) since the queue handler only receives the payload, not job metadata
- `webhook_logs.payload` stores `{ payload, reason }` (no `reason` column in schema)
- Webhook worker increments `webhook_calls` via raw SQL (not UsageMeteringService) to avoid re-entering limit-warning → dispatcher recursion
- `assertOnboarded()` 412 enforced at inbox/broadcast/template-sync, deliberately NOT at onboarding step-5 (bootstraps `completed`)
- `UsageMeteringModule → BillingModule → WebhooksModule` import chain; no cycle (Webhooks/Billing don't import back)
- CronGuard now 403 (was 401) — matches smoke-test expectations

**Database changes:** `20260517000000_phase3/migration.sql` — NOT yet applied to prod (manual phpMyAdmin import step)

**New environment variables:** `META_CONVERSATION_FLAT_USD` (default 0.005)

**Smoke test results:**
- `npx tsc --noEmit` → 0 errors
- `npm run build:local` → clean dist
- `node dist/main.js` → all `/webhooks/* /analytics/* /billing/* /super-admin/billing/* /onboarding/* /cron/*` routes mapped; `webhook` + `message` + `broadcast` workers registered (no duplicates); app started
- `npm test` → 7 suites, 34 tests passing (20 prior + webhook-delivery, onboarding ×2, limit-warning ×4)

**What is NOT done:** prod migration import + Hostinger redeploy + UptimeRobot monitors (manual steps printed below); Phase 3 frontend pages

**Next task:** Apply prod migration + redeploy + smoke-check, then Phase 3 frontend OR Phase 4 (OpenAI/WooCommerce/Sheets/white-label)

---

### Session FE-1 — 2026-05-16 (Frontend Phase 1)
**Built:** Protected app shell + onboarding gate, 5-step Onboarding Wizard, Dashboard, Inbox (list + thread) with full Socket.io real-time wiring. Frontend only — no backend changes.

**Files created:**
- `frontend/.env.example`, `frontend/.env.local`
- `frontend/src/lib/utils.ts` — `cn`, media URL, Intl time/date, 24hr `windowCountdown`
- `frontend/src/lib/inbox-types.ts` — shared inbox TS types
- `frontend/src/components/toast.tsx` — internal lightweight `ToastProvider`/`useToast`
- `frontend/src/context/socket-context.tsx` — `SocketProvider` (auth.token, both transports, status)
- `frontend/src/middleware.ts` — refresh-cookie presence gate for all (app) routes
- `frontend/src/components/app-shell/sidebar.tsx`, `navbar.tsx`
- `frontend/src/app/(app)/layout.tsx` — auth gate + onboarding gate + SocketProvider + shell
- `frontend/src/app/(app)/onboarding/page.tsx` — 5-step wizard
- `frontend/src/app/(app)/dashboard/page.tsx`
- `frontend/src/app/(app)/inbox/layout.tsx` — conversation list panel + list socket events
- `frontend/src/app/(app)/inbox/page.tsx` — desktop placeholder
- `frontend/src/app/(app)/inbox/[id]/page.tsx` — thread + composer + template picker + notes
- `frontend/.next/` — pre-compiled build committed (Hostinger OOM rule)

**Files modified:**
- `frontend/src/lib/api.ts` — added `apiFetch`/`apiFetchEnvelope`/`ApiError` (envelope unwrap, 412→/onboarding, 403/5xx mapping)
- `frontend/src/app/layout.tsx` — wrapped tree in `ToastProvider`
- `.gitignore` — negation to allow `frontend/.next/` (exclude `.next/cache`)
- CLAUDE.md / ARCHITECTURE.md / ERRORS.md / SCHEMA.md / PROMPT_PLAYBOOK.md

**Key decisions:**
- Toast: internal `ToastProvider` (no sonner/react-hot-toast dependency) — avoids Hostinger build-time registry/CDN flakiness; same `toast.success/error/info` API.
- Forms: react-hook-form + zod (matches existing auth pages).
- Onboarding gate lives in the `(app)` layout (not middleware) — middleware can only see the refresh cookie, not onboarding state; fail-open if `/onboarding/status` errors so users are never trapped.
- SocketProvider scoped to `(app)` only; `auth: (cb)=>cb({token})` re-reads the in-memory token on every (re)connect so rotation needs no reconnect logic.
- Inbox uses a persistent `(app)/inbox/layout.tsx` that owns the conversation list + list-level socket events; `/inbox/[id]` is the right pane. Mobile shows list OR thread (never both).
- Endpoint name corrections vs prompt: `step-2-webhook-verify` (single endpoint, no separate "-complete"), `step-4-waba-phone`. Verify token is server-side env (`META_VERIFY_TOKEN`) — `/onboarding/status` never returns it, so the UI explains it is admin-configured.
- Step 5 requires `templateName`+`languageCode` (backend DTO) — exposed with `hello_world`/`en_US` defaults rather than phone-only.

**Smoke test results:**
- `npx tsc --noEmit` → 0 errors
- `npx next build` → clean, 14 routes, middleware compiled, no useSearchParams/Suspense issues
- End-to-end hand-test against a running backend: **NOT performed in this environment** (no backend/MySQL available here). Must be run on staging before prod sign-off.

**What is partially done / limitations:**
- Assign-to-agent is "Assign to me" only — no backend endpoint exists to list company users/agents (FE-2 or a new backend endpoint needed for a full assignee dropdown).
- Conversation cost "trend" uses the daily funnel series + an aggregate cost stat (the `/analytics/conversation-cost` endpoint returns a single aggregate, not a time series).
- Usage "Users" bar shows the plan limit only — `/analytics/usage` exposes no current user count.

**What is NOT started (FE-2/FE-3):** Contacts, Templates, Broadcasts, Bots, Webhooks, Analytics deep-dive, Billing, Settings, super-admin clients/plans.

**Next task:** Run the FE-1 hand-test checklist against staging; then FE-2 (Contacts + Templates + Broadcasts + Bots) per PROMPT_PLAYBOOK.

---

### Session FE-2a — 2026-05-17 (Contacts + Templates + super-admin Clients)
**Built:** `/super-admin/clients` (activation unblocker), `/contacts` (+ `/contacts/[id]`, CSV import, segments), `/templates`, plus a `/login` pending-approval polish. Frontend only — backend read-only, no changes.

**Files created:**
- `frontend/src/components/ui/modal.tsx` — `Modal` + `ConfirmDialog`
- `frontend/src/lib/crm-types.ts` — shared CRM types
- `frontend/src/app/super-admin/layout.tsx` — dark chrome + nav + token-presence gate
- `frontend/src/app/super-admin/clients/page.tsx`
- `frontend/src/components/contacts/contact-form-modal.tsx`
- `frontend/src/components/contacts/csv-import-modal.tsx`
- `frontend/src/components/contacts/segments-drawer.tsx`
- `frontend/src/app/(app)/contacts/page.tsx`
- `frontend/src/app/(app)/contacts/[id]/page.tsx`
- `frontend/src/components/templates/whatsapp-preview.tsx`
- `frontend/src/components/templates/template-form-modal.tsx`
- `frontend/src/app/(app)/templates/page.tsx`

**Files modified:**
- `frontend/src/app/super-admin/dashboard/page.tsx` — slimmed (chrome now in layout), uses `apiFetch`
- `frontend/src/app/login/page.tsx` — surfaces "pending approval" on 401 `/not active/i`
- `frontend/src/components/app-shell/sidebar.tsx` — enabled Contacts + Templates
- `CLAUDE.md`, `ARCHITECTURE.md`, `ERRORS.md`, `PROGRESS.md`, `PROMPT_PLAYBOOK.md`

**Key decisions:** see ARCHITECTURE.md "Frontend patterns (FE-2a)" and ERRORS.md "[FE-2a] prompt vs backend". Highlights: CSV mapping done client-side (backend has no mapping DTO); activate/suspend are PATCH; super-admin single-gate layout; contact timeline omitted (no endpoint); single-tag filter (backend takes one); login pending-approval keyed off 401 message.

**Database changes:** none. **New env vars:** none. **SCHEMA.md:** no changes — no backend field turned out missing.

**Smoke results:** `npx tsc --noEmit` backend + frontend → 0 errors; `npm run build:local` clean; `npx next build` clean (17 routes incl. new pages); `npm run sync:web` populated `backend/dist/web` (verified `contacts.html`, `templates.html`, `super-admin/clients` present in `dist/web/.next/server/app`).

**NOT hand-tested:** No running backend/MySQL in this env — all pages are build/type verified only, not exercised against live data. Needs staging verification: contact CRUD/CSV import/segments, template create→Meta submit + sync, super-admin activate/suspend, login pending-approval path.

**Limitations / handoff:** owner email not shown in clients list (not in `getClients`); last-activity filter is current-page client-side only; media-header templates may be Meta-rejected (no sample upload path); contact timeline absent.

**Next task:** FE-2b — `/broadcasts` (+`/broadcasts/new`, broadcast.progress socket) and `/bots` (action builder); see PROMPT_PLAYBOOK.

---

### Session FE-2b — 2026-05-17 (Broadcasts + Bots)
**Built:** `/broadcasts` (list, send/schedule/cancel, analytics modal, live `broadcast.progress`), `/broadcasts/new` (create + draft edit via `?id=`, audience builder, template vars), `/bots` (keyword bot CRUD + action builder + toggle + hard-delete). Sidebar Broadcasts/Bots enabled. Frontend only — backend read-only.

**Files created:** `frontend/src/components/broadcasts/audience-builder.tsx`, `frontend/src/app/(app)/broadcasts/page.tsx`, `frontend/src/app/(app)/broadcasts/new/page.tsx`, `frontend/src/components/bots/bot-form-modal.tsx`, `frontend/src/app/(app)/bots/page.tsx`
**Files modified:** `frontend/src/lib/crm-types.ts` (Broadcast/Bot/analytics/progress types), `frontend/src/components/app-shell/sidebar.tsx` (enabled Broadcasts+Bots), `CLAUDE.md`, `ARCHITECTURE.md`, `ERRORS.md`, `SCHEMA.md`, `PROGRESS.md`, `PROMPT_PLAYBOOK.md`

**Key decisions:** see ARCHITECTURE.md "Frontend patterns (FE-2b)" + ERRORS.md "[FE-2b] prompt vs backend". Highlights: broadcasts list has no total → prev/next by full-page heuristic; `broadcast.progress` socket consumed for live counts; audience builder reuses the FE-2a segment-filter shape; `?id=` read from `window.location.search` (no Suspense); bot DELETE is hard delete; toggle is PATCH; assign_agent/fire_webhook take raw numeric IDs (no users-list endpoint; webhook UI is FE-3).

**Database changes:** none. **New env vars:** none. **SCHEMA.md:** no changes — nothing missing.

**Smoke results:** backend+frontend `tsc` 0 errors; `build:local` clean; `next build` clean (20 routes incl. `/broadcasts`, `/broadcasts/new`, `/bots`); `sync:web` populated `backend/dist/web` (verified `broadcasts.html`, `broadcasts/`, `bots.html` in `dist/web/.next/server/app`).

**NOT hand-tested:** No running backend in this env — build/type verified only. Needs staging: broadcast create→send→live progress socket, schedule, cancel; bot CRUD/toggle/match.

**Limitations / handoff:** broadcasts pagination is heuristic (no total from backend); manual contact-id audience not offered (no contact picker); assign_agent/fire_webhook use raw numeric IDs until FE-3 (webhooks UI) and a users-list endpoint exist; no `/broadcasts/[id]` page (analytics is a modal, per scope).

**Next task:** FE-3 — `/analytics` deep, `/billing`, `/webhooks`, `/settings/*`, `/super-admin/plans`. See PROMPT_PLAYBOOK.

---

### Session FE-2c (hotfixes) — 2026-05-18 (Onboarding hardening + multi-tenant webhooks)
**Built (frontend + backend hotfixes while taking the first client live):**
- Onboarding callback URL resolved from `window.location.origin` at runtime (was baking `localhost` via `NEXT_PUBLIC_API_URL`).
- Step 5 surfaces Meta's real error (parsed message/code) instead of a blank 500; accepts optional template body variables; owner **"Skip test & finish"** (`POST /onboarding/complete`) for accounts whose only approved templates require variables.
- Completed onboarding steps are re-editable (stepper/mobile chips) without a full reset.
- **Option B multi-tenant webhooks:** `companies.webhook_key` (immutable name-seeded slug), `webhook_verify_token`, encrypted `webhook_app_secret_encrypted`; per-tenant callback `/webhooks/meta/{key}`; `MetaWebhookController.resolveSecrets` with platform-env fallback (forward-compatible with future Tech-Provider/Embedded-Signup = Option A). Onboarding step 2 now captures the client's verify token + app secret and shows their unique URL. Migration `20260518000000_option_b_webhooks` (one-time phpMyAdmin import).

**DB change:** `20260518000000_option_b_webhooks/migration.sql` — NOT yet applied to prod (manual phpMyAdmin import step). **Env:** unchanged (per-tenant secrets now in DB; platform `META_*` env still used as fallback / single-tenant).

**Smoke:** backend+frontend `tsc` clean; `build:local` + `next build` clean; `sync:web` ok. **Not hand-tested:** end-to-end inbound on a per-tenant key (needs the migration applied + a client Meta app configured to the new URL).

**Continued (same session, after the first client went live):**
- **Onboarding UX:** step-3 access token optional on re-submit (blank = keep stored, like step-2 app secret); step-4 WABA/Phone pre-filled from stored columns; **verify token auto-generated** server-side (`vt_…`, generate-once/immutable like `webhook_key`) and shown read-only with copy — clients no longer invent it (step 2 only collects the app secret); copy clarifying App Secret vs Access Token.
- **Media:** inbound images/audio/video now display — `media_url` stores the **web path** `/storage/media/...` (was absolute fs path), `main.ts` mounts `express.static` for `/storage`, `mediaUrl()` resolves origin at runtime. One-time backfill SQL for pre-fix rows in ERRORS.md.
- **Session persistence:** root `/` now → `/dashboard` (was unconditional `/login`, which *looked* like "logged out" on every visit); `/login` auto-forwards an authed user; **super-admin** got `POST /super-admin/auth/refresh` + layout rehydrate from `sa_refresh_token` (reload no longer forces re-login).
- **Inbox realtime:** new message floats the conversation to the top + live preview/last_message update (was only re-sorting on refetch); conversation list switched from prev/next pagination to **infinite scroll**.
- **Notifications:** new inbound message shows a toast + WebAudio beep (skipped when viewing that thread).
- **Branding:** light "Powered by Codentra" in sidebar + login footer.

**Ticks:** outbound only by design (sent ✓ / delivered ✓✓ / read ✓✓ blue) — inbound has none; logic already existed and works.
**Deferred (next phase):** outbound media/attachment sending → and bundled with it: reply/quote (needs `context.message_id` + schema), forward, "delete for me". **"Delete for everyone" is impossible** via WhatsApp Cloud API (no recall endpoint) — do not promise it.

**Next task:** ensure `20260518000000_option_b_webhooks` applied on prod + run media backfill SQL; redeploy; then FE-3 (`/analytics` deep, `/billing`, `/webhooks` UI, `/settings/*`, `/super-admin/plans`) OR the outbound-media/attachment phase (which unlocks reply/forward/delete).

---

### Session FE-2d — 2026-05-19 (Outbound Media + Reply with context)
**Built:** Outbound media send (image/audio/video/document, pre-upload to Meta + send by id) and reply-with-context (quote a message via Meta `context.message_id`, both directions). Additive-only; existing inbound flow + `sendMessage`/socket shapes unchanged.

**Files created:**
- `backend/prisma/migrations/20260519000000_message_context_and_caption/migration.sql`
- `backend/src/modules/inbox/inbox.service.send-media.spec.ts`
- `frontend/src/components/inbox/attachment-picker.tsx`
- `frontend/src/components/inbox/attachment-preview.tsx`
- `frontend/src/components/inbox/reply-quote-strip.tsx`

**Files modified:**
- `backend/prisma/schema.prisma` — `Message.context_message_id` + self-relation `MessageContext` + `@@index`
- `backend/src/modules/inbox/meta-client.service.ts` — `uploadMedia()`, `requestBuffer()`, `extractMetaError()`, `recipient_type`/`context` on payload types
- `backend/src/modules/inbox/inbox.service.ts` — `sendMedia()`, `resolveContext()`, `MEDIA_RULES`/`MIME_EXT`, context on `sendMessage`, one-level `context_message` hydration
- `backend/src/modules/inbox/inbox.controller.ts` — `POST /inbox/conversations/:id/send-media` (FileInterceptor, 25MB cap)
- `backend/src/modules/inbox/meta-webhook.service.ts` — inbound reply detection (best-effort `context.id` → internal id)
- `backend/src/modules/inbox/dto/send-message.dto.ts` — optional `contextMessageId`
- `frontend/src/lib/inbox-types.ts` — `context_message_id`/`context_message` on `Message`
- `frontend/src/lib/api.ts` — `postMultipart<T>()`
- `frontend/src/app/(app)/inbox/[id]/page.tsx` — composer (picker/preview/reply strip), per-message reply, context quote + jump-to-original
- CLAUDE.md / ARCHITECTURE.md / SCHEMA.md / ERRORS.md / PROMPT_PLAYBOOK.md

**Key decisions:** outbound media is a separate `sendMedia` method + endpoint (never folded into `sendMessage`); Meta pre-upload (multipart → `mediaId`) then send-by-id; context resolution is best-effort (lookup miss / null wamid → send without context, warn, never throw); `context_message` hydrated exactly one level deep; client-side `validateFile` mirrors backend `MEDIA_RULES`; `postMultipart` reuses the axios envelope/ApiError path (no Content-Type header — browser sets boundary).

**Database changes:** `20260519000000_message_context_and_caption/migration.sql` — NOT yet applied to prod (one-time phpMyAdmin Import; MySQL 8, no IF NOT EXISTS; re-run fails on duplicate `fk_messages_context`).

**New env vars:** none.

**Smoke results:** backend+frontend `tsc` → 0 errors; `npm test` → **8 suites / 37 tests pass** (34 prior + 3 new send-media: window-closed 403, oversized image 400, image happy path persists web-path `media_url`); `build:local` clean; `npx next build` clean (`/inbox/[id]` ƒ); `sync:web` ok; `node dist/main.js` → `POST /api/inbox/conversations/:id/send-media` mapped, message/webhook/broadcast workers all concurrency=3 (no dupes).

**NOT hand-tested:** no running backend/MySQL/Meta in this env — not exercised against a live tenant. Needs staging on "Sois Life Sciences": real media upload+send to Meta, reply context round-trip (outbound quote shows in WhatsApp; inbound reply links back), 24hr-closed disables attachment, oversized/bad-type client+server rejection.

**Limitations:** one file at a time; no drag-and-drop; no voice recording / waveform; forward + delete-for-me deferred (FE-2e); context is one level deep (no chains); reply/media not wired into broadcasts/bots.

**Next task:** apply migration `20260519000000_message_context_and_caption` on prod + redeploy + hand-test on the live tenant; then FE-2e (Forward + Delete-for-me) or FE-3.

---

### Session FE-3 — 2026-05-19 (Analytics + Billing + Webhooks + Settings + super-admin Plans)
**Built:** All remaining product pages, frontend-only against the existing Phase-3 backend (read the controllers first — contracts matched, no backend change).

**Files created:**
- `frontend/src/app/(app)/analytics/page.tsx`
- `frontend/src/app/(app)/billing/page.tsx`
- `frontend/src/app/(app)/webhooks/page.tsx`
- `frontend/src/app/(app)/settings/page.tsx`
- `frontend/src/app/super-admin/plans/page.tsx`

**Files modified:**
- `frontend/src/lib/crm-types.ts` — FE-3 types (analytics, Invoice, BillingSubscription, WebhookEndpoint/Log, Plan, OnboardingStatusView)
- `frontend/src/components/app-shell/sidebar.tsx` — enabled Webhooks/Analytics/Billing; Settings now a live `/settings` link
- `frontend/src/app/super-admin/layout.tsx` — added Plans nav item
- PROGRESS.md / ARCHITECTURE.md / PROMPT_PLAYBOOK.md

**Key decisions:** built strictly to the actual controllers (analytics overview/funnel/agents/conversation-cost/usage; `/billing/subscription`+`/billing/invoices`; webhook endpoint CRUD+toggle+test, `/webhooks/logs`+retry; onboarding status drives `/settings` WhatsApp tab; super-admin `/plans` GET/POST/PATCH). Webhook event list hardcoded from the dispatcher's known events (no list endpoint). Webhook secret is never returned (`(set)`) → edit form leaves it blank = keep. No team/profile/password-change endpoints exist → `/settings` Profile is read-only (points to forgot-password) and team mgmt is noted as admin-managed; this is a real backend gap, not an oversight. `/settings` is a single tabbed page (not `/settings/whatsapp` sub-routes) to keep scope tight.

**Database changes:** none. **New env vars:** none.

**Smoke results:** frontend `tsc` → 0 errors; `npx next build` → clean, all 5 routes emitted (`/analytics /billing /webhooks /settings /super-admin/plans`); `sync:web` ok.

**NOT hand-tested:** no running backend/data in this env — build/type verified only. Needs staging: analytics charts with real data, invoice list/detail, webhook endpoint create→test→logs→retry, 2FA setup/verify QR, owner WhatsApp reset, super-admin plan create/edit.

**Limitations:** no `/settings/shopify` (Shopify UI deferred); profile edit / team management / in-app password change have no backend (read-only); webhook event list is static (mirrors dispatcher). Billing is view-only for tenants (pay/mark-paid is super-admin/cron side, not surfaced here).

**Next task:** FE-2e (Forward + Delete-for-me) or `/settings/shopify` + team-management backend. Hand-test FE-3 on staging.

---

### Session FE-3b — 2026-05-19 (Team management + Profile/Password + Shopify settings)
**Built:** Filled the FE-3 backend gaps. Backend + frontend, additive, no DB migration.

**Files created:**
- `backend/src/modules/auth/dto/update-profile.dto.ts`, `change-password.dto.ts`
- `backend/src/modules/team/` — team.module.ts, team.controller.ts, team.service.ts, dto/{create,update}-team-member.dto.ts
- `backend/src/modules/integrations/shopify/settings-shopify.controller.ts`, `dto/update-events.dto.ts`

**Files modified:**
- `backend/src/modules/auth/auth.controller.ts` + `auth.service.ts` — `GET /auth/me`, `PATCH /auth/profile`, `POST /auth/change-password`
- `backend/src/modules/integrations/shopify/shopify.service.ts` — `getIntegrationOrNull`, `updateEvents`; `shopify.module.ts` — registered SettingsShopifyController
- `backend/src/app.module.ts` — registered TeamModule
- `frontend/src/lib/crm-types.ts` — TeamMember, ShopifyIntegration types
- `frontend/src/app/(app)/settings/page.tsx` — editable Profile + change-password, Team tab, Shopify tab
- PROGRESS.md / ARCHITECTURE.md / PROMPT_PLAYBOOK.md

**API endpoints created:** `GET /api/auth/me`, `PATCH /api/auth/profile`, `POST /api/auth/change-password`, `GET/POST /api/team`, `PATCH/DELETE /api/team/:id`, `GET /api/settings/shopify`, `GET /api/settings/shopify/connect`, `PATCH /api/settings/shopify/events`, `DELETE /api/settings/shopify`.

**Key decisions:** team `DELETE` is a **soft-suspend** (status=suspended, no hard delete); owner row + self are immutable via the API (guards) and the UI hides those actions; only the owner can create/promote admins; `user_limit` enforced by a real count of non-suspended users (the legacy PlanGuard `current:0` for users is bypassed — not used). Authed Shopify management is a SEPARATE `/api/settings/shopify` controller reusing `ShopifyService`, so the root `/integrations/shopify/{callback,webhook}` URLs registered with Shopify stay untouched (no main.ts prefix-exclusion change). Shopify connect returns a `{shop}`-templated OAuth URL; the UI collects the store subdomain and redirects. Profile email is **not** editable (unique + would need re-verification) — name + password only.

**Database changes:** none. **New env vars:** none.

**Smoke results:** backend `tsc` 0 errors; `npm test` 8 suites / **37 tests pass** (unchanged); `build:local` clean; frontend `tsc` 0 errors; `npx next build` clean (`/settings` 6.02 kB); `sync:web` ok; `node dist/main.js` → all new routes mapped (`/api/auth/me|profile|change-password`, `/api/team*`, `/api/settings/shopify*`).

**NOT hand-tested:** no running backend/data — needs staging: add/suspend/role team member + plan-limit hit, profile rename + password change + re-login, Shopify OAuth round-trip + event toggles + disconnect.

**Limitations:** no email-change; team invite uses an admin-set temporary password (no email invite flow — SMTP is flaky on Hostinger, see ERRORS.md); Shopify order→template mapping still backend-TODO (Phase 2 handler) — UI only toggles which events are active.

**Next task:** FE-2e (Forward + Delete-for-me), or wire the Shopify order→WhatsApp-template handler, or deploy + hand-test.

---

### Session Shopify-P1 — 2026-05-20 (Per-tenant Shopify webhook — Phase 1: key + secret + UI)
**Built:** Phase 1 of the Shopify per-client order-confirmation feature. Mirrors Meta Option B. Phases 2–4 (receiver, mapping, send+tag) NOT started.

**Files created:**
- `backend/prisma/migrations/20260520000000_shopify_per_tenant_webhook/migration.sql`
- `backend/src/modules/integrations/shopify/dto/set-webhook-secret.dto.ts`

**Files modified:**
- `backend/prisma/schema.prisma` — `companies.shopify_webhook_key` (unique) + `shopify_webhook_secret_encrypted`
- `backend/src/modules/integrations/shopify/shopify.service.ts` — `ensureShopifyWebhookKey` (generate-once), `getWebhookConfig`, `setWebhookSecret` (placeholder-key 503 guard + AES-GCM)
- `backend/src/modules/integrations/shopify/settings-shopify.controller.ts` — `GET` now returns `{ integration, webhookKey, webhookSecretSet }`; new `PATCH /api/settings/shopify/webhook-secret`
- `backend/src/main.ts` — `/webhooks/shopify` added to `BACKEND_ROOTS` (reserved for Phase 2 receiver)
- `frontend/src/lib/crm-types.ts` — `ShopifySettings`
- `frontend/src/app/(app)/settings/page.tsx` — Shopify tab now always shows the per-client webhook URL + signing-secret capture (independent of OAuth connect)
- SCHEMA.md / ERRORS.md / PROGRESS.md

**API:** `GET /api/settings/shopify` (shape changed: `{integration,webhookKey,webhookSecretSet}`), `PATCH /api/settings/shopify/webhook-secret {secret}`.

**Key decisions:** per-tenant `/webhooks/shopify/{key}` exactly like Meta Option B (single shared design rejected — client uses their OWN custom Shopify app, so the signing secret differs per client). Key is immutable/generate-once (`<slug>-sh-<hex>`). Secret encrypted (AES-GCM), 503 if `ENCRYPTION_KEY` is the placeholder (same guard as onboarding step-3). Webhook config UI is independent of the OAuth connect flow (the order-confirmation path uses the webhook, not OAuth read scope).

**DB change:** `20260520000000_shopify_per_tenant_webhook` — NOT yet applied to prod (one-time phpMyAdmin Import). **New env vars:** none.

**Smoke:** backend `tsc` 0 errors; `npm test` 37/37 pass; `build:local` clean; FE `tsc` 0 errors; `next build` clean (`/settings` 6.45 kB); `sync:web` ok.

**NOT done (next phases):** Phase 2 — `/webhooks/shopify/{key}` receiver (HMAC verify w/ stored secret, parse `orders/create`, resolve company). Phase 3 — client-configurable template + Shopify-field→variable mapping + tag names (backend + UI). Phase 4 — send template on order-created; Confirm/Cancel button-reply → tag the Shopify order (needs write_orders scope + reconnect).

**Next task:** await go → Phase 2 (Shopify webhook receiver).

---

### Session Shopify-P2 — 2026-05-20 (Per-tenant Shopify webhook — Phase 2: receiver)
**Built:** The public per-tenant Shopify webhook receiver. Phases 3–4 (mapping, send+tag) NOT started.

**Files created:**
- `backend/src/modules/integrations/shopify/shopify-tenant-webhook.controller.ts`

**Files modified:**
- `backend/src/modules/integrations/shopify/shopify.service.ts` — `handleTenantOrderWebhook(key, topic, hmac, rawBody)`: resolve company by `shopify_webhook_key`, decrypt that company's secret, verify HMAC-SHA256 base64 (constant-time, length-guarded), parse `orders/create`, log summary. Non-`orders/create` topics + bad JSON acknowledged 200 (ignored).
- `backend/src/modules/integrations/shopify/shopify.module.ts` — registered the controller
- `backend/src/main.ts` — `webhooks/shopify` + `webhooks/shopify/(.*)` added to the `setGlobalPrefix` exclude list (URL stays at root for the client's Shopify config)
- PROGRESS.md / ARCHITECTURE.md

**API:** `POST /webhooks/shopify/:key` (public, root — NOT under /api; HMAC-authenticated per company; raw body via `rawBody:true`).

**Key decisions:** authenticity = per-company HMAC only (no JWT — it's an external Shopify callback), verified with the company's own stored signing secret (mirrors the Meta per-tenant model). Unknown key / missing-secret / bad HMAC → 401 (Shopify retries; forged requests rejected). Phase 2 deliberately only validates+parses+logs — the template send + order tagging are Phase 4 so each phase ships independently green.

**DB change:** none (Phase 1's migration still pending phpMyAdmin import on prod). **New env vars:** none.

**Smoke:** backend `tsc` 0 errors; `npm test` 37/37 pass; `build:local` clean; `sync:web` ok; `node dist/main.js` → `POST /webhooks/shopify/:key` mapped at root (correctly outside `/api`).

**NOT done (next phases):** Phase 3 — client-configurable approved-template + Shopify-field→`{{n}}` variable mapping + Confirm/Cancel tag names (backend persistence + Settings UI). Phase 4 — on `orders/create` send that template to the order's customer; detect the template button reply → call Shopify Admin API to tag the order (needs the client's Admin API access token — a NEW credential to capture — and `write_orders`).

**Next task:** await go → Phase 3 (configurable template + mapping + tag names).

---

### Session Shopify-P3 — 2026-05-21 (Per-tenant Shopify — Phase 3: order-confirmation config)
**Built:** Per-company order-confirmation configuration (persistence + Settings UI). Phase 4 (send + tag-back) NOT started.

**Files created:**
- `backend/prisma/migrations/20260521000000_shopify_order_config/migration.sql` (new table `shopify_order_configs`)
- `backend/src/modules/integrations/shopify/dto/order-config.dto.ts`

**Files modified:**
- `backend/prisma/schema.prisma` — `ShopifyOrderConfig` model (company_id unique)
- `backend/src/modules/integrations/shopify/shopify.service.ts` — exported `SHOPIFY_ORDER_FIELDS` (fixed source-field list), `getOrderConfig`, `upsertOrderConfig` (validates mapped fields ∈ list; if enabled requires an approved company template; derives `language_code` from template)
- `backend/src/modules/integrations/shopify/settings-shopify.controller.ts` — `GET`/`PUT /api/settings/shopify/order-config`
- `frontend/src/lib/crm-types.ts` — `ShopifyOrderConfig`, `ShopifyOrderConfigResponse`
- `frontend/src/app/(app)/settings/page.tsx` — Shopify tab "Order confirmation" card (enable toggle, approved-template picker, parses `{{n}}` from the template body and maps each to a Shopify field, Confirm/Cancel tag names)
- SCHEMA.md / ERRORS.md / PROGRESS.md

**API:** `GET /api/settings/shopify/order-config` → `{config, fields}`; `PUT /api/settings/shopify/order-config`.

**Key decisions:** fixed allowlist of Shopify order source fields (`order_name, total_price, customer_phone, line_items_summary, …`) — backend constant mirrored in UI; mapped values validated against it. `enabled` requires a Meta-approved company template; `language_code` derived from the template (needed for the Phase-4 Meta send). Config stored in its own table keyed by `company_id` (the client uses the webhook, not OAuth, so `shopify_integrations` may not exist — independent table is correct). UI explicitly says sending/tagging is the next update.

**DB change:** `20260521000000_shopify_order_config` — NOT yet applied to prod (one-time phpMyAdmin Import). **New env vars:** none.

**Smoke:** backend `tsc` 0 errors; `npm test` 37/37; `build:local` clean; FE `tsc` 0 errors; `next build` clean (`/settings` 7.51 kB); `sync:web` ok.

**NOT done:** Phase 4 — on `orders/create` (Phase-2 receiver) load this config, extract the mapped Shopify fields, send the approved template (with `{{n}}` filled) to the order's customer via the existing Meta send path; detect the template's Confirm/Cancel button reply in the inbound webhook and call the Shopify Admin API to add `confirm_tag`/`cancel_tag` to the order. Needs a NEW per-client credential — the custom app's **Admin API access token** (capture UI + encrypted column) — and `write_orders`.

**Next task:** await go → Phase 4 (send on order + button-reply → Shopify order tag).

---

### Session Shopify-P4 — 2026-05-22 (Per-tenant Shopify — Phase 4: send + tag-back) — FEATURE COMPLETE
**Built:** The full order→template→Confirm/Cancel→Shopify-tag flow. Shopify per-tenant order confirmation is now end-to-end.

**Files created:**
- `backend/prisma/migrations/20260522000000_shopify_phase4/migration.sql` (companies.shopify_admin_token_encrypted + table shopify_order_messages)
- `backend/src/modules/integrations/shopify/dto/set-admin-token.dto.ts`

**Files modified:**
- `backend/prisma/schema.prisma` — `companies.shopify_admin_token_encrypted`, model `ShopifyOrderMessage`
- `backend/src/modules/integrations/shopify/shopify.service.ts` — `OnModuleInit` registers `'shopify'` worker (concurrency 3); `processJob`/`processOrderSend`/`processOrderTag`; `setAdminToken`; `extractOrderValue`/`orderPhone`; `shopifyGraphql` (native https `tagsAdd`); receiver now enqueues a send job; `getWebhookConfig` returns `adminTokenSet`
- `backend/src/modules/integrations/shopify/settings-shopify.controller.ts` — `PATCH /api/settings/shopify/admin-token`
- `backend/src/modules/integrations/shopify/shopify-tenant-webhook.controller.ts` — passes `X-Shopify-Shop-Domain`
- `backend/src/modules/integrations/shopify/shopify.module.ts` — imports InboxModule + UsageMeteringModule
- `backend/src/modules/inbox/meta-webhook.service.ts` — `MetaInboundMessage` gains `button`/`interactive`; surfaces the tapped button label; on a button reply whose context = a sent order template, enqueues a `{kind:'tag'}` shopify job (best-effort)
- `frontend/src/lib/crm-types.ts` — `ShopifySettings.adminTokenSet`
- `frontend/src/app/(app)/settings/page.tsx` — Admin API token field in the Shopify webhook card; updated order-config copy (feature now live)
- SCHEMA.md / ERRORS.md / ARCHITECTURE.md / PROGRESS.md

**API:** `PATCH /api/settings/shopify/admin-token`. **Job queue:** new `'shopify'` worker (concurrency 3) — kinds `send` + `tag`.

**Key decisions:** webhook enqueues + 200s immediately (Shopify 5s budget); template send reuses `InboxService.sendMessage` (handles persist/usage/socket/webhook, bypasses 24h window for templates); contact/conversation get-or-create mirrors the inbound path. Button-reply→tag is routed via the existing `'shopify'` queue from `MetaWebhookService` (only needs prisma+jobQueue → no Inbox↔Shopify module cycle). confirm/cancel derived from the button label substring (case-insensitive). Everything best-effort: no phone / disabled config / missing Admin token → logged, never throws, webhook still 200.

**DB change:** `20260522000000_shopify_phase4` — **APPLIED to prod by user** (Phases 1–3 migrations also applied). **New env vars:** none.

**Smoke:** backend `tsc` 0 errors; `npm test` 37/37; `build:local` clean; FE `tsc` 0 errors; `next build` clean (`/settings` 7.67 kB); `sync:web` ok; `node dist/main.js` → `PATCH /api/settings/shopify/admin-token` + `POST /webhooks/shopify/:key` mapped, `Registered shopify worker (concurrency=3)`.

**NOT hand-tested:** no live Shopify store / Meta in this env — needs staging: real `orders/create` → template received by customer with variables filled → tap Confirm/Cancel → order tagged in Shopify. Requires the client's webhook secret + Admin API token (write_orders) set in Settings→Shopify and an approved template with Confirm/Cancel quick-reply buttons.

**Limitations:** `orders/create` only; confirm/cancel inferred from button label text (name the template buttons with "Confirm"/"Cancel"); one template per company; Admin token needs `write_orders` (client custom app).

**Next task:** redeploy + staging hand-test the full Shopify flow on the live tenant.

---

### Session Shopify-P4b — 2026-05-19 (configurable store domain + API version; OAuth UI removed)
**Built:** Removed the misleading OAuth "Connect store"/"Order events" UI from the Shopify tab (per-client custom-app model only — no shared platform env var). Added a configurable **Store domain** (fallback for the webhook's `X-Shopify-Shop-Domain`) and a **Shopify API version** dropdown to the Order-confirmation config; the Admin API `tagsAdd` call now uses them.

**Files:** migration `20260523000000_shopify_config_domain_apiversion` (shop_domain, api_version on `shopify_order_configs`); `schema.prisma`; `shopify.service.ts` (`SHOPIFY_API_VERSIONS` list, getOrderConfig returns `apiVersions`, upsert persists domain/version sanitized, `shopifyGraphql`/`processOrderTag` use resolved domain+version); `order-config.dto.ts` (+shopDomain,+apiVersion); `settings-shopify.controller.ts`; `crm-types.ts`; `settings/page.tsx` (ShopifyTab OAuth removed; ShopifyOrderConfigCard +domain input +version select); SCHEMA/ERRORS/PROGRESS.

**Commits:** `ba5010d` (OAuth UI removal + deploy-gotcha docs) → this (P4b domain/version).

**DB change:** `20260523000000_shopify_config_domain_apiversion` — NOT yet applied to prod (one-time phpMyAdmin Import; then redeploy WITH npm install so Prisma client regenerates). **New env vars:** none.

**Smoke:** backend `tsc` 0 errors; `npm test` 37/37; `build:local` clean; FE `tsc` 0 errors; `next build` clean (`/settings` 7.17 kB); `sync:web` ok.

**Open item (unrelated, still pending user):** "Something went wrong" on Shopify tab/Dashboard = stale Prisma client on prod — fixed by redeploying with `npm install` (or `npx prisma generate` on server) after applying the pending migrations.

**Next task:** user applies pending migrations (`20260521…`, `20260522…`, `20260523…`) + redeploys with install; then staging hand-test the full Shopify flow.

---

### Session Batch-Fixes — 2026-05-19 (Shopify hardening + inbox/analytics fixes + polish)
**Commits:** `a0004b9` (Shopify A+B), `be3b56a` (inbox/analytics C + favicon/bell), plus earlier `ba5010d`/`4983244`/`52f5009` (Shopify P4/P4b/OAuth-removal) and `bc26f19` (/webhooks routing).

**DONE & pushed:**
- Shopify: phone normalize w/ `companies.default_country_code` (default 92) + dedupe; **skip paid orders** (financial_status=paid / total_outstanding=0); new `shipping_full_address` var (line1+line2+city, no postal); API versions → 2024-10…2026-04 (default 2026-04); **reversible confirm↔cancel**, configurable **pending tag** + **decision window** (default 2 min) applied on no-answer; tag mutate only ever touches our 3 tags (tagsAdd/tagsRemove); **consolidated Settings→Shopify into ONE card + single Save** (webhook URL, masked secret/admin "leave blank to keep", country code, template/mapping/tags/pending/window/domain/api-version) — no per-field page refresh.
- Inbox: outbound template now renders **header/body/footer/buttons** in chat (was `[template:name]`); **clickable links** in bubbles + `preview_url:true` on outbound text (WhatsApp shows link preview); **Unread tab** added (status=unread → unread_count>0).
- Analytics: **reply-rate bug fixed** — now conversation-based (replied/outbound-convos) and all ratios clamped 0–100% (was 1400%); agent **avg response** formatted `m` / `Hh Mm`.
- Polish: app **favicon** (`frontend/src/app/icon.svg`); navbar **bell is clickable** (→ /inbox) instead of a dead icon.

**Migrations added this session (apply via phpMyAdmin, one-time, then redeploy WITH `npm install`):**
`20260520000000_shopify_per_tenant_webhook`, `20260521000000_shopify_order_config`, `20260522000000_shopify_phase4`, `20260523000000_shopify_config_domain_apiversion`, `20260524000000_shopify_order_flow`. (User confirmed 20260520 + earlier applied; **21–24 must be applied**.)

**Broadcasts unblock (manual, no code) — run on prod DB:**
```sql
-- point the live tenant at a plan that has broadcasts (webhook_enabled plan / growth+)
UPDATE companies SET subscription_id = (
  SELECT id FROM subscriptions WHERE plan_name IN ('growth','pro','enterprise') ORDER BY id LIMIT 1
) WHERE id = 3;
```
(Or create/adjust a plan in Super-admin → Plans and assign it.)

**Media 7-day deletion:** already implemented (Phase 3 `GET /cron/media-cleanup`). To activate, schedule an UptimeRobot/cron monitor hitting `https://apps.codentra.pk/cron/media-cleanup?secret=$CRON_SECRET` daily. No code change needed.

**DEFERRED to a follow-up session (scoped, not done — too large for this batch):**
1. Navbar **company name + (logged-in user)** + per-company **logo upload** — needs `/auth/me`/refresh to also return company name+logo and a logo-upload endpoint + `companies.logo_url`.
2. **5 selectable notification tones** + a richer bell **dropdown** of recent unread (currently bell just navigates to /inbox).
3. Chat **pin / clear / block** menu — needs `conversations.pinned` (migration) + clear-messages + block endpoints + thread kebab UI (contact block already exists via /contacts PATCH status).
4. **Rich inbound URL OG-preview cards** (only clickable links + outbound preview done, as agreed).

**Smoke:** backend `tsc` 0 errors, `npm test` 37/37, `build:local` clean, FE `tsc` 0 errors, `next build` clean, `sync:web` ok (both batches).

**Revision (commit `b2a9f34`):** Shopify Settings split into **3 independent blocks** — 1·Credentials (webhook URL + secret + admin token + store domain + API version), 2·Template (enabled + approved template + variable mapping), 3·Tags (confirm/cancel/pending + decision window) — **each with its own Save button** hitting `PATCH /settings/shopify/{credentials|template|tags}`, updating state in place (no page reload). Country-code normalization is now a **fixed default `92`** (NOT client-configurable — removed the input + `defaultCountryCode` from DTO/get/upsert; `companies.default_country_code` column left unused). Old `PUT /settings/shopify/order-config` replaced by the 3 PATCH routes. Navbar **bell is now a dropdown** of recent unread chats (click → conversation, "Open inbox" link) — deferred item #2's dropdown part is DONE; 5 notification tones still deferred.

**Next task:** user applies migrations 21–24 + redeploys WITH npm install (also fixes the prior stale-Prisma "Something went wrong"); hand-test Shopify end-to-end + the inbox/analytics fixes; then pick up remaining deferred items (company-name+logo navbar, 5 notification tones, chat pin/clear/block, rich inbound URL OG previews).

---

### Session 1.5 — 2026-05-15 (Production Deployment)
**Built:** Full production deploy to https://apps.codentra.pk on Hostinger Business Hosting

**What had to be discovered:**
- Hostinger Cloud Apps wraps Output directory inside another folder → required `Entry file = main.js` not `dist/main.js`
- bcrypt won't compile on Hostinger shared hosting → replaced with bcryptjs
- nest build OOM-killed on Hostinger's per-process memory cap → pre-compile dist/ locally, commit it, no-op the build script
- Hostinger sits behind a reverse proxy → required `app.set('trust proxy', true)` for IP guard to see real client IP
- Prisma's `localhost` resolves to IPv6 ::1 on Hostinger → must use `127.0.0.1`
- Prisma's Rust query engine panics on CloudLinux LVE — `timer has gone away` — fixed with `?connection_limit=1&pool_timeout=0` on DATABASE_URL
- Prisma's schema-engine subprocess can't run on Hostinger → ran migration SQL directly via phpMyAdmin Import
- Next.js 14 `useSearchParams()` requires Suspense + `dynamic = 'force-dynamic'` to pre-render
- Hostinger Cloud Apps strips devDependencies → moved build-chain into dependencies
- GitHub Actions workflow converted from SSH-deploy to CI build verifier (no deploy)

**Files modified:**
- `backend/package.json` — moved build deps, swapped bcrypt→bcryptjs, no-op build script
- `backend/src/main.ts` — added trust proxy, env diagnostic logger
- `backend/src/prisma/prisma.service.ts` — wrap $connect in try/catch
- `backend/src/modules/super-admin/super-admin.bootstrap.ts` — auto-seed on boot, try/catch
- `backend/src/common/services/encryption.service.ts` — fallback placeholder so app boots without ENCRYPTION_KEY
- `backend/src/modules/auth/strategies/jwt.strategy.ts` — same fallback for JWT_SECRET
- `backend/src/common/services/cache.service.ts` — fixed CommonJS import
- `backend/prisma/migrations/20260515000000_init/migration.sql` — generated from schema
- `frontend/src/app/{verify-email,reset-password}/page.tsx` — Suspense wrappers
- `.github/workflows/deploy.yml` — CI-only verifier (no SSH deploy)

**Final Hostinger config:**
- Framework preset: NestJS (or Custom — both work with the settings below)
- Root directory: `backend`
- Build command: `npm run build`
- Output directory: `dist`
- Entry file: `main.js`
- Node version: 20.x
- Env vars: all 16 in panel (incl. DATABASE_URL with `?connection_limit=1&pool_timeout=0`)

**Next task:** Phase 2 — Shared Inbox backend + Socket.io gateway. Apply Hostinger lessons (bcryptjs, 127.0.0.1, connection_limit=1) to any new modules.

---

### Session FE-1.1 — 2026-05-17 (Single-process integration + production hardening)
**Built:** Took FE-1 frontend live on the existing single Hostinger app and fixed the cascade of production issues that surfaced once pages loaded.

**Key changes:**
- **Single-process / single-origin:** NestJS (Express adapter) now mounts the prebuilt Next.js app in-process. `setGlobalPrefix('api', { exclude: [health, webhooks/meta, integrations/shopify, cron] })`. Built frontend ships at `backend/dist/web` (Hostinger deploys only the Output dir `dist`), synced via `backend/scripts/sync-web.js` (`npm run sync:web`). `next/react/react-dom/express` added to backend deps. Frontend API/socket base resolved at runtime from `window.location.origin` (NEXT_PUBLIC_* is build-time inlined and the build is off-host).
- **Rebuild order (REQUIRED, deleteOutDir wipes dist):** `cd backend && npm run build:local` → `cd frontend && npx next build` → `cd backend && npm run sync:web` → commit `backend/dist`.
- **Auth/login fixes:** `SuperAdminBootstrap` now re-syncs the password from env every boot (was create-only → stale hash). `SuperAdminIpGuard` supports exact IP / IPv4 CIDR / `*`. `AuthService.refresh()` returns `{accessToken,user}` (was accessToken only → reload bounced to /login). Tenant `/login` now rejects `role:super_admin`. `/login` + `/super-admin/login` got password show/hide toggles.
- **Loop fix:** `ToastProvider` context value memoized (unstable value caused dashboard infinite fetch/toast loop). Axios 401 interceptor no longer hard-redirects / skips auth endpoints (was an infinite reload loop on public pages).
- **Email:** `AuthService.send()` is provider-pluggable — Resend HTTPS API when `RESEND_API_KEY` set, else nodemailer SMTP; failures logged (were swallowed); `secure` derived from port. Live email confirmed working via Hostinger SMTP after mailbox password change.
- Temporary `/api/_debug/{ip,superadmin,mail}` diagnostics added during triage and **removed** at close-out.

**Smoke test results (production, apps.codentra.pk):**
- `/` and `/login` serve the Next UI; `/health` 200; `/api/inbox/conversations` 401; `/webhooks/meta` unchanged (403 on bad token)
- super-admin login works (IP `*`); tenant register → email delivered to inbox; dashboard loads without loop; session survives reload
- `npx tsc --noEmit` (backend+frontend) clean; `nest build` + `next build` clean

**Not done / handoff:** rotate `SUPER_ADMIN_PASSWORD` + mailbox password (exposed in chat); tighten `SUPER_ADMIN_IP_WHITELIST` from `*` to CIDR; FE-1 features (onboarding 5-step, inbox realtime, dashboard with real data) not yet hand-tested end-to-end (need an activated tenant + Meta onboarding); `/login` shows generic error hiding "pending approval"; FE-2/FE-3 pages incl. super-admin Clients "Activate" button.

**Next task:** FE-2 (Contacts + Templates + Broadcasts + Bots) — see PROMPT_PLAYBOOK.md.

---

### Session Shell-Polish-A — 2026-05-25 — Company Logo + Navbar Identity + Notification Tones
**Built (additive-only, no inbox/socket/Meta/Shopify changes):**
- **DB:** ONE nullable column `companies.logo_url VARCHAR(500)`. Migration `20260525000000_company_logo` (one-time phpMyAdmin Import — MySQL 8, no IF NOT EXISTS).
- **Backend:** `schema.prisma` Company gains `logo_url`. `AuthService.getMe` additively returns `company:{id,name,logo_url,activation_status}`. New `SettingsModule` → `CompanyController` `@Controller('settings/company')` (`POST /api/settings/company/logo` + `DELETE`), guards `JwtAuthGuard→TenantGuard→RolesGuard @Roles('owner','admin')`, `FileInterceptor` memory 2MB cap, mimes jpeg/png/webp/svg. `MediaService.saveBrandingLogo`/`deleteBrandingLogos` — deterministic file `<storage>/branding/{companyId}/logo.{ext}`, web path persisted, served by existing `/storage` mount. New spec `company.service.spec.ts` (oversized→400, bad mime→400, missing→400, happy path persists web path, delete nulls + best-effort unlink).
- **Frontend:** `auth-context` User gains `company`; `AuthProvider` fetches `/auth/me` after refresh+login and merges; `setCompanyLogo()` patches in place. `navbar.tsx` renders company logo/initials + name (truncate 24ch) left-of-bell; user dropdown gains role + Settings link. `settings` Profile tab: **Company branding** card (owner/admin only — preview, upload, remove w/ ConfirmDialog, client-side 2MB/mime mirror) + **Notification sound** card (5 radio tones, Play preview, instant localStorage save, per-device note). `lib/notification-sound.ts` (NOTIFICATION_TONES, get/setSelectedTone, playTone, playNotification). `(app)/layout.tsx` inline WebAudio beep replaced by `playNotification()` (timing/text unchanged). 5 bundled `public/sounds/*.wav`.
**Audio note:** tones shipped as **WAV** (not OGG/MP3) — generated locally (16-bit PCM mono, ~0.25–0.7s); valid OGG/MP3 needs an encoder unavailable offline. WAV plays via `new Audio()` everywhere and is tiny at these durations. `lib/notification-sound.ts` `src` paths point at `.wav`.
**Smoke tests (all green):** backend+frontend `tsc --noEmit` clean; `build:local` + `next build` clean (no Suspense regressions); `sync:web` ok (sounds present in `dist/web/public/sounds`); `node dist/main.js` maps `POST`+`DELETE /api/settings/company/logo`, worker count unchanged (webhook/message/shopify/broadcast, all concurrency=3); `npm test` 9 suites / 42 tests pass incl. new spec.
**Open item:** apply migration on prod (phpMyAdmin) + redeploy WITH `npm install` (Prisma client regen for `logo_url` — else 5xx on `/auth/me`). [Migration applied 2026-05-25.]

**Shell-Polish-A follow-ups (continued) (2026-05-19, no migration):**
- **eba9ce6** — bots `assign_agent` action: the bot form's agent field is now a dropdown sourced from `GET /team` (active members), with the raw numeric-ID input kept as a fallback when the team list is unavailable.
- **9976142** — template messages carrying quick-reply buttons render the trailing `[ Confirm ] [ Cancel ]` literal as **display-only chips** in the chat bubble (gated on `message_type==='template'` via `splitTemplateButtons`); the customer still taps the real WhatsApp buttons — the chips are cosmetic only.

### Hotfix — 2026-05-19 — All prices showed $0 (Prisma Decimal serialization)
**Bug:** `monthly_price`/`setup_fee`/invoice `amount` rendered `$0` on super-admin Plans, super-admin Billing + client Detail, and tenant `/billing`. **Cause:** global `ClassSerializerInterceptor` (`main.ts`) `instanceToPlain()`-decomposes Prisma `Decimal` into `{s,e,d}`; frontend price helpers fall back to 0 on a non-string/non-finite value. **Fix (backend-only, no schema/migration/env):** new `common/utils/decimal.ts numifyDecimals()` deep-converts Decimal→number; applied at all Decimal-returning service boundaries — `super-admin.service` (getPlans/getClients/getClient/createPlan/updatePlan/getInvoices/getUsage) + `billing.service` (listInvoices/getInvoice/getSubscription). Interceptor kept (it strips `password_hash`). Spec `decimal.spec.ts`. Smoke: backend tsc clean, **12 suites / 71 tests** pass, nest build clean, sync:web ok, `/health` 200, `/api/super-admin/plans` 401 unauth. Convention added to CLAUDE.md + ERRORS.md "[Billing/Plans] all prices render $0". Needs redeploy WITH `npm install` is NOT required (no Prisma schema change) — standard redeploy.

### Session Admin-Console — 2026-05-19 — Super-Admin Console completion
**Built (frontend-only; no backend, no migration, no env — all 5 endpoints already existed):**
- **Nav:** super-admin layout gains Billing / Usage / Audit nav items (Overview/Clients/Plans unchanged).
- **`/super-admin/billing`** — `GET /super-admin/invoices?page&limit` (`Paged<AdminInvoice>`, joined `company.company_name`). Table + status filter (client-side over page) + server pagination + page-scoped paid total. **Read-only** — there is no super-admin mark-paid/generate endpoint (cron/tenant-billing owns that); copy says so.
- **`/super-admin/usage`** — `GET /super-admin/usage` (array, current calendar-month only, incl `company.subscription`). Per-tenant messages/contacts/templates/webhooks/convos; contacts & templates flagged amber ≥80% / red ≥100% vs plan limits. No pagination (single-period array — matches backend).
- **`/super-admin/audit`** — `GET /super-admin/audit-logs?page&limit` (`Paged<AdminAuditLog>`, joined `user`). Time/user/action/entity/IP/metadata + server pagination + client-side action/entity/email filter over page.
- **Clients page:** per-row **Details** → `Modal` from `GET /super-admin/clients/:id` (subscription + full users list — finally surfaces owner email, closing the long-standing FE-2a "owner email deferred" gap). Modal footer: **Delete client** (`DELETE /super-admin/clients/:id` — hard cascade; strong `ConfirmDialog` listing what's destroyed; row removed on success) + **Impersonate owner** (`POST /super-admin/impersonate/:companyId`).
- **Impersonation wiring (only shared-auth touch — additive, contained):** button stashes the one-shot token in `sessionStorage.ca_impersonation_token` and `window.open('/dashboard','_blank')`. `auth-context` mount effect gains ONE leading branch: if that key exists, consume+remove it, `setAccessToken`, bootstrap the user via `/auth/me`, and **skip** the normal `/auth/refresh` (a super-admin has no tenant `refresh_token` cookie so refresh would 401→/login). Key absent → the effect is byte-identical to before; the super-admin tab keeps its own session (separate tab, `sa_refresh_token` cookie intact). New `AdminInvoice`/`AdminUsageRow`/`AdminAuditLog` types in `crm-types.ts` (existing `Invoice`/`ClientCompany`/`Subscription`/`Paged` reused).
**Smoke (all green):** frontend `tsc` clean; `next build` clean (all of /super-admin/{billing,usage,audit,clients} compiled, no Suspense regression); backend untouched (no `.ts` change) — `sync:web` ok (super-admin pages present in `dist/web`); cold `node dist/main.js` maps `/api/super-admin/{invoices,usage,audit-logs,impersonate/:companyId}`, `/health` 200, invoices+audit **401 unauth** (guards active).
**Open item:** redeploy (no migration, no `npm install` needed — frontend-only; standard Hostinger Stop-all → cold start). Hand-test: Billing/Usage/Audit render; client Details shows owner email; Impersonate opens a working tenant tab without logging the super-admin out; Delete cascades.

### Session Shell-Polish-B — 2026-05-19 — Conversation pin / clear / block
**Built (additive-only; no socket shape change, no new event, no inbox-internals rewrite):**
- **DB:** TWO nullable cols `conversations.pinned_at DATETIME(3)` + `cleared_before DATETIME(3)` + index `conversations_company_id_pinned_at_idx`. Migration `20260526000000_conversation_pin_clear` (one-time phpMyAdmin Import — MySQL 8, no IF NOT EXISTS). Block reuses existing `contacts.status='blocked'` (no new column).
- **Design decisions (confirmed with user):** pin is **company-wide** (one shared column, multi-pin, no cap — not a per-user join table); clear is a **server soft-marker** (`cleared_before`) not client localStorage (syncs across the agent's devices, reversible, zero row deletes).
- **Backend:** `InboxController` `POST conversations/:id/{pin,unpin,clear}` (existing `AuthGuard('jwt')+TenantGuard`). `InboxService.setPinned`/`clearHistory` (scoped via `requireConversation`); `listConversations` orderBy `pinned_at desc → last_message_at desc → updated_at desc`; `listMessages` adds `timestamp > cleared_before` when marked. Pin/clear emit the **existing** `conversation.updated {conversationId}` (no shape change; list already refetches on it). New spec `inbox.service.pin-clear.spec.ts` (6 cases: pin stamps/emits, unpin nulls, clear stamps/emits, ordering pinned-first, listMessages filter applied/skipped).
- **Frontend:** `inbox-types` `ConversationRow.pinned_at` + `ConversationDetail.contact.status`. Inbox list: green pin glyph on pinned rows; `message.received` optimistic handler re-sorts with the server comparator (pins never jumped). Thread header: Pin/Unpin toggle, Clear chat (`ConfirmDialog`, danger — "your inbox view only, customer still sees it on WhatsApp"), Block/Unblock (`ConfirmDialog`, calls existing `PATCH /contacts/:id { status }`; copy notes WhatsApp has no server-side block).
**Smoke (all green):** backend `tsc` clean; `npm test` **11 suites / 68 tests** pass incl. new spec; `build:local` clean; cold `node dist/main.js` maps `/api/inbox/conversations/:id/{pin,unpin,clear}`, `/health` 200, pin route **401 unauth** (guards active); frontend `tsc` clean; `next build` clean; `sync:web` ok (`dist/web/.next` present).
**Open item:** apply migration `20260526000000_conversation_pin_clear` on prod (phpMyAdmin Import) + redeploy WITH `npm install` (Prisma client regen for the two new fields — else 5xx on inbox routes). Then hand-test: pin sticks a chat to top across agents; clear hides history but new inbound still arrives; block flips `contacts.status`.

### Session Shell-Polish-C — 2026-05-19 — Rich URL OG-preview cards + autolink
**Built (additive-only; no schema/socket/inbox/Meta/Shopify-internals change):**
- **Backend:** new `OgModule` (sibling of inbox/contacts/templates), registered in `app.module.ts`. `GET /api/og?url=<encoded>` — `@UseGuards(AuthGuard('jwt'))` only (NOT tenant-scoped; auth gates SSRF abuse). Returns `{ url,title,description,image,site_name,fetched_at,ok }` (always 200 with `ok:false` on a fetch miss; **400 only** for missing/malformed/blocked-scheme/blocked-host; never 5xx). `OgService`: native `https`/`http` + `dns/promises` + `URL` + `crypto` — **no new dependency** (no cheerio/axios/undici). SSRF: scheme allowlist, literal-IP + DNS-resolved-IP range blocks (127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, 0/8, 224/4, 240/4, ::1, ::, fc00::/7, fe80::/10, v4-mapped v6), `localhost*` block, **re-validated on every redirect hop**, max 3 hops, 5s total deadline, 1MB body cap (stream aborted on exceed), Content-Type must be html/xhtml. Regex-only OG parse (first 64KB), `<title>`/`meta[name=description]` fallbacks, relative `og:image` resolved against final URL, minimal entity decode, control-strip + 300-char cap. Cache via existing `CacheService` (`og:<sha1(canonical)[:16]>`, 24h on `ok:true`, 1h on `ok:false`). New spec `og.service.spec.ts` (12 cases: parse, fallbacks, relative image, entity decode, SSRF literal/DNS/localhost/scheme, non-html, oversize, timeout, 4-redirect cap, redirect-to-private, cache hit).
- **Frontend:** `lib/url-detect.ts` (`extractUrls` cap-3 dedup + `autolinkText` segments — single regex source of truth; `exec`-loop, no `matchAll` for TS-target compat). `components/inbox/og-preview-card.tsx` — module-level `Map<url,Promise>` render-dedup, static skeleton (bare URL, no spinner), renders only on `ok:true && (title||image)`, swallows errors → `null`, single `<a rel="noopener noreferrer nofollow" target=_blank>`. `inbox/[id]/page.tsx`: `Linkify` refactored onto `autolinkText` (autolink now also covers inbound text); OG cards rendered after the bubble body **only for `message_type==='text' && direction==='inbound'`** (outbound = autolink only, no card). Template/media/reply/quick-reply chips untouched.
**Smoke tests (all green):** backend `tsc --noEmit` clean; `npm test` **10 suites / 62 tests** pass incl. new `og.service.spec`; `build:local` clean; cold `node dist/main.js` → `/api/og` route mapped, `/health` 200 `success:true`, `/api/og?url=…` **401 unauth** (JWT guard active), worker count unchanged; frontend `tsc --noEmit` clean; `next build` clean (no Suspense regression); `sync:web` ok (`dist/web/.next` present). SSRF behaviour fully covered by the passing spec (127.0.0.1 / 10.0.0.1 / 169.254.169.254 / 192.168 / 172.16 / localhost / non-http / DNS-private / redirect-to-private all → blocked); a JWT-authenticated live SSRF curl was not run locally (needs DB+login) — verify on the live-deploy step.
**Open item:** none (no migration, no env, no dep). Standard rebuild + Hostinger "Stop all processes" → cold start; then hand-test an inbound URL message renders a card within ~1s.

**Shell-Polish-A follow-up (2026-05-25, no migration):** inbox conversation assignment generalized. `AssignDto.userId` now `number | null` (`@ValidateIf` skips int check on null); `InboxService.assign` accepts null → `assigned_user_id = null` (unassign), only validates company-membership when a userId is given; `conversation.assigned` socket payload unchanged (`userId` may now be null — additive). Inbox thread header: owner/admin get a member `<select>` (active members from `GET /team` + the current assignee even if suspended; Unassigned option) replacing the single button; agents keep "Assign to me". Analytics agents leaderboard needs no change — its query already groups conversations by `assigned_user_id`, so it populates as soon as chats are assigned to agents (previously empty only because nothing was ever assigned to non-owner users).

### Session Billing-Lifecycle — 2026-05-19 — activation-anchored billing + auto-suspend + usage-limit policy
**Built:** Migration `20260527000000_billing_lifecycle` (additive: `companies.{activated_at,suspended_at,grace_until,usage_limit_action}` + `platform_settings` k/v, backfills `activated_at=created_at` for active cos). Billing rewritten from calendar-month to **activation-anchored 30-day cycles** (`InvoiceGeneratorService.generateDueInvoices`, idempotent on unique `invoice_number=INV-{co}-{cycleStartYYYYMMDD}`, due=+7d; `activateClient` sets `activated_at` once). New daily **`/cron/billing/enforce`** (pending→overdue, suspend ≥3d overdue unless `grace_until` future); **`/cron/billing/auto-invoice` now runs DAILY** (1st-of-month gate removed). `markPaid` auto-reactivates a cron-suspended co once no unpaid invoices remain; super-admin `grace`/`usage-limit-action`/`settings` endpoints + `PlatformSettingService` (`@Global` CommonModule). `PlanGuard` 100% block now resolves per-co override `??` platform default (`block`|`warn_only`). JWT-only (NOT TenantGuard'd) `GET /api/billing/account-status` + `(app)/layout.tsx` billing gate → `<BillingBlocked>` screen. Super-admin **Settings** page + Clients Details "Billing & limits" (dates, policy dropdown, grace date setter).
**Smoke (all green):** backend `tsc` clean; `npm test` **13 suites / 77 tests** pass incl. new `invoice-generator.service.spec` (6 cycle-math cases); `build:local` clean; cold `node server.js` maps `/cron/billing/enforce`, `/api/billing/account-status`, `/api/super-admin/{settings,clients/:id/grace,clients/:id/usage-limit-action}`, `/health` 200, `account-status` **401 unauth**; frontend `tsc` clean; `next build` clean (`/super-admin/settings` compiled); `sync:web` ok.
**Open item:** apply migration `20260527000000_billing_lifecycle` on prod (phpMyAdmin Import) + redeploy **WITH `npm install`** (Prisma client regen — else 5xx). **Update the external cron scheduler: `/cron/billing/auto-invoice` → DAILY, add `/cron/billing/enforce` → DAILY** (both need `X-Cron-Secret`). Then hand-test: activate a client → invoice raised immediately; let one go overdue+3d → auto-suspended + owner sees BillingBlocked; mark-paid → auto-reactivates; grace date defers suspend; per-co `warn_only` lets limit pass; platform default applies when override null.

### Session Inbox-Polish — 2026-05-22 — connection fix + unread tab + mobile/UX + quick replies + Shopify create-order
**Built (8 user-reported polish items; 1 new table, otherwise additive):**
- **1· Socket "offline" loop fixed** (`socket-context.tsx`): async `auth` callback decodes JWT `exp` + single-flight `/auth/refresh` before (re)connect; `connect_error` → refresh + reconnect; status shows `connecting` while recovering (was stuck `disconnected` after the 15-min token expired). No backend/dep. *User's console log never arrived — root-caused from code.*
- **2·/3· Unread tab** (`inbox/layout.tsx`): active-tab label `unread (N)` from server total; WhatsApp **sticky** behavior — `displayRows` keeps the open chat visible after it's read until the next unread chat opens (`load()` re-inserts the cached active row; `activeIdRef` decouples load from `activeId`).
- **4· Mobile thread header** no longer overflows: desktop controls `hidden md:flex`, mobile collapses to a `MoreVertical` kebab menu (outside-click/route-change close).
- **5· Swipe-to-reply** (touch-only handlers in `Bubble`, ≥56px trigger) + **6· image lightbox** (`ImageLightbox`, Esc/backdrop/X, body-scroll lock — in-app, not a new tab).
- **7· Canned/quick replies**: new table `canned_replies` + `CannedRepliesModule` (`/api/canned-replies` CRUD, `AuthGuard('jwt')+TenantGuard`, tenant-scoped) + composer `Plus` 2-option menu (Quick reply → `QuickReplyPicker` inserts body into composer; Send template → existing `TemplatePicker`); picker doubles as add/edit/delete UI.
- **8· Shopify create-order from chat**: `ShopifyOrdersController` `POST /api/shopify/orders` + `ShopifyService.createOrder` (`draftOrderCreate`→`draftOrderComplete(paymentPending)` → real unpaid order; custom line items via `originalUnitPrice`; clean 4xx/5xx). Thread-header `ShoppingBag` gated on once-per-mount `/settings/shopify adminTokenSet`. Frontend `create-order-modal.tsx` (repeatable line items + contact prefill + success screen w/ admin link).

**Files created:** `backend/prisma/migrations/20260528000000_canned_replies/migration.sql`; `backend/src/modules/canned-replies/{canned-replies.module,canned-replies.controller,canned-replies.service}.ts` + `dto/{create,update}-canned-reply.dto.ts`; `backend/src/modules/integrations/shopify/{shopify-orders.controller.ts,dto/create-order.dto.ts}`; `frontend/src/components/inbox/{quick-reply-picker,create-order-modal}.tsx`.
**Files modified:** `backend/prisma/schema.prisma` (model `CannedReply` + Company back-relation); `backend/src/app.module.ts` (register `CannedRepliesModule`); `backend/src/modules/integrations/shopify/{shopify.service.ts (createOrder),shopify.module.ts (register controller)}`; `frontend/src/context/socket-context.tsx`; `frontend/src/app/(app)/inbox/layout.tsx`; `frontend/src/app/(app)/inbox/[id]/page.tsx`; `frontend/src/lib/crm-types.ts` (`CannedReply`); CLAUDE.md / SCHEMA.md / ARCHITECTURE.md / ERRORS.md / PROGRESS.md.

**API:** `GET/POST /api/canned-replies`, `PATCH/DELETE /api/canned-replies/:id`; `POST /api/shopify/orders`. **DB change:** `20260528000000_canned_replies` (new table) — NOT yet applied to prod. **New env vars:** none.

**Smoke:** backend `tsc --noEmit` 0 errors (after `prisma generate`); frontend `tsc --noEmit` 0 errors. *Not run this session: `npm test` / `build:local` / `next build` / `sync:web` — do these before deploy.*

**Open item:** apply migration `20260528000000_canned_replies` on prod (phpMyAdmin Import) + redeploy **WITH `npm install`** (Prisma client regen for `CannedReply` — else 5xx on `/api/canned-replies`). Standard rebuild order: `build:local` → `next build` → `sync:web`, commit `backend/dist`. Hand-test: socket recovers after 15-min idle; unread tab count + sticky open chat; mobile header kebab; swipe-to-reply; image lightbox; create + insert a quick reply; create a Shopify order from a chat (needs Admin token + store domain in Settings → Shopify). [Round-1 committed+pushed as `d9a14bd`; migration applied by user.]

### Session Inbox-Polish round 2 — 2026-05-22 — instant chat open + mobile dvh + slash replies + Shopify order rework
**Built (after user feedback on round 1; type-clean + `next build` clean; NO schema change → no migration, no `npm install`):**
- **Gate-unmount fix (root cause of 3 reported bugs).** `(app)/layout.tsx` onboarding gate listed `pathname` and reset `gateState='checking'` on every navigation, unmounting the whole shell (socket + conversation list) on every chat open → per-chat "Reconnecting", flicker, and Unread tab resetting to "All". Now runs ONCE per session (`onboardingCheckedRef` + `pathnameRef`, deps `[loading,user,billing,router]`). Chat open is instant; the round-1 sticky-unread `displayRows` now actually works.
- **Mobile composer overflow:** shell `h-screen` → `h-[100dvh]` (100vh hid the composer behind mobile browser chrome).
- **Shopify moved into the composer `+` menu** (Quick reply / Send template / Create Shopify order) with the real colored Shopify logo (`components/icons/shopify-icon.tsx`); removed the separate header button + mobile-menu item.
- **Slash quick replies:** typing `/token` (no space) in the composer pops an inline list (↑↓/Enter/Esc/click), filters by title/body, inserts the body. `loadCanned` in the thread page + `onChanged` from `QuickReplyPicker` keep the list fresh.
- **Shopify order rework (Phase 1):** `GET /api/shopify/products` (`searchProducts` — needs Admin `read_products` scope) + reworked `POST /api/shopify/orders` (`createOrder`): variant line items (price from Shopify), `countryCode`, `tags` (frontend auto-adds the assigned agent's name), `prepaid` → `draftOrderComplete(paymentPending:!prepaid)`. New `requireAdminApi` helper. Shopify `orders/create` webhook now captures email into `contacts.email`. Frontend `create-order-modal.tsx`: product search, qty stepper, country select (`lib/countries.ts`, default PK), tag chips, COD/Prepaid toggle.

**Files created:** `frontend/src/components/icons/shopify-icon.tsx`, `frontend/src/lib/countries.ts`, `backend/.../shopify/dto/create-order.dto.ts` (reworked).
**Files modified:** `frontend/src/app/(app)/layout.tsx`; `frontend/src/app/(app)/inbox/[id]/page.tsx`; `frontend/src/components/inbox/{create-order-modal,quick-reply-picker}.tsx`; `backend/.../shopify/{shopify.service.ts,shopify-orders.controller.ts}`; CLAUDE/ARCHITECTURE/ERRORS/SCHEMA/PROGRESS.

**API added:** `GET /api/shopify/products?query=`. **DB change:** none. **New env vars:** none.

**Smoke:** backend `tsc --noEmit` 0 errors; frontend `tsc --noEmit` 0 errors; `next build` clean. *Not run this round: `npm test`.*

**Open item / hand-test:** standard redeploy (no migration, no install). **Client must add `read_products` to their Shopify custom app + re-paste the Admin token** or the product picker 400s. Hand-test: rapid chat opens stay "Live" (no reconnect/flicker); Unread tab keeps the open chat + doesn't reset; mobile composer fully visible; `/` quick-reply popup; product search + qty stepper + country + tags(agent) + COD/Prepaid create a real order; email lands on the contact from a Shopify webhook order.

### Session Inbox-Polish Phase 2 — 2026-05-22 — Shopify shipping rates
**Built (type-clean + `next build` clean; NO schema change):** `POST /api/shopify/shipping-rates` (`ShopifyService.getShippingRates` → `draftOrderCalculate` → returns the store's `availableShippingRates` `{handle,title,amount,currencyCode}`; `[]` when none). `createOrder` gains optional `shippingLine {title,price}` → `input.shippingLine` (sent as title+price, NOT the rate handle — cross-version reliability). New `buildDraftBase` shares the line-items + shipping-address input between calc and create. DTOs: `ShippingRatesDto` + `ShippingLineDto` + `shippingLine?` on `CreateShopifyOrderDto`. Frontend `create-order-modal.tsx` auto-recalculates rates (debounced on items/country/city/address) and shows a radio list (+ "No shipping" + running total); selection flows into `shippingLine`. Needs `write_draft_orders` (already required for order create — no new scope beyond Phase 1's `read_products`).
**Files modified:** `backend/.../shopify/{shopify.service.ts, shopify-orders.controller.ts, dto/create-order.dto.ts}`; `frontend/src/components/inbox/create-order-modal.tsx`; CLAUDE/ARCHITECTURE/ERRORS/PROGRESS. **API added:** `POST /api/shopify/shipping-rates`. **DB:** none. **Env:** none.
**Smoke:** backend `tsc` 0 errors; frontend `tsc` 0 errors; `next build` clean. Not run: `npm test`.
**Open item:** standard redeploy. Hand-test: add items + set country/city → shipping rates appear from the store; pick one → order created with that shipping line; "No shipping" works; empty-rate destination still creates the order.

### Session Shopify-Tags+Discounts — 2026-05-22 — tag-flow fix, NO-WhatsApp tag, discounts, attribution
**Built (type-clean + `next build` clean; NO schema change):**
- **Mind-change tag bug FIXED:** `meta-webhook.service.ts` enqueued the confirm/cancel job only when `shopifyOrderMessage.status='pending'`, so the 2nd (mind-change) tap found no row and never swapped. Now matches `message_id+company_id` only; `processOrderTag` is idempotent (remove pending+opposite, add chosen, touch only our 3 tags) → unlimited confirm↔cancel. Pending tag (delayed `pendingTag` job) was already correct in code — flagged to the user to confirm the repro (full window, no reply) + check `write_orders` + config tag names.
- **`⚠ NO WhatsApp` (hardcoded):** `handleStatus` detects no-WhatsApp/undeliverable failures (Meta 131026 / title-message match) on an order template → new `noWhatsapp` shopify job → `processNoWhatsappTag` adds the constant tag + sets row status `'undeliverable'` (so pending job no-ops). Not client-configurable.
- **Manual discounts:** `mapDiscount` → `appliedDiscount` (PERCENTAGE/FIXED_AMOUNT) per line (`buildDraftBase`) and order-level (`createOrder`). DTO: `OrderDiscountDto` + `discount?` on line + `orderDiscount?`. Modal: per-line value+%/flat toggle + order-level discount.
- **Attribution + COD marker:** `createOrder` stamps `customAttributes` `Source: CodesApp` (always) + `Payment method: Cash on Delivery (COD)` (COD only). True COD gateway intentionally NOT done — needs an `orderCreate` rewrite that loses draft-order tax/shipping/discount calc (documented in ERRORS).
**Files modified:** `backend/src/modules/inbox/meta-webhook.service.ts`; `backend/.../shopify/{shopify.service.ts, dto/create-order.dto.ts}`; `frontend/src/components/inbox/create-order-modal.tsx`; CLAUDE/ARCHITECTURE/ERRORS/PROGRESS. **DB:** none (shopify_order_messages.status now also takes `'undeliverable'` — VARCHAR(16), no migration). **Env:** none.
**Smoke:** backend `tsc` 0; frontend `tsc` 0; `next build` clean. Not run: `npm test`.
**Open item:** standard redeploy. Decisions assumed (answers didn't relay): NO-WhatsApp = invalid-number-only; discounts = manual only (no read_discounts); conversion = Source attribute; COD = attribute marker (not true gateway). Hand-test: confirm→cancel→confirm flips tags; no-reply 2 min → pending tag; bad number → ⚠ NO WhatsApp; per-line + order discounts reflected in Shopify; Source/COD attributes on the order.

### Session Shopify-Customer+TagFix — 2026-05-22 — attribute revert, real tag-mutation fix, customer check/create
**Built (type-clean + `next build` clean; NO schema change) — after the previous round still had bugs live:**
- **Reverted the order `customAttributes`** (`Source: CodesApp` + `Payment method: COD`) — they cluttered the order's Additional details; user didn't want them. COD just stays the draft order's default **manual** payment method.
- **Real fix for pending / ⚠ NO WhatsApp / flip:** `shopifyTagMutate` built ONE mutation declaring `$add`+`$rem` always; an add-only call (pending, no-whatsapp) shipped an **unused `$rem` variable → Shopify rejects unused-variable mutations → tag silently never applied**, and the combined add+remove didn't reliably remove on the flip. Now split into **two sequential requests** (`runTagOp`, remove then add), each declaring only `$tags`. Fixes pending + no-whatsapp (valid add-only) and the confirm↔cancel flip (opposite tag reliably dropped). The round-3 enqueue-filter fix was necessary but not the deeper cause.
- **Customer check + create:** `GET /api/shopify/customers?phone=&email=` (`searchCustomer`, needs `read_customers`; matches phone OR email, tries phone ±`+`) + `POST /api/shopify/customers` (`createCustomer`, needs `write_customers`; phone → `+E.164`). `createOrder` links the customer via `input.purchasingEntity={customerId}` so orders aren't "no customer". Modal: auto-search on phone/email (debounced) → link first match or **Create customer** button (check-then-create, no duplicates); **email now prefilled from the contact** (`contactEmail`).
**Files modified:** `backend/src/modules/integrations/shopify/{shopify.service.ts, shopify-orders.controller.ts, dto/create-order.dto.ts}`; `frontend/src/components/inbox/create-order-modal.tsx`; `frontend/src/app/(app)/inbox/[id]/page.tsx`; CLAUDE/ARCHITECTURE/ERRORS/PROGRESS. **API added:** `GET`+`POST /api/shopify/customers`. **DB:** none. **Env:** none.
**Smoke:** backend `tsc` 0; frontend `tsc` 0; `next build` clean. Not run: `npm test`.
**Open item:** standard redeploy. **Client must add `read_customers` + `write_customers` scopes + re-paste the Admin token** for the customer feature. Hand-test: confirm→cancel→confirm now flips tags (old one removed); 2-min no-reply → pending tag now appears; bad number → ⚠ NO WhatsApp; existing customer auto-links / Create customer when none (no dupes); email prefilled + on the customer; no Source/COD attributes on the order anymore.

---

### Session AI-RAG — 2026-06-06 — true retrieval-augmented generation (products + policies)
**Built (backend + frontend build clean; 77/77 tests):** replaced whole-catalogue prompt injection with real RAG so the AI scales to large catalogues and answers from only the relevant items.
- **New `ai_knowledge_chunks` table** (migrations `20260608000000_ai_rag_chunks` + `20260609000000_ai_chunk_embedding_text`): one embedded chunk per product / store policy; `embedding` = base64 Float32 TEXT.
- **`EmbeddingService`** (OpenAI `text-embedding-3-small`, reads `OPENAI_API_KEY` directly, fail-safe null) + **`AiRagService`** (indexSource = re-embed+replace a source_type with per-row try/catch + sanitizeText; retrieve = embed query → cosine top-K in-process → compact context; 5-min cache; `status()` for the UI). Writes/reads via **raw SQL** (immune to Prisma client/column drift).
- **`AiService.buildKnowledge(companyId, query)`** = manual KB (always) + RAG-retrieved product/policy chunks for the customer's last ~3 messages, used by suggest_reply, draft_order and the autonomous auto-reply. Fail-safe: no embeddings key → manual KB only (prior behaviour).
- **Shopify `syncKnowledge`** rewritten: rich chunk per product (full description, all variants, price, stock, tags, link, **metafields incl. rich-text e.g. composition**) + one per store policy (separate best-effort query). Removes the legacy giant catalogue KB entry. **Runs as a background job** (`requestKnowledgeSync` → `kind:'syncKnowledge'` on the `shopify` queue) to dodge the HTTP request timeout.
- **Catalogue "send" fixed:** picking a product in the inbox catalog stages the product **image + caption with price + link** (searchProducts returns `productUrl`).
- **Inbound never-dropped:** webhook stores readable content for reactions (emoji + quote), location, contacts, and a `(type)` placeholder when media fails — nothing silently disappears.
- **Tenant confirmation:** `GET /api/shopify/knowledge-status` + green status banner in Settings → AI ("N products and M policies indexed · last synced …", live progress while syncing).
**Verified live (Claude-in-Chrome):** sync indexes the full catalogue (113 chunks for Sois Life Sciences). **Key ops lesson:** Hostinger auto-deploy does NOT restart the process — must Restart manually each deploy (see ERRORS).
**Deploy:** 2 migrations (phpMyAdmin Import) + redeploy WITH `npm install` + **Restart** + ensure `OPENAI_API_KEY` set + re-run Sync from Shopify.
**Future scope (next session):** per-conversation RAG status in the inbox; scheduled auto-resync; chunk-count/weighting tuning; surface "skipped products" to the tenant.

---

## ✅ Shopify client-credentials auth mode (2026-10-27, commit 60094cf1)
**Problem:** Shopify deprecated store-admin custom apps; a store's **Dev Dashboard app** authenticates via the **client-credentials grant**, whose Admin token **expires ~24h** (`expires_in: 86399`) and is `shpat_`-prefixed (looks permanent, isn't). A pasted token therefore "got revoked every ~12h" on the 2nd Sois store (Yummy Gummy).
**Built (backend + frontend build clean; prod-verified):**
- Per-store **`auth_mode`** (migration `20261027000000`): `'legacy'` (DEFAULT, unchanged) vs `'client_credentials'` + nullable `client_id_encrypted`/`client_secret_encrypted`.
- **`ShopifyTokenService.resolveStoreToken`** = sole token resolver: legacy decrypt vs mint-on-demand with in-process cache (TTL = expires_in−60s) + single-flight. Wired into `requireAdminApi`, `resolveShopifyApi`, order-sync + fulfilment clients; `shopifyGraphql`/call sites untouched. Minted token never persisted.
- `add`/`updateStore` **validate CC credentials by minting at save time** (reject bad creds, return granted scopes); no manual test button; webhook secret stays a separate field. 401 busts the CC cache (no false "reconnect" flag). Settings UI: auth-method toggle + client id/secret fields + "⟳ Auto-token" badge.
- Also this batch: `SHOPIFY_API_VERSIONS` += `2026-10`/`2026-07`; abandoned-checkouts list returns `storeId`/`storeLabel` → StorePill on the board.
**Deploy:** migration auto-applies on container start (VPS Docker) + redeploy WITH `npm install`. Tenant action: edit the Dev Dashboard store → set Auth method = client credentials → paste Client ID + Secret → Save. See CLAUDE.md "Runtime conventions (Shopify auth modes)" + ERRORS "[Shopify] Dev Dashboard store token 'revoked' ~every 24h".

### ✅ Meta Ads → product ROAS report (Nov-2026)
Per-product daily report combining Meta ad spend with Shopify sales: columns Ad Spend / Sales Value / Units / Avg Unit / ROAS (Today + Till Date), Target & Achieved, run-rate Projection.
- Backend `modules/meta-ads/`: `MetaMarketingClientService` (Ads Insights pull), `MetaAdsSyncService` (`meta-ads` queue worker + `syncAllCompanies` + 30-day backfill), `MetaAdsService` + `MetaAdsController` (`/api/meta-ads/connection` + `/targets`), `MetaAdsCronController` (`GET /cron/meta-ads/sync-spend`). Report = `AnalyticsService.productRoasReport` → `GET /api/analytics/product-roas` (owner/admin).
- Spend pulled daily per campaign → `ad_spend_daily`; matched to products by campaign name (unmatched = "Unmapped"). Sales = net fulfilled (JSON_TABLE over `shopify_orders.line_items`, minus cancelled + physically-returned, order-dated). Targets in `product_targets` (manual monthly); projection = MTD run-rate.
- One token for WhatsApp + Ads: reuse onboarding token by default, optional encrypted override. `companies.meta_ads_*` columns + 2 tables (migration `20261103010000_meta_ads_roas`).
- Frontend: `/ad-report` page (owner/admin sidebar), Settings → **Meta Ads** tab.
**Deploy:** migration auto-applies on container start; **add `/cron/meta-ads/sync-spend` to the daily scheduler**. Tenant action: reissue the Meta System User token with `ads_read`, assign to the ad account, then Settings → Meta Ads → enter ad account id. See CLAUDE.md "Runtime conventions (Meta Ads — daily spend → product ROAS report)".

### ✅ Ad Report v2 — dual attribution + dashboard + schedule (Nov-2026)
- **Dual ROAS:** Meta-native (pixel conversions/value from Ads Insights → `ad_spend_daily.meta_*`) shown next to real Shopify **Net ROAS** (first-touch `customerJourneySummary` attribution; `fetchOrderJourney` + `backfillAttribution`). Never summed (Meta = placed/COD-inflated).
- **Ad-link → advertised product** (`ad_campaigns` table, from the ad's destination URL) collapses "Unattributed"; spend→product priority = UTM mix → ad-link → name-match → Unattributed.
- **Bundles:** bundle is its own row; components shown in the expand (`isBundle`/`contains` from `inventory_variants`), not split.
- **Dashboard redesign** (`/ad-report`): KPI cards + recharts trend chart + expandable product rows (with campaigns, Meta ROAS, target bars).
- **Per-tenant auto-sync schedule** (`companies.meta_ads_sync_interval_minutes` + in-process scheduler, mirrors courier) + **real Refresh** (`POST /meta-ads/sync`) + Settings schedule select & Backfill button.
- Migration `20261103030000_ad_report_v2` (+ earlier `20261103020000_order_utm_attribution`). **Deploy:** auto-applies on container start.

---

## Status Key
- ⬜ Not started
- 🔄 In progress
- ✅ Complete
- ❌ Blocked
- ⚠️ Needs review

### ✅ Ad Report v3 — blended Ads & Profit dashboard (Nov-2026)
Complete revamp: per-product attribution REMOVED (future module); `/ad-report` is now a Triple-Whale-style blended store dashboard. GET /api/analytics/ads-summary (arbitrary from/to): summary tiles (gross/net sales, MER, blended ROAS, gross/net profit + margin, AOV, new customers, nCAC), order funnel (placed→cancelled→confirmed→fulfilled→returned→net), profit waterfall, trend. Gross=pre-discount, Net=post-discount delivered-kept. Data capture: order subtotal/discount/tax/shipping + per-line discount (backfill), Shopify unitCost→COGS (sync). Period presets incl. QTD/YTD/half-year. Migration 20261104000000_ad_report_v3. Tenant: Backfill financials + Sync COGS buttons.

### ✅ Inbox v2 — audit fixes + UX overhaul (2026-11-13)
Full audit of the inbox (list, thread, bubbles, header, contact drawer, backend) → ~80 issues; fixed the ones behind the "abnormal behaviour" and redesigned the surfaces. Preview: https://claude.ai/artifact/FbvMWJVp9P2pDB2Q1R4vfv
- **Realtime:** socket kept in state (listeners now attach on a hard load — were silently no-ops); `reconnectSeq` drives a silent catch-up on EVERY raw reconnect (sub-2.5s blips used to lose messages; catch-up no longer wipes pages/scroll). `message.status` carries `conversationId` (thread toasts only for its own messages; list ticks update live). Inbound payload carries `windowExpiresAt/status/unreadCount` (composer reopens instantly; resolved rows flip open). New events: `message.removed`, `note.changed`, `contact.updated`, agent `message.reaction {agentEmoji}`.
- **Correctness:** list `meta.total` counts only pins matching the filter (Unread chip + endless empty pages); auto-assign on reply is a conditional claim; **block actually blocks** (stored silently, no unread/notify/bots/AI, sends 403); reactions handled before the contact/convo update (no reopen/window bump); status webhook re-checks once when it beats the INSERT; failure reasons persisted (`messages.error_reason`).
- **List:** debounced search + request-sequence guard, filters in the URL, label picker (`GET /inbox/labels`), unread count on every tab, avatar/assignee/pending/window-closed/typing/draft on rows, template preview (no more phone fallback), row menu (mark unread `POST /conversations/:id/unread`, pin, assign me, resolve), "N new updates" pill, j/k + `/` shortcuts, error/empty states. Calls tab: silent refresh + server search.
- **Thread:** new `ThreadHeader` (avatar, status chip, window countdown pill, searchable assignee picker, Resolve split button incl. **Mark pending** `POST /conversations/:id/pending`, labels modal instead of `prompt()`, one menu shared desktop/mobile), per-chat drafts (`lib/draft-store.ts`), unread divider, mark-read only when visible, failed bubble with reason + Retry/Delete (`DELETE /inbox/messages/:id`), stale temps → failed after 60s, agent reactions (`POST /inbox/messages/:id/react`), image gallery, layout-effect older-page restore + "Load earlier" button, throttled typing + stop on leave, recorder no longer sends on unmount, emoji toggle fix, AI-insert Undo, keyboard E/A/I/R/Ctrl+F.
- **Bubbles:** light outbound tint (AA contrast), sender labels (agent/Automation/Broadcast via `MESSAGE_INCLUDE.user` + `broadcast_name`), 5-min grouping, hover action bar, Message info modal, document/location/contact cards, template badge, system rows for unsupported.
- **Contact drawer v2:** identity (editable name/email, via-number, customer since, ad source), Latest-order card, true lifetime stats (`listContactOrders.lifetime`) incl. AOV, tabs Overview/Orders/Notes (edit/delete `PATCH|DELETE /inbox/notes/:id`)/Media (`GET /conversations/:id/media`), 3-way AI toggle, orders refresh on create/no-response/`orders.changed`, error states, stays open across chats (desktop), mobile Esc/back-button close.
- Migration `20261113000000_inbox_v2_message_fields` (auto-applies). No env change.

### ✅ Contacts 360 — audit fixes + overhaul (2026-11-13)
Full audit of the contacts module (backend 11 files + frontend pages/components) → fixed every correctness/security gap and rebuilt the UI. Preview: https://claude.ai/artifact/6favXQYKQHXqc95FkWz8XB
- **Security/correctness:** plan-limit cache collision fixed (template/user caps could be bypassed); RBAC on delete/import/export/bulk/merge/segments; canonical phones + variant lookups everywhere (no more `+`/bare duplicates; 409 on dup); tag + activity filters in SQL (correct totals); segments uncapped (were 10k) + preview fix + end-of-day dates; broadcasts skip blocked + opted-out (incl. hand-picked contacts); soft-deleted contacts revived on inbound instead of orphaning history; scoped writes; audit log + live `contact.updated` for every change.
- **Features:** STOP/START marketing consent; sort + multi-tag/city/consent/email/activity filters (URL-persisted); bulk tag/untag/block/opt-out/delete/restore by selection or "all matching"; CSV export; duplicate review + transactional merge; restore deleted; Contact 360 page (profile, LTV/orders/delivery stats, Timeline/Chats/Orders/Tickets/Calls/Notes); Open chat / Send template for any contact; CSV import v2 (drag-drop, `;`, custom fields, update/skip, per-row errors, background progress); segments manager with live counts + broadcast deep link; shared tag/field editors.
- Verified: 17 unit tests + an end-to-end service run against a throwaway MySQL 8.4 (create/409, tag paging totals, RBAC 403s, bulk by filter, sendable audience, duplicates, merge re-pointing, export, CSV update/skip modes).
- Migration `20261113010000_contacts_360` (auto-applies). No env change. Follow-up: merge prod duplicates (Contacts → Duplicates), then add unique `(company_id, phone)`.

## Growth module (ex-Ad Report) — 2026-11-14
- [x] Audit of the Ad Report: 21 defects found and fixed (ERRORS "[Growth / Ad Report] audit fixes").
- [x] Rename `/ad-report` → `/growth` (redirect kept); `modules/meta-ads` → `modules/growth`; dead per-product ROAS + targets code deleted.
- [x] Multi-platform ad layer (Meta live at ad grain; Google / TikTok / Snap adapters ready behind env-gated developer apps).
- [x] Per-order growth facts (lifecycle, realized / pending / expected net, COGS incl. bundles, shipping estimate, fees, new-customer cohorts).
- [x] Attribution: Shopify journeys (all visits) + Click-to-WhatsApp, 6 models × 3 windows, unit-tested.
- [x] ClickHouse store + mirror with automatic MariaDB fallback (code ready; **not deployed — VPS memory**).
- [x] Forecast (month pacing + 80 % band), budget simulator, rule-based opportunities, anomalies.
- [x] AI: Growth Brief (rules fallback) + Ask Growth (tool-calling, charts); delivered-purchase CAPI (opt-in).
- [x] Frontend: ECharts system, Overview / Channels / Campaigns / Creatives / Attribution / Customers / Forecast / Connections, compact / full / lakh number formats, live refresh, shortcuts.
- [ ] Deploy ClickHouse once the VPS memory issue is fixed (or on a second VPS).
- [ ] Google / TikTok / Snap: obtain developer approvals, set env, add OAuth connect buttons.
- [ ] WhatsApp delivery of the daily brief (needs an approved utility template).

## 2026-11-15 — Growth: manage + create Meta ads from CodesApp
- Pause/resume, inline budgets (campaign or ad-set level, daily/lifetime, ±% scale), bid strategy (highest volume / cost goal / ROAS goal / bid cap), performance goal (number vs value of conversions, conversations, LPV), conversion event, attribution setting, end date, rename, duplicate (paused).
- Stage → review (before/after, Meta-rule validation, spend + expected-net impact, learning warnings) → publish as one logged batch → undo (Activity tab / per-object history). Suggested actions from opportunities stage in one click.
- Create builder: campaign → ad set → ad, all PAUSED, Website or WhatsApp, CBO/ABO, auto UTMs, high-RTO city exclusion, live preview, estimates + learning meter, autosaved draft.
- Needs `ads_management` on the Meta token (Connections shows the checklist). Live zero-spend test on a duplicated paused campaign pending that permission.

## 2026-11-14 — Gross & Net sales app-wide · honest projection · monthly target + coach · drawer money card
- One sales definition (`common/utils/sales.ts`): Gross (before discounts) and Net (− discounts − cancelled − returned) on Dashboard (new Today's sales), Orders KPI strip + analytics, Growth, agent/leaderboard/abandoned value, contact lifetime, super-admin, product analytics; breakdown under each.
- Fixed: orderKpis multi-parcel double count + net-orders NULL bug; super-admin returns missed received_at; contact AOV divisor; GraphQL importer zero discounts on cancelled orders + catalogue (not order-time) line price; order drawer subtotal/discount/shipping lines that didn't add up.
- Resumable financial backfill (19,448 Sois orders, Sep 2025 → Oct 2026).
- Expected net: settled-parcel delivery rates, no double-counted returns, booking-cancel loss; Forecast "Model check" (predicted vs actual, settled weeks) + "still settling" note.
- Monthly net sales target with pacing (expected net, chance of hitting) + Growth coach (levers + AI plan).


## 2026-11-20 — AI Agent v2: full audit + rebuild (one brain for any industry)
- **Audit** (preview: https://claude.ai/artifact/YGF2iKP1McEzcsRHRZ2RQA): only order-form filling worked; v1 auto-reply cut context mid-order (topic episodes), dropped correct search/knowledge hits via word filters, never saw images, replied after handoff/mute, sent 3 replies to 3 quick messages, looped confirmations, let "ok shukria" kill a pending order, sent bank details from vector search, handed off silently + permanently, forced Roman Urdu/Hindi-ban/Rs/COD on every tenant, mixed stores (search on primary, order on another; syncing store B wiped store A; Woo sync wiped all policies), and let tenants set their cap to 0 = unlimited.
- **Built:** `modules/ai-agent/` runtime (preflight → burst merge → working memory → one tool loop over enabled skills → code-gated orders → handoff v2 → trace), Agent Profile + 8 industry packs, skills (knowledge, catalogue & orders, order status & returns, payments, appointments & reservations, lead capture, handoff, store choice), business hours, store-scoped knowledge (+ product webhooks, nightly re-sync, website/PDF import, test-a-question), model catalogue with super-admin-editable models (defaults Claude Haiku 5.5 / Sonnet 5.5) + failover + thinking replay + timeouts, cap/kill-switch/admin-disable gates, inbox AI state badge + 👍/👎 + real "Why this reply?", Settings → AI (Profile, Skills, Handoff & hours, Playground, Performance), super-admin AI Control Center (platform, tenants, costs, quality incl. shadow comparison, prompts, evals).
- **v1 hotfixes** (still replies for `shadow` tenants): no episode cut on sales→order, closing can't kill a pending order, no "send more" reorder, semantic product hits ranked not dropped, no knowledge title filter, payment details from the profile only.
- **Rollout:** tenants that had auto-reply → `shadow` (v1 replies, v2 dry + compared in Super-admin → AI → Quality); everyone else → `v2`. Flip per tenant in AI Control Center → Tenants once shadow looks better; delete v1 when no tenant uses it.
- Migration `20261117000000_ai_agent_v2` (auto-applies). No new env vars. Tests: `modules/ai-agent/memory.spec.ts` (40, isolated jest).

## 2026-11-26 — Order edit audit: courier gets the edited order + editor fixes
- Audit preview: https://claude.ai/artifact/Q4iSMVb317QwaKME16ZMMq
- Fixed the "edit done but courier still gets old details" bug (three causes: re-book reused the old consignment, syncs restored original quantities, address editable after booking). See ERRORS "[Orders] Edited order booked with the OLD items".
- Items + address now locked once booked (address-issue orders stay editable). Booking reads items + COD from live Shopify.
- Editor: no duplicate adds on re-save (modal closes), address line 2 kept separate, unsaved edits survive tab switches + discard confirm, board refreshes after drawer edits, stock checked on qty increases, stale preview guard, empty-order guard, real load errors, queue passes currency/prepaid.
- No migration, no new env vars. Test: `npx jest -c jest.unit.config.js order-lines`.


## TikTok — Connect with TikTok + ad comments (2026-11-26)
- Growth → Connections: "Connect with TikTok" (OAuth, advertiser picker, token kept server-side). Adapter: status mapping, status refresh, 30-day report windows.
- New Comments page (`/comments`, module grant `social_comments`): TikTok ad comments pulled every 10 min, reply / hide / unhide from CodesApp.
- DONE 2026-11-26: TikTok app created + approved (App ID 7712524218398670866), keys on the VPS, Sois connected SoisLife-Ad V1 (90 days synced: 9,856 rows, Rs 2.26M spend), `social_comments` granted to Sois, comment API calibrated (per ad group; 203 comments found in 13 ad groups).
- PENDING: connect the other 2 Sois TikTok advertisers if wanted; verify reply + hide on a real comment; organic post comments need TikTok's Accounts API form.


## Google Ads + YouTube + TikTok write (2026-11-27)
- Preview of the screens: https://claude.ai/artifact/SSXqaQrbFfPHsQZE8utv3q
- **Connect with Google** (OAuth, account picker grouped under manager accounts, per-account MCC). Google adapter rewritten: API v26 (env `GOOGLE_ADS_API_VERSION`), PMax / ad-less spend via campaign-grain residuals, video views, YouTube thumbnails, editable settings, status refresh, clear "Basic access pending" error.
- **Manage + create on Google and TikTok** like Meta: on/off, budget, bid strategy, end date, Undo, duplicate (Google Search/Display; TikTok ad groups/campaigns), and new builders (Google Search / Performance Max / YouTube video; TikTok video ads) — everything created paused.
- **YouTube:** connect channels, channel stats + videos + daily analytics (new Growth → YouTube tab), link to Ads (which videos your Google ads play), unlisted uploads for Google video ads, YouTube comments on the Comments page with reply / hide.
- Migration `20261129000000_google_youtube` (auto-applies). Tests: `npx jest -c jest.unit.config.js google-ads tiktok youtube`.
- DONE 2026-11-27: Google Cloud project `codesapp-516010` (Google Ads API + YouTube Data + YouTube Analytics enabled), OAuth consent screen (External, In production, codentra.pk, 5 scopes), web client "CodesApp web" (redirect /growth/connections/google), client id/secret in the VPS .env. Google retired developer tokens (2026-09-09): access is per Cloud project — Explorer applied (under review).
- PENDING: Explorer approval → connect a Google Ads account; brand verification → Basic; Google OAuth verification (sensitive scopes: demo video); first live TikTok write on a paused ad group.

## Chat pinning v2 — audit fixes + Team pins panel (2026-11-29)
- **Fixed:** pin slots stuck after a chat was reassigned to another agent (it vanished from the list, still counted toward 3, and Unpin 404'd); double-click / two-tab pins could 500 or pass the cap; suspended members' pins lingered; "Pinned by team" repeated your own pins and could open deleted chats; the retired company-wide `pinned_at` could leak through `getConversation`.
- **New:** "Pinned · 2 of 3" header, optimistic pin with Undo, "Pins are full · Replace" dialog, drag to reorder pins, `P` key in a thread, phone swipe (right = read/unread, left = pin) + press-and-hold action sheet, purple "Pinned by Sara" chips, and an owner/admin **Team pins** side sheet (filter tiles Waiting > 1h / Stale 3d+ / Resolved, By agent / By chat, Open / Unpin, Clear stale, Undo).
- No migration. Tests: `npx jest -c jest.unit.config.js pin-clear` (13 pass). Preview: https://claude.ai/artifact/Ls5dTxUQZcXrKmLvykBRb5

## Inbox audit + fixes (2026-11-29)
- Full audit of the inbox (backend, frontend, bots/AI, sockets, media, templates). Preview of the result: https://claude.ai/artifact/6tFxPXkuSaWZxaU1kiz8hD
- **Shipped:** FB/IG grant off now stops DMs everywhere; faster sends (keep-alive, cache, parallel reads, early emit, own tick lane); webhook tenant check; inbox-only socket room; presence checks + two-way collision banner; fulfillment/ticket/assign role gaps; `/storage` XSS hardening; enqueue-before-200; insert-first inbound (no double unread); send idempotency; Meta error mapping with failed rows; media re-download; queue ordering + orphan handling; stuck-sending sweep; media expiry keeps shared files; templates with header media/variables/button suffix; bots/AI pause for humans; AI hands off when it can't deliver; read receipts to WhatsApp; gap-free thread refresh, own-send-only scroll, forward-only ticks, upload progress, composer guards (IME, limits, window warning, blocked), RTL text, tab-title unread + badge, single chime across tabs; one-query last messages in the list; note authors; portalled dialogs; assignment / handoff / @mention alerts; internal notes from the composer; quick-reply placeholders.
- Migrations: `20261204000000_inbox_send_idempotency`, `20261204010000_message_status_index` (auto-applied).
- Tests: `npx jest -c jest.unit.config.js meta-send-error template-components send-media pin-clear bot-engine meta-webhook.controller`.
- **NOT built (open):** signed/authenticated `/storage` URLs; snooze; bulk list actions; SLA timers + handoff SLA follow-up; per-agent unread; round-robin/online-aware assignment; scheduled send; server-side message search; Web Push; virtualized thread + composer extraction; bots/AI on Messenger/Instagram; keyset list pagination; message-content FULLTEXT search.


## Sales autopilot (2026-11-29)
- Super-admin → **Sales autopilot** (`/super-admin/sales`): finds Pakistani Shopify/Woo stores (Brave Search), checks each site (platform, product count, COD, WhatsApp, email, Instagram, couriers), scores fit 0–5, AI-drafts a first email + WhatsApp + 2 follow-ups. Owner approves first messages ("one click a day"); approved emails send within a daily cap with unsubscribe; follow-ups auto-send and stop on reply/unsubscribe. WhatsApp = click-to-send `wa.me` links only (never automated). Leads mirror into Codentra's own workspace contacts.
- Migration `20261208000000_sales_agent` (auto-applied). Tests: `npx jest -c jest.unit.config.js sales-math`.
- Needs env: `BRAVE_SEARCH_API_KEY` (search), Resend/SMTP able to send as `SALES_FROM_EMAIL` (default sadiq@codentra.pk), `PUBLIC_LEADS_COMPANY_ID` (CRM mirror). Off by default (`config.enabled=false`).
- **NOT built (open):** automatic reply detection (Gmail/IMAP) — operator marks Replied by hand; bounce handling; Instagram DM drafts.


## Profit & loss + expenses (2026-12-01)
- New **Profit & loss** (`/pnl`, grant `pnl`, owner/admin): shipped sales − returns received → product cost → ads + tax on ad spend → delivery (courier statements) → payment fees → payroll → expenses = net profit, per month, with a cash view, drill-downs, month-by-month table, "product costs to check" list and CSV. **Expenses** (`/pnl/expenses`): CodesApp-filled costs, tax-on-ad-spend % per platform, manual expenses with receipts, monthly recurring bills, categories, CSV import.
- Dashboard + Orders analytics got a **By order date · By ship / return date** switch that matches the P&L.
- **Ad spend fix:** TikTok spend was ~6% short (Sois Nov: 1,167,246 stored vs 1,246,308 in TikTok) — duplicate (ad, day) rows were dropped on write and campaign-only spend was never pulled. Fixed for every platform; TikTok now stores campaign residuals like Google.
- Migration `20261209000000_pnl_expenses` (auto-applied). Tests: `npx jest -c jest.unit.config.js pnl-math sales-by-ship insight-merge tiktok.adapter`.
- **Open:** stock purchases in the cash view (purchase orders); per-account "spend differs from the platform's total" check in Connections; tenant-set FX rate / bank charge for USD ad spend.

## Smart segments — auto customer + product segments (2026-12-04)
- Every tenant now gets **smart segments** built from its own orders: VIP, Repeat, One-time, New, At risk, Lost, Chatted never ordered, High returns, Ad leads — plus product ones (top 5 "Bought X", "Re-buyers · X", one "Bought A, not B" cross-sell, top categories). Thresholds adapt to the tenant's data; owner/admin can override, switch segments off, or copy one into their own.
- Members get a violet `seg: …` tag (read-only, refreshed every 6 h) so agents see it in chats.
- Custom segments can filter on orders, net spent, last/first order (relative days), returns, return rate, came-from-ad, products bought / never bought, categories. Same filters work on the contacts list, export, bulk actions and broadcasts.
- Contact 360 Orders tab shows what the person bought.
- Migration `20261217000000_smart_segments` (auto-applied). Tests: `npx jest -c jest.unit.config.js smart-segments contacts-360`.

## App redesign — preview + design switch (2026-12-20)
- Order page + drawer: route line and condensed title/total in the new design (data-route hooks).
- **Preview (round 2 done):** 210 screens, every page, phone first, light + dark — https://claude.ai/artifact/N6QZLACYpwBCuoRCgs2RnT (source `design/redesign-preview/`). Owner approved the look.
- **Rollout step 1 shipped:** super-admin sets **Old design / New design** per workspace (client page → App design). New = new colours and type + new frame (phone: five-slot bottom bar per person, Menu sheet, New sheet; laptop: dark rail with six places). Pages not rebuilt yet show inside the new frame. Each person can go back to the old design on their own device.
- Decisions: switch per workspace (plus the personal "back" link); legacy frozen (bug fixes only); rebuild order Today, Chats, Orders → Money, Team, Settings → Marketing, Stock, rest → delete legacy.
- Migration `20270101000000_ui_design` (auto-applied). No tenant is on the new design yet.
- **Today rebuilt for the new design** (owner/admin + agent), same data as the old dashboard. Open there: setup checklist, Customise, plan & access.
- **Whole app carried into the new look** (generated colour layer + shape rules): every page inside the new frame uses the new palette, type, cards and main button, light and dark. Orders phone cards are parcel slips with a tear-off stub. Chats keep one code path. "+ → Order" opens Create order.
- **Open:** page layouts from the preview that differ in structure (order page, customer receipt, money pages, per-role first screens); new-order start from the + sheet (today it opens the chat list).


- 2026-12-21 New design: rail groups open/close on click (Money no longer jumps to Orders), view links light the right section, /finance sits under Money, Analytics number tiles are plain paper.
- 2026-12-22 New design, area build: new views for Today per person, Chats, Orders (slips, pack, scan returns), Money, Team, Settings home, Ads, Marketing, Stock/Tickets/Contacts behind the per-workspace design switch; phone bottom-sheet dialogs; local mock photo tool saved in design/redesign-preview/tools/mock-run. Old design unchanged. Second-pass list in CLAUDE.md.
- 2026-12-23 New design, second pass: Team summary/commissions/My performance, content detail + calendar, PR lists, Growth channels/attribution/customers/forecast, Growth Lab studio + creative lab, stock count/receive/reorder/transfers, ticket page, contacts person page; paisa dropped on large money figures; "Pick all" line on phone table cards.
- 2026-12-23 Growth attribution: orders no longer credited once per confirmation message; Google and TikTok click ids recovered from the order's landing URL; own-site visits are Direct, not Referral; new "Claimed vs real" view compares each ad platform's claims with our orders.
