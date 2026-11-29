ALTER TABLE billing.invoices ADD COLUMN IF NOT EXISTS tax_amount integer NOT NULL DEFAULT 0;
ALTER TABLE billing.payouts ADD COLUMN IF NOT EXISTS organisation_id text;
CREATE INDEX IF NOT EXISTS payouts_org_idx ON billing.payouts (organisation_id, created_at DESC);
