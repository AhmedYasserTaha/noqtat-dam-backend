# API

كل الردود JSON. مسارات الحساب والطلبات والمنشورات والإشعارات والمستشفيات محتاجة `Authorization: Bearer <token>`. مسارات `/auth/*` والمحافظات و`/content` و`/content/:slug` و`/meta/labels` و`/meta/messages` عامة.
الأخطاء: `{ "error": "...", "code": "...", "message": "..." }`؛ `error` ثابت بالإنجليزي و`message` بلغة الطلب. أكواد HTTP تشمل 400 / 401 / 403 / 404 / 409 / 413 / 429 / 500.
القيم: الفصيلة `A+ A- B+ B- AB+ AB- O+ O-`، الاستعجال `critical` (عاجل جدًا) / `within_24h` (خلال 24 ساعة) / `scheduled` (موعد محدد، لازم `deadline`)، حالة الطلب `open` / `fulfilled` / `cancelled` / `expired` (بتتحسب لما الميعاد يعدّي).
التواريخ ISO 8601. الأرقام بصيغة `01012345678` (بيقبل `010 1234 5678` و`+201012345678`).

## Auth

`POST /auth/register` `{ name, phone, password, bloodType, governorateId?, districtId? }` -> 201 `{ token, refreshToken, user }` (409 لو الرقم مسجل)
`POST /auth/login` `{ phone, password }` -> `{ token, refreshToken, user }`
`POST /auth/refresh` `{ refreshToken }` -> `{ token, refreshToken, user }` (يجدد الـ access token عند انتهائه؛ يُلغى تلقائيًا عند تغيير كلمة السر أو حذف الحساب)
`POST /auth/forgot-password` `{ phone }` -> `{ ok: true }` دايمًا. بيولّد كود 6 أرقام صالح 10 دقايق. **تجريبي:** مفيش SMS حقيقي، الكود بيتكتب في لوج السيرفر بس (ومش بيتبعت في production).
`POST /auth/reset-password` `{ phone, code, newPassword }` -> `{ ok: true }` (5 محاولات للكود)

user:
```json
{ "id": 1, "name": "أحمد", "phone": "01012345678", "bloodType": "O+",
  "governorateId": "EG13", "districtId": "EG1309",
  "governorate": { "id": "EG13", "ar": "الشرقية", "en": "Sharkia" }, "district": { "id": "EG1309", "governorateId": "EG13", "ar": "...", "en": "..." },
  "isAvailable": true, "notificationsEnabled": true,
  "lastDonationAt": null, "donationsCount": 0, "createdAt": "..." }
```

## الملف الشخصي

- `GET /profile`
- `PATCH /profile` أي من: `name, phone, bloodType, governorateId, districtId, isAvailable, notificationsEnabled, lastDonationAt, donationsCount` (آخر تبرع وعدد التبرعات يسجلهم المستخدم بنفسه)
- `POST /profile/change-password` `{ currentPassword, newPassword }`
- `GET /profile/donations` (إقرارات المتبرع نفسه، غير متحقق منها) -> `[ { requestId, selfReported: true, donatedAt, bloodType, hospitalName, governorate, district } ]`
- `DELETE /profile` يمسح الحساب وطلباته ومنشوراته والتزاماته

## المحافظات

- `GET /locations/governorates` -> `[ { id, ar, en } ]` (أو `{ items, nextCursor, hasMore }` مع `limit`/`cursor`، شوف "ترقيم الصفحات")
- `GET /locations/governorates/:id/districts` -> `[ { id, governorateId, ar, en } ]` (نفس ترقيم الصفحات بالاختيار)

## طلبات الدم

request:
```json
{ "id": 7, "authorId": 1, "authorName": "أحمد", "isMine": false,
  "bloodType": "B-", "bagsNeeded": 3, "bagsCollected": 1, "onTheWayCount": 2,
  "hospitalName": "مستشفى الجامعة", "governorateId": "EG13", "districtId": "EG1309", "governorate": {}, "district": {},
  "urgency": "critical", "deadline": null, "notes": "...", "status": "open", "isVerified": false,
  "contactVisible": false, "contactPhone": null, "myPledgeStatus": null, "createdAt": "..." }
```
`contactPhone` بيظهر بس لصاحب الطلب وللمتبرع اللي ضغط "هتبرع" (وإلا `null`).

- `POST /requests` `{ bloodType, bagsNeeded (1-20), hospitalName?, hospitalId?, governorateId, districtId, urgency, contactPhone, deadline?, notes? }` -> 201 request. لازم `hospitalName` أو `hospitalId` (من `GET /hospitals`). مع `hospitalId` الاسم بيتاخد من الدليل والمستشفى لازم تكون في نفس `governorateId`. الطلب بيرجّع كمان `hospitalId` و`hospitalLocation: { latitude, longitude, isVerified, dataCredit } | null` (`null` للطلبات القديمة أو اللي اسم المستشفى فيها مكتوب بإيد صاحب الطلب). لو اتعدّل `hospitalName` بدون `hospitalId` الربط بالدليل بيتشال.
- `GET /hospitals?governorateId=&districtId=` (محتاج تسجيل دخول، `governorateId` إجباري) -> `[ { id, name, governorateId, districtId, latitude, longitude, isVerified, dataCredit } ]` للمستشفيات النشطة. `isVerified: true` بس لو حد راجع المكان (`verified_at` متسجل). `dataCredit` بقيمة `"openstreetmap"` لو مصدر الصف OpenStreetMap (لازم التطبيق يعرض اعتراف OpenStreetMap مع رابط openstreetmap.org/copyright)، وإلا `null`. الدليل فاضي لحد ما تستورد ملف متراجع.
- `GET /requests?filter=all|urgent|my_blood (نفس فصيلتي بالظبط)|nearby&bloodType=&urgency=critical|within_24h|scheduled&search=&governorateId=&districtId=&page=&limit=&cursor=` -> `{ items, nextCursor, nextBefore, pagination: { page, limit, total, pages } }`. المفتوحة بس، العاجل الأول وبعدين الأحدث، من غير اللي بلّغت عنه. `search` يبحث في اسم المستشفى، الملاحظات، فصيلة الدم، واسم صاحب الطلب. للصفحة اللي بعدها ابعت `page=` أو `cursor=<nextCursor>` (شكله `0-123` أو `1-45`)، و`null` يعني خلصت. `before` (آخر id) قديم وممكن يفوّت طلبات بسبب ترتيب "العاجل الأول"، استخدم `page` أو `cursor`.
- `GET /requests/mine?tab=all|active|completed|cancelled` -> `{ items }`. `all` يرجّع كل حالات طلبات المستخدم فقط، بما فيها المنتهية، بحد أقصى 100 طلب والأحدث أولًا. الافتراضي `active`.
- `GET /requests/:id`
- `PATCH /requests/:id` (صاحب الطلب، وهو مفتوح) أي حقل من بتاع الإنشاء، أو `bagsCollected` (0 لحد `bagsNeeded`)، أو `{ status: "cancelled" | "fulfilled" }`
- `DELETE /requests/:id` (صاحب الطلب)
- `GET /requests/:id/pledges` (صاحب الطلب) -> `[ { donorId, donorName, donorPhone, bloodType, status, createdAt, updatedAt } ]`. `status: "donated"` = إقرار من المتبرع ومش متحقق منه، ومبيغيّرش `bagsCollected`.
- في كل طلب: `selfReportedDonatedCount` (عدد إقرارات المتبرعين). منفصل عن `bagsCollected` وعمره ما بيتجمع عليه تلقائي: صاحب الطلب هو اللي بيحدّث الرقم بإيده بـ `PATCH /requests/:id` (`bagsCollected` بين 0 و`bagsNeeded`) وهو اللي بيقفل الطلب.

## "هتبرع"

- `GET /pledges/mine?status=all&limit=20&cursor=...` (محتاج تسجيل دخول) -> `{ items: [{ status, createdAt, updatedAt, request }], nextCursor, hasMore }`. تبرعات المستخدم الحالي فقط؛ `status` اختياري وافتراضي `all`، والقيم: `all`, `on_the_way`, `donated`, `cancelled`. تاريخا `createdAt` و`updatedAt` يخصان التعهد، و`request` بنفس شكل الطلب الحالي، بما فيه `id` وصلاحيات ظهور رقم التواصل: ظاهر للمتعهد في حالة `on_the_way` أو `donated`، و`null` لو ألغى. يشمل الطلبات المقفولة والمنتهية، والأحدث حسب تاريخ إنشاء التعهد أولًا، ثم رقم الطلب تنازليًا عند تساوي التاريخ. الرد دائمًا مرقّم حتى من غير معاملات؛ `limit` الافتراضي 20 والحد الأقصى 50، وابعت `nextCursor` كما هو لجلب الصفحة التالية. تحديث الحالة يظل عبر `PATCH /requests/:id/pledge`.
- `POST /requests/:id/pledge` -> 201 request (بيفتح رقم التواصل). 403 على طلبك، 409 لو الطلب مقفول أو انت ملتزم قبل كده.
- `PATCH /requests/:id/pledge` `{ status: "donated" | "cancelled" }`. "donated" إقرار من المتبرع بس: مبيغيّرش `bagsCollected` ولا حالة الطلب ولا بروفايله. صاحب الطلب هو اللي بيحدّث الأكياس والحالة.

## منشورات المجتمع

شكل المنشور: `{ id, authorId, authorName, isMine, text, likes, dislikes, myReaction: "like" | "dislike" | null, createdAt }`

- `POST /posts` `{ text }` (حتى 1000 حرف) -> منشور (201)
- `GET /posts?page=&limit=&before=` -> `{ items, nextBefore, pagination: { page, limit, total, pages } }` (من غير اللي بلّغت عنه)
- `GET /posts/:id`
- `PATCH /posts/:id` `{ text }` -> المنشور بعد التعديل، بنفس شكل الرد أعلاه. لصاحب المنشور فقط؛ النص غير فارغ وحتى 1000 حرف، والتفاعلات وتاريخ الإنشاء لا تتغير.
- `DELETE /posts/:id` (صاحب المنشور)
- `PUT /posts/:id/reaction` `{ reaction: "like" | "dislike" | null }` -> المنشور بعد التحديث. `null` بيشيل تفاعلك. 404 لو الـ id مش منشور عادي (يعني طلب دم).

## بلاغات

- `POST /requests/:id/report` أو `POST /posts/:id/report` `{ reason: "spam" | "fake" | "abusive" | "sensitive_info" | "other", details? (حتى 500 حرف) }` -> `{ ok: true }` (201 أول مرة، 200 لو بلّغت قبل كده). 400 على بلاغ عن بتاعك. اللي بلّغ مبيشوفش المنشور تاني في الفيد والرئيسية.

## الإشعارات

- `GET /notifications?page=&limit=&before=` -> `{ items: [{ id, type: "new_request" | "pledge" | "pledge_update" | "request_status", postId, title, body, read, createdAt }], unreadCount, nextBefore, pagination: { page, limit, total, pages } }`
- `POST /notifications/read` `{ all: true }` أو `{ ids: [..] }` (حتى 100)
- `PATCH /fcm-token` `{ fcmToken }` بيربط الجهاز بإشعارات FCM (`null` وقت تسجيل الخروج). نفس التوكن بيتفك من أي حساب تاني.

## الرئيسية

`GET /home` -> `{}` (نقطة للتوافق فقط؛ كل البيانات اتنقلت ل APIs بتاعتها: الطلبات والعاجلة `GET /requests?filter=urgent`، البوستات `GET /posts`، والريدينس وعدد الإشعارات غير المقروءة `GET /profile`). الباجنيشن لازم يفضل على `/requests`.

Password changes and resets revoke all existing tokens. Log in again afterward.
Request pagination supports nextCursor/cursor and nextBefore/before.

## ملخص آخر تغييرات (ترقيم الصفحات، الترجمة، المحتوى)

| إيه اللي اتغيّر | المسارات | متوافق مع القديم؟ |
| --- | --- | --- |
| ترقيم صفحات بالاختيار (`limit`, `cursor`) | `/profile/donations`, `/requests/:id/pledges`, `/requests/mine`, `/hospitals`, `/locations/governorates`, `/locations/governorates/:id/districts` | أيوه: من غير `limit`/`cursor` الشكل القديم زي ما هو |
| أخطاء بكود ورسالة بلغتك | كل المسارات (`{ error, code, message }`) | أيوه: `error` الإنجليزي ما اتغيرش |
| تسميات الحالات والرسائل | `GET /meta/labels`, `GET /meta/messages` (عام) | جديد |
| الخصوصية والشروط والأسئلة وعن التطبيق | `GET /content`, `GET /content/:slug` (عام) | جديد |
| الإشعارات بلغة الطلب | `GET /notifications` (`title`/`body`) | أيوه: القديم بنصه العربي المخزّن |
| 404 بصيغة JSON | أي مسار مش موجود | الرد بقى `{ error, code, message }` بدل صفحة HTML |

الإعداد: شغّل `npm run build && npm run migrate` علشان يتضاف عمود `notifications.params` (migration `004_notification_params.sql`، إضافة بس). التحقق: `npm test` (٤٦ اختبار).

حالة الدمج وقت مراجعة التوثيق في 26 نوفمبر 2026: مسارات المحتوى و`meta` متوصلة في `src/app.ts`، ومعالج الأخطاء بيستخدم الترجمة. ترجمة قائمة الإشعارات متوصلة بالخدمة؛ ملاحظات إن الأجزاء دي لسه غير متوصلة تخص نسخة أقدم من الكود. وجود ملف migration في المشروع مش تأكيد إنه اتشغّل على قاعدة البيانات المحلية أو السيرفر.

## ترقيم الصفحات (Pagination)

- كل قوائم الـ API المرقّمة بترجّع كائن موحّد:
  ```json
  "pagination": { "page": 1, "limit": 20, "total": 31, "pages": 2 }
  ```
  وبتدعم معامل `?page=` (رقم الصفحة بدءًا من 1) بجانب `limit` ومعاملات التمرير القديمة (`cursor`/`before`) للتوافق الكامل مع العملاء القدام.
- القوائم اللي كانت بترجع Array كاملة (`GET /profile/donations`، `GET /requests/:id/pledges`، `GET /hospitals`، `GET /locations/governorates`، `GET /locations/governorates/:id/districts`) و`GET /requests/mine` بتدعم الترقيم بالاختيار: ابعت `page` أو `limit` (١ لـ ٥٠، الافتراضي ٢٠) و/أو `cursor`، وبترجع `{ items, nextCursor, hasMore, pagination }`.
- من غير `page` ولا `limit` ولا `cursor` الشكل القديم بيفضل زي ما هو (Array أو `{ items }` في `mine`)، فالعملاء القدام مش بيتكسروا.
- `page` أو `limit` أو `cursor` غلط -> 400 بكود `invalid_page` أو `invalid_limit` أو `invalid_cursor`.
- القوائم المرقّمة دايمًا (`GET /requests`, `GET /posts`, `GET /notifications`, `GET /donations`, `GET /pledges/mine`, `GET /admin/api/users|requests|posts|donations`) بترجّع `pagination: { page, limit, total, pages }` مع الحفاظ على `nextCursor`/`nextBefore`/`hasMore`.
- مفيش ترقيم على الـ endpoints اللي بترجع عنصر واحد أو بتعمل تعديل (login, pledge, report, ...).

## اللغة والأخطاء

- اللغة من `?lang=ar|en` أو هيدر `Accept-Language`، والافتراضي `ar`.
- كل خطأ شكله `{ error, code, message }`: `error` رسالة إنجليزية ثابتة (للتوافق)، `code` كود ثابت للبرمجة (مثلًا `phone_taken`, `weak_password`, `request_closed`)، `message` نص جاهز للعرض بلغة المستخدم.
- `GET /meta/messages` (عام) بيرجّع كل الأخطاء بالكود والرسالة بلغتك. `GET /meta/labels` (عام) بيرجّع تسميات كل الحالات: `requestStatus, urgency, pledgeStatus, reaction, reportReason, requestFilter, mineTab, hospitalVerification`.
- أي مسار مش موجود بيرجّع 404 JSON بكود `route_not_found`.
- قائمة الإشعارات بتعرض `title` و`body` بلغة الطلب لو الصف فيه `params`؛ الصفوف من غير `params` بترجع النص المخزّن. التفاصيل في "ترجمة الإشعارات".

## الخصوصية والشروط والأسئلة الشائعة (عام، من غير تسجيل دخول)

- `GET /content` -> `{ lang, version, items: [ { slug, title, isDraft } ] }` والـ slugs: `privacy`, `terms`, `faq`, `about`.
- `GET /content/:slug` -> `{ slug, lang, version, title, isDraft, notice, sections: [ { id, heading, body } ] }`. 404 بكود `content_not_found` لو الـ slug مش موجود.
- النصوص منقولة حرفيًا من نصوص التطبيق الحالية، وهي بتوصف شغل التطبيق ومش سياسة قانونية (`isDraft: true` و`notice` فيهم التنبيه). لازم مراجعتها قبل اعتماد نص قانوني.

## ترجمة الإشعارات

- `GET /notifications` بيرجّع `title` و`body` بلغة الطلب (`?lang=` أو `Accept-Language`) للإشعارات الجديدة. الإشعارات القديمة (قبل migration `004_notification_params.sql`) بتفضل بنصها العربي المخزّن. أسماء المستشفيات والمتبرعين نص كتبه المستخدمين ومش بيتترجم.
- شغّل `npm run migrate` علشان يتضاف عمود `params` (إضافة بس، من غير مسح بيانات).

## أمثلة

```
GET /profile/donations?limit=2
-> 200 { "items": [ { "requestId": 12, "selfReported": true, "donatedAt": "2026-11-24T10:00:00.000Z", "bloodType": "B-", "hospitalName": "...", "governorate": {..}, "district": {..} } ],
         "nextCursor": "bzoy", "hasMore": true }
GET /profile/donations?limit=2&cursor=bzoy      (آخر صفحة: "nextCursor": null, "hasMore": false)
GET /profile/donations?limit=abc                -> 400 { "error": "invalid limit", "code": "invalid_limit", "message": "عدد النتائج في الصفحة مش صالح" }
GET /profile/donations?cursor=zzz               -> 400 { "error": "invalid cursor", "code": "invalid_cursor", ... }

GET /requests/5  (من غير توكن) + Accept-Language: en
-> 401 { "error": "missing token", "code": "missing_token", "message": "Please sign in first" }

GET /content/faq?lang=en
-> 200 { "slug": "faq", "lang": "en", "version": "2026-11-24", "title": "Help and FAQ", "isDraft": false, "notice": null,
         "sections": [ { "id": "request", "heading": "How do I create a request?", "body": "..." } ] }
GET /content/privacy
-> 200 { "slug": "privacy", "lang": "ar", "isDraft": true, "notice": "النص ده بيوصف شغل التطبيق حاليًا. مش سياسة قانونية.", ... }

GET /meta/labels?lang=en -> { "lang": "en", "labels": { "requestStatus": { "open": "Open", "fulfilled": "Fulfilled", ... }, "urgency": {..}, ... } }
```

- `limit`: رقم من ١ لـ ٩٩٩٩ والسيرفر بيقصّه على ٥٠ كحد أقصى (الافتراضي ٢٠). `limit=0` بيتحول لـ ١. أي قيمة مش رقم صحيح -> 400.
- ترتيب كل قائمة ثابت (الأحدث أولًا في `mine` والإقرارات، بالاسم ثم الـ id في المستشفيات، بترتيب الإنشاء في التعهدات). الترقيم الجديد بيعتمد على offset داخل cursor مبهم؛ لو البيانات اتضافت أو اتحذفت بين طلبات الصفحات، ممكن يحصل تكرار أو تفويت عناصر.
- الـ `cursor` مبهم: ابعته زي ما رجع. آخر صفحة بتبقى `nextCursor: null`. `cursor` بعد النهاية بيرجّع `items: []`.
- الـ `content` بيرجّع `isDraft: true` للخصوصية والشروط: النص ده وصف لشغل التطبيق الحالي ومش نص قانوني جاهز للإطلاق.

## آخر إضافة: إدارة نصوص التطبيق من الداش بورد

- من `/admin/` اختار «إدارة النصوص»، أو افتح `/admin/content.html` بعد تسجيل الدخول. تقدر تعدّل صفحات `about` و`faq` و`privacy` و`terms` بالعربي والإنجليزي، وتضيف أو تحذف الأقسام وتغيّر علامة المسودة.
- `GET /admin/api/content/:slug` للأدمن فقط -> `{ slug, document, version }`.
- `PUT /admin/api/content/:slug` للأدمن فقط. الجسم: `{ draft: boolean, title: { ar, en }, sections: [{ id, heading: { ar, en }, body: { ar, en } }] }`. كل النصوص مطلوبة، ومعرّفات الأقسام فريدة؛ من قسم واحد إلى 40 قسمًا. الرد `{ slug, document, version }`.
- الحفظ ينشر التعديل فورًا عبر `/content` و`/content/:slug` بنفس شكل الرد السابق. `draft` علامة على المحتوى وليست منعًا للنشر. النصوص تُحفظ في PostgreSQL وتفضل موجودة بعد إعادة تشغيل السيرفر. الصفحات التي لم تُعدّل تستخدم نصوص المشروع الحالية.
- أضيف migration `005_content_documents.sql` لإنشاء جدول المحتوى بدون مسح بيانات. التشغيل: `npm run build` ثم `npm run migrate` ثم تشغيل الباك.
- واجهة Flutter تحتاج قراءة صفحاتها من `/content/:slug` لتعرض التعديلات؛ النصوص المحلية الثابتة داخل التطبيق لا تتغيّر تلقائيًا.

## آخر إضافة: استهداف إشعارات طلب الدم حسب المركز

- عند إنشاء طلب دم، لو `districtId` محدد يتم الإرسال للمتبرعين في نفس المركز والمحافظة فقط. لو غير موجود أو `null` يتم الإرسال في نفس `governorateId`؛ أصبح المركز اختياريًا في الإنشاء ويمكن مسحه بـ`null` عند التعديل.
- يستمر شرط مطابقة فصيلة الدم الحالي. يُستبعد صاحب الطلب وغير المتاحين ومن أغلقوا الإشعارات. لا يتم التوسّع لباقي المحافظة إذا كان المركز محددًا ولا يوجد متبرعون فيه.
- كل FCM Token يستقبل مرة واحدة لكل عملية إرسال، مع `data: { type: "new_request", postId: "<requestId>" }`؛ قيمة `postId` في Firebase نص. صندوق الإشعارات يُسجّل لكل مستخدم مستهدف، حتى لو لا يوجد توكن.
- أزيل حد 1000 مستلم من اختيار المتبرعين؛ Firebase يرسل على دفعات تصل إلى 500 توكن. تعديل الطلب لا يعيد إرسال إشعار إنشائه.
- التحقق: نجحت اختبارات المركز، وغياب المركز و`null`، والاستبعادات، والتوكن المشترك، وبيانات الإشعار؛ إجمالي 47 اختبار ناجح مع `typecheck` و`build`. لم تتغير قاعدة البيانات.

## آخر إضافة: تحسين تصميم الداش بورد

- تحسين واجهتي `/admin/` و`/admin/content.html`: قائمة جانبية كحلي، بطاقات إحصائيات أوضح، وتنسيق موحّد للأزرار والحقول والجداول ونافذة التفاصيل.
- حالات الطلبات تظهر بشارات ملوّنة، وأرقام الموبايل تُعرض من اليسار لليمين.
- تنظيم محرر المحتوى بالعربي والإنجليزي في عمودين على الشاشات الكبيرة وعمود واحد على الموبايل، مع شريط حفظ ظاهر أثناء التمرير وتوضيح النشر الفوري.
- تحسين العرض على الموبايل والتنقل بالكيبورد. لا تغيير في مسارات API أو قاعدة البيانات أو صلاحيات الأدمن.

## آخر إضافة: اختيار عدة مراكز لطلب الدم

- يدعم `POST /requests` و`PATCH /requests/:id` الحقل `districtIds: string[] | null`. قائمة غير فارغة تستهدف اتحاد المراكز داخل `governorateId`؛ التكرار يُحذف. `null` أو `[]` يعني كل المحافظة.
- في PATCH غياب `districtIds` يحافظ على الاستهداف الحالي؛ `null` يمسحه. لو أرسل عميل قديم `districtId` فقط، يتم استخدامه أيضًا للاستهداف كما كان سابقًا. يُرفض الجمع بين الحقلين إلا لو يعبران عن نفس الاختيار: قائمة مركز واحد يساوي `districtId`، أو قائمة فارغة/`null` مع `districtId: null`.
- كل مركز لازم يكون تابعًا للمحافظة، بما في ذلك عند تغيير المحافظة مع الحفاظ على الاختيار السابق؛ اختيار غير صالح يرجع 400. الرد يضيف `districtIds` و`districts: [{ id, governorateId, ar, en }]` في جميع بيانات الطلب.
- `districtIds` خاص بجمهور الإشعارات؛ لا يغيّر `districtId` القديم أو `hospitalId` أو موقع المستشفى. العملاء الجدد يرسلون قائمة الاستهداف فقط، ويختارون المستشفى بواسطة `hospitalId` بشكل مستقل.
- الإشعارات تحافظ على مطابقة الفصيلة والاستبعادات الحالية، بدون تكرار المستخدم أو توكن FCM؛ تعديل المراكز لا يعيد إرسال إشعار الإنشاء.
- أضيف migration `006_request_districts.sql` لإضافة `posts.district_ids` ونقل استهداف الطلبات القديمة من المركز المفرد. التشغيل: `npm run build` ثم `npm run migrate`؛ لا تشغّل `schema.sql` على البيانات الحالية.
- Flutter: إضافة القائمة للموديل والمسودة والإرسال في الإنشاء والتعديل واستعادتها في قائمة الاختيار عند التحرير، وإزالة المنع المؤقت من `_review`. البحث عن المستشفى لم يعد مقيّدًا بمراكز جمهور الإشعار.

```json
{ "governorateId": "EG13", "districtIds": ["EG1301", "EG1309"] }
```

## التبرعات بالمال (donations)

الأدمن بس بينشئ الحالات من الداشبورد (`/admin/donations.html`). التطبيق بيعرضها وبيعرض بيانات التحويل. مفيش دفع بيعدّي على السيرفر. كل المسارات محتاجة `Authorization: Bearer <token>`.

- `GET /donations?lang=ar|en&page=&limit=&before=` يرجّع `{ items: [...], nextBefore, pagination: { page, limit, total, pages } }`. الترتيب بالـ id الأحدث أولًا، والصفحة التالية بـ `page=` أو `before=nextBefore`. أقصى عدد 100 (الافتراضي 20).
- `GET /donations/:id` نفس الحقول + `updates: [{ id, text, createdAt }]` و`myReceipt` (آخر إيصال رفعه المستخدم الحالي، أو `null`).
- `POST /donations/:id/receipt` `{ dataUrl }` (صورة `data:image/(png|jpeg|webp);base64,...` حتى 5MB) -> `{ id, imageUrl, createdAt }`. المتبرع بيرفع إيصال التحويل من التطبيق، والصورة بتتserve من `/admin/uploads/<name>`.
- `GET /donations/recent-ticker?limit=` (محتاج تسجيل دخول) -> `{ items: [...] }`. شريط آخر المتبرعين: إقرارات التبرع المؤكدة (`pledges.status = 'donated'`) الأحدث أولًا، 15 عنصر افتراضيًا و`limit` يتقصّ على 25. كل عنصر `{ id, donorName, bloodType, city, donatedAt }` فقط: `donorName` بالاسم الأول والحرف الأخير من اسم العائلة (أو `متبرع كريم` لو الاسم مفقود/مجهول)، و`city` من المحافظة/المركز بلغة الطلب، و`donatedAt` ISO 8601. مفيش رقم موبايل أو إيميل أو بيانات حساسة. النتائج مخزّنة في الذاكرة 60 ثانية، والكاش يتمسح عند إقرار تبرع جديد أو إنشاء/اكتمال حالة تبرع. المتبرع يقدر يخفي نفسه بـ `PATCH /requests/:id/pledge` `{ status: 'donated', showInTicker: false }` (الافتراضي `true`).

حقول الحالة: `id, title, description, hospitalName, governorateId, governorateName, imageUrl, reportImageUrl, goalAmount, collectedAmount, donorsCount, transferType, transferLabel, transferNumber, showInTicker, status ('active'|'completed'), completedAt, createdAt`. `showInTicker` اختياري في الإنشاء/التعديل (الافتراضي `true`) ومبيكسرش العملاء القدام. المبالغ أرقام صحيحة بالجنيه. الصور روابط https. `transferType` واحد من `bank` (حساب بنكي، القيمة الافتراضية للحالات القديمة) أو `vodafone_cash` أو `instapay`؛ التطبيق بيعرض اسم الوسيلة قبل بيانات التحويل.

مسارات الأدمن (`ADMIN_USER_IDS`) تحت `/admin/api`:
- `GET /donations`, `GET /donations/:id`
- `POST /donations` (title, description, hospitalName, goalAmount مطلوبين؛ governorateId, imageUrl, reportImageUrl, transferType, transferLabel, transferNumber اختياريين). بيبعت إشعار لكل المستخدمين المفعّلين الإشعارات (لحد 1000).
- `PUT /donations/:id` بكل الحقول + `collectedAmount, donorsCount, status`.
- `POST /donations/:id/updates` `{ text }`
- `DELETE /donations/:id`

بعد السحب شغّل `npm run build && npm run migrate` (الـ migrations لحد رقم 014؛ الجديد `014_ticker_privacy.sql` بيضيف `show_in_ticker` لـ `pledges` و`donation_cases` بالقيمة الافتراضية `true`). الصور المرفوعة بتتخزن في `data/uploads` أو في المسار من `UPLOAD_DIR`.

## التحديث الإجباري (Force Update) وحذف الحساب للأدمن

- `GET /force-update?version=1.0.0&platform=android|ios` (عام) -> `{ platform, minVersion, latestVersion, android: { minVersion, latestVersion, url }, ios: { minVersion, latestVersion, url }, forceUpdate, updateRequired, updateUrl: { android, ios }, storeUrl, message: { ar, en }, localizedMessage }`.
- `GET /admin/api/force-update` و`PUT /admin/api/force-update` (أدمن) لتعديل إصدارات Android (`androidMinVersion`, `androidLatestVersion`) وإصدارات iOS (`iosMinVersion`, `iosLatestVersion`) وتفعيل/تعطيل التحديث الإجباري وروابط المتجر.
- `DELETE /profile` لحذف حساب المستخدم الحالي وكل بياناته (ويُبطل كل الـ access وrefresh tokens).
- `DELETE /admin/api/users/:id` (أدمن) لحذف حساب مستخدم من لوحة الإدارة.
- إدارة المحافظات والمراكز من لوحة الإدارة (جدولي `governorates` و`districts` في migration `013_locations.sql`، بيتم استيرادهم تلقائيًا أول مرة):
  - `GET /admin/api/locations/governorates`, `POST /admin/api/locations/governorates`, `PUT /admin/api/locations/governorates/:id`, `DELETE /admin/api/locations/governorates/:id`
  - `GET /admin/api/locations/governorates/:id/districts`, `POST /admin/api/locations/districts`, `PUT /admin/api/locations/districts/:id`, `DELETE /admin/api/locations/districts/:id`
