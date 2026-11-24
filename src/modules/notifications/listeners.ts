import type { Events } from '../../events';
import type { UsersService } from '../users/users.service';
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
    await notify(
      await users.notificationRecipients(e.governorateId, e.authorId),
      {
        type: 'new_request',
        postId: e.id,
        title: 'طلب دم جديد في محافظتك',
        body: e.bloodType + ' · ' + e.bagsNeeded + ' أكياس · ' + e.hospitalName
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
}
