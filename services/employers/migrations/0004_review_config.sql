CREATE TABLE IF NOT EXISTS employers.review_rating_config (
  org_id text PRIMARY KEY,
  weights jsonb NOT NULL DEFAULT '{"workLifeBalance":1,"compensation":1,"management":1,"careerGrowth":1}'::jsonb,
  min_reviews integer NOT NULL DEFAULT 3,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
