CREATE TABLE IF NOT EXISTS app_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  android_min_version TEXT NOT NULL DEFAULT '1.0.0',
  android_latest_version TEXT NOT NULL DEFAULT '1.0.0',
  ios_min_version TEXT NOT NULL DEFAULT '1.0.0',
  ios_latest_version TEXT NOT NULL DEFAULT '1.0.0',
  force_update BOOLEAN NOT NULL DEFAULT false,
  android_url TEXT NOT NULL DEFAULT '',
  ios_url TEXT NOT NULL DEFAULT '',
  message_ar TEXT NOT NULL DEFAULT 'يتوفر تحديث جديد للتطبيق. يرجى التحديث للمتابعة.',
  message_en TEXT NOT NULL DEFAULT 'A new version of the app is available. Please update to continue.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO app_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
