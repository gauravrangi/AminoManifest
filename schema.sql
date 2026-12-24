-- All timestamps are UTC with milliseconds. Dollar fields accept cents precision.
CREATE TABLE IF NOT EXISTS clicks (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  vendor TEXT NOT NULL,
  peptide TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  target_url TEXT NOT NULL,
  referrer TEXT NOT NULL DEFAULT '',
  utm_source TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  device_type TEXT NOT NULL CHECK(device_type IN ('mobile','desktop'))
) STRICT;
CREATE INDEX IF NOT EXISTS clicks_at ON clicks(created_at, vendor);
CREATE INDEX IF NOT EXISTS clicks_vendor_at ON clicks(vendor, created_at);
CREATE INDEX IF NOT EXISTS clicks_product ON clicks(peptide, size, created_at);

CREATE TABLE IF NOT EXISTS conversions (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  vendor TEXT NOT NULL,
  peptide TEXT NOT NULL DEFAULT '',
  order_ref TEXT NOT NULL CHECK(length(trim(order_ref)) > 0),
  order_total_usd REAL NOT NULL CHECK(order_total_usd >= 0 AND round(order_total_usd,2) = order_total_usd),
  commission_usd REAL NOT NULL CHECK(commission_usd >= 0 AND round(commission_usd,2) = commission_usd),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','paid')),
  source TEXT NOT NULL CHECK(source IN ('manual','csv','api')),
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE (vendor, order_ref)
) STRICT;
CREATE INDEX IF NOT EXISTS conversions_at ON conversions(created_at, vendor, status);
CREATE INDEX IF NOT EXISTS conversions_vendor_at ON conversions(vendor, created_at);

CREATE TABLE IF NOT EXISTS payouts (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  vendor TEXT NOT NULL,
  amount_usd REAL NOT NULL CHECK(amount_usd > 0 AND round(amount_usd,2) = amount_usd),
  method TEXT NOT NULL CHECK(method IN ('Zelle','Bank','Venmo','Cash App','Crypto','Store Credit')),
  reference TEXT,
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE (vendor, reference)
) STRICT;
CREATE INDEX IF NOT EXISTS payouts_at ON payouts(created_at, vendor);
CREATE INDEX IF NOT EXISTS payouts_vendor_at ON payouts(vendor, created_at);

-- Additive launch tables. Reapplying this schema preserves existing orders and click IDs.
CREATE TABLE IF NOT EXISTS click_refs (
  click_id INTEGER PRIMARY KEY REFERENCES clicks(id) ON DELETE CASCADE,
  ref TEXT NOT NULL UNIQUE
) STRICT;
CREATE TABLE IF NOT EXISTS sale_refs (
  vendor TEXT NOT NULL,
  order_ref TEXT NOT NULL,
  ref TEXT NOT NULL,
  PRIMARY KEY(vendor,order_ref),
  FOREIGN KEY(vendor,order_ref) REFERENCES conversions(vendor,order_ref) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS sale_ref_lookup ON sale_refs(ref, vendor);
CREATE TABLE IF NOT EXISTS daily_actions (
  day TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('page_view','article_read','catalog_search','dossier_open','manifest_add','code_copy')),
  total INTEGER NOT NULL DEFAULT 1 CHECK(total>0),
  PRIMARY KEY(day,action)
) STRICT;

-- One row per new redirect. No per-browser identifier or raw user agent.
CREATE TABLE IF NOT EXISTS click_quality (
  click_id INTEGER PRIMARY KEY REFERENCES clicks(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('first_today','repeat_today','unmeasured','automated')),
  placement TEXT NOT NULL DEFAULT '' CHECK(placement IN ('','cards','compare','dossier','manifest','partner'))
) STRICT;

-- Keep corrections and refunds separate from the original imported report.
CREATE TABLE IF NOT EXISTS sale_revisions (
  id INTEGER PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES conversions(id),
  prior_id INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  status TEXT NOT NULL CHECK(status IN ('pending','approved','paid','refunded')),
  gross_cents INTEGER NOT NULL CHECK(gross_cents>=0),
  commission_cents INTEGER NOT NULL CHECK(commission_cents>=0),
  reason TEXT NOT NULL,
  UNIQUE(sale_id,prior_id)
) STRICT;
CREATE INDEX IF NOT EXISTS revisions_sale ON sale_revisions(sale_id,id DESC);
CREATE VIEW IF NOT EXISTS current_orders AS
 SELECT c.id,c.created_at,c.vendor,c.peptide,c.order_ref,c.source,c.notes,
 COALESCE(r.status,c.status) AS status,COALESCE(r.id,0) AS revision,
 COALESCE(r.gross_cents/100.0,c.order_total_usd) AS order_total_usd,
 COALESCE(r.commission_cents/100.0,c.commission_usd) AS commission_usd
 FROM conversions c LEFT JOIN sale_revisions r ON r.id=(
   SELECT id FROM sale_revisions WHERE sale_id=c.id ORDER BY id DESC LIMIT 1
 );

CREATE TABLE IF NOT EXISTS expenses (
 id INTEGER PRIMARY KEY, vendor TEXT NOT NULL DEFAULT '', category TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '', amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 expense_date TEXT NOT NULL, monthly INTEGER NOT NULL CHECK(monthly IN (0,1)),
 end_date TEXT, reference TEXT NOT NULL UNIQUE
) STRICT;
CREATE INDEX IF NOT EXISTS expenses_date ON expenses(expense_date,vendor);
CREATE TABLE IF NOT EXISTS payout_matches (
 sale_id INTEGER PRIMARY KEY REFERENCES conversions(id),
 payout_id INTEGER NOT NULL REFERENCES payouts(id),
 matched_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS matches_payout ON payout_matches(payout_id);

-- Only automatically match exact, unambiguous references and amounts.
CREATE TRIGGER IF NOT EXISTS match_on_receipt AFTER INSERT ON payouts WHEN NEW.reference IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO payout_matches(sale_id,payout_id)
 SELECT id,NEW.id FROM current_orders WHERE vendor=NEW.vendor AND order_ref=NEW.reference
 AND status IN ('approved','paid') AND commission_usd=NEW.amount_usd;
END;
CREATE TRIGGER IF NOT EXISTS match_on_order AFTER INSERT ON conversions WHEN NEW.status IN ('approved','paid')
BEGIN
 INSERT OR IGNORE INTO payout_matches(sale_id,payout_id)
 SELECT NEW.id,id FROM payouts WHERE vendor=NEW.vendor AND reference=NEW.order_ref AND amount_usd=NEW.commission_usd;
END;
CREATE TRIGGER IF NOT EXISTS refresh_match AFTER INSERT ON sale_revisions
BEGIN
 DELETE FROM payout_matches WHERE payout_id IN (SELECT payout_id FROM payout_matches WHERE sale_id=NEW.sale_id);
 INSERT OR IGNORE INTO payout_matches(sale_id,payout_id)
 SELECT c.id,p.id FROM conversions c JOIN payouts p ON p.vendor=c.vendor AND p.reference=c.order_ref
 WHERE c.id=NEW.sale_id AND NEW.status IN ('approved','paid') AND round(p.amount_usd*100)=NEW.commission_cents;
END;

CREATE TABLE IF NOT EXISTS vendor_drafts (
 slug TEXT PRIMARY KEY, version INTEGER NOT NULL, payload TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- Optional owner-only commercial terms are imported outside version control.
CREATE TABLE IF NOT EXISTS vendor_terms (
 slug TEXT PRIMARY KEY, commission TEXT NOT NULL DEFAULT '', payout TEXT NOT NULL DEFAULT ''
) STRICT;
CREATE TABLE IF NOT EXISTS vendor_draft_history (
 slug TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY(slug,version)
) STRICT;
CREATE TRIGGER IF NOT EXISTS keep_partner_edit AFTER UPDATE ON vendor_drafts
BEGIN
 INSERT INTO vendor_draft_history(slug,version,payload,updated_at)
 VALUES(OLD.slug,OLD.version,OLD.payload,OLD.updated_at);
END;

-- Voluntary feedback counts only. No product, basket, user, address or order fields.
CREATE TABLE IF NOT EXISTS coupon_feedback (
  day TEXT NOT NULL,
  vendor TEXT NOT NULL,
  code TEXT NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('worked','failed')),
  total INTEGER NOT NULL DEFAULT 1 CHECK(total > 0),
  PRIMARY KEY(day,vendor,code,result)
) STRICT;
