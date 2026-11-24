const locations = require('../modules/locations/service');
const { iso } = require('./validation');

function publicUser(u) {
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
    createdAt: iso(u.created_at),
  };
}

// open + عدّى الميعاد = expired (بتتحسب وقت القراءة، مش مخزّنة)
function effectiveStatus(p, now = new Date()) {
  if (p.status === 'open' && p.deadline && new Date(p.deadline) <= now) return 'expired';
  return p.status;
}

function requestOut(p, ctx) {
  const { viewerId, counts, myPledge } = ctx;
  const isAuthor = p.author_id === viewerId;
  const contactVisible = isAuthor || (myPledge && ['on_the_way', 'donated'].includes(myPledge));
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
    hospitalName: p.hospital_name,
    governorateId: p.governorate_id,
    districtId: p.district_id,
    ...locations.describe(p.governorate_id, p.district_id),
    urgency: p.urgency,
    deadline: iso(p.deadline),
    notes: p.notes,
    status: effectiveStatus(p),
    isVerified: p.is_verified,
    contactVisible: Boolean(contactVisible),
    contactPhone: contactVisible ? p.contact_phone : null,
    myPledgeStatus: myPledge || null,
    createdAt: iso(p.created_at),
  };
}

function postOut(p, ctx = {}) {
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
    createdAt: iso(p.created_at),
  };
}

module.exports = { publicUser, effectiveStatus, requestOut, postOut };
