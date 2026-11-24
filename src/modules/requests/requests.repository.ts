import type { Query } from '../../db/types';
import type { RequestRow, RequestWrite, PledgeRow } from './requests.types';
import type { RequestQuery } from './requests.schema';
import type { UserRow } from '../users/users.types';
export function createRequestsRepository(q: Query) {
  const select = "SELECT p.* FROM posts p WHERE p.type = 'blood_request'";
  return {
    async pledgesFor(ids: number[]) {
      if (!ids.length) return [];
      return (
        await q<PledgeRow>(
          'SELECT * FROM pledges WHERE post_id IN (' +
            ids.map((_, i) => '$' + (i + 1)).join(',') +
            ')',
          ids
        )
      ).rows;
    },
    async home(user: UserRow, hidden: number[]) {
      const params: unknown[] = [new Date()];
      let where =
        " AND status = 'open' AND (deadline IS NULL OR deadline > $1)";
      if (hidden.length)
        where +=
          ' AND id NOT IN (' +
          hidden
            .map((id) => {
              params.push(id);
              return '$' + params.length;
            })
            .join(',') +
          ')';
      const recent = (
        await q<RequestRow>(
          select + where + ' ORDER BY id DESC LIMIT 10',
          params
        )
      ).rows;
      const urgentParams = [...params];
      if (user.governorate_id) {
        urgentParams.push(user.governorate_id);
        where += ' AND governorate_id = $' + urgentParams.length;
      }
      const urgent = (
        await q<RequestRow>(
          select + where + " AND urgency = 'critical' ORDER BY id DESC LIMIT 1",
          urgentParams
        )
      ).rows;
      return { recent, urgent };
    },
    async count(status?: string) {
      const params: unknown[] = [];
      let where = '';
      if (status === 'open') {
        params.push(new Date());
        where = " AND status = 'open' AND (deadline IS NULL OR deadline > $1)";
      } else if (status) {
        params.push(status);
        where = ' AND status = $1';
      }
      return Number(
        (
          await q<{ n: string }>(
            "SELECT count(*) AS n FROM posts WHERE type = 'blood_request'" +
              where,
            params
          )
        ).rows[0]!.n
      );
    },
    async adminList(
      search: string,
      before: string | undefined,
      status: string,
      authors: number[]
    ) {
      const params: unknown[] = [];
      let where = '';
      if (search) {
        params.push('%' + search + '%');
        let clause = 'hospital_name ILIKE $1';
        if (authors.length)
          clause +=
            ' OR author_id IN (' +
            authors
              .map((id) => {
                params.push(id);
                return '$' + params.length;
              })
              .join(',') +
            ')';
        where += ' AND (' + clause + ')';
      }
      if (status !== 'all') {
        if (status === 'open' || status === 'expired') {
          params.push(new Date());
          where +=
            status === 'open'
              ? " AND status = 'open' AND (deadline IS NULL OR deadline > $" +
                params.length +
                ')'
              : " AND status = 'open' AND deadline IS NOT NULL AND deadline <= $" +
                params.length;
        } else {
          params.push(status);
          where += ' AND status = $' + params.length;
        }
      }
      if (before) {
        params.push(before);
        where += ' AND id < $' + params.length;
      }
      return (
        await q<RequestRow>(
          "SELECT * FROM posts WHERE type = 'blood_request'" +
            where +
            ' ORDER BY id DESC LIMIT 26',
          params
        )
      ).rows;
    },
    // الطلبات المفتوحة + إقرارات التبرع اللي لسه من غير تأكيد (للتذكيرات)
    async openForFollowup(query = q) {
      const posts = (
        await query<RequestRow>(
          select + " AND p.status = 'open' ORDER BY p.id LIMIT 500"
        )
      ).rows;
      if (!posts.length) return [];
      const pending = (
        await query<{
          post_id: number;
          unconfirmed: string | number;
          oldest: Date;
        }>(
          "SELECT post_id, count(*) AS unconfirmed, min(updated_at) AS oldest FROM pledges WHERE status = 'donated' AND confirmed_at IS NULL GROUP BY post_id"
        )
      ).rows;
      const byPost = new Map(pending.map((row) => [row.post_id, row]));
      return posts.map((post) => ({
        ...post,
        unconfirmed: Number(byPost.get(post.id)?.unconfirmed ?? 0),
        oldest_unconfirmed: byPost.get(post.id)?.oldest ?? null
      }));
    },
    async owned(userId: number, query = q) {
      return (
        await query<RequestRow>(select + ' AND p.author_id = $1', [userId])
      ).rows;
    },
    async removeDonor(userId: number, query = q) {
      await query('DELETE FROM pledges WHERE donor_id = $1', [userId]);
    },
    async donations(userId: number, query = q) {
      return (
        await query<
          RequestRow & { donated_at: Date; confirmed_at: Date | null }
        >(
          "SELECT p.*, pl.updated_at AS donated_at, pl.confirmed_at AS confirmed_at FROM pledges pl JOIN posts p ON p.id = pl.post_id WHERE pl.donor_id = $1 AND pl.status = 'donated' ORDER BY pl.updated_at DESC LIMIT 100",
          [userId]
        )
      ).rows;
    },
    async find(id: string | number, query = q) {
      if (!/^\d+$/.test(String(id))) return null;
      return (
        (await query<RequestRow>(select + ' AND p.id = $1', [id])).rows[0] ||
        null
      );
    },
    async create(authorId: number, data: RequestWrite, query = q) {
      const keys = Object.keys(data) as (keyof RequestWrite)[];
      const values = keys.map((key) => data[key]);
      return (
        await query<{ id: number }>(
          'INSERT INTO posts (author_id,type,' +
            keys.join(',') +
            ') VALUES ($1,$2,' +
            keys.map((_, i) => '$' + (i + 3)).join(',') +
            ') RETURNING id',
          [authorId, 'blood_request', ...values]
        )
      ).rows[0]!.id;
    },
    async update(id: number, data: RequestWrite, query = q) {
      const keys = Object.keys(data) as (keyof RequestWrite)[];
      await query(
        'UPDATE posts SET ' +
          keys.map((key, i) => key + ' = $' + (i + 1)).join(', ') +
          (keys.includes('bags_collected')
            ? ', count_edited_at = CASE WHEN bags_collected <> $' +
              (keys.indexOf('bags_collected') + 1) +
              ' THEN now() ELSE count_edited_at END'
            : '') +
          ', updated_at = now() WHERE id = $' +
          (keys.length + 1),
        [...keys.map((key) => data[key]), id]
      );
    },
    async remove(id: number, query = q) {
      await query('DELETE FROM pledges WHERE post_id = $1', [id]);
      await query(
        "DELETE FROM posts WHERE id = $1 AND type = 'blood_request'",
        [id]
      );
    },
    async pledges(id: number, query = q) {
      return (
        await query<PledgeRow>(
          'SELECT * FROM pledges WHERE post_id = $1 ORDER BY created_at',
          [id]
        )
      ).rows;
    },
    async pledge(id: number, userId: number, query = q) {
      return (
        (
          await query<PledgeRow>(
            'SELECT * FROM pledges WHERE post_id = $1 AND donor_id = $2',
            [id, userId]
          )
        ).rows[0] || null
      );
    },
    async savePledge(id: number, userId: number, existing: boolean, query = q) {
      if (existing)
        await query(
          "UPDATE pledges SET status = 'on_the_way', updated_at = now() WHERE post_id = $1 AND donor_id = $2",
          [id, userId]
        );
      else
        await query(
          "INSERT INTO pledges (post_id,donor_id,status) VALUES ($1,$2,'on_the_way')",
          [id, userId]
        );
    },
    async changePledge(id: number, userId: number, status: string, query = q) {
      return (
        (
          await query<{ donor_id: number }>(
            "UPDATE pledges SET status = $1, updated_at = now() WHERE post_id = $2 AND donor_id = $3 AND status = 'on_the_way' RETURNING donor_id",
            [status, id, userId]
          )
        ).rows.length > 0
      );
    },
    // صاحب الطلب بيأكد إن المتبرع تبرّع فعلًا. مرة واحدة بس لكل متبرع.
    // الكشف عن حالة التأكيد: هل التأكيد هيزوّد العدد ولا صاحب الطلب كان حاسب المتبرع بإيده
    async pledgeCountState(id: number, donorId: number, query = q) {
      const row = (
        await query<{
          status: string;
          confirmed_at: Date | null;
          updated_at: Date;
          count_edited_at: Date | null;
        }>(
          'SELECT pl.status, pl.confirmed_at, pl.updated_at, p.count_edited_at FROM pledges pl JOIN posts p ON p.id = pl.post_id WHERE pl.post_id = $1 AND pl.donor_id = $2',
          [id, donorId]
        )
      ).rows[0];
      if (!row) return null;
      const alreadyCounted =
        row.status === 'donated' &&
        !!row.count_edited_at &&
        new Date(row.count_edited_at).getTime() >=
          new Date(row.updated_at).getTime();
      return { ...row, adds: !row.confirmed_at && !alreadyCounted };
    },
    // صاحب الطلب بيأكد إن المتبرع تبرّع فعلًا. مرة واحدة بس لكل متبرع.
    async confirmPledge(id: number, donorId: number, query = q) {
      return (
        (
          await query<{ donor_id: number }>(
            "UPDATE pledges SET status = 'donated', confirmed_at = now(), updated_at = now() WHERE post_id = $1 AND donor_id = $2 AND confirmed_at IS NULL AND status IN ('on_the_way','donated') RETURNING donor_id",
            [id, donorId]
          )
        ).rows.length > 0
      );
    },
    // بيزوّد عدد الأكياس واحد، ومش بيعدّي المطلوب
    async addCollected(id: number, query = q) {
      return (
        await query<{ bags_collected: number; bags_needed: number }>(
          'UPDATE posts SET bags_collected = CASE WHEN bags_collected < bags_needed THEN bags_collected + 1 ELSE bags_collected END, updated_at = now() WHERE id = $1 RETURNING bags_collected, bags_needed',
          [id]
        )
      ).rows[0]!;
    },
    async current(id: number, query = q) {
      return (
        await query<{ bags_collected: number; bags_needed: number }>(
          'SELECT bags_collected, bags_needed FROM posts WHERE id = $1',
          [id]
        )
      ).rows[0]!;
    },
    async cancelPledges(id: number, query = q) {
      await query(
        "UPDATE pledges SET status = 'cancelled', updated_at = now() WHERE post_id = $1 AND status = 'on_the_way'",
        [id]
      );
    },
    async mine(userId: number, tab: string, query = q) {
      const params: unknown[] = [userId];
      if (tab === 'active' || tab === 'cancelled') params.push(new Date());
      const cond =
        tab === 'all'
          ? '1=1'
          : tab === 'active'
            ? "p.status = 'open' AND (p.deadline IS NULL OR p.deadline > $2)"
            : tab === 'completed'
              ? "p.status = 'fulfilled'"
              : "(p.status = 'cancelled' OR (p.status = 'open' AND p.deadline IS NOT NULL AND p.deadline <= $2))";
      return (
        await query<RequestRow>(
          select +
            ' AND p.author_id = $1 AND ' +
            cond +
            ' ORDER BY p.id DESC LIMIT 100',
          params
        )
      ).rows;
    },
    async list(
      input: RequestQuery,
      user: UserRow,
      hidden: number[],
      before: RequestRow | null,
      query = q
    ) {
      const params: unknown[] = [new Date()];
      let where =
        " AND p.status = 'open' AND (p.deadline IS NULL OR p.deadline > $1)";
      const add = (sql: string, value: unknown) => {
        params.push(value);
        where += sql.replace('?', '$' + params.length);
      };
      if (hidden.length) {
        const slots = hidden.map((id) => {
          params.push(id);
          return '$' + params.length;
        });
        where += ' AND p.id NOT IN (' + slots.join(',') + ')';
      }
      if (input.filter === 'urgent') where += " AND p.urgency = 'critical'";
      if (input.filter === 'my_blood')
        add(' AND p.blood_type = ?', user.blood_type);
      if (input.filter === 'nearby') {
        add(' AND p.governorate_id = ?', user.governorate_id);
        if (user.district_id && input.scope === 'district')
          add(' AND p.district_id = ?', user.district_id);
      }
      if (input.bloodType !== undefined)
        add(' AND p.blood_type = ?', input.bloodType);
      if (input.governorateId !== undefined)
        add(' AND p.governorate_id = ?', input.governorateId);
      if (input.districtId !== undefined)
        add(' AND p.district_id = ?', input.districtId);
      const rank = "(CASE WHEN p.urgency = 'critical' THEN 0 ELSE 1 END)";
      if (input.cursor) {
        const [priority, id] = input.cursor.split('-');
        params.push(Number(priority), Number(id));
        where +=
          ' AND (' +
          rank +
          ' > $' +
          (params.length - 1) +
          ' OR (' +
          rank +
          ' = $' +
          (params.length - 1) +
          ' AND p.id < $' +
          params.length +
          '))';
      } else if (before) {
        if (before.urgency === 'critical')
          add(" AND (p.urgency <> 'critical' OR p.id < ?)", before.id);
        else {
          where += " AND p.urgency <> 'critical'";
          add(' AND p.id < ?', before.id);
        }
      }
      const limit = Math.min(
        Math.max(parseInt(input.limit || '', 10) || 20, 1),
        50
      );
      return (
        await query<RequestRow>(
          select + where + ' ORDER BY ' + rank + ', p.id DESC LIMIT ' + limit,
          params
        )
      ).rows;
    }
  };
}
export type RequestsRepository = ReturnType<typeof createRequestsRepository>;
