-- Run per service schema, e.g. psql "$DATABASE_URL" -v schema=ats -f scripts/db-retention.sql
-- Requires: schema variable.
DO $$
DECLARE s text := current_setting('dexxa.schema', true);
BEGIN
  IF s IS NULL OR s = '' THEN RAISE EXCEPTION 'set dexxa.schema'; END IF;
  EXECUTE format('DELETE FROM %I.audit_log WHERE created_at < now() - interval ''365 days''', s);
  EXECUTE format('DELETE FROM %I.outbox_events WHERE occurred_at < now() - interval ''30 days''', s);
  EXECUTE format('DELETE FROM %I.consumed_events WHERE consumed_at < now() - interval ''30 days''', s);
  EXECUTE format('DELETE FROM %I.idempotency_keys WHERE created_at < now() - interval ''30 days''', s);
END $$;
