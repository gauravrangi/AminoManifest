# AminoAuditor • Combined release • 23 December 2026

This is a complete Worker and static site for the existing aminomanifest project. The release combines the calculator and analytics drafts with catalog and accounting fixes. It was tested locally. Deployment and production checks are still yours.

## 1. Prepare the checkout

Start from your current main branch and record its commit and Worker version for rollback. The baseline reviewed was 6efa331. If your branch has changed, review its differences before merging this release. Extract into a separate directory first. Copy the contents into the repository root, merging .gitignore and preserving production-specific bindings, routes, variables and any database_id. Keep the existing DB, ASSETS, ADMIN_TOKEN and rate limits. Only AminoAuditor-Draft-10 belongs under the static asset binding.

**Keep review/ private.** It contains the price review, optional partner terms, comparison worksheet and the 32-item runbook. Keep this ZIP, database backups, exports, local secrets and the review directory out of the Git commit. There are no new mandatory tokens.

Run the following from the project root with Node 24.

```sh
node scripts/generate.mjs --check
node scripts/build-manager.mjs --check
node scripts/audit-catalog.mjs
```

## 2. Migrate the existing D1 before any automatic deployment

Use your own signed-in terminal. Check that the database name points to the existing production database. Save a backup in a private location outside the checkout. Choose a fresh backup name if one already exists. Run each command only after the preceding command succeeds.

```sh
npx wrangler d1 export aminoauditor-affiliates --remote --output=../aa-backup-before-combined.sql
npx wrangler d1 execute aminoauditor-affiliates --remote --file=./schema.sql
npx wrangler d1 execute aminoauditor-affiliates --remote --command="SELECT name FROM sqlite_master WHERE name IN ('daily_actions','click_refs','sale_refs','click_quality','current_orders','sale_revisions','expenses','payout_matches','vendor_drafts','vendor_draft_history','vendor_terms') ORDER BY name"
```

Expect 11 entries. Stop if the schema fails or the database looks wrong. The SQL adds tables, indexes, triggers and a view. It leaves existing records in place. Historical clicks have no retroactive browser classification. New exact matches are automatic, and older receipts can be matched manually.

Optional private data import from the extracted folder, after checking the partner terms against current agreements. This seeds the original commission and payment notes without replacing owner edits. These notes never determine reported earnings.

```sh
npx wrangler d1 execute aminoauditor-affiliates --remote --file=./review/partner-terms.sql
```

## 3. Push one release

Include the entire public folder, src, schema, scripts, tests, docs and the merged configuration. Deploy through the normal GitHub integration. Using just the homepage or static folder omits the dashboard changes. If deploying manually instead of the Git integration, run `npx wrangler deploy` once. Save the deployed version and commit.

After deployment, run this read-only check from the same checkout. It fetches the public pages, sitemap and versioned code without running analytics, opening stores or signing into admin.

```sh
node scripts/check-live.mjs
```

Check [Calculator](https://aminoauditor.com/calculator/) from a phone and [Peptides](https://aminoauditor.com/peptides/#calculator). A fresh load must show both entry points. Test the reset, invalid input and the Evidence tab. Open [Admin](https://aminoauditor.com/admin) to check existing totals, one known order, CSV exports and the vendor manager. Use the review checklist to test campaign delivery with a controlled partner. For a release regression, restore the previous Worker and matching assets together. Keep the additive schema and preserve post-deployment records. Do not blindly restore an older database over newer transactions.

## 4. Optional local regression suite

These development dependencies are for tests only. The static site and Worker ship without a dependency installation. The tests create a temporary local D1 with generated test secrets.

```sh
npm install --no-save --no-package-lock wrangler@4.176.0 playwright@1.66.1
npx playwright install chromium
node --test tests/affiliate.test.mjs
node tests/catalog-browser.cjs
node tests/release-browser.cjs
```

The browser tests intercept outbound traffic. The dashboard and SQL tests use local Wrangler. Counts in tests describe this release, so update the expected totals when intentionally changing the catalog.

## 5. Measurement and publishing

The homepage retains the Google verification tag. GTM-W7R888RC is restricted to direct, clean visits to /articles/ and /methodology/ after analytics permission. The prior handoff lists GA4 G-TDQM3YWJ1J and Meta 992484673792641. Meta needs an additional opt-in. Verify the published container and event receipt separately. Catalog, calculator, article details, private routes and campaign URLs do not send Google or Meta page views. Raw redirects are first-party records. See AFFILIATES.md for reporting definitions.

The Vial Report retains the three approved entries in scripts/articles.json. Keep new articles marked with "draft": true until reviewed. Regenerate pages, RSS and sitemap with `node scripts/generate.mjs`. Descriptions and sources live in scripts/compounds.json. Rebuild the internal vendor snapshot after catalog changes with `node scripts/build-manager.mjs`. The public images are already packaged.
