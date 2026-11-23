# توثيق الـ API — نقطة دم

## الـ Base URL

حسب الجهاز اللي بيجرّب منه:

| مكان التجربة | الـ Base URL |
| --- | --- |
| نفس جهاز الكمبيوتر (Postman أو المتصفح) | `http://localhost:3000` |
| محاكي أندرويد على نفس الجهاز | `http://10.0.2.2:3000` |
| موبايل حقيقي على نفس شبكة الواي فاي | `http://192.168.x.x:3000` (حط IP جهاز الكمبيوتر مكان x.x؛ هتلاقيه بأمر `ipconfig` على ويندوز أو `ifconfig` على ماك/لينكس) |

ملحوظة: `localhost` جوّه المحاكي أو الموبايل بيشاور على الجهاز نفسه، مش على الكمبيوتر، فمش هيشتغل. عشان كده بنستخدم `10.0.2.2` للمحاكي و IP الشبكة للموبايل.

## المصادقة

- التسجيل وتسجيل الدخول بيرجّعوا `token`.
- ابعت التوكن مع أي طلب محمي في الهيدر:

```
Authorization: Bearer <token>
```

- التوكن صالح ٧ أيام. لو خلص أو اتغيّر السير، سجّل دخول من تاني.

## الردود

كل الردود JSON. الأخطاء بترجع بالشكل:

```json
{ "error": "سبب الخطأ" }
```

---

## ١) تسجيل مستخدم جديد

`POST /auth/register`

جسم الطلب:

```json
{
  "name": "Ahmed",
  "email": "ahmed@example.com",
  "password": "secret123",
  "blood_group": "O+",
  "city": "Cairo"
}
```

- `password`: ٨ حروف على الأقل.
- `blood_group`: واحدة من `A+ A- B+ B- AB+ AB- O+ O-`.
- `city`: اختيارية.

الرد `201`:

```json
{
  "token": "eyJhbGciOi...",
  "user": {
    "id": 1,
    "name": "Ahmed",
    "email": "ahmed@example.com",
    "blood_group": "O+",
    "city": "Cairo"
  }
}
```

الأخطاء: `400` حقول ناقصة أو باسورد قصير أو فصيلة غلط، `409` الإيميل مسجل قبل كده.

## ٢) تسجيل الدخول

`POST /auth/login`

```json
{
  "email": "ahmed@example.com",
  "password": "secret123"
}
```

الرد `200`: نفس شكل التسجيل (`token` و `user`).

الأخطاء: `400` حقول ناقصة، `401` إيميل أو باسورد غلط.

## ٣) بروفايلي

`GET /me` — محتاج توكن.

الرد `200`:

```json
{
  "id": 1,
  "name": "Ahmed",
  "email": "ahmed@example.com",
  "blood_group": "O+",
  "city": "Cairo"
}
```

## ٤) تعديل البروفايل

`PUT /me` — محتاج توكن.

ابعت بس الحقول اللي عايز تغيّرها:

```json
{
  "city": "Mansoura"
}
```

الرد `200`: البروفايل بعد التعديل. الأخطاء: `400` لو الفصيلة غلط.

## ٥) إنشاء طلب تبرع

`POST /requests` — محتاج توكن.

```json
{
  "blood_group_needed": "A+",
  "city": "Cairo",
  "notes": "محتاجين بكره الصبح"
}
```

- `notes` اختيارية.
- صاحب الطلب بيتحدد من التوكن تلقائيًا.

الرد `201`:

```json
{
  "id": 1,
  "user_id": 1,
  "blood_group_needed": "A+",
  "city": "Cairo",
  "notes": "محتاجين بكره الصبح",
  "created_at": "2026-11-23T17:00:00.000Z"
}
```

## ٦) عرض طلبات التبرع

`GET /requests` — محتاج توكن.

فلترة بالفصيلة (اختياري): `GET /requests?blood_group=A%2B` (`%2B` هي `+` بعد الترميز).

الرد `200`: قائمة مرتبة من الأحدث للأقدم:

```json
[
  {
    "id": 1,
    "blood_group_needed": "A+",
    "city": "Cairo",
    "notes": "محتاجين بكره الصبح",
    "created_at": "2026-11-23T17:00:00.000Z",
    "posted_by": "Ahmed",
    "poster_city": "Cairo"
  }
]
```

## ٧) إنشاء بوست نصيحة

`POST /posts` — محتاج توكن.

```json
{
  "title": "قبل التبرع",
  "body": "اشرب ميا كويس وكُل وجبة خفيفة."
}
```

الرد `201`: البوست المتخزّن ومعاه `id` و `user_id` و `created_at`.

## ٨) عرض بوستات النصائح

`GET /posts` — محتاج توكن.

الرد `200`: قائمة من الأحدث للأقدم، كل بوست معاه `posted_by`.

## ٩) الصفحة الرئيسية

`GET /home` — محتاج توكن.

الرد `200`: أحدث ٢٠ طلب تبرع وأحدث ٢٠ بوست في رد واحد:

```json
{
  "requests": [ { "id": 1, "blood_group_needed": "A+", "...": "..." } ],
  "posts": [ { "id": 1, "title": "قبل التبرع", "...": "..." } ]
}
```

---

## تجربة سريعة بـ curl

```bash
# تسجيل
curl -X POST http://localhost:3000/auth/register \
  -H "content-type: application/json" \
  -d '{"name":"Ahmed","email":"ahmed@example.com","password":"secret123","blood_group":"O+","city":"Cairo"}'

# استخدم التوكن اللي رجع مكان <TOKEN>
curl http://localhost:3000/home -H "Authorization: Bearer <TOKEN>"
```
