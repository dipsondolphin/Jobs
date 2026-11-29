CREATE TABLE IF NOT EXISTS search.synonyms (
  id text PRIMARY KEY,
  term text NOT NULL,
  expansion text[] NOT NULL,
  locale text NOT NULL DEFAULT 'en',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (term, locale)
);

CREATE TABLE IF NOT EXISTS search.ranking_config (
  id text PRIMARY KEY,
  weights jsonb NOT NULL DEFAULT '{"title":1.0,"company":0.6,"description":0.3,"recencyBoost":0.15,"recencyDays":14}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
