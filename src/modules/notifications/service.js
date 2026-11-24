const { createPush } = require('../../services/push');
function createNotifications(q, options = {}) {
  const push = options.push !== undefined ? options.push : createPush();

  // شغل في الخلفية (الإشعارات). app.locals.settle() بيستنّاها في الاختبارات.
  const pending = new Set();
  const background = (promise) => {
    const p = promise.catch((err) => console.error('background task failed', err.message)).finally(() => pending.delete(p));
    pending.add(p);
  };
  const settle = async () => { while (pending.size) await Promise.all([...pending]); };

  // يخزّن إشعار لكل مستخدم في userIds وبعدين يبعت FCM لو متفعّل. أخطاء الإرسال مبتوقفش الطلب.
  async function notify(userIds, { type, postId = null, title, body }) {
    if (!userIds.length) return;
    for (const id of userIds) {
      await q('INSERT INTO notifications (user_id, type, post_id, title, body) VALUES ($1,$2,$3,$4,$5)', [id, type, postId, title, body]);
    }
    if (!push) return;
    const list = userIds.map(Number).filter(Number.isInteger).join(',');
    const t = await q(`SELECT fcm_token FROM users WHERE id IN (${list}) AND notifications_enabled = true AND fcm_token IS NOT NULL`);
    const tokens = [...new Set(t.rows.map((r) => r.fcm_token))];
    if (!tokens.length) return;
    const dead = await push.send(tokens, { title, body, data: { type, postId: postId ?? '' } });
    for (const token of dead || []) await q('UPDATE users SET fcm_token = NULL WHERE fcm_token = $1', [token]);
  }

  return { background, notify, settle };
}
module.exports = { createNotifications };
