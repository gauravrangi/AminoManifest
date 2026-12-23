# Affiliate dashboard and reporting

## What counts

- Raw clicks include all accepted redirects, even automated previews. First and repeat counts use a date-only browser cookie that expires at midnight UTC after opt-in. Declined, unclassified and automated activity stay separate. The estimate cannot identify unique people across devices or dates.
- Redirects validate the vendor and exact destination hostname. With analytics off, logs keep store, time, origin, broad device type and classification. Opt-in permits product, package, placement, URL path, referring origin, country, campaign labels and optional partner click references. The first-party action counter stores daily totals without search text.
- Logged sales and gross exclude refunded orders. Confirmed earnings use approved and paid commissions. Net profit subtracts recorded expenses from those earnings. Account-wide costs affect the overall total. Vendor profit includes only costs assigned to that vendor. The date basis is the original order date in UTC. A correction can therefore change a previous period.
- EPC = confirmed earnings divided by raw redirects. Conversion percentage uses logged sales divided by raw redirects. These figures are only as complete as the sales reports.
- Payouts are actual receipts. A paid status on an order is a partner report and does not create a receipt. Owed uses all confirmed commission less all receipts per vendor across dates. Outstanding sums positive balances. For API compatibility, commission also includes pending entries and balance is the period difference including pending. Use confirmed, owed, outstanding and net_profit for reconciled reporting.
- A receipt with the same vendor, reference and amount as a confirmed order matches automatically on entry. For a combined payment, enter its reference and every order reference on separate lines. The full sum must match. Corrections release affected matches for review. A refund zeroes the commission and preserves the earlier amounts in the history.
- Recurring expenses accrue on the original day each month, clamped to the last day of shorter months. Stop dates are inclusive. Use an external expense reference to prevent duplicates. These are internal estimates, not a tax filing.

## Vendor manager

Open /admin and expand Vendor manager. The 15 partners have editable standard rates, codes, tracked links, package prices, stock and private commercial terms. Conditional discounts remain fixed for Bench Grade and Peeps & Peps until their rules change in code. Save a draft, then download Export public edits. The exported JSON omits payout and commission terms. Admin saves alone never change the public pages.

In a clean release checkout, apply the downloaded file. Keep the input outside the public asset folder. Inspect the diff before deploying, especially any changes to prices since the draft was saved. Commit the updated scripts/paused-partners.json if generated. It keeps the package records needed to reactivate paused vendors and belongs outside the public directory.

```sh
node scripts/apply-drafts.mjs ../catalog-changes.json
node scripts/audit-catalog.mjs
node scripts/generate.mjs --check
node scripts/build-manager.mjs --check
git diff --stat
```

Pending and awaiting-signature partners are excluded at build time. On reapproval, export the live draft again. Only the original partner set is supported. Onboard a new partner with an explicit host, product data and referral review. The click allowlist also retains legacy domains for compatibility. Save a changed price only after checking it, since the build records the application date. Draft history is available through the authenticated API.

## Routes

Use the secure browser session or an owner Bearer token for /api/admin. Never give that token to a partner. Requests that change data use POST with JSON. CSV import also accepts text/csv. Use UTC for period matching.

| Path under /api/admin | Use |
|---|---|
| GET /metrics?range=30d | today, 7d, 30d, mtd or all |
| GET /clicks.csv, /conversions.csv, /payouts.csv | Period exports with the same range filter |
| POST /conversions | vendor, order_ref, order_total_usd, commission_usd, optional status, created_at, peptide, notes and click_ref |
| POST /payouts | vendor, amount_usd, method, reference, optional created_at and notes. Supply a stable reference for deduplication |
| POST /import/preview and /import | CSV or JSON with csv, optional vendor and mapping. Preview first. Maximum 500 rows and 2 MiB per request |
| GET /order?vendor=…&order_ref=… | Current order, revision number and corrections |
| POST /corrections | vendor, order_ref, current revision, status, reason and optional revised dollar values |
| POST /match | vendor, reference and orders as newline-separated order IDs |
| POST /expenses | category, amount_usd, expense_date, optional vendor, description, monthly boolean and reference |
| POST /expenses/stop | id and end_date |
| GET /vendors and POST /vendors | Read or stage a complete partner record with its version |
| GET /vendors/history?vendor=… | Last 50 versions, including private notes |
| GET /vendors/export | Staged public fields only |

Use a unique vendor and order reference pair. Import skips duplicates, including a repeated order with an updated status. Use a correction to change that order. Payout methods are Zelle, Bank, Venmo, Cash App, Crypto and Store Credit. Keep medical, payment and customer details out of all free text.

## Optional partner connections

No partner is enabled by default. First confirm the partner can return a supported click parameter in its reporting. Configure PARTNER_SUBIDS as a JSON mapping from the canonical vendor slug to the agreed parameter name. Only consenting traffic can receive a reference. Existing parameters are preserved. Map the returned UUID to click_ref at import. Match the vendor, order and click before crediting a campaign. A store redirect alone is insufficient evidence of a sale.

POST /api/admin/webhooks/{vendorSlug} accepts normalized JSON from a trusted adapter. The optional PARTNER_WEBHOOK_KEYS Worker secret is a JSON object keyed by approved slug, with an independent high-entropy bearer secret of at least 32 characters for each enabled vendor. Send the corresponding secret in the Authorization Bearer header. Other vendors stay disabled. A partner portal with a different signing or payload format needs a separate adapter.

- event sale uses conversion fields. event payout requires a reference. The URL supplies the vendor.
- event correction or refund uses order_ref, revision and reason. Supply status for corrections. Revision starts at 0 and subsequent values come from the API. A stale change returns 409.
- Replayed sales and referenced payouts return inserted=false. Identical corrections return unchanged=true. Use only a controlled sandbox until the full flow is matched to a partner report.

## Access and retention

Keep the owner token in the Worker secret store. Limit database and backup access to approved operators. Record a retention decision for raw redirects, sale references and accounting records separately. No destructive cleanup job is enabled. For an access or deletion request, verify the request privately, identify relevant records with the minimum information needed and document the outcome, including affected exports and partner systems. Align the published policy with the owner's final retention decision.
