import type { Express } from 'express';
import { labelsFor, langOf, MESSAGE_KEYS, errorBody } from '../../i18n/messages';

// عام: تسميات الحالات + كل رسائل الأخطاء بالعربي والإنجليزي، علشان الواجهة تترجم أي حالة.
export function mountMeta(app: Express) {
  app.get('/meta/labels', (req, res) => {
    const lang = langOf(req);
    res.json({ lang, labels: labelsFor(lang) });
  });
  app.get('/meta/messages', (req, res) => {
    const lang = langOf(req);
    res.json({
      lang,
      messages: MESSAGE_KEYS.map((key) => {
        const { code, message } = errorBody(key, 400, lang);
        return { error: key, code, message };
      })
    });
  });
}
