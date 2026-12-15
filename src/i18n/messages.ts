import type { Request } from 'express';

export type Lang = 'ar' | 'en';
export const DEFAULT_LANG: Lang = 'ar';

// اللغة من ?lang=ar|en، وبعدها هيدر Accept-Language، والافتراضي عربي.
export function langOf(req: Pick<Request, 'query' | 'headers'>): Lang {
  const q = req.query?.lang;
  if (q === 'ar' || q === 'en') return q;
  const header = String(req.headers?.['accept-language'] || '').toLowerCase();
  for (const part of header.split(',')) {
    const tag = part.trim().split(/[;-]/)[0];
    if (tag === 'ar' || tag === 'en') return tag;
  }
  return DEFAULT_LANG;
}

export interface Message {
  code: string;
  ar: string;
  en: string;
}

// مفتاح الجدول هو رسالة الخطأ الإنجليزية الثابتة (حقل error بيفضل زي ما هو للتوافق مع الواجهة).
const CATALOG: Record<string, Message> = {
  'admin access required': { code: 'admin_required', ar: 'الصفحة دي للإدارة بس', en: 'Admin access is required' },
  'already pledged': { code: 'already_pledged', ar: 'انت متعهد بالفعل على الطلب ده', en: 'You have already pledged to this request' },
  'bagsCollected cannot be set on create': { code: 'bags_collected_on_create', ar: 'مينفعش تحدد الأكياس المجمعة وانت بتعمل الطلب', en: 'Collected bags cannot be set when creating a request' },
  'bagsCollected must be between 0 and bagsNeeded': { code: 'bags_collected_range', ar: 'الأكياس المجمعة لازم تبقى بين صفر وعدد الأكياس المطلوبة', en: 'Collected bags must be between 0 and the bags needed' },
  'bagsNeeded is below bags already collected': { code: 'bags_needed_below_collected', ar: 'عدد الأكياس المطلوبة أقل من اللي اتجمع فعلًا', en: 'Bags needed is below the bags already collected' },
  'bagsNeeded must be 1-20': { code: 'bags_needed_range', ar: 'عدد الأكياس لازم يبقى من ١ لـ ٢٠', en: 'Bags needed must be between 1 and 20' },
  'cannot pledge to your own request': { code: 'own_request_pledge', ar: 'مينفعش تتعهد على طلبك انت', en: 'You cannot pledge to your own request' },
  'cannot report your own post': { code: 'own_post_report', ar: 'مينفعش تبلّغ عن منشورك انت', en: 'You cannot report your own post' },
  'deadline is in the past': { code: 'deadline_past', ar: 'الموعد النهائي عدّى', en: 'The deadline is in the past' },
  'details must be at most 500 characters': { code: 'details_too_long', ar: 'التفاصيل لازم متزيدش عن ٥٠٠ حرف', en: 'Details must be at most 500 characters' },
  'districtId is required': { code: 'district_required', ar: 'اختار المركز أو الحي', en: 'Choose a district' },
  'districtId does not belong to governorateId': { code: 'district_mismatch', ar: 'المركز مش تابع للمحافظة اللي اخترتها', en: 'The district does not belong to the chosen governorate' },
  'governorateId is required': { code: 'governorate_required', ar: 'اختار المحافظة', en: 'Choose a governorate' },
  'hospital is not in this governorate': { code: 'hospital_governorate', ar: 'المستشفى دي مش في المحافظة اللي اخترتها', en: 'This hospital is not in the chosen governorate' },
  'hospitalName or hospitalId is required': { code: 'hospital_required', ar: 'اكتب اسم المستشفى أو اختارها من القايمة', en: 'Enter a hospital name or pick one from the list' },
  'invalid JSON': { code: 'invalid_json', ar: 'البيانات المبعوتة مش صالحة', en: 'The request body is not valid JSON' },
  'invalid before': { code: 'invalid_before', ar: 'قيمة before مش صالحة', en: 'Invalid "before" value' },
  'governorateId is required with districtId': { code: 'governorate_with_district', ar: 'اختار المحافظة مع المركز', en: 'Choose a governorate together with the district' },
  'deadline is required when urgency is scheduled': { code: 'deadline_required_scheduled', ar: 'حدد موعد الطلب المجدول', en: 'A deadline is required for a scheduled request' },
  'invalid cursor': { code: 'invalid_cursor', ar: 'مؤشر الصفحة مش صالح', en: 'Invalid page cursor' },
  'invalid limit': { code: 'invalid_limit', ar: 'عدد النتائج في الصفحة مش صالح', en: 'Invalid page size' },
  'invalid page': { code: 'invalid_page', ar: 'رقم الصفحة مش صالح', en: 'Invalid page' },
  'invalid bloodType': { code: 'invalid_blood_type', ar: 'فصيلة الدم مش صالحة', en: 'Invalid blood type' },
  'invalid credentials': { code: 'invalid_credentials', ar: 'بيانات الدخول غلط', en: 'Invalid credentials' },
  'invalid donationsCount': { code: 'invalid_donations_count', ar: 'عدد التبرعات مش صالح', en: 'Invalid donations count' },
  'invalid fcmToken': { code: 'invalid_fcm_token', ar: 'رمز الإشعارات مش صالح', en: 'Invalid notification token' },
  'invalid filter': { code: 'invalid_filter', ar: 'الفلتر مش صالح', en: 'Invalid filter' },
  'invalid hospitalId': { code: 'invalid_hospital', ar: 'المستشفى مش صالحة', en: 'Invalid hospital' },
  'invalid isAvailable': { code: 'invalid_is_available', ar: 'قيمة الإتاحة مش صالحة', en: 'Invalid availability value' },
  'invalid name': { code: 'invalid_name', ar: 'الاسم مش صالح', en: 'Invalid name' },
  'invalid notes': { code: 'invalid_notes', ar: 'الملاحظات مش صالحة', en: 'Invalid notes' },
  'invalid notificationsEnabled': { code: 'invalid_notifications_enabled', ar: 'قيمة الإشعارات مش صالحة', en: 'Invalid notifications value' },
  'invalid or expired code': { code: 'invalid_code', ar: 'الكود غلط أو انتهت صلاحيته', en: 'The code is invalid or expired' },
  'invalid phone number': { code: 'invalid_phone', ar: 'رقم الموبايل مش صالح', en: 'Invalid phone number' },
  'invalid contactPhone': { code: 'invalid_phone', ar: 'رقم التواصل مش صالح', en: 'Invalid contact phone number' },
  'invalid query': { code: 'invalid_query', ar: 'البحث مش صالح', en: 'Invalid query' },
  'invalid reason': { code: 'invalid_reason', ar: 'سبب الإبلاغ مش صالح', en: 'Invalid report reason' },
  'invalid deadline': { code: 'invalid_deadline', ar: 'الموعد النهائي مش صالح', en: 'Invalid deadline' },
  'invalid status': { code: 'invalid_status', ar: 'الحالة مش صالحة', en: 'Invalid status' },
  'invalid tab': { code: 'invalid_tab', ar: 'التبويب مش صالح', en: 'Invalid tab' },
  'invalid token': { code: 'invalid_token', ar: 'الجلسة مش صالحة، سجّل دخول تاني', en: 'Invalid session, please sign in again' },
  'invalid refresh token': { code: 'invalid_refresh_token', ar: 'رمز التحديث مش صالح، سجّل دخول تاني', en: 'Invalid refresh token, please sign in again' },
  'invalid version': { code: 'invalid_version', ar: 'رقم الإصدار مش صالح', en: 'Invalid version' },
  'invalid urgency': { code: 'invalid_urgency', ar: 'درجة الاستعجال مش صالحة', en: 'Invalid urgency' },
  'missing token': { code: 'missing_token', ar: 'سجّل دخول الأول', en: 'Please sign in first' },
  'name is required': { code: 'name_required', ar: 'اكتب الاسم', en: 'Name is required' },
  'no active pledge': { code: 'no_active_pledge', ar: 'مفيش تعهد شغال على الطلب ده', en: 'There is no active pledge on this request' },
  'not your post': { code: 'not_your_post', ar: 'المنشور ده مش بتاعك', en: 'This post is not yours' },
  'not your request': { code: 'not_your_request', ar: 'الطلب ده مش بتاعك', en: 'This request is not yours' },
  'nothing to update': { code: 'nothing_to_update', ar: 'مفيش حاجة تتعدّل', en: 'There is nothing to update' },
  'password must be at least 8 characters': { code: 'weak_password', ar: 'كلمة السر لازم تبقى ٨ حروف على الأقل', en: 'Password must be at least 8 characters' },
  'phone already registered': { code: 'phone_taken', ar: 'رقم الموبايل ده متسجل قبل كده', en: 'This phone number is already registered' },
  'phone and password are required': { code: 'phone_password_required', ar: 'اكتب رقم الموبايل وكلمة السر', en: 'Phone and password are required' },
  'post not found': { code: 'post_not_found', ar: 'المنشور مش موجود', en: 'Post not found' },
  'reaction must be like, dislike or null': { code: 'invalid_reaction', ar: 'التفاعل لازم يبقى إعجاب أو عدم إعجاب أو يتشال', en: 'Reaction must be like, dislike or null' },
  'request body too large': { code: 'body_too_large', ar: 'البيانات المبعوتة كبيرة أوي', en: 'The request body is too large' },
  'request is closed': { code: 'request_closed', ar: 'الطلب ده اتقفل', en: 'This request is closed' },
  'request is not open': { code: 'request_not_open', ar: 'الطلب ده مش مفتوح', en: 'This request is not open' },
  'request not found': { code: 'request_not_found', ar: 'الطلب مش موجود', en: 'Request not found' },
  'server error': { code: 'server_error', ar: 'حصلت مشكلة في السيرفر، جرّب تاني', en: 'Server error, please try again' },
  'session expired': { code: 'session_expired', ar: 'الجلسة انتهت، سجّل دخول تاني', en: 'Your session expired, please sign in again' },
  'set your governorate in the profile first': { code: 'need_governorate', ar: 'حدد محافظتك في الملف الشخصي الأول', en: 'Set your governorate in your profile first' },
  'status can only be cancelled or fulfilled': { code: 'status_cancel_or_fulfil', ar: 'الحالة لازم تبقى ملغي أو تم', en: 'Status can only be cancelled or fulfilled' },
  'status must be donated or cancelled': { code: 'pledge_status', ar: 'الحالة لازم تبقى تم التبرع أو ملغي', en: 'Status must be donated or cancelled' },
  'too many attempts, try later': { code: 'too_many_attempts', ar: 'محاولات كتير، جرّب بعد شوية', en: 'Too many attempts, try again later' },
  'unknown hospitalId': { code: 'unknown_hospital', ar: 'المستشفى مش موجودة', en: 'Unknown hospital' },
  'unknown user': { code: 'unknown_user', ar: 'الحساب مش موجود', en: 'Unknown user' },
  'wrong current password': { code: 'wrong_current_password', ar: 'كلمة السر الحالية غلط', en: 'The current password is wrong' },
  'wrong phone or password': { code: 'wrong_credentials', ar: 'رقم الموبايل أو كلمة السر غلط', en: 'Wrong phone number or password' },
  'text is required (max 1000 characters)': { code: 'text_required', ar: 'اكتب نص (حد أقصى ١٠٠٠ حرف)', en: 'Text is required (max 1000 characters)' },
  'send { all: true } or { ids: [...] }': { code: 'invalid_read_body', ar: 'ابعت all أو ids', en: 'Send { all: true } or { ids: [...] }' },
  'content not found': { code: 'content_not_found', ar: 'الصفحة دي مش موجودة', en: 'Content not found' },
  'donation not found': { code: 'donation_not_found', ar: 'حالة التبرع مش موجودة', en: 'Donation case not found' },
  'invalid title': { code: 'invalid_title', ar: 'العنوان مش صالح', en: 'Invalid title' },
  'invalid description': { code: 'invalid_description', ar: 'الوصف مش صالح', en: 'Invalid description' },
  'invalid hospitalName': { code: 'invalid_hospital_name', ar: 'اسم المستشفى مش صالح', en: 'Invalid hospital name' },
  'invalid governorateId': { code: 'invalid_governorate', ar: 'المحافظة مش صالحة', en: 'Invalid governorate' },
  'invalid image url': { code: 'invalid_image_url', ar: 'رابط الصورة لازم يبدأ بـ https', en: 'Image URL must start with https' },
  'invalid image': { code: 'invalid_image', ar: 'الصورة مش صالحة', en: 'Invalid image' },
  'image too large': { code: 'image_too_large', ar: 'الصورة كبيرة جدًا (الحد 5 ميجابايت)', en: 'Image is too large (5 MB max)' },
  'invalid goalAmount': { code: 'invalid_goal_amount', ar: 'المبلغ المطلوب مش صالح', en: 'Invalid goal amount' },
  'invalid collectedAmount': { code: 'invalid_collected_amount', ar: 'المبلغ المتجمع مش صالح', en: 'Invalid collected amount' },
  'invalid donorsCount': { code: 'invalid_donors_count', ar: 'عدد المتبرعين مش صالح', en: 'Invalid donors count' },
  'invalid transfer details': { code: 'invalid_transfer_details', ar: 'بيانات التحويل مش صالحة', en: 'Invalid transfer details' },
  'invalid transferType': { code: 'invalid_transfer_type', ar: 'نوع الحساب مش صالح', en: 'Invalid transfer type' },
  'invalid update text': { code: 'invalid_update_text', ar: 'نص التحديث مش صالح', en: 'Invalid update text' },
  'invalid showInTicker': { code: 'invalid_show_in_ticker', ar: 'خيار الظهور في شريط المتبرعين مش صالح', en: 'Invalid ticker visibility value' },
  'invalid id': { code: 'invalid_id', ar: 'المعرّف مش صالح', en: 'Invalid id' },
  'invalid ticker enabled': { code: 'invalid_ticker_enabled', ar: 'حالة شريط المتبرعين مش صالحة', en: 'Invalid ticker enabled value' },
  'invalid ticker limit': { code: 'invalid_ticker_limit', ar: 'عدد عناصر شريط المتبرعين لازم يكون من 1 لـ 25', en: 'Ticker limit must be between 1 and 25' },
  'invalid ticker source': { code: 'invalid_ticker_source', ar: 'مصدر شريط المتبرعين مش صالح', en: 'Invalid ticker source' },
  'invalid email': { code: 'invalid_email', ar: 'البريد الإلكتروني غير صحيح', en: 'Invalid email' },
  'invalid contact message': { code: 'invalid_contact_message', ar: 'نص الرسالة غير صحيح', en: 'Invalid contact message' },
  'invalid reply': { code: 'invalid_reply', ar: 'نص الرد غير صحيح', en: 'Invalid reply' },
  'contact message not found': { code: 'contact_message_not_found', ar: 'رسالة التواصل غير موجودة', en: 'Contact message not found' },
  'route not found': { code: 'route_not_found', ar: 'العنوان ده مش موجود', en: 'Route not found' }
};

const FALLBACK: Message = {
  code: 'invalid',
  ar: 'البيانات المبعوتة مش صالحة',
  en: 'Invalid input'
};

const STATUS_FALLBACK: Record<number, Message> = {
  400: FALLBACK,
  401: { code: 'unauthorized', ar: 'سجّل دخول الأول', en: 'Please sign in' },
  403: { code: 'forbidden', ar: 'مش مسموح ليك بالعملية دي', en: 'You are not allowed to do this' },
  404: { code: 'not_found', ar: 'مش موجود', en: 'Not found' },
  409: { code: 'conflict', ar: 'العملية دي متعارضة مع الحالة الحالية', en: 'This conflicts with the current state' },
  429: { code: 'too_many_attempts', ar: 'محاولات كتير، جرّب بعد شوية', en: 'Too many attempts, try again later' },
  500: { code: 'server_error', ar: 'حصلت مشكلة في السيرفر، جرّب تاني', en: 'Server error, please try again' }
};

// رسالة الخطأ المتوافقة مع القديم + كود ثابت + رسالة بلغة المستخدم.
export function errorBody(english: string, status: number, lang: Lang) {
  const hit = CATALOG[english] || STATUS_FALLBACK[status] || FALLBACK;
  return { error: english, code: hit.code, message: hit[lang] };
}

export const MESSAGE_KEYS = Object.keys(CATALOG);

// تسميات الحالات (للواجهة): كل القيم اللي السيرفر بيرجعها كحالة أو تصنيف.
type Labels = Record<string, Record<Lang, string>>;
export const LABELS: Record<string, Labels> = {
  requestStatus: {
    open: { ar: 'مفتوح', en: 'Open' },
    fulfilled: { ar: 'تم', en: 'Fulfilled' },
    cancelled: { ar: 'ملغي', en: 'Cancelled' },
    expired: { ar: 'انتهى', en: 'Expired' }
  },
  urgency: {
    critical: { ar: 'عاجل جدًا', en: 'Critical' },
    within_24h: { ar: 'خلال ٢٤ ساعة', en: 'Within 24 hours' },
    scheduled: { ar: 'مجدول', en: 'Scheduled' }
  },
  pledgeStatus: {
    on_the_way: { ar: 'في الطريق', en: 'On the way' },
    donated: { ar: 'تم التبرع', en: 'Donated' },
    cancelled: { ar: 'ملغي', en: 'Cancelled' }
  },
  reaction: {
    like: { ar: 'إعجاب', en: 'Like' },
    dislike: { ar: 'عدم إعجاب', en: 'Dislike' }
  },
  reportReason: {
    spam: { ar: 'إعلان مزعج', en: 'Spam' },
    fake: { ar: 'معلومات مزيفة', en: 'Fake' },
    abusive: { ar: 'محتوى مسيء', en: 'Abusive' },
    sensitive_info: { ar: 'بيانات حساسة', en: 'Sensitive information' },
    other: { ar: 'سبب تاني', en: 'Other' }
  },
  requestFilter: {
    all: { ar: 'الكل', en: 'All' },
    urgent: { ar: 'عاجل', en: 'Urgent' },
    my_blood: { ar: 'فصيلتي', en: 'My blood type' },
    nearby: { ar: 'القريب', en: 'Nearby' }
  },
  mineTab: {
    all: { ar: 'الكل', en: 'All' },
    active: { ar: 'شغال', en: 'Active' },
    completed: { ar: 'مكتمل', en: 'Completed' },
    cancelled: { ar: 'ملغي', en: 'Cancelled' }
  },
  hospitalVerification: {
    verified: { ar: 'الموقع متراجع', en: 'Location reviewed' },
    unverified: { ar: 'الموقع غير مراجع', en: 'Location not reviewed' }
  }
};

export function labelsFor(lang: Lang) {
  return Object.fromEntries(
    Object.entries(LABELS).map(([group, values]) => [
      group,
      Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v[lang]]))
    ])
  );
}
