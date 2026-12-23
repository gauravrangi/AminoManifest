# AminoAuditor · December 22 site with December 23 consent update

This release contains all 42 generated public pages, including the three articles from the reviewed draft. It keeps the December 20, 2026 price snapshot. The Peptides directory uses 19 new SVG diagrams. Catalog cards and comparison pages retain their full-size vial art. The ZIP includes the complete Worker and static files. No build step is needed.

**Before pushing to a branch connected to Cloudflare, apply the additive schema in step 4.** A push can start deployment immediately. Keep the existing database, its production ID and the current admin secret. The HTML preview is for offline review only and stays outside the repository.

## Update the existing site

1. Extract the ZIP into your existing `gauravrangi/AminoManifest` checkout so `wrangler.jsonc` stays at the root. Merge any local production overrides. The site entry point is `AminoAuditor-Draft-10/index.html`. The ZIP omits the unused legacy HTML file at the repository root.

2. Keep any production-specific binding IDs, routes and variables that differ from the checked-in `wrangler.jsonc`. The public assets directory is still `AminoAuditor-Draft-10`. The repository root's historical index is outside that directory. Use the existing `aminomanifest` Worker and `aminoauditor-affiliates` D1 database. Do not create a second database or replace `ADMIN_TOKEN`. The new rate-limit namespace 735902 is for activity events.

3. Use Node 24. Check the project locally. The tests create temporary local databases and fake partner references. They do not visit partner stores.

```bash
npm install --no-save --package-lock=false wrangler@4.176.0 playwright
node scripts/generate.mjs --check
node --test tests/affiliate.test.mjs
npx playwright install chromium
node tests/catalog-browser.cjs
```

4. **Apply the additive schema before deploying the Worker**, including when a push to the production branch triggers deployment. In your own signed-in terminal, verify that Wrangler targets the existing account and DB. Keep any export outside Git. The schema adds `daily_actions`, `click_refs` and `sale_refs`. It does not rewrite the three existing tables.

```bash
npx wrangler whoami
npx wrangler d1 list
npx wrangler d1 execute DB --remote --file=./schema.sql
npx wrangler d1 execute DB --remote --command="SELECT name FROM sqlite_master WHERE type='table' AND name IN ('daily_actions','click_refs','sale_refs')"
```

5. After all three names appear, review and use the existing GitHub deployment pipeline. From the repository root on the connected production branch, run the following commands.

```bash
git add .gitignore wrangler.jsonc schema.sql src tests AFFILIATES.md LAUNCH.md scripts AminoAuditor-Draft-10
git diff --cached --stat
git diff --cached --check
git commit -m "Release peptide diagrams, search pages, sharing and affiliate updates"
git push
```

For a manual deployment instead, use `npx wrangler deploy` once. Keep `/activity` and the existing private and redirect paths in `run_worker_first`. For rollback, restore the previous Worker and static assets together. The new tables can remain. Do not drop the existing database.

6. Check [home](https://aminoauditor.com/), [articles](https://aminoauditor.com/articles/), [one dossier](https://aminoauditor.com/peptides/ghk-cu/), [the sitemap](https://aminoauditor.com/sitemap.xml) and [the private dashboard](https://aminoauditor.com/admin). Confirm an unauthenticated metrics request returns 401, a malformed `/go` returns 400 and Analytics settings can be changed. Check mobile and desktop with browser extensions off.

## Search and analytics accounts

The [Search Console](https://search.google.com/search-console/) URL-prefix tag for https://aminoauditor.com/ is embedded in the public homepage. After deployment open the exact URL-prefix property, expand **HTML tag**, and choose **Verify**. Leave the tag in place. This method does not require DNS changes.

The setup uses these public IDs. No private credentials are included.

| Service | Configuration |
|---|---|
| [Google Tag Manager](https://tagmanager.google.com/#/versions/accounts/6439745867/containers/328984001/versions/3) | AminoAuditor web container `GTM-W7R888RC`, version 3 published December 23 |
| [Google Analytics](https://analytics.google.com/) | AminoAuditor Web, stream `16601258337`, measurement ID `G-TDQM3YWJ1J`. Enhanced measurement and optional account sharing off. USD and New York reporting time. D1 reports UTC, so align boundaries before comparing days. |
| Sitemaps | Submit `https://aminoauditor.com/sitemap.xml` to Google Search Console after deployment. Inspect the homepage, an article and a dossier. Check discovered and indexed counts separately. |

GA4 was published in version 2 and remains enabled in version 3. Production Realtime recorded a test browser with one page view each on the Articles index and Methodology. It fires once per page when `aa_public_view` arrives, `analytics_storage` is granted and the page matches the exact approved URLs. Keep automatic event detection and user-provided data disabled. Google signals and ad personalization are set to false. Do not add a second direct GA4 snippet or a separate page-view event.

Only clean production visits to `/articles/` and `/methodology/` without an incoming referrer, query or fragment may load the container after opt-in. Other pages use only first-party features. Any future tag changes require a new data review. The catalog, affiliate actions, product dossiers and article detail pages remain outside Google. The site loads no Google script until consent. Optional first-party events are still available on other pages after consent.

After any config or article edit, run `node scripts/generate.mjs` and `node scripts/generate.mjs --check`. Include generated pages and assets in the deployment. Set `googleTag` to an empty string and regenerate to remove the Google loader. Never place private tokens in this repository.

In a fresh browser, verify no Google request on decline, before consent, with Global Privacy Control or on any catalog or individual article URL. After opting in, navigate directly to a clean eligible page and inspect the Network panel and GA4 Realtime. Expect one page view if enabled. Withdraw in the footer and reload. The Google loader must stay off. Preview query parameters are intentionally excluded, so test the clean production URL as well.

## Meta Pixel

Version 3 of Tag Manager includes a Custom Image tag for PageView only, using pixel `992484673792641`. The production website needs the new consent UI in this package before it can trigger. It uses the [image pixel](https://developers.facebook.com/documentation/meta-pixel/advanced) from the supplied snippet, without an unconditional fallback, Meta JavaScript SDK, advanced matching, product information or order values. There is no Meta Conversions API or purchase tracking. The only new data-layer event is `aa_meta_page_view`.

The Meta checkbox starts unchecked. Existing analytics permission never implies Meta permission. The site requires a direct visit to an approved URL, analytics consent, separate advertising consent and no Global Privacy Control signal. GTM independently requires `analytics_storage`, the exact event, an approved page URL and a Secure host-only `__Host-aa_meta_ads` cookie equal to `on`. Unchecking Meta and saving Analytics settings removes this cookie. Decline all clears it too. The ad-related Google consent categories stay denied.

After the website push, check [Events Manager](https://business.facebook.com/events_manager2/) for the pixel. In a fresh browser, try the following.

1. Directly open https://aminoauditor.com/articles/ and choose Allow analytics with the Meta box clear. Expect one GA4 page view and no Meta request.
2. Open Analytics settings, select Meta and choose Allow both. Expect a single PageView image request to www.facebook.com/tr for the correct pixel, with no extra GA4 page view on this existing page. Check Meta's own event receipt separately.
3. Directly open https://aminoauditor.com/methodology/ from the address bar without query, fragment or referring link. Expect one view per service. Catalog, individual articles, peptide and vendor pages must have neither.
4. Uncheck Meta in Analytics settings and select Allow analytics. Visit a clean approved URL and verify that Meta stays off. Repeat with Decline all and verify that both stay off. For immediate Meta rollback, restore GTM version 2. That retains GA4.

Google Ads, UET, TikTok, Reddit and session recording are off. Review [Meta's business data rules](https://www.facebook.com/business/data-privacy/compliance) and any account-specific restrictions before expanding the tag beyond these pages.

## First-party measurement

| Signal | Definition |
|---|---|
| Redirect | Every valid GET to `/go` counts a redirect by store, time, target origin and broad device class. This includes possible automated traffic. |
| Opted-in redirect | Adds product, size, destination path, country, origin-only referrer if available, campaign tags and an optional partner reference. |
| Site activity | The `/activity` endpoint accepts six fixed action names from consenting same-origin browsers. Only daily totals are stored. No search terms or item names enter this table. |
| Article read | At least 30 visible seconds and 75% page depth, once per page load. |
| Other events | Page load, submitted catalog search, dossier opening, successful code copy and a new Manifest addition. A vendor redirect is never counted as a sale. |

Review the privacy notice, retention period, access and deletion process before publication. The browser preference expires in 180 days. Accepted campaign labels stay in session storage for up to 30 minutes. The database does not auto-delete historical records. Limit access and choose an appropriate retention policy for the business. GPC blocks optional measurement. No vendor or order identity goes into a campaign name.

Use lowercase, generic UTMs for external campaigns. Example for a newsletter link:

```text
https://aminoauditor.com/?utm_source=journal&utm_medium=email&utm_campaign=launch_01
```

## Match a reported order to a campaign

1. Get one partner to confirm which sub-ID query key works on the exact destination and which field comes back in the conversion report. Confirm a random UUID is supported. The code has no assumed live partners for this feature.
2. Set the Worker variable `PARTNER_SUBIDS` to a JSON object keyed by that partner's actual catalog slug with the confirmed parameter as its value. Supported names include `subid`, `sub_id`, `click_id`, `aff_sub` and `sid`. Existing parameters are never overwritten. Without a confirmed mapping all original links are preserved.
3. With permission and a partner sandbox, open a campaign link, accept analytics and follow a vendor link. Compare the UUID in the destination and private clicks CSV. Confirm the original referral code remains. No real order is required for local testing.
4. Return it as `click_ref` in a sale API call or select the matching CSV column. Manual entry accepts the same field. Omit the reference when unavailable. Check the preview before import. Existing vendor/order references are skipped, including later status changes. Do not re-enter the same order under another reference.
5. The private Campaigns table groups the top 100 combinations by click date. Only matching vendor and click IDs with orders on or after the UTC click day qualify. The approved and paid commission column excludes pending amounts. The original KPI strip uses order dates and all logged statuses. Do not attribute unmatched commissions to a channel. Removing the mapping stops new partner references.

## Publishing and weekly work

Edit `scripts/articles.json`, copy an entry with a new lowercase slug, replace the author, title, summary, date and sections, then choose related catalog keys. Optional `updated` records a revision. `snapshot` records the underlying price snapshot. Publish only verified claims. Regenerate to update the hub, linked dossiers, XML and RSS. When prices change, update the underlying catalog and review the original homepage snapshot labels as well as `catalogDate`. Keep dated article examples accurate to their source.

The RSS feed works without an email platform. For opt-in email, set `newsletterUrl` to the confirmed HTTPS signup page after verifying domain authentication, consent, unsubscribe behavior and suppression. No addresses are collected by this build. Use the email provider for confirmed subscriber totals.

Each week export the same two complete seven-day windows from Search Console in English. Compare the Queries files with each other, then the Pages files. Run locally with Python 3 and keep reports private.

```bash
python3 scripts/search-report.py previous/Queries.csv current/Queries.csv > ../weekly-queries.md
python3 scripts/search-report.py previous/Pages.csv current/Pages.csv > ../weekly-pages.md
```

Review declining search clicks, high impressions with weak CTR, indexing failures and commission discrepancies. Check whether article traffic leads to vendor handoffs. Share the public methodology and dated price analysis with relevant editors for factual review. Do not purchase ranking links. No outreach has been sent.

## Shared links and navigation

The catalog, peptide directory and vendor directory are in the header. More opens The Vial Report, pricing methodology and site information. Article bodies live in `scripts/articles.json`. Regenerating the site keeps the existing article URLs.

The dossier's Copy link button copies the public comparison page. It omits tracking parameters, selections and private data. The server returns the title, summary, Open Graph fields and X card in HTML. Each compound has its own vial graphic and each vendor has a branded cover. Articles share The Vial Report cover and use their own titles and summaries. Keep these image files public when deploying.

The included JPEGs and 180-pixel icon are ready to deploy. Only rebuild the artwork after changing the catalog lineup, names or graphics. Use Node 24 from the repository root.

```bash
npm install --no-save --package-lock=false sharp@0.35 fontkit@2 wawoff2@2
node scripts/share-cards.cjs
node scripts/generate.mjs
node scripts/generate.mjs --check
```

For a changed cover, update the filename version in both scripts so the image has a fresh URL. Confirm the public HTML and image return HTTP 200 without a login or challenge after deployment. Check the homepage and a comparison in the message composer on a phone. A previously shared URL may still display a cached preview. App settings and cropping vary. The offline review file cannot test external preview fetches.

## Peptide descriptions and artwork

Edit the short descriptions, longer explanations and source links in `scripts/compounds.json`. Use each product’s catalog key. The generator uses the same short description in the Peptides directory, the comparison page and the catalog dossier. For blends, identify which ingredients the sources studied. Run `node scripts/generate.mjs` and then `node scripts/generate.mjs --check` from the repository root.

Directory illustrations live in `AminoAuditor-Draft-10/assets/schematics/`. Each SVG filename uses the catalog key. Diagram numbers match the catalog numbers. The generator checks for missing or mismatched files. Each diagram renders at 80 px on desktop and 72 px on small screens. Vial photos and social previews are separate assets.
