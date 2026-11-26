ALTER TABLE posts ADD COLUMN IF NOT EXISTS district_ids TEXT[];
UPDATE posts SET district_ids = ARRAY[district_id] WHERE type = 'blood_request' AND district_id IS NOT NULL AND district_ids IS NULL;
