CREATE TABLE IF NOT EXISTS ats.offer_templates (
  id text PRIMARY KEY,
  organisation_id text NOT NULL,
  name text NOT NULL,
  salary integer,
  currency char(3),
  period text DEFAULT 'year',
  terms text,
  version integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.application_eeo (
  application_id text PRIMARY KEY,
  gender text,
  disability text,
  veteran text,
  ethnicity text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.stage_sla (
  organisation_id text NOT NULL,
  stage text NOT NULL,
  hours integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organisation_id, stage)
);

CREATE TABLE IF NOT EXISTS ats.erasure_requests (
  id text PRIMARY KEY,
  application_id text,
  candidate_id text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
