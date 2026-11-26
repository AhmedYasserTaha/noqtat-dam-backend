import type { Events } from '../../events';
import type { UsersService } from '../users/users.service';
import locations = require('../locations/service');
import type { NotificationParams } from './notifications.i18n';
export interface NotificationMessage {
  type: string;
  postId: number;
  title: string;
  body: string;
  params?: NotificationParams;
}
export function registerNotificationListeners(
  events: Events,
  users: Pick<UsersService, 'notificationRecipients'>,
  notify: (ids: number[], message: NotificationMessage) => Promise<void>
) {
  events.on('request.created', async (e) => {
    // نفس المركز لو محدد، وإلا نفس المحافظة، مع شرط مطابقة الفصيلة الحالي.
    const area = locations.describe(e.governorateId, e.districtId);
    const place = area.district?.ar || area.governorate?.ar || '';
    await notify(
      await users.notificationRecipients(
        e.governorateId,
        e.authorId,
        e.bloodType,
        e.districtIds === undefined ? (e.districtId ? [e.districtId] : null) : e.districtIds
      ),
      {
        type: 'new_request',
        postId: e.id,
        params: { key: 'new_request', bloodType: e.bloodType, hospitalName: e.hospitalName, bagsNeeded: e.bagsNeeded, urgent: e.urgency === 'critical', governorateId: e.governorateId, districtId: e.districtId ?? null },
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
      params: { key: 'pledge', actorName: e.actorName, bloodType: e.bloodType, hospitalName: e.hospitalName },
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
      params: { key: 'pledge_update', actorName: e.actorName, bloodType: e.bloodType },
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
      params: { key: 'request_fulfilled', bloodType: e.bloodType, hospitalName: e.hospitalName },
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
      params: { key: 'request_cancelled', bloodType: e.bloodType, hospitalName: e.hospitalName },
      title: 'الطلب اتلغى',
      body:
        'صاحب الطلب لغى الطلب (' + e.bloodType + ' · ' + e.hospitalName + ').'
    });
  });
}
