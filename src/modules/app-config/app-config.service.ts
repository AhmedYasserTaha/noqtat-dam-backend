import { z } from 'zod';
import type { Query } from '../../db/types';
import type { Lang } from '../../i18n/messages';

const semver = z
  .string({ error: 'invalid version' })
  .trim()
  .regex(/^\d+\.\d+\.\d+$/, 'invalid version');

export const appConfigUpdateSchema = z.object({
  androidMinVersion: semver.optional(),
  androidLatestVersion: semver.optional(),
  iosMinVersion: semver.optional(),
  iosLatestVersion: semver.optional(),
  minVersion: semver.optional(),
  latestVersion: semver.optional(),
  forceUpdate: z.boolean().optional(),
  androidUrl: z.string().trim().max(500).optional(),
  iosUrl: z.string().trim().max(500).optional(),
  messageAr: z.string().trim().min(1).max(500).optional(),
  messageEn: z.string().trim().min(1).max(500).optional()
});

export type AppConfigUpdate = z.infer<typeof appConfigUpdateSchema>;

interface AppConfigRow {
  id: number;
  android_min_version: string;
  android_latest_version: string;
  ios_min_version: string;
  ios_latest_version: string;
  force_update: boolean;
  android_url: string;
  ios_url: string;
  message_ar: string;
  message_en: string;
  updated_at: Date;
}

const DEFAULTS: Omit<AppConfigRow, 'id' | 'updated_at'> = {
  android_min_version: '1.0.0',
  android_latest_version: '1.0.0',
  ios_min_version: '1.0.0',
  ios_latest_version: '1.0.0',
  force_update: false,
  android_url: '',
  ios_url: '',
  message_ar: 'يتوفر تحديث جديد للتطبيق. يرجى التحديث للمتابعة.',
  message_en: 'A new version of the app is available. Please update to continue.'
};

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

export function createAppConfigService(q: Query) {
  async function readRow(): Promise<Omit<AppConfigRow, 'id' | 'updated_at'>> {
    try {
      const res = await q<AppConfigRow>(
        'SELECT * FROM app_config WHERE id = 1'
      );
      if (res.rows[0]) return res.rows[0];
    } catch {
      // Fallback to defaults if migration 011 has not been applied yet.
    }
    return DEFAULTS;
  }

  return {
    async get(
      options: { version?: string; platform?: string; lang?: Lang } = {}
    ) {
      const row = await readRow();
      const lang: Lang = options.lang === 'en' ? 'en' : 'ar';
      const platform = options.platform === 'ios' ? 'ios' : 'android';
      const minVersion =
        platform === 'ios' ? row.ios_min_version : row.android_min_version;
      const latestVersion =
        platform === 'ios'
          ? row.ios_latest_version
          : row.android_latest_version;
      const version =
        options.version && /^\d+\.\d+\.\d+$/.test(options.version.trim())
          ? options.version.trim()
          : undefined;
      const updateAvailable = version
        ? compareVersions(version, latestVersion) < 0
        : false;
      const updateRequired = version
        ? compareVersions(version, minVersion) < 0 ||
          (row.force_update && compareVersions(version, latestVersion) < 0)
        : row.force_update;
      const storeUrl =
        platform === 'ios'
          ? row.ios_url || row.android_url
          : row.android_url || row.ios_url;
      return {
        platform,
        minVersion,
        latestVersion,
        android: {
          minVersion: row.android_min_version,
          latestVersion: row.android_latest_version,
          url: row.android_url
        },
        ios: {
          minVersion: row.ios_min_version,
          latestVersion: row.ios_latest_version,
          url: row.ios_url
        },
        forceUpdate: row.force_update,
        updateAvailable,
        updateRequired,
        updateUrl: {
          android: row.android_url,
          ios: row.ios_url
        },
        storeUrl,
        message: {
          ar: row.message_ar,
          en: row.message_en
        },
        localizedMessage: lang === 'en' ? row.message_en : row.message_ar
      };
    },

    async update(input: AppConfigUpdate) {
      const current = await readRow();
      const next = {
        android_min_version:
          input.androidMinVersion ??
          input.minVersion ??
          current.android_min_version,
        android_latest_version:
          input.androidLatestVersion ??
          input.latestVersion ??
          current.android_latest_version,
        ios_min_version:
          input.iosMinVersion ?? input.minVersion ?? current.ios_min_version,
        ios_latest_version:
          input.iosLatestVersion ??
          input.latestVersion ??
          current.ios_latest_version,
        force_update: input.forceUpdate ?? current.force_update,
        android_url: input.androidUrl ?? current.android_url,
        ios_url: input.iosUrl ?? current.ios_url,
        message_ar: input.messageAr ?? current.message_ar,
        message_en: input.messageEn ?? current.message_en
      };
      await q(
        `INSERT INTO app_config (
           id, android_min_version, android_latest_version,
           ios_min_version, ios_latest_version,
           force_update, android_url, ios_url, message_ar, message_en, updated_at
         )
         VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, now())
         ON CONFLICT (id) DO UPDATE SET
           android_min_version = EXCLUDED.android_min_version,
           android_latest_version = EXCLUDED.android_latest_version,
           ios_min_version = EXCLUDED.ios_min_version,
           ios_latest_version = EXCLUDED.ios_latest_version,
           force_update = EXCLUDED.force_update,
           android_url = EXCLUDED.android_url,
           ios_url = EXCLUDED.ios_url,
           message_ar = EXCLUDED.message_ar,
           message_en = EXCLUDED.message_en,
           updated_at = now()`,
        [
          next.android_min_version,
          next.android_latest_version,
          next.ios_min_version,
          next.ios_latest_version,
          next.force_update,
          next.android_url,
          next.ios_url,
          next.message_ar,
          next.message_en
        ]
      );
      return this.get();
    }
  };
}

export type AppConfigService = ReturnType<typeof createAppConfigService>;
