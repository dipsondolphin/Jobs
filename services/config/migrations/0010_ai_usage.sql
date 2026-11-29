ALTER TABLE config.ai_requests ADD COLUMN IF NOT EXISTS tokens integer NOT NULL DEFAULT 0;
ALTER TABLE config.ai_requests ADD COLUMN IF NOT EXISTS cost_usd numeric(12,6) NOT NULL DEFAULT 0;
ALTER TABLE config.ai_requests ADD COLUMN IF NOT EXISTS moderated boolean NOT NULL DEFAULT false;
