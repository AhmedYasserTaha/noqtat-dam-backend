import locations = require('../modules/locations/service');
import { iso } from './validation';
import type { UserRow } from '../modules/users/users.types';
import { dataCredit } from '../modules/hospitals/hospitals.credit';
import type { HospitalRow } from '../modules/hospitals/hospitals.types';
import type { RequestRow } from '../modules/requests/requests.types';
export interface PostRow {
  id: number;
  author_id: number;
  author_name: string;
  text: string;
  created_at: Date;
}
interface RequestContext {
  viewerId: number;
  counts: Record<number, Record<string, number>>;
  myPledge?: string;
  hospital?: HospitalRow | null;
}
interface PostContext {
  viewerId?: number;
  counts?: Record<number, Record<string, number>>;
  mine?: Record<number, string>;
}

function publicUser(u: UserRow) {
  return {
    id: u.id,
    name: u.name,
    phone: u.phone,
    bloodType: u.blood_type,
    governorateId: u.governorate_id,
    districtId: u.district_id,
    ...locations.describe(u.governorate_id, u.district_id),
    isAvailable: u.is_available,
    notificationsEnabled: u.notifications_enabled,
    lastDonationAt: iso(u.last_donation_at),
    donationsCount: u.donations_count,
    avatarUrl: u.avatar_url ?? null,
    createdAt: iso(u.created_at)
  };
}

// open + عدّى الميعاد = expired (بتتحسب وقت القراءة، مش مخزّنة)
function effectiveStatus(
  p: Pick<RequestRow, 'status' | 'deadline'>,
  now = new Date()
) {
  if (p.status === 'open' && p.deadline && new Date(p.deadline) <= now)
    return 'expired';
  return p.status;
}

function requestOut(p: RequestRow, ctx: RequestContext) {
  const { viewerId, counts, myPledge, hospital } = ctx;
  const isAuthor = p.author_id === viewerId;
  const contactVisible =
    isAuthor || (myPledge && ['on_the_way', 'donated'].includes(myPledge));
  const c = counts[p.id] || {};
  return {
    id: p.id,
    authorId: p.author_id,
    authorName: p.author_name,
    isMine: isAuthor,
    bloodType: p.blood_type,
    bagsNeeded: p.bags_needed,
    bagsCollected: p.bags_collected,
    onTheWayCount: c.on_the_way || 0,
    // إقرارات المتبرعين (مش متحققة). bagsCollected هو رقم صاحب الطلب بس، ومبيتغيّرش بيهم.
    selfReportedDonatedCount: c.donated || 0,
    hospitalName: p.hospital_name,
    hospitalId: p.hospital_id ?? null,
    // إحداثيات المستشفى من الدليل، أو null لو الطلب قديم/مكتوب بالاسم بس
    hospitalLocation: hospital
      ? {
          latitude: hospital.latitude,
          longitude: hospital.longitude,
          isVerified: hospital.verified_at !== null,
          dataCredit: dataCredit(hospital.source)
        }
      : null,
    governorateId: p.governorate_id,
    districtId: p.district_id,
    districtIds: p.district_ids === undefined ? (p.district_id ? [p.district_id] : null) : p.district_ids,
    districts: (p.district_ids === undefined ? (p.district_id ? [p.district_id] : []) : p.district_ids ?? [])
      .map(id => locations.describe(p.governorate_id, id).district),
    ...locations.describe(p.governorate_id, p.district_id),
    urgency: p.urgency,
    deadline: iso(p.deadline),
    notes: p.notes,
    status: effectiveStatus(p),
    isVerified: p.is_verified,
    contactVisible: Boolean(contactVisible),
    contactPhone: contactVisible ? p.contact_phone : null,
    myPledgeStatus: myPledge || null,
    createdAt: iso(p.created_at)
  };
}

function postOut(p: PostRow, ctx: PostContext = {}) {
  const { viewerId, counts = {}, mine = {} } = ctx;
  const c = counts[p.id] || {};
  return {
    id: p.id,
    authorId: p.author_id,
    authorName: p.author_name,
    isMine: viewerId !== undefined && p.author_id === viewerId,
    text: p.text,
    likes: c.like || 0,
    dislikes: c.dislike || 0,
    myReaction: mine[p.id] || null,
    createdAt: iso(p.created_at)
  };
}

export { publicUser, effectiveStatus, requestOut, postOut };
