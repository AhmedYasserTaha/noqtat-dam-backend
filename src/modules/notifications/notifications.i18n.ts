import locations = require('../locations/service');
import type { Lang } from '../../i18n/messages';

// متغيرات الإشعار. أسماء المستشفى والمتبرع نص كتبه مستخدم، فبيتعرض زي ما هو ومش بيتترجم.
export interface NotificationParams {
  key:
    | 'new_request'
    | 'pledge'
    | 'pledge_update'
    | 'request_fulfilled'
    | 'request_cancelled'
    | 'new_donation'
    | 'contact_reply';
  bloodType?: string;
  hospitalName?: string;
  donationTitle?: string;
  replyPreview?: string;
  bagsNeeded?: number;
  actorName?: string;
  urgent?: boolean;
  governorateId?: string | null;
  districtId?: string | null;
}

function place(p: NotificationParams, lang: Lang) {
  const area = locations.describe(p.governorateId, p.districtId);
  return (area.district || area.governorate)?.[lang] || '';
}

export function renderNotification(
  p: NotificationParams,
  lang: Lang
): { title: string; body: string } {
  const ar = lang === 'ar';
  switch (p.key) {
    case 'new_request': {
      const where = place(p, lang);
      return {
        title: ar
          ? (p.urgent ? 'عاجل: ' : '') +
            'محتاجين متبرع ' +
            p.bloodType +
            (where ? ' في ' + where : '')
          : (p.urgent ? 'Urgent: ' : '') +
            'Donor needed ' +
            p.bloodType +
            (where ? ' in ' + where : ''),
        body: ar
          ? p.bagsNeeded +
            ' أكياس · ' +
            p.hospitalName +
            '. وصلك لأن فصيلتك مطابقة وانت متاح للتبرع في محافظتك.'
          : p.bagsNeeded +
            ' bags · ' +
            p.hospitalName +
            '. You got this because your blood type matches and you are available to donate in your governorate.'
      };
    }
    case 'pledge':
      return {
        title: ar ? 'حد هيتبرع لطلبك' : 'Someone will donate to your request',
        body: ar
          ? p.actorName +
            ' ضغط «هتبرع» على طلبك (' +
            p.bloodType +
            ' · ' +
            p.hospitalName +
            ').'
          : p.actorName +
            ' tapped "I will donate" on your request (' +
            p.bloodType +
            ' · ' +
            p.hospitalName +
            ').'
      };
    case 'pledge_update':
      return {
        title: ar ? 'متبرع سجّل إنه تبرّع' : 'A donor reported a donation',
        body: ar
          ? p.actorName +
            ' سجّل بنفسه إنه تبرّع لطلبك (' +
            p.bloodType +
            '). ده إقرار منه ومش متحقق منه.'
          : p.actorName +
            ' reported that they donated for your request (' +
            p.bloodType +
            '). This is self-reported and not verified.'
      };
    case 'request_fulfilled':
      return {
        title: ar ? 'الطلب اتقفل' : 'Request closed',
        body: ar
          ? 'صاحب الطلب سجّل إن الطلب (' +
            p.bloodType +
            ' · ' +
            p.hospitalName +
            ') اتغطى. شكرًا لتعهدك.'
          : 'The requester marked the request (' +
            p.bloodType +
            ' · ' +
            p.hospitalName +
            ') as fulfilled. Thank you for pledging.'
      };
    case 'new_donation':
      return {
        title: ar
          ? 'حالة تبرع جديدة: ' + p.donationTitle
          : 'New donation case: ' + p.donationTitle,
        body: ar
          ? p.hospitalName + '. افتح تبويب «تبرعات» لمعرفة التفاصيل.'
          : p.hospitalName + '. Open the Donations tab for details.'
      };
    case 'contact_reply':
      return {
        title: ar ? 'رد على رسالتك' : 'Reply to your message',
        body:
          p.replyPreview ||
          (ar
            ? 'تم الرد على رسالة اتصل بنا الخاصة بك.'
            : 'Support replied to your Contact Us message.')
      };
    case 'request_cancelled':
      return {
        title: ar ? 'الطلب اتلغى' : 'Request cancelled',
        body: ar
          ? 'صاحب الطلب لغى الطلب (' + p.bloodType + ' · ' + p.hospitalName + ').'
          : 'The requester cancelled the request (' +
            p.bloodType +
            ' · ' +
            p.hospitalName +
            ').'
      };
  }
}
