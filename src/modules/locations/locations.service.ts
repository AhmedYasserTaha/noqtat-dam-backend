import { z } from 'zod';
import type { Query } from '../../db/types';
import { ConflictError, NotFoundError } from '../../errors';
import {
  seedDistricts,
  seedGovernorates,
  syncLocations,
  type District,
  type Governorate
} from './service';

const codeId = z
  .string({ error: 'invalid id' })
  .trim()
  .min(2, 'invalid id')
  .max(32, 'invalid id')
  .regex(/^[A-Za-z0-9_-]+$/, 'invalid id');

const label = z
  .string({ error: 'invalid name' })
  .trim()
  .min(1, 'invalid name')
  .max(120, 'invalid name');

export const governorateCreateSchema = z.object({
  id: codeId,
  ar: label,
  en: label
});

export const governorateUpdateSchema = z.object({
  ar: label,
  en: label
});

export const districtCreateSchema = z.object({
  id: codeId,
  governorateId: codeId,
  ar: label,
  en: label
});

export const districtUpdateSchema = z.object({
  governorateId: codeId.optional(),
  ar: label,
  en: label
});

export function createLocationsService(q: Query) {
  let ready: Promise<void> | null = null;

  async function refreshCache() {
    const [govRes, distRes] = await Promise.all([
      q<{ id: string; ar: string; en: string }>(
        'SELECT id, ar, en FROM governorates ORDER BY id ASC'
      ),
      q<{ id: string; governorate_id: string; ar: string; en: string }>(
        'SELECT id, governorate_id, ar, en FROM districts ORDER BY id ASC'
      )
    ]);
    const govs: Governorate[] = govRes.rows;
    const dists: District[] = distRes.rows.map((r) => ({
      id: r.id,
      governorateId: r.governorate_id,
      ar: r.ar,
      en: r.en
    }));
    syncLocations(govs, dists);
    return { govs, dists };
  }

  async function ensureSeeded() {
    if (!ready) {
      ready = (async () => {
        try {
          const count = Number(
            (await q<{ n: string }>('SELECT count(*) AS n FROM governorates'))
              .rows[0]!.n
          );
          if (count === 0) {
            for (const g of seedGovernorates) {
              await q(
                'INSERT INTO governorates (id, ar, en) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING',
                [g.id, g.ar, g.en]
              );
            }
            for (const d of seedDistricts) {
              await q(
                'INSERT INTO districts (id, governorate_id, ar, en) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
                [d.id, d.governorateId, d.ar, d.en]
              );
            }
          }
          await refreshCache();
        } catch {
          // Allow fallback to in-memory seed if migration 013 hasn't run yet.
          ready = null;
        }
      })();
    }
    await ready;
  }

  return {
    ensureSeeded,

    async listGovernorates() {
      await ensureSeeded();
      try {
        const res = await q<{ id: string; ar: string; en: string }>(
          'SELECT id, ar, en FROM governorates ORDER BY id ASC'
        );
        return res.rows;
      } catch {
        return seedGovernorates;
      }
    },

    async adminListGovernorates() {
      const govs = await this.listGovernorates();
      const [distRes, hospRes, reqRes] = await Promise.all([
        q<{ governorate_id: string; n: string }>(
          'SELECT governorate_id, count(*) AS n FROM districts GROUP BY governorate_id'
        ).catch(() => ({ rows: [] })),
        q<{ governorate_id: string; n: string }>(
          'SELECT governorate_id, count(*) AS n FROM hospitals GROUP BY governorate_id'
        ).catch(() => ({ rows: [] })),
        q<{ governorate_id: string; n: string }>(
          "SELECT governorate_id, count(*) AS n FROM posts WHERE type = 'blood_request' AND status = 'open' AND (deadline IS NULL OR deadline > $1) GROUP BY governorate_id",
          [new Date()]
        ).catch(() => ({ rows: [] }))
      ]);
      const dMap = new Map(distRes.rows.map((r) => [r.governorate_id, Number(r.n)]));
      const hMap = new Map(hospRes.rows.map((r) => [r.governorate_id, Number(r.n)]));
      const rMap = new Map(reqRes.rows.map((r) => [r.governorate_id, Number(r.n)]));
      return govs.map((g) => ({
        ...g,
        districtsCount: dMap.get(g.id) ?? 0,
        hospitalsCount: hMap.get(g.id) ?? 0,
        openRequestsCount: rMap.get(g.id) ?? 0
      }));
    },

    async listDistricts(governorateId: string) {
      await ensureSeeded();
      try {
        const res = await q<{
          id: string;
          governorate_id: string;
          ar: string;
          en: string;
        }>(
          'SELECT id, governorate_id, ar, en FROM districts WHERE governorate_id = $1 ORDER BY id ASC',
          [governorateId]
        );
        return res.rows.map((r) => ({
          id: r.id,
          governorateId: r.governorate_id,
          ar: r.ar,
          en: r.en
        }));
      } catch {
        return seedDistricts.filter((d) => d.governorateId === governorateId);
      }
    },

    async createGovernorate(input: z.infer<typeof governorateCreateSchema>) {
      await ensureSeeded();
      try {
        await q(
          'INSERT INTO governorates (id, ar, en) VALUES ($1, $2, $3)',
          [input.id, input.ar, input.en]
        );
      } catch (err) {
        if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
          throw new ConflictError('invalid id');
        }
        throw err;
      }
      await refreshCache();
      return input;
    },

    async updateGovernorate(
      id: string,
      input: z.infer<typeof governorateUpdateSchema>
    ) {
      await ensureSeeded();
      const res = await q<{ id: string; ar: string; en: string }>(
        'UPDATE governorates SET ar = $2, en = $3 WHERE id = $1 RETURNING id, ar, en',
        [id, input.ar, input.en]
      );
      if (!res.rows[0]) throw new NotFoundError('invalid governorateId');
      await refreshCache();
      return res.rows[0];
    },

    async deleteGovernorate(id: string) {
      await ensureSeeded();
      const res = await q('DELETE FROM governorates WHERE id = $1', [id]);
      if (!res.rowCount) throw new NotFoundError('invalid governorateId');
      await refreshCache();
      return { ok: true };
    },

    async createDistrict(input: z.infer<typeof districtCreateSchema>) {
      await ensureSeeded();
      const gov = await q('SELECT id FROM governorates WHERE id = $1', [
        input.governorateId
      ]);
      if (!gov.rows[0]) throw new NotFoundError('invalid governorateId');
      try {
        await q(
          'INSERT INTO districts (id, governorate_id, ar, en) VALUES ($1, $2, $3, $4)',
          [input.id, input.governorateId, input.ar, input.en]
        );
      } catch (err) {
        if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
          throw new ConflictError('invalid id');
        }
        throw err;
      }
      await refreshCache();
      return input;
    },

    async updateDistrict(
      id: string,
      input: z.infer<typeof districtUpdateSchema>
    ) {
      await ensureSeeded();
      const res = await q<{
        id: string;
        governorate_id: string;
        ar: string;
        en: string;
      }>(
        input.governorateId
          ? 'UPDATE districts SET governorate_id = $2, ar = $3, en = $4 WHERE id = $1 RETURNING id, governorate_id, ar, en'
          : 'UPDATE districts SET ar = $2, en = $3 WHERE id = $1 RETURNING id, governorate_id, ar, en',
        input.governorateId
          ? [id, input.governorateId, input.ar, input.en]
          : [id, input.ar, input.en]
      );
      if (!res.rows[0]) throw new NotFoundError('invalid id');
      await refreshCache();
      return {
        id: res.rows[0].id,
        governorateId: res.rows[0].governorate_id,
        ar: res.rows[0].ar,
        en: res.rows[0].en
      };
    },

    async deleteDistrict(id: string) {
      await ensureSeeded();
      const res = await q('DELETE FROM districts WHERE id = $1', [id]);
      if (!res.rowCount) throw new NotFoundError('invalid id');
      await refreshCache();
      return { ok: true };
    }
  };
}

export type LocationsService = ReturnType<typeof createLocationsService>;
