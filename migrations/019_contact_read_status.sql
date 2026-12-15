ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT false;
UPDATE contact_messages SET is_read = true WHERE status <> 'open';
