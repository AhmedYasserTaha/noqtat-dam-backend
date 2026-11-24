# API

كل الردود JSON. كل المسارات (غير تسجيل الدخول/التسجيل/المحافظات) محتاجة `Authorization: Bearer <token>`.
الأخطاء: `{ "error": "..." }` بكود 400 / 401 / 403 / 404 / 409 / 429.
القيم: الفصيلة `A+ A- B+ B- AB+ AB- O+ O-`، الاستعجال `critical` (عاجل جدًا) / `within_24h` (خلال 24 ساعة) / `scheduled` (موعد محدد، لازم `deadline`)، حالة الطلب `open` / `fulfilled` / `cancelled` / `expired` (بتتحسب لما الميعاد يعدّي).
التواريخ ISO 8601. الأرقام بصيغة `01012345678` (بيقبل `010 1234 5678` و`+201012345678`).

## Auth

`POST /auth/register` `{ name, phone, password, bloodType, governorateId?, districtId? }` -> 201 `{ token, user }` (409 لو الرقم مسجل)
`POST /auth/login` `{ phone, password }` -> `{ token, user }`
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

- `GET /me`
- `PATCH /me` أي من: `name, phone, bloodType, governorateId, districtId, isAvailable, notificationsEnabled, lastDonationAt, donationsCount, fcmToken` (آخر تبرع وعدد التبرعات يسجلهم المستخدم بنفسه)
- `POST /me/change-password` `{ currentPassword, newPassword }`
- `GET /me/donations` (إقرارات المتبرع نفسه، غير متحقق منها) -> `[ { requestId, selfReported: true, donatedAt, bloodType, hospitalName, governorate, district } ]`
- `DELETE /me` يمسح الحساب وطلباته ومنشوراته والتزاماته

## المحافظات

- `GET /locations/governorates` -> `[ { id, ar, en } ]`
- `GET /locations/governorates/:id/districts` -> `[ { id, governorateId, ar, en } ]`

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
- `GET /requests?filter=all|urgent|my_blood (نفس فصيلتي بالظبط)|nearby&bloodType=&governorateId=&districtId=&limit=&cursor=` -> `{ items, nextCursor, nextBefore }`. المفتوحة بس، العاجل الأول وبعدين الأحدث، من غير اللي بلّغت عنه. للصفحة اللي بعدها ابعت `cursor=<nextCursor>` (شكله `0-123` أو `1-45`)، و`null` يعني خلصت. `before` (آخر id) قديم وممكن يفوّت طلبات بسبب ترتيب "العاجل الأول"، استخدم `cursor`.
- `GET /requests/mine?tab=all|active|completed|cancelled` -> `{ items }`. `all` يرجّع كل حالات طلبات المستخدم فقط، بما فيها المنتهية، بحد أقصى 100 طلب والأحدث أولًا. الافتراضي `active`.
- `GET /requests/:id`
- `PATCH /requests/:id` (صاحب الطلب، وهو مفتوح) أي حقل من بتاع الإنشاء، أو `bagsCollected` (0 لحد `bagsNeeded`)، أو `{ status: "cancelled" | "fulfilled" }`
- `DELETE /requests/:id` (صاحب الطلب)
- `GET /requests/:id/pledges` (صاحب الطلب) -> `[ { donorId, donorName, bloodType, status, confirmed, confirmedAt, addsToCount, createdAt, updatedAt } ]`. `addsToCount: false` = صاحب الطلب عدّل الرقم بإيده بعد إقرار المتبرع، فالرقم شامله والتأكيد مش هيزوّد. `status: "donated"` من غير `confirmed` = إقرار من المتبرع ومش متحقق منه.
- `POST /requests/:id/pledges/:donorId/confirm` (صاحب الطلب بس) -> request. بيأكّد إن المتبرع تبرّع فعلًا: بيزوّد `bagsCollected` واحد (مرة واحدة لكل متبرع، ومش بيعدّي `bagsNeeded`)، إلا لو صاحب الطلب كان عدّل الرقم بإيده بعد إقرار المتبرع (`addsToCount: false`) فبيتأكّد من غير زيادة، عشان متتحسبش مرتين وبيبعت للمتبرع إشعار شكر. مبيقفلش الطلب: القفل بيفضل بـ `PATCH /requests/:id`. 403 لو مش صاحب الطلب، 409 لو الطلب مقفول أو المتبرع اتأكّد قبل كده أو ملوش تعهد. التعديل اليدوي لـ `bagsCollected` لسه شغال ومطلق: لو عدّلت الرقم بإيدك بعد التأكيدات، التأكيد مش بيتحسب تاني.
- في كل طلب: `selfReportedDonatedCount` (إقرارات متبرعين لسه من غير تأكيد) و`confirmedDonatedCount` (اللي صاحب الطلب أكّدهم). الاتنين منفصلين عن `bagsCollected` وعمرهم ما بيتجمعوا عليه تلقائي.

## "هتبرع"

- `POST /requests/:id/pledge` -> 201 request (بيفتح رقم التواصل). 403 على طلبك، 409 لو الطلب مقفول أو انت ملتزم قبل كده.
- `PATCH /requests/:id/pledge` `{ status: "donated" | "cancelled" }`. "donated" إقرار من المتبرع بس: مبيغيّرش `bagsCollected` ولا حالة الطلب ولا بروفايله. صاحب الطلب هو اللي بيحدّث الأكياس والحالة.

## منشورات المجتمع

شكل المنشور: `{ id, authorId, authorName, isMine, text, likes, dislikes, myReaction: "like" | "dislike" | null, createdAt }`

- `POST /posts` `{ text }` (حتى 1000 حرف) -> منشور (201)
- `GET /posts?limit=&before=` -> `{ items, nextBefore }` (من غير اللي بلّغت عنه)
- `GET /posts/:id`
- `PATCH /posts/:id` `{ text }` -> المنشور بعد التعديل، بنفس شكل الرد أعلاه. لصاحب المنشور فقط؛ النص غير فارغ وحتى 1000 حرف، والتفاعلات وتاريخ الإنشاء لا تتغير.
- `DELETE /posts/:id` (صاحب المنشور)
- `PUT /posts/:id/reaction` `{ reaction: "like" | "dislike" | null }` -> المنشور بعد التحديث. `null` بيشيل تفاعلك. 404 لو الـ id مش منشور عادي (يعني طلب دم).

## بلاغات

- `POST /requests/:id/report` أو `POST /posts/:id/report` `{ reason: "spam" | "fake" | "abusive" | "sensitive_info" | "other", details? (حتى 500 حرف) }` -> `{ ok: true }` (201 أول مرة، 200 لو بلّغت قبل كده). 400 على بلاغ عن بتاعك. اللي بلّغ مبيشوفش المنشور تاني في الفيد والرئيسية.

## الإشعارات

- `GET /me/notifications?limit=&before=` -> `{ items: [{ id, type: "new_request" | "pledge" | "pledge_update" | "request_status", postId, title, body, read, createdAt }], unreadCount, nextBefore }`
- `POST /me/notifications/read` `{ all: true }` أو `{ ids: [..] }` (حتى 100)
- `PATCH /me` `{ fcmToken }` بيربط الجهاز بإشعارات FCM (`null` وقت تسجيل الخروج). نفس التوكن بيتفك من أي حساب تاني.

## الرئيسية

`GET /home` -> `{ readiness: { isAvailable, lastDonationAt, donationsCount, selfReported: true }, closestUrgentRequest (في محافظتك لو محددة) | null, requests: [أحدث 10], posts: [أحدث 10 (بالتفاعلات)], unreadNotifications }`

Password changes and resets revoke all existing tokens. Log in again afterward.
Request pagination supports nextCursor/cursor and nextBefore/before.
