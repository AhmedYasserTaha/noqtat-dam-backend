import type { Events } from '../../events';
import type { UsersService } from '../users/users.service';
import locations = require('../locations/service');
export interface NotificationMessage {
  type: string;
  postId: number;
  title: string;
  body: string;
}
export function registerNotificationListeners(
  events: Events,
  users: Pick<UsersService, 'notificationRecipients'>,
  notify: (ids: number[], message: NotificationMessage) => Promise<void>
) {
  events.on('request.created', async (e) => {
    // بس اللي فصيلته نفس الفصيلة، ومتاح، في نفس المحافظة (نفس المركز الأول)
    const area = locations.describe(e.governorateId, e.districtId);
    const place = area.district?.ar || area.governorate?.ar || '';
    await notify(
      await users.notificationRecipients(
        e.governorateId,
        e.authorId,
        e.bloodType,
        e.districtId ?? null
      ),
      {
        type: 'new_request',
        postId: e.id,
        title:
          (e.urgency === 'critical' ? 'عاجل: ' : '') +
          'محتاجين متبرع ' +
          e.bloodType +
          (place ? ' في ' + place : ''),
        body:
          e.bagsNeeded +
          ' أكياس · ' +
          e.hospitalName +
          '. وصلك لأن فصيلتك مطابقة وانت متاح للتبرع في محافظتك.'
      }
    );
  });
  events.on('request.pledged', async (e) => {
    await notify([e.authorId], {
      type: 'pledge',
      postId: e.id,
      title: 'حد هيتبرع لطلبك',
      body:
        e.actorName +
        ' ضغط «هتبرع» على طلبك (' +
        e.bloodType +
        ' · ' +
        e.hospitalName +
        ').'
    });
  });
  events.on('request.donated', async (e) => {
    await notify([e.authorId], {
      type: 'pledge_update',
      postId: e.id,
      title: 'متبرع سجّل إنه تبرّع',
      body:
        e.actorName +
        ' سجّل بنفسه إنه تبرّع لطلبك (' +
        e.bloodType +
        '). ده إقرار منه ومش متحقق منه.'
    });
  });
  events.on('request.fulfilled', async (e) => {
    await notify(e.recipients || [], {
      type: 'request_status',
      postId: e.id,
      title: 'الطلب اتقفل',
      body:
        'صاحب الطلب سجّل إن الطلب (' +
        e.bloodType +
        ' · ' +
        e.hospitalName +
        ') اتغطى. شكرًا لتعهدك.'
    });
  });
  events.on('request.cancelled', async (e) => {
    await notify(e.recipients || [], {
      type: 'request_status',
      postId: e.id,
      title: 'الطلب اتلغى',
      body:
        'صاحب الطلب لغى الطلب (' + e.bloodType + ' · ' + e.hospitalName + ').'
    });
  });
  events.on('request.confirmed', async (e) => {
    await notify(e.recipients || [], {
      type: 'pledge_update',
      postId: e.id,
      title: 'صاحب الطلب أكّد تبرعك',
      body:
        'شكرًا ليك. صاحب الطلب (' +
        e.bloodType +
        ' · ' +
        e.hospitalName +
        ') أكّد إنك تبرعت.'
    });
  });
  events.on('request.covered', async (e) => {
    await notify([e.authorId], {
      type: 'request_status',
      postId: e.id,
      title: 'العدد المطلوب اكتمل',
      body:
        'عدد الأكياس بقى ' +
        e.bagsCollected +
        ' من ' +
        e.bagsNeeded +
        ' في طلبك (' +
        e.bloodType +
        '). لو خلصت، اقفل الطلب عشان يبطل يظهر للناس.'
    });
  });
}
