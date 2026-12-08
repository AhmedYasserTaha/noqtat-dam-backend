import type { Express } from 'express';
import { labelsFor, langOf, MESSAGE_KEYS, errorBody } from '../../i18n/messages';
import type { AppConfigService } from '../app-config/app-config.service';

// عام: تسميات الحالات + كل رسائل الأخطاء بالعربي والإنجليزي + إعدادات التحديث الإجباري.
export function mountMeta(app: Express, appConfig?: AppConfigService) {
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
  if (appConfig) {
    const handleForceUpdate = async (
      req: Parameters<Parameters<Express['get']>[1]>[0],
      res: Parameters<Parameters<Express['get']>[1]>[1]
    ) => {
      const version =
        typeof req.query.version === 'string' ? req.query.version : undefined;
      const platform =
        typeof req.query.platform === 'string' ? req.query.platform : undefined;
      res.json(
        await appConfig.get({ version, platform, lang: langOf(req) })
      );
    };
    app.get('/force-update', handleForceUpdate);
    app.get('/meta/app-config', handleForceUpdate);
  }
}
