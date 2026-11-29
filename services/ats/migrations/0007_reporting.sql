CREATE MATERIALIZED VIEW IF NOT EXISTS ats.application_funnel_mv AS
  SELECT organisation_id, stage, count(*)::int AS count
  FROM ats.applications GROUP BY organisation_id, stage;
CREATE UNIQUE INDEX IF NOT EXISTS application_funnel_mv_idx ON ats.application_funnel_mv (organisation_id, stage);
