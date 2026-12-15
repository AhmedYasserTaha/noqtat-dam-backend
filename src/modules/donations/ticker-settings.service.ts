import type { Query } from '../../db/types';

export type TickerSourcePart = 'pledges' | 'donations' | 'posts';
export type TickerSource = string;

export interface TickerSettings {
  enabled: boolean;
  limit: number;
  source: TickerSource;
  sources: TickerSourcePart[];
}

const ALL_PARTS: TickerSourcePart[] = ['pledges', 'donations', 'posts'];
const DEFAULTS: TickerSettings = {
  enabled: true,
  limit: 15,
  source: 'all',
  sources: [...ALL_PARTS]
};

export function parseTickerSources(raw: unknown): TickerSourcePart[] | null {
  if (Array.isArray(raw)) {
    const picked = ALL_PARTS.filter((part) => raw.includes(part));
    return picked.length ? picked : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'all') return [...ALL_PARTS];
  const parts = trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length || parts.some((p) => !ALL_PARTS.includes(p as TickerSourcePart))) {
    return null;
  }
  return ALL_PARTS.filter((part) => parts.includes(part));
}

function serializeSources(sources: TickerSourcePart[]): string {
  if (sources.length === ALL_PARTS.length) return 'all';
  return sources.join(',');
}

function normalize(row: Partial<Record<string, unknown>> | undefined): TickerSettings {
  const rawLimit = row?.ticker_limit;
  const limit = rawLimit == null ? NaN : Number(rawLimit);
  const sources = parseTickerSources(row?.ticker_source) ?? [...ALL_PARTS];
  return {
    enabled: typeof row?.ticker_enabled === 'boolean' ? row.ticker_enabled : DEFAULTS.enabled,
    limit: Number.isFinite(limit) && limit >= 1 ? Math.min(25, Math.floor(limit)) : DEFAULTS.limit,
    source: serializeSources(sources),
    sources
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
    async update(input: {
      enabled?: boolean;
      limit?: number;
      source?: string;
      sources?: TickerSourcePart[];
    }): Promise<TickerSettings> {
      const current = await this.get();
      const nextSources =
        (input.sources ? parseTickerSources(input.sources) : null) ??
        (input.source !== undefined ? parseTickerSources(input.source) : null) ??
        current.sources;
      const next: TickerSettings = {
        enabled: typeof input.enabled === 'boolean' ? input.enabled : current.enabled,
        limit:
          typeof input.limit === 'number' && Number.isFinite(input.limit)
            ? Math.min(25, Math.max(1, Math.floor(input.limit)))
            : current.limit,
        source: serializeSources(nextSources),
        sources: nextSources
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
