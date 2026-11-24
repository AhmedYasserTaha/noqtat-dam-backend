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
| منشور عادي: لايك / ديسلايك | `PUT /posts/:id/reaction` |
| بلاغ على طلب أو منشور | `POST /requests/:id/report` و `POST /posts/:id/report` |
| صندوق الإشعارات (جرس الرئيسية) | `GET /me/notifications` و `POST /me/notifications/read` |

التفاصيل والأمثلة في [API.md](API.md).

## التشغيل

### أ) قاعدة جديدة فاضية فقط (أول مرة)

1. `npm install`
2. `createdb noqtat_dam`
3. `psql -d noqtat_dam -f schema.sql` (بيعمل الجداول الأساسية)
4. انسخ `.env.example` لـ `.env` وعدّل `DATABASE_URL` و `JWT_SECRET`.
5. `npm start` (السيرفر على http://localhost:3000). بيشغّل ملفات `migrations/` الناقصة لوحده قبل ما يفتح.

### ب) قاعدتك الحالية اللي فيها بيانات (ترقية)

**متشغّلش `schema.sql` أبدًا على قاعدة فيها بيانات.** الخطوات:

1. خد نسخة احتياطية: `pg_dump noqtat_dam > backup.sql`
2. `git pull` ثم `npm install` ثم `npm start`

الترحيل `migrations/001_*.sql` إضافات بس (`CREATE TABLE IF NOT EXISTS` لجداول التفاعلات والبلاغات والإشعارات).
مبيمسحش ولا بيعدّل أي جدول أو صف موجود. اتجرّب على PostgreSQL حقيقي على قاعدة فيها مستخدم قديم.

**لو الترحيل فشل:** كل ملف بيتشغّل داخل transaction، فأي خطأ بيرجّع كل حاجة زي ما كانت، والسيرفر بيطبع الخطأ ويقف (مش بيفتح على قاعدة نصف مترحّلة). صلّح السبب وشغّله تاني.
تشغيل يدوي: `npm run migrate`، و`SKIP_MIGRATIONS=1` يمنعه عند التشغيل.

> **تحذير: `schema.sql` مش ترحيل.** هو للقاعدة الفاضية بس. تشغيله على قاعدة قديمة ممكن يغيّر أو يكسر جداولها. لو قاعدتك قديمة جدًا ومش متوافقة، اعمل قاعدة جديدة وانقل بياناتك بنفسك.

### البلاغات مش خدمة إشراف

زر «إبلاغ» بيخفي المحتوى **عن اللي بلّغ بس**. مفيش إخفاء تلقائي للباقي ومفيش فريق مراجعة: صاحب التطبيق بيراجع جدول `reports` يدويًا (استعلامات المراجعة تحت).

## الاختبارات

`npm test` بيشتغل على قاعدة في الذاكرة (pg-mem). والاختبارات نفسها اتشغلت كمان على PostgreSQL حقيقي
(`TEST_DATABASE_URL=postgres://... npm test` على قاعدة تجارب فاضية، لأنه بيمسح الـ schema `public`). ده كشف خطأ حقيقي في تاب "مكتملة" في `GET /requests/mine` واتصلّح.

## قرارات في التصميم (راجعها)

التطبيق مش بيحكم على أهلية التبرع ولا توافق الفصائل طبيًا. ده قرار طبي مش قرار برمجي.

- **الدخول بالموبايل المصري** (`010/011/012/015`). بيتخزن بصيغة `01012345678`.
- **رقم التواصل في الطلب مخفي** عن الناس. بيظهر لصاحب الطلب وللمتبرع اللي ضغط "هتبرع" (زي قواعد Firestore في الفرونت). لو المتبرع لغى بيتقفل تاني.
- **"سجّلت التبرع"** إقرار من المتبرع نفسه، مش تأكيد. مبيغيّرش عدد الأكياس ولا حالة الطلب ولا بروفايله. الأكياس المجمعة (`bagsCollected`) وحالة الطلب (`fulfilled`/`cancelled`) بيحدّدهم صاحب الطلب بس (زي قواعد Firestore).
- **آخر تبرع وعدد التبرعات** بيسجلهم المستخدم بنفسه في `PATCH /me`، وبيرجعوا للتطبيق كبيانات معلوماتية (`selfReported`). مفيش حساب لموعد التبرع الجاي.
- **فلتر "فصيلتي"** = نفس فصيلتك بالظبط. مفيش منطق توافق فصائل. افتح القرار ده مع الفرونت لو عايز حاجة تانية.
- **"قريب مني"** = نفس محافظتك (من ملفك الشخصي). `&scope=district` يضيّقها للمركز.
- **المنتهي ميعاده** بيختفي من الفيد، وبيظهر في تاب "ملغية" في طلباتي.
- **منشور عادي مقابل طلب دم**: الاتنين صفوف في جدول `posts` (`type`). اللايك والديسلايك على المنشورات العادية بس. المستخدم له تفاعل واحد لكل منشور، والتطبيق بيبعت `null` لما يضغط على نفس التفاعل تاني.
- **البلاغات**: أي مستخدم يبلّغ عن طلب أو منشور (سبب من: `spam` `fake` `abusive` `sensitive_info` `other`)، ومينفعش يبلّغ عن بتاعه. اللي بلّغ مبيشوفوش تاني. **مفيش إخفاء تلقائي عن الباقي**، عشان 3 حسابات مينفعش تخفي طلب دم حقيقي. المراجعة يدوية من قاعدة البيانات:
  `SELECT r.*, p.type, p.text, p.hospital_name FROM reports r JOIN posts p ON p.id = r.post_id WHERE r.status = 'open' ORDER BY r.created_at DESC;`
  وتقدر تحذف المنشور (`DELETE FROM posts WHERE id = ...`) أو تقفل البلاغ (`UPDATE reports SET status = 'reviewed' ...`). مفيش شاشة إدارة.
- **الإشعارات**: كل طلب دم جديد بيوصل (في صندوق الإشعارات، وFCM لو متفعّل) للمتاحين اللي مفعّلين الإشعارات في **نفس محافظة الطلب** (لحد 1000 مستخدم)، من غير أي حساب توافق فصائل. صاحب الطلب بيتبلّغ لما حد يضغط "هتبرع" أو يسجّل إنه تبرّع (إقرار منه)، والمتبرعين اللي في الطريق بيتبلّغوا لما الطلب يتقفل أو يتلغي. رقم التواصل مبيتبعتش في أي إشعار.
- **الباسورد** 8 حروف على الأقل. **الأكياس** من 1 لـ 20.
- المحافظات والمراكز متخزنة بالكود (`EGxx`) وبتتراجع على نفس ملف التطبيق.

## اللي لسه ناقص أو محتاج إعداد منك

- **استرجاع كلمة السر**: لسه بيطبع الكود في لوج السيرفر لحد ما تختار مزوّد SMS. `sms.js` فيه تكامل Twilio جاهز (`SMS_PROVIDER=twilio` + `TWILIO_ACCOUNT_SID` و `TWILIO_AUTH_TOKEN` و `TWILIO_FROM`)، لكن ده حساب مدفوع ومتجرّبش على Twilio حقيقي ولا على أرقام مصرية. أي مزوّد تاني: ضيف فرع في `sms.js`. في `NODE_ENV=production` من غير مزوّد الإرسال بيفشل. الباك إند بيرفض أكتر من 3 أكواد في الساعة لنفس الرقم.
- **إشعارات FCM (دفع)**: الكود جاهز في `push.js` (بيتجرّب بـ mock بس، مش على Firebase حقيقي). عشان يشتغل: حط `FIREBASE_SERVICE_ACCOUNT_JSON` (محتوى ملف الـ service account من Firebase Console > Project settings > Service accounts) أو `GOOGLE_APPLICATION_CREDENTIALS` (مسار الملف) في `.env`، وماتحطش الملف في git. من غيره الإشعارات بتتسجل في صندوق التطبيق بس. FCM نفسه مجاني على Firebase، بس لازم تفعّله وتجرّبه على جهاز حقيقي.
- **التعليقات** و**الخريطة**: لسه مش موجودين.
- **استضافة**: مفيش سيرفر منشور. قبل النشر: HTTPS، وحد المحاولات (`rateLimit`) في الذاكرة لنسخة سيرفر واحدة، ونسخ احتياطي للقاعدة.
- **مراجعة البلاغات** يدوية (فوق).

## الملفات

- `server.js` تشغيل، `app.js` المسارات، `auth.js` الباسورد والتوكن ورقم الموبايل وحد المحاولات
- `locations.js` + `egypt-locations.json` المحافظات والمراكز
- `sms.js` إرسال الكود، `push.js` إشعارات FCM، `db.js` الاتصال، `schema.sql` الجداول الأساسية، `migrations/` الإضافات، `migrate.js` تشغيل الترحيل، `app.test.js` الاختبارات
- `sms.js` إرسال الكود، `db.js` الاتصال، `schema.sql` الجداول، `app.test.js` الاختبارات


## Existing database upgrade

Run `psql -d noqtat_dam -f migrations/001_token_version.sql` before starting this version (use your actual database connection). New databases use `schema.sql`. Existing tokens are invalidated by this upgrade. Password changes and resets revoke all sessions; users must log in again. Authentication limits apply per IP and require a shared store for multiple server instances.


## Local admin dashboard

Open http://localhost:3000/admin/ and sign in with an existing authorized account. Set ADMIN_USER_IDS in .env to a comma-separated list of existing user IDs and restart the server. Keep this setting private and never accept admin privileges from registration or profile input. Access is checked on every admin API request.

This version provides statistics, searchable paginated users, blood requests and community posts, plus record details. It is read-only; moderation actions and audit history are not implemented yet. Password hashes and FCM tokens are excluded. No additional installation or build is needed.


## Source layout and adding features

Implementation lives under src/. Root app.js, auth.js, db.js, admin.js, locations.js, sms.js and push.js remain compatibility entry points for existing scripts. npm start and all HTTP paths are unchanged.

- src/app.js: creates Express and wires dependencies and route modules.
- src/server.js and src/config/env.js: startup, runtime settings validation and migrations.
- src/modules/: auth, users, requests, posts, reports, notifications, locations, home and admin. Each section owns its routes. Request and post query/response assembly lives in repository.js; notification delivery lives in notifications/service.js.
- src/modules/auth/security.js: password hashing, tokens and authentication middleware.
- src/services/: SMS and Firebase adapters.
- src/db/: PostgreSQL pool and transaction helper.
- src/shared/: response serializers, validation helpers and domain limits.
- src/middleware/: common error handling.
- tests/integration/app.test.js: the existing API regression suite, run with npm test.
- migrations/, schema.sql and admin-ui/ remain in their existing locations.

For a new feature, add its routes under src/modules/<feature>/ and wire it in src/app.js. Inject only the dependencies it uses; do not import the running server or create a second database pool. Extract complex business operations into that module's service and database operations into its repository as the feature grows. Keep request validation at the route boundary, external providers in src/services, database changes in a new migration, and preserve public JSON field names used by Flutter. Add behavior tests for new permissions and workflows. This refactor does not change the database schema or existing records.
