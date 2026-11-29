ALTER TABLE employers.company_reviews ADD COLUMN IF NOT EXISTS interview_difficulty text;
ALTER TABLE employers.company_reviews ADD COLUMN IF NOT EXISTS interview_outcome text;
ALTER TABLE employers.company_reviews ADD COLUMN IF NOT EXISTS interview_questions text;
ALTER TABLE employers.company_reviews ADD COLUMN IF NOT EXISTS helpful_count integer NOT NULL DEFAULT 0;
ALTER TABLE employers.company_reviews ADD COLUMN IF NOT EXISTS reported_at timestamptz;
ALTER TABLE employers.company_reviews ADD COLUMN IF NOT EXISTS report_reason text;
ALTER TABLE employers.company_reviews ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE employers.company_reviews ADD COLUMN IF NOT EXISTS responded_at timestamptz;

CREATE TABLE IF NOT EXISTS employers.review_votes (
  review_id text NOT NULL,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, user_id)
);
