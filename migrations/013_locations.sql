CREATE TABLE IF NOT EXISTS governorates (
  id TEXT PRIMARY KEY,
  ar TEXT NOT NULL,
  en TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS districts (
  id TEXT PRIMARY KEY,
  governorate_id TEXT NOT NULL REFERENCES governorates(id) ON DELETE CASCADE,
  ar TEXT NOT NULL,
  en TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS districts_gov_idx ON districts (governorate_id, id);
