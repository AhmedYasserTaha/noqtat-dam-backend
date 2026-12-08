const el = id => document.getElementById(id);
let current = null;
let cache = [];
async function call(method, path, body) {
  const token = sessionStorage.getItem('adminToken');
  if (!token) throw new Error('سجّل دخول الأدمن من الداش بورد أولًا.');
  const response = await fetch(path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'حصلت مشكلة. حاول تاني.');
  return data;
}
const say = (text, isError = false) => { const message = el('message'); message.textContent = text; message.className = text ? (isError ? 'err' : 'ok') : ''; };
const cell = (text, label) => { const td = document.createElement('td'); td.textContent = text; if (label) td.dataset.label = label; return td; };
const statusCell = (status) => {
  const td = document.createElement('td');
  td.dataset.label = 'الحالة';
  const badge = document.createElement('span');
  badge.className = status === 'active' ? 'badge badge-open' : 'badge badge-fulfilled';
  badge.textContent = status === 'active' ? 'نشطة' : 'مكتملة';
  td.append(badge); return td;
};
const progressCell = (d) => {
  const percent = d.goalAmount ? Math.round((d.collectedAmount / d.goalAmount) * 100) : 0;
  const td = document.createElement('td');
  td.dataset.label = 'التحصيل';
  const amount = document.createElement('div'); amount.className = 'donation-amount';
  amount.textContent = d.collectedAmount.toLocaleString('en-US') + ' / ' + d.goalAmount.toLocaleString('en-US');
  const share = document.createElement('span'); share.className = 'donation-percent'; share.textContent = percent + '%';
  amount.append(share);
  const track = document.createElement('div'); track.className = 'donation-progress' + (percent >= 100 ? ' is-complete' : '');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-valuenow', String(Math.min(percent, 100)));
  const fill = document.createElement('span'); fill.style.width = Math.min(percent, 100) + '%';
  track.append(fill);
  td.append(amount, track); return td;
};
const receiptCell = (d) => {
  const td = document.createElement('td');
  td.dataset.label = 'إيصالات التحويل';
  const receipts = d.receipts || [];
  if (!receipts.length) { td.textContent = '—'; return td; }
  const wrap = document.createElement('div'); wrap.className = 'receipt-stack';
  for (const r of receipts.slice(0, 3)) {
    const link = document.createElement('a');
    link.href = r.imageUrl; link.target = '_blank'; link.rel = 'noopener';
    const img = document.createElement('img');
    img.src = r.imageUrl; img.alt = 'إيصال تحويل'; img.className = 'receipt-thumb'; img.loading = 'lazy';
    link.append(img); wrap.append(link);
  }
  wrap.append(Object.assign(document.createElement('span'), { className: 'receipt-count', textContent: receipts.length > 3 ? '+' + (receipts.length - 3) : '' }));
  td.append(wrap); return td;
};
function button(label, handler, cls) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = cls || 'secondary'; b.onclick = handler; return b;
}
async function refresh() {
  try {
    const data = await call('GET', '/admin/api/donations?limit=100');
    cache = data.items;
    el('list-count').textContent = cache.length + ' حالة';
    el('rows').replaceChildren();
    for (const d of cache) {
      const tr = document.createElement('tr');
      tr.append(cell(d.title, 'العنوان'), cell(d.hospitalName, 'المستشفى'), progressCell(d), cell(d.donorsCount.toLocaleString('en-US'), 'المتبرعون'), receiptCell(d), statusCell(d.status));
      const td = document.createElement('td');
      td.dataset.label = 'إجراءات';
      const actions = document.createElement('div'); actions.className = 'row-actions';
      actions.append(button('تعديل', () => edit(d)), button('حذف', () => remove(d), 'secondary danger-btn'));
      td.append(actions); tr.append(td); el('rows').append(tr);
    }
    if (!cache.length) { const tr = document.createElement('tr'); const td = cell('لا توجد حالات بعد.', '—'); td.colSpan = 7; tr.append(td); el('rows').append(tr); }
  } catch (error) { say(error.message, true); }
}
function fill(d) {
  el('title').value = d?.title || ''; el('hospital').value = d?.hospitalName || ''; el('governorate').value = d?.governorateId || '';
  el('goal').value = d?.goalAmount || ''; el('collected').value = d?.collectedAmount ?? 0; el('donors').value = d?.donorsCount ?? 0;
  el('image').value = d?.imageUrl || ''; el('report').value = d?.reportImageUrl || '';
  el('transfer-type').value = d?.transferType || 'bank';
  el('transfer-label').value = d?.transferLabel || ''; el('transfer-number').value = d?.transferNumber || '';
  el('status').value = d?.status || 'active'; el('description').value = d?.description || '';
}
function loadReceipts(receipts) {
  const box = el('receipts'); box.replaceChildren();
  const items = receipts || [];
  for (const r of items) {
    const card = document.createElement('a');
    card.className = 'receipt-card'; card.href = r.imageUrl; card.target = '_blank'; card.rel = 'noopener';
    const img = document.createElement('img'); img.src = r.imageUrl; img.alt = 'إيصال تحويل'; img.loading = 'lazy';
    const date = document.createElement('span'); date.textContent = new Date(r.createdAt).toLocaleDateString('ar-EG');
    card.append(img, date); box.append(card);
  }
  el('receipts-box').hidden = !items.length;
}
function open(d) {
  current = d; fill(d); el('form-title').textContent = d ? 'تعديل الحالة' : 'حالة جديدة';
  el('status').disabled = !d; el('collected').disabled = !d; el('donors').disabled = !d;
  loadReceipts(d?.receipts);
  el('editor').hidden = false; el('editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function edit(d) {
  open(d); el('updates-box').hidden = false; await loadUpdates();
}
async function loadUpdates() {
  const data = await call('GET', '/admin/api/donations/' + current.id);
  el('updates').replaceChildren();
  for (const u of data.updates) { const li = document.createElement('li'); li.textContent = new Date(u.createdAt).toLocaleString('ar-EG') + ' - ' + u.text; el('updates').append(li); }
}
async function remove(d) {
  if (!confirm('حذف حالة «' + d.title + '» نهائيًا؟')) return;
  try { await call('DELETE', '/admin/api/donations/' + d.id); say('تم الحذف.'); el('editor').hidden = true; el('updates-box').hidden = true; await refresh(); } catch (error) { say(error.message, true); }
}
el('new').onclick = () => { el('updates-box').hidden = true; open(null); };
el('cancel').onclick = () => { el('editor').hidden = true; el('updates-box').hidden = true; };
el('editor').onsubmit = async (event) => {
  event.preventDefault(); el('save').disabled = true;
  const body = {
    title: el('title').value, description: el('description').value, hospitalName: el('hospital').value,
    governorateId: el('governorate').value || null, imageUrl: el('image').value || null, reportImageUrl: el('report').value || null,
    goalAmount: Number(el('goal').value), transferType: el('transfer-type').value, transferLabel: el('transfer-label').value || null, transferNumber: el('transfer-number').value || null
  };
  try {
    if (current) {
      await call('PUT', '/admin/api/donations/' + current.id, { ...body, collectedAmount: Number(el('collected').value), donorsCount: Number(el('donors').value), status: el('status').value });
      say('تم الحفظ.');
    } else { await call('POST', '/admin/api/donations', body); say('تم النشر وإرسال الإشعار.'); el('editor').hidden = true; }
    await refresh();
  } catch (error) { say(error.message, true); } finally { el('save').disabled = false; }
};
el('update-form').onsubmit = async (event) => {
  event.preventDefault();
  try { await call('POST', '/admin/api/donations/' + current.id + '/updates', { text: el('update-text').value }); el('update-text').value = ''; await loadUpdates(); say('تم نشر التحديث.'); } catch (error) { say(error.message, true); }
};
(async () => {
  try {
    const res = await fetch('/locations/governorates'); const list = await res.json();
    for (const g of list) { const o = document.createElement('option'); o.value = g.id; o.textContent = g.ar || g.name; el('governorate').append(o); }
  } catch { /* المحافظة اختيارية */ }
  refresh();
})();
