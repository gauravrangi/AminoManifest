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
