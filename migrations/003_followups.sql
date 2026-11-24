-- إضافات فقط: مفيش حذف ولا تعديل لبيانات موجودة.

-- تأكيد صاحب الطلب إن المتبرع تبرّع فعلًا (فاضي = لسه إقرار من المتبرع بس)
ALTER TABLE pledges ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;

-- آخر مرة صاحب الطلب عدّل فيها الطلب (فاضي = لسه متعدّلش)
ALTER TABLE posts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

-- تذكيرات المتابعة لصاحب الطلب: عدّاد وآخر وقت، عشان متتبعتش مرتين ولا تزيد عن حد
CREATE TABLE IF NOT EXISTS request_followups (
  post_id INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  reminder_count INTEGER NOT NULL DEFAULT 0,
  last_reminded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
