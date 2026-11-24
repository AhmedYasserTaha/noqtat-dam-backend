-- دليل المستشفيات (فاضي في الأول، بيتملى من ملف متراجع بـ npm run import:hospitals)
CREATE TABLE IF NOT EXISTS hospitals (
  id SERIAL PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_en TEXT,
  governorate_id TEXT NOT NULL,
  district_id TEXT,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  source TEXT NOT NULL,
  source_ref TEXT,
  verified_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source, source_ref)
);
CREATE INDEX IF NOT EXISTS hospitals_location_idx ON hospitals (governorate_id, district_id);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS hospital_id INTEGER REFERENCES hospitals(id);
