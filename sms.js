// إرسال الرسائل. مفيش مزوّد SMS متوصل لسه: لحد ما تختار واحد، الكود بيتكتب في لوج السيرفر
// (للتجربة فقط). عشان توصّل مزوّد حقيقي، بدّل جسم sendSms.
async function sendSms(phone, text) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SMS provider not configured');
  }
  console.log('[sms:dev] to ' + phone + ': ' + text);
}

module.exports = { sendSms };
