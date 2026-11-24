-- إضافة فقط: آخر مرة صاحب الطلب غيّر فيها عدد الأكياس بإيده (فاضي = عمره ما غيّره).
-- بيمنع إن تأكيد متبرع يزوّد العدد مرة تانية لو صاحب الطلب كان حاسبه في العدد.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS count_edited_at TIMESTAMPTZ;
