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
const say = (text) => { el('message').textContent = text; };
const cell = (text) => { const td = document.createElement('td'); td.textContent = text; return td; };
function button(label, handler, cls) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = cls || 'secondary'; b.onclick = handler; return b;
}
async function refresh() {
  try {
    const data = await call('GET', '/admin/api/donations?limit=100');
    cache = data.items;
    el('rows').replaceChildren();
    for (const d of cache) {
      const tr = document.createElement('tr');
      tr.append(cell(d.title), cell(d.hospitalName), cell(d.collectedAmount.toLocaleString('ar-EG') + ' / ' + d.goalAmount.toLocaleString('ar-EG')), cell(d.donorsCount.toLocaleString('ar-EG')), cell(d.status === 'active' ? 'نشطة' : 'مكتملة'));
      const td = document.createElement('td'); td.className = 'row-actions';
      td.append(button('تعديل', () => edit(d)), button('حذف', () => remove(d)));
      tr.append(td); el('rows').append(tr);
    }
    if (!cache.length) { const tr = document.createElement('tr'); const td = cell('لا توجد حالات بعد.'); td.colSpan = 6; tr.append(td); el('rows').append(tr); }
  } catch (error) { say(error.message); }
}
function fill(d) {
  el('title').value = d?.title || ''; el('hospital').value = d?.hospitalName || ''; el('governorate').value = d?.governorateId || '';
  el('goal').value = d?.goalAmount || ''; el('collected').value = d?.collectedAmount ?? 0; el('donors').value = d?.donorsCount ?? 0;
  el('image').value = d?.imageUrl || ''; el('report').value = d?.reportImageUrl || '';
  el('transfer-label').value = d?.transferLabel || ''; el('transfer-number').value = d?.transferNumber || '';
  el('status').value = d?.status || 'active'; el('description').value = d?.description || '';
}
function open(d) {
  current = d; fill(d); el('form-title').textContent = d ? 'تعديل الحالة' : 'حالة جديدة';
  el('status').disabled = !d; el('collected').disabled = !d; el('donors').disabled = !d;
  el('editor').hidden = false; el('editor').scrollIntoView();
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
  try { await call('DELETE', '/admin/api/donations/' + d.id); say('تم الحذف.'); el('editor').hidden = true; el('updates-box').hidden = true; await refresh(); } catch (error) { say(error.message); }
}
el('new').onclick = () => { el('updates-box').hidden = true; open(null); };
el('cancel').onclick = () => { el('editor').hidden = true; el('updates-box').hidden = true; };
el('editor').onsubmit = async (event) => {
  event.preventDefault(); el('save').disabled = true;
  const body = {
    title: el('title').value, description: el('description').value, hospitalName: el('hospital').value,
    governorateId: el('governorate').value || null, imageUrl: el('image').value || null, reportImageUrl: el('report').value || null,
    goalAmount: Number(el('goal').value), transferLabel: el('transfer-label').value || null, transferNumber: el('transfer-number').value || null
  };
  try {
    if (current) {
      await call('PUT', '/admin/api/donations/' + current.id, { ...body, collectedAmount: Number(el('collected').value), donorsCount: Number(el('donors').value), status: el('status').value });
      say('تم الحفظ.');
    } else { await call('POST', '/admin/api/donations', body); say('تم النشر وإرسال الإشعار.'); el('editor').hidden = true; }
    await refresh();
  } catch (error) { say(error.message); } finally { el('save').disabled = false; }
};
el('update-form').onsubmit = async (event) => {
  event.preventDefault();
  try { await call('POST', '/admin/api/donations/' + current.id + '/updates', { text: el('update-text').value }); el('update-text').value = ''; await loadUpdates(); say('تم نشر التحديث.'); } catch (error) { say(error.message); }
};
(async () => {
  try {
    const res = await fetch('/locations/governorates'); const list = await res.json();
    for (const g of list) { const o = document.createElement('option'); o.value = g.id; o.textContent = g.ar || g.name; el('governorate').append(o); }
  } catch { /* المحافظة اختيارية */ }
  refresh();
})();
