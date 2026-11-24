# قطرة دم / نقطة دم — الباك إند

باك إند تطبيق التبرع بالدم: Node.js و Express و PostgreSQL.
متظبط على تطبيق الفلاتر `noqtat-dam-frontend` (شاشات الدخول، الرئيسية، طلب دم، طلباتي، الملف الشخصي).

## اللي الباك إند بيغطيه (من شاشات التطبيق)

| الشاشة في التطبيق | الـ API |
|---|---|
| تسجيل حساب (الاسم، رقم الموبايل، الباسورد، الفصيلة) | `POST /auth/register` |
| تسجيل دخول برقم الموبايل | `POST /auth/login` |
| نسيت كلمة السر (للتطوير فقط، شوف "اللي لسه ناقص") | `POST /auth/forgot-password` ثم `POST /auth/reset-password` |
| كمّل بياناتك / تعديل الاسم والرقم | `PATCH /profile` |
| المحافظات والمراكز (نفس بيانات التطبيق) | `GET /locations/governorates` و `.../:id/districts` |
| الرئيسية: كارت الجاهزية، أقرب طلب عاجل، الطلبات، منشورات المجتمع | `GET /home` |
| فلاتر: الكل / عاجل / فصيلتي / قريب مني | `GET /requests?filter=...` |
| إنشاء طلب دم | `POST /requests` |
| "هتبرع" / "سجّلت التبرع" | `POST` و `PATCH /requests/:id/pledge` |
| طلباتي (جارية / مكتملة / ملغية) | `GET /requests/mine?tab=...` |
| سجل التبرعات، آخر تبرع، عدد التبرعات (بيسجلها المستخدم بنفسه) | `GET /profile/donations` و `PATCH /profile` |
| مفاتيح "متاح للتبرع" و"الإشعارات" | `PATCH /profile` |
| حذف الحساب | `DELETE /profile` |
| منشور عادي: لايك / ديسلايك | `PUT /posts/:id/reaction` |
| بلاغ على طلب أو منشور | `POST /requests/:id/report` و `POST /posts/:id/report` |
| صندوق الإشعارات (جرس الرئيسية) | `GET /notifications` و `POST /notifications/read` |

التفاصيل والأمثلة في [API.md](API.md).

## التشغيل

### أ) قاعدة جديدة فاضية فقط (أول مرة)

1. `npm install`
2. `createdb noqtat_dam`
3. `psql -d noqtat_dam -f schema.sql` (بيعمل الجداول الأساسية)
4. انسخ `.env.example` لـ `.env` وعدّل `DATABASE_URL` و `JWT_SECRET`.
5. `npm run build` ?? `npm start` (السيرفر على http://localhost:3000). بيشغّل ملفات `migrations/` الناقصة لوحده قبل ما يفتح.

### ب) قاعدتك الحالية اللي فيها بيانات (ترقية)

**متشغّلش `schema.sql` أبدًا على قاعدة فيها بيانات.** الخطوات:

1. خد نسخة احتياطية: `pg_dump noqtat_dam > backup.sql`
2. `git pull` -> `npm install` -> `npm run build` -> `npm start`

الترحيل `migrations/*.sql` إضافات بس (`003_followups.sql` بيضيف عمود `confirmed_at` على التعهدات (مبقاش مستخدم، وسيبناه عشان الإضافات بس) و`updated_at` على الطلبات وجدول `request_followups`، من غير حذف أو تعديل لبياناتك)؛ `001_*.sql` إضافات بس (`CREATE TABLE IF NOT EXISTS` لجداول التفاعلات والبلاغات والإشعارات).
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
- **آخر تبرع وعدد التبرعات** بيسجلهم المستخدم بنفسه في `PATCH /profile`، وبيرجعوا للتطبيق كبيانات معلوماتية (`selfReported`). مفيش حساب لموعد التبرع الجاي.
- **فلتر "فصيلتي"** = نفس فصيلتك بالظبط. مفيش منطق توافق فصائل. افتح القرار ده مع الفرونت لو عايز حاجة تانية.
- **"قريب مني"** = نفس محافظتك (من ملفك الشخصي). `&scope=district` يضيّقها للمركز.
- **المنتهي ميعاده** بيختفي من الفيد، وبيظهر في تاب "ملغية" في طلباتي.
- **منشور عادي مقابل طلب دم**: الاتنين صفوف في جدول `posts` (`type`). اللايك والديسلايك على المنشورات العادية بس. المستخدم له تفاعل واحد لكل منشور، والتطبيق بيبعت `null` لما يضغط على نفس التفاعل تاني.
- **البلاغات**: أي مستخدم يبلّغ عن طلب أو منشور (سبب من: `spam` `fake` `abusive` `sensitive_info` `other`)، ومينفعش يبلّغ عن بتاعه. اللي بلّغ مبيشوفوش تاني. **مفيش إخفاء تلقائي عن الباقي**، عشان 3 حسابات مينفعش تخفي طلب دم حقيقي. المراجعة يدوية من قاعدة البيانات:
  `SELECT r.*, p.type, p.text, p.hospital_name FROM reports r JOIN posts p ON p.id = r.post_id WHERE r.status = 'open' ORDER BY r.created_at DESC;`
  وتقدر تحذف المنشور (`DELETE FROM posts WHERE id = ...`) أو تقفل البلاغ (`UPDATE reports SET status = 'reviewed' ...`). مفيش شاشة إدارة.
- **الإشعارات**: كل طلب دم جديد بيوصل (في صندوق الإشعارات، وFCM لو متفعّل) للمتاحين اللي مفعّلين الإشعارات، **ونفس الفصيلة بالظبط** في **نفس محافظة الطلب** (نفس المركز الأول، لحد 1000 مستخدم). مفيش حساب توافق فصائل ولا حكم طبي على أهلية التبرع: اليوزر هو اللي بيحدد إنه "متاح".
- **متابعة الطلب**: صاحب الطلب هو اللي بيحدّث عدد الأكياس المستلمة بإيده (`PATCH /requests/:id` بـ `bagsCollected`) ويقفل الطلب، و"هتبرع" و"اتبرعت" من المتبرعين إقرارات بس مبتغيّرش العدد. السيرفر بيبعت لصاحب الطلب تذكير (في الإشعارات) لما: الميعاد يعدّي والطلب مفتوح، أو العدد يكتمل ومتقفلش، أو فيه إقرار تبرع جه بعد آخر تحديث للعدد بقاله 12 ساعة، أو محدّش عدّل الطلب يوم. تذكير واحد في اليوم لكل طلب وبحد أقصى 3. `FOLLOWUP_INTERVAL_MINUTES` (الافتراضي 30، و0 بيوقفها). التذكيرات بتشتغل جوه عملية السيرفر، فلو شغّلت أكتر من نسخة فكّر في جدولة برّه. صاحب الطلب بيتبلّغ لما حد يضغط "هتبرع" أو يسجّل إنه تبرّع (إقرار منه)، والمتبرعين اللي في الطريق بيتبلّغوا لما الطلب يتقفل أو يتلغي. رقم التواصل مبيتبعتش في أي إشعار.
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
- `sms.js` إرسال الكود، `push.js` إشعارات FCM، `db.js` الاتصال، `schema.sql` الجداول الأساسية، `migrations/` الإضافات، `migrate.js` تشغيل الترحيل، `tests/integration/app.test.ts` الاختبارات
- `sms.js` إرسال الكود، `db.js` الاتصال، `schema.sql` الجداول، `tests/integration/app.test.ts` الاختبارات


## Existing database upgrade

Run `psql -d noqtat_dam -f migrations/001_token_version.sql` before starting this version (use your actual database connection). New databases use `schema.sql`. Existing tokens are invalidated by this upgrade. Password changes and resets revoke all sessions; users must log in again. Authentication limits apply per IP and require a shared store for multiple server instances.


## Local admin dashboard

Open http://localhost:3000/admin/ and sign in with an existing authorized account. Set ADMIN_USER_IDS in .env to a comma-separated list of existing user IDs and restart the server. Keep this setting private and never accept admin privileges from registration or profile input. Access is checked on every admin API request.

This version provides statistics, searchable paginated users, blood requests and community posts, plus record details. It is read-only; moderation actions and audit history are not implemented yet. Password hashes and FCM tokens are excluded. No additional installation or build is needed.



## TypeScript development and deployment

Use Node.js 22 or newer (verified locally on Node 24). Existing environment variable names are unchanged.

```sh
npm ci
npm run dev        # tsx watch, reads .env, development only
npm run typecheck  # strict checks for source AND tests
npm test           # Node test runner with tsx; integration and unit tests
npm run build     # compile src/ to dist/
npm start         # run the compiled server, reads .env
```

Production/deployment must run npm ci (including build dependencies), npm run typecheck, npm test, npm run build, then npm start. Keep migrations/, admin-ui/, and egypt-locations.json alongside dist/ when packaging the app. No Dockerfile or CI/deploy configuration existed in this repository. The sequence above is the build-before-start contract. npm run migrate runs the compiled additive migration runner, so build first. Do not rerun schema.sql on an existing database. Legacy root JavaScript entry points have been removed. Use the npm scripts; application source and tests are TypeScript only.

## Modules and adding a feature

This is a Modular Monolith: one Express process and one PostgreSQL database. Main modules contain <name>.routes.ts for HTTP, <name>.schema.ts for Zod validation and inferred input types, <name>.service.ts for rules/orchestration and transactions, <name>.repository.ts for SQL, and <name>.types.ts for row/domain types.

Add a feature in this order: route -> schema -> service -> repository -> unit/integration test. Wire dependencies in src/app.ts. Pass the transaction query to repositories for atomic work. Services throw errors from src/errors; middleware maps them to the existing HTTP error JSON. Never pass Express requests/responses to a service or repository.

Cross-module calls use the owning SERVICE only. Do not import another module repository or query its tables. Requests owns blood-request rows and pledges; posts owns normal-post rows and reactions (both use the existing posts table). Users, reports, notifications and password resets remain with their owners. Admin owns no tables: admin.repository.ts composes read projections through owner services. Home composes services too. Composition injects lifecycle callbacks to avoid service import cycles.

Request side effects use src/events: a typed EventEmitter with an explicit event map. Notifications registers listeners. Emit after a successful transaction and catch/log listener failures. app.locals.settle() drains listener tasks in tests. The event bus is in-memory, so pending tasks may be lost on process termination; it is not a durable queue.

HTTP authentication/limits and status-code mapping intentionally remain at the HTTP boundary. No explicit any or TypeScript suppression directives are used in src/ or tests/. External Express/pg type definitions retain their own library defaults. Unit tests mock repository behavior; integration tests retain the original 21 workflows.


## دليل المستشفيات

الجدول `hospitals` فاضي بعد الترحيل `002_hospitals.sql`، ومفيش بيانات متضمنة في الكود. لتعبئته جهّز ملف JSON متراجع وشغّل:

```sh
npm run build
npm run import:hospitals -- reviewed-hospitals.json
```

كل عنصر: `{ nameAr, nameEn?, governorateId, districtId?, latitude, longitude, source, sourceRef?, verifiedAt? }`. حط `verifiedAt` بس لما حد يراجع المكان فعلًا، ومن غيره المستشفى بتظهر `isVerified: false`. `sourceRef` (مثلًا معرّف OSM) بيخلي إعادة الاستيراد تحدّث نفس السطر. الإحداثيات لازم تكون جوه مصر والمحافظة/المركز من `egypt-locations.json`.

**الترخيص:** لو المصدر OpenStreetMap (مثلًا تصدير HDX/HOT)، البيانات تحت ODbL: لازم تنسب "© OpenStreetMap contributors" وتراجع التزامات المشاركة بالمثل (share-alike) على قاعدة البيانات المشتقة قبل نشر القائمة. التعديل اليدوي لا يلغي الترخيص. متنسخش بيانات جوجل (أسماء/عناوين/إحداثيات) في الجدول. تأكد من ترخيص الملف على صفحته قبل الاستيراد، وسجّل `source` و`sourceRef` لكل سطر.
