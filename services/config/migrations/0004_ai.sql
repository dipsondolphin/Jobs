CREATE TABLE IF NOT EXISTS config.ai_prompts (
  id text PRIMARY KEY,
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  system text NOT NULL,
  model text NOT NULL DEFAULT 'gpt-4o-mini',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS config.ai_requests (
  id text PRIMARY KEY,
  user_id text,
  prompt_key text NOT NULL,
  input text NOT NULL,
  output text NOT NULL,
  provider text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO config.ai_prompts (id, key, name, system)
VALUES ('aip_cover', 'cover_letter', 'Cover letter assistant', 'You are a concise career assistant. Write a short, tailored cover letter.')
ON CONFLICT (key) DO NOTHING;
