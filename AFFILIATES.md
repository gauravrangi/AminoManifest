# AminoAuditor affiliate tracking

This build targets `gauravrangi/AminoManifest` at `e667a3eb7b492ce64f616c5789ae6540e8e9ded1`. The Worker remains `aminomanifest`. Keep the public directory at `AminoAuditor-Draft-10`. The Worker, database schema, tests, guide and secrets belong outside that directory.

## 1. Prepare the project

Use Bash, Git Bash or macOS Terminal with Git, Node.js 24 and npm. Choose one route.

**GitHub checkout.** Save `AminoAuditor-Worker.patch` in the current directory, then run the following commands to start from a clean checkout. This is the entire change. The smaller `app.js.diff` is only for reviewing the frontend edit.

```bash
git clone https://github.com/gauravrangi/AminoManifest.git AminoAuditor-tracking
cd AminoAuditor-tracking
git switch -c affiliate-tracking
git apply --check ../AminoAuditor-Worker.patch && git apply ../AminoAuditor-Worker.patch
```

If using an existing clean checkout, start at `git switch` with the patch in the parent directory. Stop if the check fails. If the project has moved on, reconcile the differences before proceeding.

**Standalone ZIP.** Extract `AminoAuditor-Worker.zip` and open a terminal in the directory containing `wrangler.jsonc`. The ZIP already includes the patch changes. Skip the Git commands above and use the direct deploy option in step 4.

## 2. Check locally

```bash
npm install --no-save --package-lock=false wrangler@4.176.0
node --test tests/affiliate.test.mjs
npx wrangler deploy --dry-run
```

The tests run with a temporary Worker, local D1 and a temporary secret. No partner websites are contacted. To try the UI locally, use a new local token. The following creates `.dev.vars` only if it does not already exist.

```bash
node -e 'const fs=require("node:fs"); if(!fs.existsSync(".dev.vars")) fs.writeFileSync(".dev.vars","ADMIN_TOKEN="+require("node:crypto").randomBytes(32).toString("hex")+"\n",{mode:0o600,flag:"wx"})'
npx wrangler d1 execute DB --local --file=./schema.sql
npx wrangler dev --local --ip 127.0.0.1 --port 8787
```

Open [local admin](http://127.0.0.1:8787/admin) and enter the value from the local file. Use a different token in production. Stop the local server with Ctrl+C.

## 3. Set up production from your own terminal

Check the active account before making remote changes. Select the account that already owns `aminomanifest`. If Wrangler lists multiple accounts, run `read -r -p 'Cloudflare account ID: ' CLOUDFLARE_ACCOUNT_ID` and then `export CLOUDFLARE_ACCOUNT_ID` in the same Bash session using that account's ID.

```bash
npx wrangler login
npx wrangler whoami
npx wrangler deployments list --name aminomanifest
npx wrangler d1 list
```

**New database only.** Run once. The config declares the name and binding. This command writes the real database ID into the matching DB binding using Wrangler 4.176.0.

```bash
npx wrangler d1 create aminoauditor-affiliates --binding DB --update-config
```

**If the database already exists**, skip creation. To pin its ID, run the following block in the original JSON-compatible configuration before making other config changes.

```bash
npx wrangler d1 list --json | node -e '
const fs=require("node:fs");
const file="wrangler.jsonc";
const config=JSON.parse(fs.readFileSync(file,"utf8"));
const binding=config.d1_databases.find(x=>x.binding==="DB");
const found=JSON.parse(fs.readFileSync(0,"utf8")).filter(x=>x.name===binding.database_name);
if(found.length!==1 || !found[0].uuid || (binding.database_id && binding.database_id!==found[0].uuid)) throw Error("Check the account and database ID");
binding.database_id=found[0].uuid;
fs.writeFileSync(file,JSON.stringify(config,null,2)+"\n");'
```

Check the binding and initialize the remote tables. The schema uses `IF NOT EXISTS` and never drops data. If D1 already contains tables with these names, compare their columns first. Reapplying the file does not migrate an incompatible table.

```bash
npx wrangler d1 info DB
npx wrangler d1 execute DB --remote --file=./schema.sql
npx wrangler d1 execute DB --remote --command="SELECT name FROM sqlite_master WHERE type='table' AND name IN ('clicks','conversions','payouts') ORDER BY name"
npx wrangler secret list --name aminomanifest
```

**Set the secret.** Generate a fresh random token with at least 32 random bytes, encoded as hex, in your password manager. Save it there and paste it only into Wrangler's interactive prompt. If `ADMIN_TOKEN` already exists, skip the command unless you intend to rotate it. Changing the secret deploys a new Worker version immediately and invalidates existing sessions and scripts using the old value.

```bash
npx wrangler secret put ADMIN_TOKEN --name aminomanifest
npx wrangler deploy --dry-run
```

Keep `ADMIN_TOKEN` out of Git, config files, browser code, CI logs and URLs. The Worker returns 503 on private routes if the secret is missing. Only the D1 UUID, which is a resource identifier, belongs in the committed config.

## 4. Deploy using one route

**GitHub with Cloudflare Workers Builds.** Run this in the checkout only after checking the account, schema and secret. Review the staged files. The last push targets the production branch and can trigger the live build immediately.

```bash
git add .gitignore wrangler.jsonc schema.sql src/worker.js tests/affiliate.test.mjs AFFILIATES.md AminoAuditor-Draft-10/assets/app.js
git diff --cached --check
git diff --cached --stat
git commit -m "Add private affiliate dashboard and tracked vendor redirects"
git push origin HEAD:main
```

If branch protection requires a pull request, use `git push -u origin affiliate-tracking` and merge that branch through GitHub. Keep the build root at the repository root. If the automatic build is active, wait for it to finish. Do not force-push or run a second deployment.

**Direct Worker deployment.** For a standalone build or a repository without automatic deployment, use the following command from the prepared project root.

```bash
npx wrangler deploy
```

Keep the same files in the repo for future builds so a later deployment preserves the Worker. Do not upload the changed public folder alone. The frontend needs the new `/go` route.

## 5. Verify

```bash
curl -sS -o /dev/null -w 'Home %{http_code}\n' https://aminoauditor.com/
curl -sS -o /dev/null -w 'Login %{http_code}\n' https://aminoauditor.com/admin
curl -sS -o /dev/null -w 'Private API %{http_code}\n' https://aminoauditor.com/api/admin/metrics
curl -sS -o /dev/null -w 'Invalid destination %{http_code}\n' 'https://aminoauditor.com/go?v=vng-labs&u=https%3A%2F%2Fexample.invalid'
```

Expect 200, 200, 401 and 400. Sign in at [the dashboard](https://aminoauditor.com/admin). A real outbound click should appear after refreshing. Every valid GET counts, including test requests and automated traffic. When rolling back, restore the previous Worker and public assets together. The database is independent.

## Data and API

The browser session is signed, host-only, HttpOnly, Secure and SameSite Strict. It expires after eight hours. Sign-out removes this browser's cookie. Trusted backend scripts may send `Authorization: Bearer` followed by a space and the token, over HTTPS. Never expose it to client-side scripts. Browser writes require a same-origin request. The login form limits attempts to ten per minute per client IP per Cloudflare location.

| Method and endpoint | Input and result |
| --- | --- |
| GET `/go` | Required `v` and `u`, optional `p`, `s`, `utm_source`, `utm_medium` and `utm_campaign`. Only allowlisted partner HTTPS destinations matching the vendor are valid. |
| GET `/api/admin/metrics` | `range=today`, `7d`, `30d` (default), or `all`. Returns totals, leaderboard, product breakdown and daily clicks. |
| POST `/api/admin/conversions` | JSON with `vendor`, `order_ref`, `order_total_usd`, `commission_usd` and optional `created_at`, `peptide`, `status`, `notes`. |
| POST `/api/admin/payouts` | JSON with `vendor`, `amount_usd`, `method` and optional `created_at`, `reference`, `notes`. |
| POST `/api/admin/import/preview` | CSV or JSON containing `csv`. Returns column names, detected mapping, sample and row count. No writes. |
| POST `/api/admin/import` | Send `text/csv` and optional `?vendor=` or JSON with `csv`, optional fallback `vendor` and optional `mapping` of conversion field names to zero-based column indices. Use -1 to omit a column. |
| GET `/api/admin/clicks.csv` and `/api/admin/conversions.csv` | Authenticated CSV downloads with the same range parameter. Formula-like text receives a leading apostrophe for spreadsheet safety. |

Sales status accepts `pending`, `approved` or `paid`. The source is assigned by the server. Payout methods are Zelle, Bank, Venmo, Cash App, Crypto and Store Credit. Use an opaque order or payout reference, without any customer details. Duplicate order references per vendor are skipped on import and return 409 for individual submissions. Payout retries are deduplicated only when a reference is provided. A repeat CSV does not overwrite previous amounts or statuses.

CSV imports support UTF-8 comma, semicolon or tab-separated exports, quoted values and multiline notes. Use up to 500 orders and 1 MiB per form upload. Select columns for the order reference, order total and commission. Choose the vendor column or a fallback vendor. Check preselected fields against each portal's meaning. Exclude cancelled or refunded sales and convert amounts to USD before importing. Use ISO dates or MM/DD/YYYY. Missing dates use the current UTC time. An invalid row rejects the batch.

```csv
vendor,peptide,order_ref,order_total_usd,commission_usd,status,created_at
vng-labs,ghk-cu,example-101,100.00,15.00,approved,2026-12-01
```

The period is based on UTC calendar dates. Conversion rate equals logged orders divided by clicks. EPC equals all logged commissions divided by clicks. Both are zero without clicks. A sale marked paid is a status update in the source report. Enter actual payouts once in the separate payout ledger. Vendor balance equals all recorded commission minus payouts received in the period. Pending payout sums positive balances so a credit from one vendor does not offset another. Use All time for outstanding balances.

The tracker records vendor, product, size, affiliate destination, UTC timestamp, UTM fields, country, device category and the referring origin and path when available. Links use `noreferrer`, so the referring field can be empty. No raw IP or full user agent is stored in D1. Click writes are best effort. A database failure will not block the redirect. Review the site's privacy disclosure and choose a retention period before launch. The build leaves public content and styling intact.

See [Workers static assets](https://developers.cloudflare.com/workers/static-assets/binding/), [Wrangler D1](https://developers.cloudflare.com/workers/wrangler/commands/d1/), [Worker secrets](https://developers.cloudflare.com/workers/wrangler/commands/workers/#secret-put).
