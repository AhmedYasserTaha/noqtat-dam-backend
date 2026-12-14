import {
  pageMeta,
  pageOffset,
  parsePage,
  parsePageNumber,
  toPaged,
  wantsPage,
  type PageInput
} from '../../shared/pagination';
import type { Query, Transaction } from '../../db/types';
import type { Events, RequestEvent } from '../../events';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from '../../errors';
import { requestOut, effectiveStatus } from '../../shared/serializers';
import { iso } from '../../shared/validation';
import { describe as requireLocation } from '../locations/service';
import type { HospitalsService } from '../hospitals/hospitals.service';
import type { HospitalRow } from '../hospitals/hospitals.types';
import type { UserRow } from '../users/users.types';
import type { UsersService } from '../users/users.service';
import type { RequestsRepository } from './requests.repository';
import type {
  RequestBody,
  RequestUpdate,
  RequestQuery
} from './requests.schema';
import type { MyPledgesQuery } from './requests.schema';
import { validateLocation } from './requests.schema';
import type { RequestRow, RequestWrite } from './requests.types';
export interface RequestDependencies {
  repository: RequestsRepository;
  users: Pick<UsersService, 'byIds' | 'notificationRecipients' | 'matchingIds'>;
  hospitals: Pick<HospitalsService, 'byIds' | 'find'>;
  transaction: Transaction;
  events: Events;
  hiddenIds(userId: number): Promise<number[]>;
  removeReports(id: number, query: Query): Promise<void>;
  removeNotifications(id: number, query: Query): Promise<void>;
  invalidateTicker?: () => void;
}
export function createRequestsService(deps: RequestDependencies) {
  const { repository: r, users, transaction, events } = deps;
  async function requireRequest(id: string | number, query?: Query) {
    const row = await r.find(id, query);
    if (!row) throw new NotFoundError('request not found');
    return row;
  }
  const author = (row: RequestRow, user: UserRow) => {
    if (row.author_id !== user.id) throw new ForbiddenError('not your request');
  };
  const event = (
    row: RequestRow,
    user: UserRow,
    recipients?: number[]
  ): RequestEvent => ({
    id: row.id,
    authorId: row.author_id,
    actorId: user.id,
    actorName: user.name,
    bloodType: row.blood_type,
    bagsNeeded: row.bags_needed,
    hospitalName: row.hospital_name,
    governorateId: row.governorate_id,
    districtId: row.district_id ?? undefined,
    districtIds: row.district_ids === undefined ? (row.district_id ? [row.district_id] : null) : row.district_ids,
    urgency: row.urgency,
    bagsCollected: row.bags_collected,
    recipients
  });
  async function decorate(rows: RequestRow[], viewerId: number) {
    const [authors, allPledges, linked] = await Promise.all([
      users.byIds([...new Set(rows.map((row) => row.author_id))]),
      r.pledgesFor(rows.map((row) => row.id)),
      deps.hospitals.byIds([
        ...new Set(
          rows.flatMap((row) => (row.hospital_id ? [row.hospital_id] : []))
        )
      ])
    ]);
    const directory = new Map(linked.map((h) => [h.id, h]));
    const names = new Map(authors.map((user) => [user.id, user.name]));
    return Promise.all(
      rows.map(async (row) => {
        const pledges = allPledges.filter(
          (pledge) => pledge.post_id === row.id
        );
        const counts: Record<number, Record<string, number>> = { [row.id]: {} };
        for (const pledge of pledges) {
          const group = counts[row.id]!;
          // donated = إقرار من المتبرع بس، مش بيغيّر عدد الأكياس
          group[pledge.status] = (group[pledge.status] || 0) + 1;
        }
        return requestOut(
          { ...row, author_name: names.get(row.author_id) || '' },
          {
            viewerId,
            counts,
            myPledge: pledges.find((p) => p.donor_id === viewerId)?.status,
            hospital: row.hospital_id ? directory.get(row.hospital_id) : null
          }
        );
      })
    );
  }
  async function get(id: string | number, user: UserRow) {
    return (await decorate([await requireRequest(id)], user.id))[0]!;
  }
  async function pickHospital(body: RequestUpdate, current?: RequestRow) {
    const id =
      body.hospitalId !== undefined ? body.hospitalId : current?.hospital_id;
    if (id === null || id === undefined) return null;
    const hospital = await deps.hospitals.find(id);
    if (body.hospitalId && (!hospital || !hospital.is_active))
      throw new ValidationError('unknown hospitalId');
    return hospital;
  }
  function write(
    body: RequestUpdate,
    current?: RequestRow,
    hospital: HospitalRow | null = null
  ): RequestWrite {
    const out: RequestWrite = {};
    if (body.bloodType !== undefined) out.blood_type = body.bloodType;
    if (body.bagsNeeded !== undefined) {
      if (current && body.bagsNeeded < current.bags_collected)
        throw new ValidationError('bagsNeeded is below bags already collected');
      out.bags_needed = body.bagsNeeded;
    }
    if (body.bagsCollected !== undefined) {
      if (
        body.bagsCollected < 0 ||
        body.bagsCollected > (body.bagsNeeded ?? current?.bags_needed ?? 0)
      )
        throw new ValidationError(
          'bagsCollected must be between 0 and bagsNeeded'
        );
      out.bags_collected = body.bagsCollected;
    }
    if (body.hospitalId !== undefined) out.hospital_id = body.hospitalId;
    if (body.hospitalName !== undefined) {
      out.hospital_name = body.hospitalName;
      // اسم مكتوب بإيد اليوزر بدل مستشفى من الدليل: الربط القديم يتشال
      if (body.hospitalId === undefined && current?.hospital_id)
        out.hospital_id = null;
    }
    if (body.hospitalId && hospital) out.hospital_name = hospital.name_ar;
    if (!current && !out.hospital_name)
      throw new ValidationError('hospitalName or hospitalId is required');
    if (body.hospitalId === null && body.hospitalName === undefined && current)
      out.hospital_name = current.hospital_name;
    if (
      !current ||
      body.governorateId !== undefined ||
      body.districtId !== undefined
    ) {
      const g = body.governorateId ?? current?.governorate_id;
      const d = body.districtId !== undefined ? body.districtId :
        (body.governorateId !== undefined ? null : current?.district_id ?? null);
      if (!g) throw new ValidationError('governorateId is required');
      const error = validateLocation(g, d);
      if (error) throw new ValidationError(error);
      out.governorate_id = g;
      out.district_id = d;
    }
    const governorate = out.governorate_id ?? current?.governorate_id;
    let targets = body.districtIds !== undefined
      ? [...new Set(body.districtIds ?? [])]
      : body.districtId !== undefined
        ? (body.districtId ? [body.districtId] : [])
        : current?.district_ids === undefined
          ? (current?.district_id ? [current.district_id] : [])
          : current.district_ids ?? [];
    if (body.districtIds !== undefined && body.districtId !== undefined &&
        (body.districtId === null ? targets.length !== 0 : targets.length !== 1 || targets[0] !== body.districtId))
      throw new ValidationError('invalid query');
    for (const district of targets) {
      const error = validateLocation(governorate!, district);
      if (error) throw new ValidationError(error);
    }
    out.district_ids = targets.length ? targets : null;
    const finalHospitalId =
      out.hospital_id !== undefined ? out.hospital_id : current?.hospital_id;
    const finalGovernorate = out.governorate_id ?? current?.governorate_id;
    if (
      finalHospitalId &&
      hospital &&
      hospital.governorate_id !== finalGovernorate
    )
      throw new ValidationError('hospital is not in this governorate');
    if (body.urgency !== undefined) out.urgency = body.urgency;
    if (body.deadline !== undefined)
      out.deadline = body.deadline === null ? null : new Date(body.deadline);
    const urgency = body.urgency ?? current?.urgency;
    const deadline =
      body.deadline !== undefined ? out.deadline : current?.deadline;
    if (urgency === 'scheduled' && !deadline)
      throw new ValidationError(
        'deadline is required when urgency is scheduled'
      );
    if (
      !current &&
      out.deadline &&
      out.deadline.getTime() < Date.now() - 5 * 60000
    )
      throw new ValidationError('deadline is in the past');
    if (body.contactPhone !== undefined) out.contact_phone = body.contactPhone;
    if (body.notes !== undefined) out.notes = body.notes?.trim() || null;
    if (body.status !== undefined) out.status = body.status;
    return out;
  }
  return {
    decorate,
    find: r.find,
    async home(user: UserRow) {
      const rows = await r.home(user, await deps.hiddenIds(user.id));
      return {
        requests: await decorate(rows.recent, user.id),
        closestUrgentRequest: rows.urgent.length
          ? (await decorate(rows.urgent, user.id))[0]!
          : null
      };
    },
    count: r.count,
    openForFollowup: r.openForFollowup,
    async adminList(
      search: string,
      before: string | undefined,
      status = 'all',
      limit = 25,
      offset?: number,
      governorateId?: string
    ) {
      const authors = search ? await users.matchingIds(search) : [];
      const rows = await r.adminList(
        search,
        before,
        status,
        authors,
        limit,
        offset,
        governorateId
      );
      const accounts = await users.byIds([
        ...new Set(rows.map((row) => row.author_id))
      ]);
      return rows.map((row) => ({
        ...row,
        author_name:
          accounts.find((account) => account.id === row.author_id)?.name || ''
      }));
    },
    async adminCount(
      search: string,
      status = 'all',
      governorateId?: string
    ) {
      const authors = search ? await users.matchingIds(search) : [];
      return r.adminCount(search, status, authors, governorateId);
    },
    async cleanupUser(userId: number, query: Query) {
      await r.removeDonor(userId, query);
      for (const row of await r.owned(userId, query)) {
        await deps.removeNotifications(row.id, query);
        await deps.removeReports(row.id, query);
        await r.remove(row.id, query);
      }
    },
    async donations(userId: number, input: PageInput = {}) {
      const page = wantsPage(input) ? parsePage(input) : undefined;
      const [rows, total] = page
        ? await Promise.all([r.donations(userId, page), r.countDonations(userId)])
        : [await r.donations(userId), undefined];
      const paged = page ? toPaged(rows, page, total) : null;
      const view = (paged ? paged.items : rows).map((row) => ({
        requestId: row.id,
        selfReported: true,
        donatedAt: iso(row.donated_at),
        bloodType: row.blood_type,
        hospitalName: row.hospital_name,
        ...requireLocation(row.governorate_id, row.district_id)
      }));
      return paged ? { ...paged, items: view } : view;
    },
    async create(body: RequestBody, user: UserRow) {
      const out = write(body, undefined, await pickHospital(body));
      const id = await transaction((query) => r.create(user.id, out, query));
      const row = await requireRequest(id);
      events.emit('request.created', event(row, user));
      return get(id, user);
    },
    async list(input: RequestQuery, user: UserRow) {
      if (input.filter === 'nearby' && !user.governorate_id)
        throw new ValidationError('set your governorate in the profile first');
      const before =
        input.before && !input.cursor ? await r.find(input.before) : null;
      if (input.before && !input.cursor && !before)
        throw new ValidationError('invalid before');
      const limit = Math.min(
        Math.max(parseInt(input.limit || '', 10) || 20, 1),
        50
      );
      const page = parsePageNumber(input.page);
      const offset = input.page === undefined ? undefined : pageOffset(page, limit);
      const hidden = await deps.hiddenIds(user.id);
      const authors = input.search ? await users.matchingIds(input.search) : [];
      const [rows, total] = await Promise.all([
        r.list(input, user, hidden, before, offset, authors),
        r.countList(input, user, hidden, authors)
      ]);
      const last = rows.at(-1);
      return {
        items: await decorate(rows, user.id),
        nextCursor:
          rows.length === limit && last
            ? (last.urgency === 'critical' ? '0-' : '1-') + last.id
            : null,
        nextBefore: rows.length === limit && last ? last.id : null,
        pagination: pageMeta(total, page, limit)
      };
    },
    async myPledges(input: MyPledgesQuery, user: UserRow) {
      const page = parsePage(input);
      const [rows, total] = await Promise.all([
        r.myPledges(user.id, input.status, page),
        r.countMyPledges(user.id, input.status)
      ]);
      const paged = toPaged(rows, page, total);
      const requests = await decorate(paged.items, user.id);
      return {
        ...paged,
        items: paged.items.map((row, index) => ({
          status: row.pledge_status,
          createdAt: iso(row.pledge_created_at),
          updatedAt: iso(row.pledge_updated_at),
          request: requests[index]!
        }))
      };
    },
    async mine(tab: string, user: UserRow, input: PageInput = {}) {
      if (!wantsPage(input))
        return { items: await decorate(await r.mine(user.id, tab), user.id) };
      const page = parsePage(input);
      const [rows, total] = await Promise.all([
        r.mine(user.id, tab, page),
        r.countMine(user.id, tab)
      ]);
      const paged = toPaged(rows, page, total);
      return { ...paged, items: await decorate(paged.items, user.id) };
    },
    get,
    async update(id: string, body: RequestUpdate, user: UserRow) {
      const row = await requireRequest(id);
      author(row, user);
      if (row.status !== 'open') throw new ConflictError('request is closed');
      const out = write(body, row, await pickHospital(body, row));
      if (!Object.keys(out).length)
        throw new ValidationError('nothing to update');
      const active = await transaction(async (query) => {
        await r.update(row.id, out, query);
        const active = (await r.pledges(row.id, query))
          .filter((p) => p.status === 'on_the_way')
          .map((p) => p.donor_id);
        if (body.status === 'cancelled') await r.cancelPledges(row.id, query);
        return active;
      });
      if (body.status === 'fulfilled' || body.status === 'cancelled')
        events.emit(
          body.status === 'fulfilled'
            ? 'request.fulfilled'
            : 'request.cancelled',
          event(row, user, active)
        );
      return get(row.id, user);
    },
    async remove(id: string, user: UserRow) {
      const row = await requireRequest(id);
      author(row, user);
      await transaction(async (query) => {
        await deps.removeNotifications(row.id, query);
        await deps.removeReports(row.id, query);
        await r.remove(row.id, query);
      });
      return { ok: true };
    },
    async pledges(id: string, user: UserRow, input: PageInput = {}) {
      const row = await requireRequest(id);
      author(row, user);
      const page = wantsPage(input) ? parsePage(input) : undefined;
      const [fetched, total] = page
        ? await Promise.all([r.pledgesPage(row.id, page), r.countPledges(row.id)])
        : [await r.pledges(row.id), undefined];
      const paged = page ? toPaged(fetched, page, total) : null;
      const pledges = paged ? paged.items : fetched;
      const donors = await users.byIds(pledges.map((p) => p.donor_id));
      const view = pledges.map((p) => {
        const donor = donors.find((d) => d.id === p.donor_id)!;
        return {
          donorId: p.donor_id,
          donorName: donor.name,
          donorPhone: donor.phone,
          bloodType: donor.blood_type,
          status: p.status,
          createdAt: iso(p.created_at),
          updatedAt: iso(p.updated_at)
        };
      });
      return paged ? { ...paged, items: view } : view;
    },
    async pledge(id: string, user: UserRow) {
      const row = await requireRequest(id);
      if (row.author_id === user.id)
        throw new ForbiddenError('cannot pledge to your own request');
      if (effectiveStatus(row) !== 'open')
        throw new ConflictError('request is not open');
      await transaction(async (query) => {
        const existing = await r.pledge(row.id, user.id, query);
        if (existing && existing.status !== 'cancelled')
          throw new ConflictError('already pledged');
        await r.savePledge(row.id, user.id, !!existing, query);
      });
      events.emit('request.pledged', event(row, user));
      return get(row.id, user);
    },
    async changePledge(
      id: string,
      status: string,
      user: UserRow,
      showInTicker?: boolean
    ) {
      const row = await requireRequest(id);
      if (
        !(await transaction((query) =>
          r.changePledge(row.id, user.id, status, showInTicker, query)
        ))
      )
        throw new ConflictError('no active pledge');
      if (status === 'donated') {
        events.emit('request.donated', event(row, user));
        deps.invalidateTicker?.();
      }
      return get(row.id, user);
    }
  };
}
export type RequestsService = ReturnType<typeof createRequestsService>;
