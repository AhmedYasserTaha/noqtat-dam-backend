import type { NotificationMessage } from '../notifications/notifications.types';
import type { RequestsService } from '../requests/requests.service';
import type { FollowupsRepository } from './followups.repository';

const HOUR = 3600 * 1000;
// أقصى عدد تذكيرات لكل طلب، وأقل فاصل بينهم، عشان صاحب الطلب ميتزنقش
export const MAX_REMINDERS = 3;
export const MIN_GAP_HOURS = 24;
// إقرار المتبرع لازم يفضل من غير تأكيد الفترة دي قبل ما نفكّر صاحب الطلب تاني
export const UNCONFIRMED_AFTER_HOURS = 12;
// طلب محدّش عدّل فيه الفترة دي بيتفكّر صاحبه
export const IDLE_AFTER_HOURS = 24;

export function createFollowupsService(
  repository: FollowupsRepository,
  requests: Pick<RequestsService, 'openForFollowup'>,
  notify: (ids: number[], message: NotificationMessage) => Promise<void>
) {
  return {
    // بيتشغّل كل شوية من السيرفر. بيبعت تذكير واحد بس لكل طلب في الدورة، وبيرجّع عددهم.
    async run(now = new Date()) {
      let sent = 0;
      const states = new Map(
        (await repository.states()).map((row) => [row.post_id, row])
      );
      for (const open of await requests.openForFollowup()) {
        const state = states.get(open.id);
        const c = {
          ...open,
          reminder_count: state?.reminder_count ?? null,
          last_reminded_at: state?.last_reminded_at ?? null
        };
        if ((c.reminder_count ?? 0) >= MAX_REMINDERS) continue;
        if (
          c.last_reminded_at &&
          now.getTime() - new Date(c.last_reminded_at).getTime() <
            MIN_GAP_HOURS * HOUR
        )
          continue;
        const base = c.blood_type + ' · ' + c.hospital_name;
        const remaining = c.bags_needed - c.bags_collected;
        const unconfirmed = Number(c.unconfirmed);
        const idleSince = new Date(c.updated_at ?? c.created_at).getTime();
        let message: NotificationMessage | null = null;
        if (c.deadline && new Date(c.deadline).getTime() <= now.getTime()) {
          message = {
            type: 'request_status',
            postId: c.id,
            title: 'طلبك عدّى ميعاده',
            body:
              'طلب (' +
              base +
              ') عدّى ميعاده ولسه مفتوح. اقفله لو خلص أو عدّل الميعاد لو لسه محتاج.'
          };
        } else if (remaining <= 0) {
          message = {
            type: 'request_status',
            postId: c.id,
            title: 'العدد المطلوب اكتمل',
            body:
              'طلب (' +
              base +
              ') عدده اكتمل ولسه مفتوح. اقفله عشان يبطل يظهر للناس.'
          };
        } else if (
          unconfirmed > 0 &&
          c.oldest_unconfirmed &&
          now.getTime() - new Date(c.oldest_unconfirmed).getTime() >=
            UNCONFIRMED_AFTER_HOURS * HOUR
        ) {
          message = {
            type: 'pledge_update',
            postId: c.id,
            title: unconfirmed + ' متبرع سجّلوا تبرعهم',
            body:
              'ده إقرار منهم ومش متحقق منه. أكّد اللي اتأكدت منه عشان العدد يتحدّث، وباقي ' +
              remaining +
              ' من ' +
              c.bags_needed +
              ' (' +
              base +
              ').'
          };
        } else if (now.getTime() - idleSince >= IDLE_AFTER_HOURS * HOUR) {
          message = {
            type: 'request_status',
            postId: c.id,
            title: 'لسه محتاج متبرعين؟',
            body:
              'طلب (' +
              base +
              ') باقي فيه ' +
              remaining +
              ' من ' +
              c.bags_needed +
              '. حدّث عدد الأكياس أو اقفل الطلب لو اتغطى.'
          };
        }
        if (!message) continue;
        // بنسجّل التذكير قبل الإرسال: لو الإرسال فشل مبنكررش على نفس الطلب كل دورة
        await repository.mark(c.id, now);
        await notify([c.author_id], message);
        sent++;
      }
      return sent;
    }
  };
}
export type FollowupsService = ReturnType<typeof createFollowupsService>;
