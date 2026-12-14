import type { Query } from '../../db/types';
import type { Lang } from '../../i18n/messages';
import locations = require('../locations/service');
import { iso } from '../../shared/validation';
import type { TickerSettingsService, TickerSource } from './ticker-settings.service';

const TTL_MS = 60_000;
const MAX_LIMIT = 25;

interface PledgeTickerRow {
  kind: 'pledge';
  id: number;
  donor_name: string | null;
  donor_blood_type: string | null;
  donor_governorate_id: string | null;
  donor_district_id: string | null;
  request_governorate_id: string | null;
  request_district_id: string | null;
  donated_at: Date;
}
interface DonationTickerRow {
  kind: 'donation';
  id: number;
  donor_name: string | null;
  governorate_id: string | null;
  donated_at: Date;
}

export interface TickerItem {
  id: number;
  donorName: string;
  bloodType: string | null;
  city: string | null;
  donatedAt: string | null;
}

const ANONYMOUS = /^(anonymous|unknown|مجهول|غير معروف|متبرع( كريم)?|فاعل خير)$/i;

function donorName(value: string | null | undefined) {
  const name = String(value ?? '').trim();
  if (!name || ANONYMOUS.test(name)) return 'متبرع كريم';
  const parts = name.split(/\s+/);
  return parts.length === 1 ? parts[0]! : parts[0]! + ' ' + parts.at(-1)!.charAt(0) + '.';
}

function pledgeCity(row: PledgeTickerRow, lang: Lang) {
  const governorateId = row.donor_governorate_id ?? row.request_governorate_id;
  const districtId = row.donor_district_id ?? row.request_district_id;
  const place = locations.describe(governorateId, districtId);
  const district = lang === 'ar' ? place.district?.ar : place.district?.en;
  const governorate = lang === 'ar' ? place.governorate?.ar : place.governorate?.en;
  return district || governorate || null;
}

function donationCity(row: DonationTickerRow, lang: Lang) {
  const place = locations.describe(row.governorate_id, null);
  const governorate = lang === 'ar' ? place.governorate?.ar : place.governorate?.en;
  return governorate || null;
}

function normalizeLimit(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  const size = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
  return Math.min(MAX_LIMIT, Math.max(1, size));
}

export function createTickerService(q: Query, settings: TickerSettingsService) {
  const cache = new Map<
    string,
    { at: number; value: { enabled: boolean; limit: number; source: TickerSource; items: TickerItem[] } }
  >();

  async function pledges(size: number, lang: Lang): Promise<TickerItem[]> {
    const rows = await q<Omit<PledgeTickerRow, 'kind'>>(
      'SELECT pl.post_id AS id, u.name AS donor_name, u.blood_type AS donor_blood_type, ' +
        'u.governorate_id AS donor_governorate_id, u.district_id AS donor_district_id, ' +
        'p.governorate_id AS request_governorate_id, p.district_id AS request_district_id, ' +
        'pl.updated_at AS donated_at ' +
        "FROM pledges pl JOIN posts p ON p.id = pl.post_id AND p.type = 'blood_request' " +
        'JOIN users u ON u.id = pl.donor_id ' +
        "WHERE pl.status = 'donated' AND pl.show_in_ticker = true " +
        'ORDER BY pl.updated_at DESC, pl.post_id DESC LIMIT $1',
      [size]
    );
    return rows.rows.map((row) => ({
      id: row.id,
      donorName: donorName(row.donor_name),
      bloodType: row.donor_blood_type,
      city: pledgeCity({ ...row, kind: 'pledge' }, lang),
      donatedAt: iso(row.donated_at)
    }));
  }

  async function donations(size: number, lang: Lang): Promise<TickerItem[]> {
    const rows = await q<Omit<DonationTickerRow, 'kind'>>(
      'SELECT r.id, u.name AS donor_name, c.governorate_id, r.created_at AS donated_at ' +
        'FROM donation_receipts r ' +
        'JOIN donation_cases c ON c.id = r.donation_id ' +
        'JOIN users u ON u.id = r.user_id ' +
        'WHERE c.show_in_ticker = true ' +
        'ORDER BY r.created_at DESC, r.id DESC LIMIT $1',
      [size]
    );
    return rows.rows.map((row) => ({
      id: row.id,
      donorName: donorName(row.donor_name),
      bloodType: null,
      city: donationCity({ ...row, kind: 'donation' }, lang),
      donatedAt: iso(row.donated_at)
    }));
  }

  return {
    async recent(limit: string | undefined, lang: Lang) {
      const cfg = await settings.get();
      const size = Math.min(cfg.limit, normalizeLimit(limit, cfg.limit));
      const key = `${lang}:${cfg.source}:${size}:${cfg.enabled ? '1' : '0'}`;
      const hit = cache.get(key);
      if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
      let items: TickerItem[] = [];
      if (cfg.enabled) {
        if (cfg.source === 'pledges') items = await pledges(size, lang);
        else if (cfg.source === 'donations') items = await donations(size, lang);
        else {
          const [p, d] = await Promise.all([pledges(size, lang), donations(size, lang)]);
          items = [...p, ...d]
            .sort((a, b) => String(b.donatedAt || '').localeCompare(String(a.donatedAt || '')) || b.id - a.id)
            .slice(0, size);
        }
      }
      const value = { enabled: cfg.enabled, limit: cfg.limit, source: cfg.source, items };
      cache.set(key, { at: Date.now(), value });
      return value;
    },
    invalidate() {
      cache.clear();
    }
  };
}
export type TickerService = ReturnType<typeof createTickerService>;
