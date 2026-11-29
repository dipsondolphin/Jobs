ALTER TABLE config.content_posts ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved';
ALTER TABLE config.content_posts ADD COLUMN IF NOT EXISTS cover_image_url text;
