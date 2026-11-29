ALTER TABLE ats.assessment_attempts ADD COLUMN IF NOT EXISTS feedback text;
ALTER TABLE ats.assessment_attempts ADD COLUMN IF NOT EXISTS extra_time_minutes integer NOT NULL DEFAULT 0;
