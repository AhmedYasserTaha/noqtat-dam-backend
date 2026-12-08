-- إيصالات التحويل اللي المتبرعين بيرفعوها من التطبيق. الإيصال مرتبط بالحالة وبالمستخدم،
-- والداش بورد يعرض كل الإيصالات المرتبطة بحالة.
CREATE TABLE IF NOT EXISTS donation_receipts (
  id SERIAL PRIMARY KEY,
  donation_id INTEGER NOT NULL REFERENCES donation_cases(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS donation_receipts_case_idx ON donation_receipts (donation_id, id DESC);
CREATE INDEX IF NOT EXISTS donation_receipts_user_idx ON donation_receipts (user_id);
