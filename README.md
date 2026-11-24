# قطرة دم / نقطة دم — الباك إند

باك إند تطبيق التبرع بالدم: Node.js و Express و PostgreSQL.
متظبط على تطبيق الفلاتر `noqtat-dam-frontend` (شاشات الدخول، الرئيسية، طلب دم، طلباتي، الملف الشخصي).

## اللي الباك إند بيغطيه (من شاشات التطبيق)

| الشاشة في التطبيق | الـ API |
|---|---|
| تسجيل حساب (الاسم، رقم الموبايل، الباسورد، الفصيلة) | `POST /auth/register` |
| تسجيل دخول برقم الموبايل | `POST /auth/login` |
| نسيت كلمة السر (للتطوير فقط، شوف "اللي لسه ناقص") | `POST /auth/forgot-password` ثم `POST /auth/reset-password` |
| كمّل بياناتك / تعديل الاسم والرقم | `PATCH /me` |
| المحافظات والمراكز (نفس بيانات التطبيق) | `GET /locations/governorates` و `.../:id/districts` |
| الرئيسية: كارت الجاهزية، أقرب طلب عاجل، الطلبات، منشورات المجتمع | `GET /home` |
| فلاتر: الكل / عاجل / فصيلتي / قريب مني | `GET /requests?filter=...` |
| إنشاء طلب دم | `POST /requests` |
| "هتبرع" / "سجّلت التبرع" | `POST` و `PATCH /requests/:id/pledge` |
| طلباتي (جارية / مكتملة / ملغية) | `GET /requests/mine?tab=...` |
| سجل التبرعات، آخر تبرع، عدد التبرعات (بيسجلها المستخدم بنفسه) | `GET /me/donations` و `PATCH /me` |
| مفاتيح "متاح للتبرع" و"الإشعارات" | `PATCH /me` |
| حذف الحساب | `DELETE /me` |

التفاصيل والأمثلة في [API.md](API.md).

## التشغيل

1. `npm install`
2. `createdb noqtat_dam`
3. `psql -d noqtat_dam -f schema.sql`
4. انسخ `.env.example` لـ `.env` وعدّل `DATABASE_URL` و `JWT_SECRET`.
5. `npm start` (السيرفر على http://localhost:3000)

> **تحذير: `schema.sql` الجديد مش ترحيل.** الجداول القديمة (users بالإيميل، donation_requests، advice_posts) اتغيرت بالكامل. متشغّلهوش على قاعدة فيها بيانات حقيقية. اعمل قاعدة جديدة فاضية (`createdb noqtat_dam`). أي بيانات في قاعدة قديمة مش هتتنقل. الكود ده اتجرّب على قاعدة في الذاكرة بس، ومفيش قاعدة بيانات حقيقية اتلمست.

## الاختبارات

`npm test` بيشتغل على قاعدة PostgreSQL متوافقة في الذاكرة (pg-mem). ده مش بديل عن PostgreSQL حقيقي، جرّب `schema.sql` والتطبيق عليه أول ما تشغّله.

## قرارات في التصميم (راجعها)

التطبيق مش بيحكم على أهلية التبرع ولا توافق الفصائل طبيًا. ده قرار طبي مش قرار برمجي.

- **الدخول بالموبايل المصري** (`010/011/012/015`). بيتخزن بصيغة `01012345678`.
- **رقم التواصل في الطلب مخفي** عن الناس. بيظهر لصاحب الطلب وللمتبرع اللي ضغط "هتبرع" (زي قواعد Firestore في الفرونت). لو المتبرع لغى بيتقفل تاني.
- **"سجّلت التبرع"** إقرار من المتبرع نفسه، مش تأكيد. مبيغيّرش عدد الأكياس ولا حالة الطلب ولا بروفايله. الأكياس المجمعة (`bagsCollected`) وحالة الطلب (`fulfilled`/`cancelled`) بيحدّدهم صاحب الطلب بس (زي قواعد Firestore).
- **آخر تبرع وعدد التبرعات** بيسجلهم المستخدم بنفسه في `PATCH /me`، وبيرجعوا للتطبيق كبيانات معلوماتية (`selfReported`). مفيش حساب لموعد التبرع الجاي.
- **فلتر "فصيلتي"** = نفس فصيلتك بالظبط. مفيش منطق توافق فصائل. افتح القرار ده مع الفرونت لو عايز حاجة تانية.
- **"قريب مني"** = نفس محافظتك (من ملفك الشخصي). `&scope=district` يضيّقها للمركز.
- **المنتهي ميعاده** بيختفي من الفيد، وبيظهر في تاب "ملغية" في طلباتي.
- **الباسورد** 8 حروف على الأقل. **الأكياس** من 1 لـ 20.
- المحافظات والمراكز متخزنة بالكود (`EGxx`) وبتتراجع على نفس ملف التطبيق.

## اللي لسه ناقص

- **استرجاع كلمة السر شغال كتجربة (stub) بس**: الكود بيتولّد ويتخزن، لكن مفيش مزوّد SMS. في التطوير الكود بيتكتب في لوج السيرفر، وفي `NODE_ENV=production` الإرسال بيفشل. مفيش رسالة حقيقية بتتبعت لحد ما تختار مزوّد وتكمّل `sms.js`.
- **الإشعارات (FCM)**: الباك إند بيحفظ `fcmToken` فقط، ومش بيبعت إشعارات لسه.
- **الإعجابات والتعليقات** و**الخريطة**: التطبيق نفسه مأجّلهم.
- **استضافة**: مفيش سيرفر منشور. الفرونت حاليًا UI فقط بدون أي استدعاء بيانات (Firebase متهيّأ في `main.dart` وقواعد Firestore موجودة، لكن مفيش كود بيقرأ أو يكتب). لازم طبقة اتصال في الفلاتر (Dio/http) أو تقرر تفضل على Firebase.
- قبل النشر: HTTPS، وحد المحاولات الموجود (`rateLimit`) في الذاكرة لنسخة سيرفر واحدة.

## الملفات

- `server.js` تشغيل، `app.js` المسارات، `auth.js` الباسورد والتوكن ورقم الموبايل وحد المحاولات
- `locations.js` + `egypt-locations.json` المحافظات والمراكز
- `sms.js` إرسال الكود، `db.js` الاتصال، `schema.sql` الجداول، `app.test.js` الاختبارات


## Existing database upgrade

Run `psql -d noqtat_dam -f migrations/001_token_version.sql` before starting this version (use your actual database connection). New databases use `schema.sql`. Existing tokens are invalidated by this upgrade. Password changes and resets revoke all sessions; users must log in again. Authentication limits apply per IP and require a shared store for multiple server instances.


## Local admin dashboard

Open http://localhost:3000/admin/ and sign in with an existing authorized account. Set ADMIN_USER_IDS in .env to a comma-separated list of existing user IDs and restart the server. Keep this setting private and never accept admin privileges from registration or profile input. Access is checked on every admin API request.

This version provides statistics, searchable paginated users, blood requests and community posts, plus record details. It is read-only; moderation actions and audit history are not implemented yet. Password hashes and FCM tokens are excluded. No additional installation or build is needed.
