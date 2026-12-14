import type { Query } from '../../db/types';

export type TickerSource = 'all' | 'pledges' | 'donations';

export interface TickerSettings {
  enabled: boolean;
  limit: number;
  source: TickerSource;
}

const DEFAULTS: TickerSettings = { enabled: true, limit: 15, source: 'all' };

function normalize(row: Partial<Record<string, unknown>> | undefined): TickerSettings {
  const source = row?.ticker_source;
  const rawLimit = row?.ticker_limit;
  const limit = rawLimit == null ? NaN : Number(rawLimit);
  return {
    enabled: typeof row?.ticker_enabled === 'boolean' ? row.ticker_enabled : DEFAULTS.enabled,
    limit: Number.isFinite(limit) && limit >= 1 ? Math.min(25, Math.floor(limit)) : DEFAULTS.limit,
    source: source === 'pledges' || source === 'donations' || source === 'all' ? source : DEFAULTS.source
  };
}

export function createTickerSettingsService(q: Query) {
  return {
    async get(): Promise<TickerSettings> {
      try {
        const res = await q<{ ticker_enabled: boolean; ticker_limit: number; ticker_source: string }>(
          'SELECT ticker_enabled, ticker_limit, ticker_source FROM app_config WHERE id = 1'
        );
        if (!res.rows[0]) return DEFAULTS;
        return normalize(res.rows[0] as unknown as Record<string, unknown>);
      } catch {
        return DEFAULTS;
      }
    },
    async update(input: Partial<TickerSettings>): Promise<TickerSettings> {
      const current = await this.get();
      const next: TickerSettings = {
        enabled: typeof input.enabled === 'boolean' ? input.enabled : current.enabled,
        limit:
          typeof input.limit === 'number' && Number.isFinite(input.limit)
            ? Math.min(25, Math.max(1, Math.floor(input.limit)))
            : current.limit,
        source:
          input.source === 'all' || input.source === 'pledges' || input.source === 'donations'
            ? input.source
            : current.source
      };
      await q(
        `INSERT INTO app_config (id, ticker_enabled, ticker_limit, ticker_source, updated_at)
         VALUES (1, $1, $2, $3, now())
         ON CONFLICT (id) DO UPDATE SET
           ticker_enabled = EXCLUDED.ticker_enabled,
           ticker_limit = EXCLUDED.ticker_limit,
           ticker_source = EXCLUDED.ticker_source,
           updated_at = now()`,
        [next.enabled, next.limit, next.source]
      );
      return next;
    }
  };
}

export type TickerSettingsService = ReturnType<typeof createTickerSettingsService>;
