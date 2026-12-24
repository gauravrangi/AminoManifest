-- Voluntary feedback counts only. No product, basket, user, address or order fields.
CREATE TABLE IF NOT EXISTS coupon_feedback (
  day TEXT NOT NULL,
  vendor TEXT NOT NULL,
  code TEXT NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('worked','failed')),
  total INTEGER NOT NULL DEFAULT 1 CHECK(total > 0),
  PRIMARY KEY(day,vendor,code,result)
) STRICT;
