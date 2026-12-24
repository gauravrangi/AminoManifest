# AminoAuditor COA update

Extract this ZIP over the root of the existing AminoManifest checkout. Merge the folders and replace the included files. Keep all other repository files. The previous calculator update is included so the page generator preserves both changes. No Worker, database, credentials, analytics tags or catalog prices are included.

Run `node scripts/generate.mjs --check` from the root before publishing. If you have changed the templates or generated pages separately, merge your changes first and run `node scripts/generate.mjs` to refresh the generated pages and asset hashes.

## Where the links appear

- The COA control on each product card opens Evidence for the current size. Only links to a specific report count toward the number on the card.
- View COA opens the published document or its record in a new tab. Batch documentation shows the laboratory and date and links to other lots where available.
- A COA library is a vendor directory. It does not establish that a report exists for that particular size.
- Product and vendor pages link to the corresponding record in the catalog. Switching sizes recalculates the links.

## What the records mean

There are 79 individual report links and 13 vendor documentation directories as of December 23, 2026. The catalog has no shipping lot data. These references describe published samples. AminoAuditor has not independently confirmed the reported findings, authenticity, or the lot the buyer will receive. Compare the full product name, formulation, strength and lot ID. A record without a lot ID cannot establish a lot match.

Reports stay on the source sites. Vendor-hosted documents use the current /go route and count as outbound dossier clicks. A laboratory-hosted PDF links directly to the lab. No report is fetched by the site before a user opens it.

## Updating reports

1. Edit `scripts/coas.json`. The directories object maps the existing numeric vendor ID to the vendor's public COA index. The reports array stores one selected report per vendor, product slug and exact size. Set lot to null if a specific lot identifier is absent. The field when distinguishes reported, analyzed, released, tested and issued dates. The optional as field records a different name on a report.
2. Confirm each record against the source and use the exact size shown on the label. Keep missing or ambiguous matches out of the reports array. When you retire a listing, remove its report entry too. The generator rejects mismatched sizes, unknown vendors, duplicate records and unapproved destinations.
3. Run `node scripts/generate.mjs`, then `node scripts/generate.mjs --check`. With local Playwright and Chromium installed, run `node tests/coas.cjs` and `node tests/calculator.cjs`. The browser checks intercept network requests and do not contact partners.
4. Include both the source edits and regenerated files in your deployment. Review links periodically because suppliers can change files at the same URL.
