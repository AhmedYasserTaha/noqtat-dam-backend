// إشعارات FCM. من غير إعداد Firebase Admin ده بيبقى no-op (الإشعارات بتتسجل في صندوق
// الإشعارات جوه التطبيق بس). عشان يشتغل فعلًا:
//   1) npm install (بيثبّت firebase-admin كـ optionalDependency)
//   2) حط FIREBASE_SERVICE_ACCOUNT_JSON (محتوى ملف service account كامل) أو
//      GOOGLE_APPLICATION_CREDENTIALS (مسار الملف) في البيئة.
// الكود ده متجرّب بـ mock بس، مش على Firebase حقيقي.
export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, string | number>;
}
export interface PushSender {
  send(tokens: string[], message: PushMessage): Promise<string[]>;
}
let cached: PushSender | null | undefined;

export function createPush(
  env: NodeJS.ProcessEnv = process.env,
  log: Pick<Console, 'log' | 'error'> = console
): PushSender | null {
  if (cached !== undefined && env === process.env) return cached;
  let sender: PushSender | null = null;
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON || env.GOOGLE_APPLICATION_CREDENTIALS) {
    try {
      // Firebase remains optional: a missing SDK must not prevent inbox-only startup.
      const { cert, applicationDefault, initializeApp, getApps } = require(
        'firebase-admin/app'
      ) as typeof import('firebase-admin/app');
      const { getMessaging } = require(
        'firebase-admin/messaging'
      ) as typeof import('firebase-admin/messaging');
      const credential = env.FIREBASE_SERVICE_ACCOUNT_JSON
        ? cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON))
        : applicationDefault();
      const app =
        getApps().find((item) => item.name === 'noqtat-push') ||
        initializeApp({ credential }, 'noqtat-push');
      const messaging = getMessaging(app);
      sender = {
        // بيرجّع التوكنات اللي FCM قال إنها مش صالحة عشان نمسحها
        async send(tokens, { title, body, data = {} }) {
          const dead: string[] = [];
          for (let i = 0; i < tokens.length; i += 500) {
            const chunk = tokens.slice(i, i + 500);
            const res = await messaging.sendEachForMulticast({
              tokens: chunk,
              notification: { title, body },
              data: Object.fromEntries(
                Object.entries(data).map(([k, v]) => [k, String(v)])
              ),
              android: { priority: 'high' }
            });
            res.responses.forEach((r, idx) => {
              const code = r.error && r.error.code;
              if (
                code === 'messaging/registration-token-not-registered' ||
                code === 'messaging/invalid-registration-token'
              ) {
                if (chunk[idx]) dead.push(chunk[idx]);
              }
            });
          }
          return dead;
        }
      };
      log.log('[push] FCM enabled');
    } catch (err) {
      log.error(
        '[push] FCM setup failed, push disabled: ' +
          (err instanceof Error ? err.message : String(err))
      );
    }
  } else {
    log.log(
      '[push] FCM not configured: notifications go to the in-app inbox only'
    );
  }
  if (env === process.env) cached = sender;
  return sender;
}
