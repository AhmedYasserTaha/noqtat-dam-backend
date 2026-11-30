-- حالات التبرع بالمال. الأدمن بس بيعملها من الداشبورد. التطبيق بيعرضها وبيعرض بيانات التحويل، ومفيش دفع بيعدّي على السيرفر.
CREATE TABLE IF NOT EXISTS donation_cases (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  hospital_name TEXT NOT NULL,
  governorate_id TEXT,
  image_url TEXT,
  report_image_url TEXT,
  goal_amount INTEGER NOT NULL CHECK (goal_amount > 0),
  collected_amount INTEGER NOT NULL DEFAULT 0 CHECK (collected_amount >= 0),
  donors_count INTEGER NOT NULL DEFAULT 0 CHECK (donors_count >= 0),
  transfer_label TEXT,
  transfer_number TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS donation_cases_list_idx ON donation_cases (status, id DESC);
CREATE TABLE IF NOT EXISTS donation_updates (
  id SERIAL PRIMARY KEY,
  case_id INTEGER NOT NULL REFERENCES donation_cases(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS donation_updates_case_idx ON donation_updates (case_id, id DESC);
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_constraint_1;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN ('new_request','pledge','pledge_update','request_status','new_donation'));
