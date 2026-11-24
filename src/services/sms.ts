// إرسال الرسائل. اختار المزوّد بـ SMS_PROVIDER:
//   (فاضي)  تجربة: الكود بيتكتب في لوج السيرفر (مش متاح في production)
//   twilio  بيحتاج TWILIO_ACCOUNT_SID و TWILIO_AUTH_TOKEN و TWILIO_FROM (رقم أو Sender ID).
//           ده حساب مدفوع عند Twilio ولازم تتأكد إنه بيبعت لأرقام مصر. الكود مش متجرّب على Twilio حقيقي.
// مزوّد تاني؟ ضيف فرع جديد هنا. أي فشل بيرمي Error والسيرفر بيسجله من غير ما يكشف إن الرقم مسجّل.
export async function sendSms(
  phone: string,
  text: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
) {
  const provider = (env.SMS_PROVIDER || '').toLowerCase();
  if (provider === 'twilio') {
    const {
      TWILIO_ACCOUNT_SID: sid,
      TWILIO_AUTH_TOKEN: token,
      TWILIO_FROM: from
    } = env;
    if (!sid || !token || !from)
      throw new Error('twilio is not fully configured');
    const e164 = '+2' + phone; // الرقم متخزن 01xxxxxxxxx
    const res = await fetchImpl(
      'https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Messages.json',
      {
        method: 'POST',
        headers: {
          authorization:
            'Basic ' + Buffer.from(sid + ':' + token).toString('base64'),
          'content-type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
          To: e164,
          From: from,
          Body: text
        }).toString()
      }
    );
    if (!res.ok) throw new Error('twilio responded ' + res.status);
    return;
  }
  if (provider) throw new Error('unknown SMS_PROVIDER: ' + provider);
  if (env.NODE_ENV === 'production')
    throw new Error('SMS provider not configured');
  console.log('[sms:dev] to ' + phone + ': ' + text);
}
