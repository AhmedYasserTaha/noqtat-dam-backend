# نقطة دم — الباك إند

باك إند تطبيق التبرع بالدم: Node.js و Express و PostgreSQL.

## المتطلبات

- Node.js نسخة LTS من https://nodejs.org
- PostgreSQL من https://www.postgresql.org/download/

## التشغيل

1. نزّل المكتبات:

   ```
   npm install
   ```

2. اعمل قاعدة البيانات (من pgAdmin أو بالأمر):

   ```
   createdb noqtat_dam
   ```

3. اعمل الجداول:

   ```
   psql -d noqtat_dam -f schema.sql
   ```

4. انسخ `.env.example` لملف `.env` وعدّل القيم:

   - `DATABASE_URL`: حط باسورد PostgreSQL بتاعك.
   - `JWT_SECRET`: نص عشوائي طويل، مش كلمة معروفة.

5. شغّل السيرفر:

   ```
   npm start
   ```

   السيرفر هيشتغل على http://localhost:3000

## الاختبارات

```
npm test
```

الاختبارات بتشتغل على قاعدة بيانات متوافقة مع PostgreSQL في الذاكرة (pg-mem)، فمش محتاجة PostgreSQL شغال.

## الملفات

- `server.js`: تشغيل السيرفر.
- `app.js`: تعريف الـ API (المسارات).
- `auth.js`: تشفير الباسورد (scrypt) وتوكن JWT والتحقق منه.
- `db.js`: الاتصال بقاعدة البيانات.
- `schema.sql`: تعريف الجداول والقيود.
- `app.test.js`: اختبارات المسارات.
- `API.md`: توثيق كل الـ endpoints بأمثلة الطلبات والردود.

## الأمان

- الباسورد بيتخزّن هاش بـ scrypt، مش نص صريح.
- كل الاستعلامات parameterized، فمفيش لزق نصوص في SQL.
- الصلاحية بتتاخد من التوكن، مش من جسم الطلب، فمحدش يقدر ينشر باسم غيره.
- كل مسارات البيانات محتاجة تسجيل دخول (Authorization: Bearer ...).
- ملف `.env` متضاف في `.gitignore`؛ مترفعهوش على GitHub أبد.

## قبل النشر أونلاين

- فعّل HTTPS.
- ضيف Rate limiting على `/auth/register` و `/auth/login`.
- راعِ خصوصية فصيلة الدم وبيانات التواصل في ما يتعرض.
