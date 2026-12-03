-- وسيلة تحويل التبرع: حساب بنكي / فودافون كاش / إنستا باي.
-- الحالات القديمة كانت حسابات بنكية، فبياخدوا القيمة الافتراضية من غير مسح بيانات.
ALTER TABLE donation_cases ADD COLUMN IF NOT EXISTS transfer_type TEXT NOT NULL DEFAULT 'bank';
