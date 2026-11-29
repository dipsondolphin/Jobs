CREATE TABLE IF NOT EXISTS ats.application_reminders (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  candidate_id text NOT NULL,
  kind text NOT NULL DEFAULT 'follow_up',
  due_at timestamptz NOT NULL,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.message_threads (
  id text PRIMARY KEY,
  application_id text NOT NULL UNIQUE,
  organisation_id text NOT NULL,
  candidate_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ats.messages (
  id text PRIMARY KEY,
  thread_id text NOT NULL,
  sender_id text NOT NULL,
  sender_role text NOT NULL,
  body text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.assessments (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  organisation_id text NOT NULL,
  title text NOT NULL,
  instructions text,
  due_at timestamptz,
  status text NOT NULL DEFAULT 'assigned',
  submission text,
  score integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.offer_negotiations (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  candidate_id text NOT NULL,
  message text NOT NULL,
  proposed_salary integer,
  currency char(3),
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.application_notes (
  id text PRIMARY KEY,
  application_id text NOT NULL,
  candidate_id text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.external_applications (
  id text PRIMARY KEY,
  candidate_id text NOT NULL,
  company text NOT NULL,
  title text NOT NULL,
  url text,
  status text NOT NULL DEFAULT 'applied',
  applied_at date NOT NULL DEFAULT current_date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ats.application_privacy (
  candidate_id text PRIMARY KEY,
  hide_from_search boolean NOT NULL DEFAULT false,
  retain_documents boolean NOT NULL DEFAULT true,
  allow_feedback boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
