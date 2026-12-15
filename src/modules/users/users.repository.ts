import type { Query } from '../../db/types';
import type { UserRow } from './users.types';
export function createUsersRepository(q: Query) {
  return {
    async create(
      data: Pick<
        UserRow,
        | 'name'
        | 'phone'
        | 'password_hash'
        | 'blood_type'
        | 'governorate_id'
        | 'district_id'
      >,
      query = q
    ) {
      return (
        await query<UserRow>(
          'INSERT INTO users (name,phone,password_hash,blood_type,governorate_id,district_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
          [
            data.name,
            data.phone,
            data.password_hash,
            data.blood_type,
            data.governorate_id,
            data.district_id
          ]
        )
      ).rows[0]!;
    },
    async count() {
      return Number(
        (await q<{ n: string }>('SELECT count(*) AS n FROM users')).rows[0]!.n
      );
    },
    async matchingIds(search: string) {
      return (
        await q<{ id: number }>('SELECT id FROM users WHERE name ILIKE $1', [
          '%' + search + '%'
        ])
      ).rows.map((row) => row.id);
    },
    async adminList(
      search: string,
      before?: string,
      limit = 25,
      offset?: number
    ) {
      const params: unknown[] = [];
      let where = ' WHERE 1=1';
      if (search) {
        params.push('%' + search + '%');
        where += ' AND (name ILIKE $1 OR phone ILIKE $1)';
      }
      if (before) {
        params.push(before);
        where += ' AND id < $' + params.length;
      }
      const paging =
        ' LIMIT ' +
        (limit + 1) +
        (offset === undefined ? '' : ' OFFSET ' + offset);
      return (
        await q<UserRow>(
          'SELECT id,name,phone,blood_type,governorate_id,district_id,is_available,donations_count,avatar_url,created_at FROM users' +
            where +
            ' ORDER BY id DESC' +
            paging,
          params
        )
      ).rows;
    },
    async adminCount(search: string) {
      const params: unknown[] = [];
      let where = ' WHERE 1=1';
      if (search) {
        params.push('%' + search + '%');
        where += ' AND (name ILIKE $1 OR phone ILIKE $1)';
      }
      return Number(
        (
          await q<{ n: string }>('SELECT count(*) AS n FROM users' + where, params)
        ).rows[0]!.n
      );
    },
    async find(id: number, query = q) {
      return (
        (await query<UserRow>('SELECT * FROM users WHERE id = $1', [id]))
          .rows[0] || null
      );
    },
    async byPhone(phone: string, query = q) {
      return (
        (await query<UserRow>('SELECT * FROM users WHERE phone = $1', [phone]))
          .rows[0] || null
      );
    },
    async update(id: number, data: Partial<UserRow>, query = q) {
      const keys = Object.keys(data) as (keyof UserRow)[];
      return (
        await query<UserRow>(
          'UPDATE users SET ' +
            keys.map((key, i) => key + ' = $' + (i + 1)).join(', ') +
            ' WHERE id = $' +
            (keys.length + 1) +
            ' RETURNING *',
          [...keys.map((key) => data[key]), id]
        )
      ).rows[0]!;
    },
    async claimToken(token: string, id: number, query = q) {
      await query(
        'UPDATE users SET fcm_token = NULL WHERE fcm_token = $1 AND id <> $2',
        [token, id]
      );
    },
    async password(
      id: number,
      hash: string,
      version: number | undefined,
      query = q
    ) {
      const params: unknown[] = [hash, id];
      if (version !== undefined) params.push(version);
      return (
        (
          await query<{ id: number }>(
            'UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2' +
              (version !== undefined ? ' AND token_version = $3' : '') +
              ' RETURNING id',
            params
          )
        ).rows.length > 0
      );
    },
    async remove(id: number, query = q) {
      await query('DELETE FROM users WHERE id = $1', [id]);
    },
    async tokens(ids: number[], query = q) {
      if (!ids.length) return [];
      const users = (
        await query<UserRow>(
          'SELECT * FROM users WHERE id IN (' +
            ids.map((_, i) => '$' + (i + 1)).join(',') +
            ') AND notifications_enabled = true AND fcm_token IS NOT NULL',
          ids
        )
      ).rows;
      return [
        ...new Set(
          users
            .map((user) => user.fcm_token)
            .filter((token): token is string => !!token)
        )
      ];
    },
    async clearToken(token: string, query = q) {
      await query('UPDATE users SET fcm_token = NULL WHERE fcm_token = $1', [
        token
      ]);
    },
    async byIds(ids: number[], query = q) {
      if (!ids.length) return [];
      return (
        await query<UserRow>(
          'SELECT * FROM users WHERE id IN (' +
            ids.map((_, i) => '$' + (i + 1)).join(',') +
            ')',
          ids
        )
      ).rows;
    },
    // نفس الفصيلة والمركز لو محدد، وإلا نفس المحافظة، مع استبعاد غير المتاحين.
    async notifiable(limit: number, query = q) {
      return (
        await query<{ id: number }>(
          'SELECT id FROM users WHERE notifications_enabled = true ORDER BY id LIMIT $1',
          [limit]
        )
      ).rows.map((row) => row.id);
    },
    async recipients(
      governorateId: string,
      authorId: number,
      bloodType: string,
      districtIds: string[] | null,
      query = q
    ) {
      return (
        await query<{ id: number }>(
          'SELECT id FROM users WHERE governorate_id = $1 AND blood_type = $3 AND is_available = true AND notifications_enabled = true AND id <> $2' +
            (districtIds?.length ? ' AND district_id IN (' + districtIds.map((_, i) => '$' + (i + 4)).join(',') + ')' : '') + ' ORDER BY id',
          [governorateId, authorId, bloodType, ...(districtIds ?? [])]
        )
      ).rows.map((row) => row.id);
    }
  };
}
