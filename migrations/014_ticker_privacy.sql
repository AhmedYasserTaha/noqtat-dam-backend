-- إعداد المتبرع/الحالة يظهر في شريط آخر المتبرعين. القيمة الافتراضية true عشان البيانات القديمة تظهر زي ما كانت.
ALTER TABLE pledges ADD COLUMN IF NOT EXISTS show_in_ticker BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE donation_cases ADD COLUMN IF NOT EXISTS show_in_ticker BOOLEAN NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS pledges_ticker_idx ON pledges (status, show_in_ticker, updated_at);
