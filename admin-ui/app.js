const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem('adminToken');
let view = 'overview';
let cursor = null;
let history = [];
let nextBefore = null;
let generation = 0;
let busy = false;
let selectedGovId = null;
let selectedDistId = null;
let selectedGovName = '';
let selectedDistName = '';
let editingGovId = null;
let editingDistId = null;
let editingHospId = null;
const names = { overview: 'نظرة عامة', users: 'المستخدمون', requests: 'طلبات الدم', posts: 'منشورات المجتمع', locations: 'المحافظات والمراكز والمستشفيات', 'app-config': 'التحديث الإجباري' };
const labels = { id: 'المعرّف', name: 'الاسم', phone: 'الموبايل', blood_type: 'فصيلة الدم', governorate_id: 'كود المحافظة', district_id: 'كود المركز', is_available: 'متاح للتبرع', donations_count: 'عدد التبرعات المبلّغ عنها', created_at: 'تاريخ الإنشاء', author_id: 'معرّف صاحب المنشور', author_name: 'صاحب المنشور', type: 'النوع', text: 'المحتوى', bags_needed: 'الأكياس المطلوبة', bags_collected: 'الأكياس المجمّعة', hospital_name: 'المستشفى', urgency: 'الاستعجال', deadline: 'الموعد النهائي', contact_phone: 'رقم التواصل', notes: 'ملاحظات', status: 'الحالة', is_verified: 'موثّق' };
const translations = { open: 'مفتوح', fulfilled: 'مكتمل', cancelled: 'ملغي', expired: 'منتهي', critical: 'عاجل جدًا', within_24h: 'خلال 24 ساعة', scheduled: 'بموعد', blood_request: 'طلب دم', normal: 'منشور' };
const icons = {
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.7s6.5 6.6 6.5 11a6.5 6.5 0 0 1-13 0c0-4.4 6.5-11 6.5-11Z"/><path d="M9.5 14.2a2.6 2.6 0 0 0 2.5 2.3"/></svg>',
  fulfilled: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.3 2.3 4.7-4.9"/></svg>',
  posts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/><path d="M8 9h8"/><path d="M8 13h5"/></svg>'
};
const statMeta = [
  { key: 'users', label: 'مستخدم مسجّل', hint: 'إجمالي الحسابات' },
  { key: 'open', label: 'طلب دم مفتوح', hint: 'بانتظار المتبرعين' },
  { key: 'fulfilled', label: 'طلب مكتمل', hint: 'تم تأمينها بنجاح' },
  { key: 'posts', label: 'منشور في المجتمع', hint: 'تفاعل المجتمع' }
];
function display(key, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (key === 'created_at' || key === 'deadline') return new Date(value).toLocaleString('ar-EG');
  return translations[value] || String(value);
}
function status(row) { return row.status === 'open' && row.deadline && new Date(row.deadline) <= new Date() ? 'expired' : row.status; }
function logout() {
  generation++;
  token = null;
  sessionStorage.removeItem('adminToken');
  $('dashboard').hidden = true;
  $('login').hidden = false;
  $('password').value = '';
  $('table-body').replaceChildren();
  $('details-content').replaceChildren();
  $('details').close();
}
async function api(path, body, method) {
  const res = await fetch('/admin/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  if (!res.ok) {
    if ((res.status === 401 || res.status === 403) && path !== '/login') logout();
    const messages = { 400: 'راجع البيانات المدخلة.', 401: 'اسم المستخدم أو كلمة المرور غير صحيحة.', 403: 'الحساب غير مصرح له بالإدارة.', 429: 'محاولات كتير. حاول بعد ربع ساعة.' };
    throw new Error(messages[res.status] || 'تعذّر تحميل البيانات. حاول تاني.');
  }
  return res.json();
}
function cell(text, tag = 'td') { const el = document.createElement(tag); el.textContent = text; return el; }
function showDetails(row) {
  const content = $('details-content'); content.replaceChildren();
  for (const [key, value] of Object.entries(row)) {
    if (key === 'governorate_id' || key === 'district_id') continue;
    const label = key === 'governorate_name' ? 'المحافظة' : key === 'district_name' ? 'المدينة / المركز' : labels[key] || key;
    content.append(cell(label, 'dt'), cell(display(key, key === 'status' ? status(row) : value), 'dd'));
  }
  $('details').showModal();
}
async function load() {
  const current = ++generation;
  busy = true; $('refresh').disabled = true; $('notice').className = ''; $('notice').textContent = 'جاري تحميل البيانات…';
  $('previous').disabled = true; $('next').disabled = true;
  try {
    if (view === 'overview') {
      const data = await api('/stats');
      if (current !== generation) return;
      $('stats').replaceChildren();
      for (const { key, label, hint } of statMeta) {
        const card = document.createElement('div'); card.className = 'stat stat-' + key;
        const icon = document.createElement('div'); icon.className = 'stat-icon'; icon.innerHTML = icons[key]; icon.setAttribute('aria-hidden', 'true');
        const body = document.createElement('div'); body.className = 'stat-body';
        const labelEl = cell(label, 'span'); labelEl.className = 'stat-label';
        body.append(labelEl, cell(data[key].toLocaleString('ar-EG'), 'strong'), cell(hint, 'small'));
        card.append(icon, body); $('stats').append(card);
      }
      const total = data.open + data.fulfilled;
      const rate = total ? Math.round((data.fulfilled / total) * 100) : 0;
      $('pulse-rate').textContent = rate.toLocaleString('ar-EG') + '٪';
      $('pulse-fill').style.width = rate + '%';
      $('pulse-open').textContent = data.open.toLocaleString('ar-EG');
      $('pulse-fulfilled').textContent = data.fulfilled.toLocaleString('ar-EG');
      $('pulse-message').textContent = !total ? 'لا توجد طلبات دم مسجلة حتى الآن.' : rate >= 80 ? 'أداء ممتاز — معظم الطلبات تم تأمينها بنجاح.' : rate >= 50 ? 'أداء جيد — استمر في متابعة الطلبات المفتوحة.' : 'محتاجين دفعة — راجع الطلبات المفتوحة أولًا.';
      $('updated').textContent = new Date().toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
    } else if (view === 'app-config') {
      const cfg = await api('/force-update');
      if (current !== generation) return;
      $('cfg-android-min').value = cfg.android?.minVersion || cfg.minVersion || '1.0.0';
      $('cfg-android-latest').value = cfg.android?.latestVersion || cfg.latestVersion || '1.0.0';
      $('cfg-ios-min').value = cfg.ios?.minVersion || cfg.minVersion || '1.0.0';
      $('cfg-ios-latest').value = cfg.ios?.latestVersion || cfg.latestVersion || '1.0.0';
      $('cfg-force-update').checked = Boolean(cfg.forceUpdate);
      $('cfg-android-url').value = cfg.android?.url || cfg.updateUrl?.android || '';
      $('cfg-ios-url').value = cfg.ios?.url || cfg.updateUrl?.ios || '';
      $('cfg-message-ar').value = cfg.message?.ar || '';
      $('cfg-message-en').value = cfg.message?.en || '';
      $('config-status').textContent = '';
      $('config-status').className = '';
    } else if (view === 'locations') {
      await loadLocations(current);
    } else {
      const params = new URLSearchParams({ search: $('search').value.trim() }); if (cursor) params.set('before', cursor);
      if (view === 'requests') params.set('status', $('request-status').value);
      const data = await api('/' + view + '?' + params);
      if (current !== generation) return;
      nextBefore = data.nextBefore;
      const columns = view === 'users' ? ['id', 'name', 'phone', 'blood_type', 'created_at'] : view === 'requests' ? ['id', 'author_name', 'hospital_name', 'blood_type', 'status'] : ['id', 'author_name', 'text', 'created_at'];
      const head = document.createElement('tr'); for (const key of columns) head.append(cell(labels[key], 'th')); head.append(cell('التفاصيل', 'th')); $('table-head').replaceChildren(head); $('table-body').replaceChildren();
      for (const row of data.items) {
        const tr = document.createElement('tr');
        for (const key of columns) { let value = display(key, key === 'status' ? status(row) : row[key]); if (key === 'text' && value.length > 65) value = value.slice(0, 65) + '…'; const entry = cell(value); if (key === 'status') { const badge = cell(value, 'span'); badge.className = 'badge badge-' + status(row); entry.replaceChildren(badge); } if (key === 'phone') entry.dir = 'ltr'; tr.append(entry); }
        const td = document.createElement('td'); const button = document.createElement('button'); button.className = 'secondary'; button.textContent = 'تفاصيل'; button.onclick = () => showDetails(row); td.append(button); tr.append(td); $('table-body').append(tr);
      }
      if (!data.items.length) { const td = cell('لا توجد بيانات مطابقة.'); td.colSpan = columns.length + 1; const tr = document.createElement('tr'); tr.append(td); $('table-body').append(tr); }
      $('page-number').textContent = 'صفحة ' + (history.length + 1).toLocaleString('ar-EG');
    }
    $('notice').textContent = '';
  } catch (err) { if (current === generation) { $('notice').textContent = err.message; $('notice').className = 'error'; } }
  finally { if (current === generation) { busy = false; $('refresh').disabled = false; $('previous').disabled = !history.length; $('next').disabled = !nextBefore; } }
}
async function openDashboard() {
  const user = await api('/profile'); $('admin-name').textContent = user.name; $('admin-avatar').textContent = (user.name || '♥').trim().charAt(0) || '♥'; $('login').hidden = true; $('dashboard').hidden = false; selectView('overview');
}
function selectView(name) {
  view = name; cursor = null; history = []; nextBefore = null; $('search').value = ''; $('page-title').textContent = names[name];
  document.querySelectorAll('nav [data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
  $('overview').hidden = name !== 'overview';
  $('app-config').hidden = name !== 'app-config';
  $('locations').hidden = name !== 'locations';
  $('listing').hidden = name === 'overview' || name === 'app-config' || name === 'locations';
  $('request-filter').hidden = name !== 'requests';
  $('request-status').value = 'all';
  $('search').placeholder = name === 'users' ? 'بحث بالاسم أو رقم الموبايل' : name === 'requests' ? 'بحث بالمستشفى أو اسم صاحب الطلب' : 'بحث بالمحتوى أو اسم الكاتب';
  load();
}
$('login-form').onsubmit = async (event) => {
  event.preventDefault(); $('login-button').disabled = true; $('login-error').textContent = '';
  try { const data = await api('/login', { username: $('username').value, password: $('password').value }); token = data.token; sessionStorage.setItem('adminToken', token); $('password').value = ''; await openDashboard(); }
  catch (err) { $('login-error').textContent = err.message; }
  finally { $('login-button').disabled = false; }
};
document.querySelectorAll('[data-view]').forEach((button) => { button.onclick = () => selectView(button.dataset.view); });
$('logout').onclick = logout;
$('refresh').onclick = () => load();
$('quick-refresh').onclick = () => load();
$('request-status').onchange = () => { cursor = null; history = []; nextBefore = null; load(); };
$('search-form').onsubmit = (event) => { event.preventDefault(); cursor = null; history = []; nextBefore = null; load(); };
$('next').onclick = () => { if (!busy && nextBefore) { history.push(cursor); cursor = nextBefore; load(); } };
$('previous').onclick = () => { if (!busy && history.length) { cursor = history.pop(); load(); } };
$('close-details').onclick = () => $('details').close();
function setLocStatus(text, isErr = false) {
  const el = $('loc-status');
  el.textContent = text;
  el.className = text ? (isErr ? 'err' : 'ok') : '';
}
function resetGovForm() {
  editingGovId = null;
  $('gov-id').value = '';
  $('gov-id').disabled = false;
  $('gov-ar').value = '';
  $('gov-en').value = '';
  $('gov-save').textContent = 'إضافة محافظة';
  $('gov-cancel').hidden = true;
}
function resetDistForm() {
  editingDistId = null;
  $('dist-id').value = '';
  $('dist-id').disabled = false;
  $('dist-ar').value = '';
  $('dist-en').value = '';
  $('dist-save').textContent = 'إضافة مركز';
  $('dist-cancel').hidden = true;
}
function resetHospForm() {
  editingHospId = null;
  $('hosp-name-ar').value = '';
  $('hosp-name-en').value = '';
  $('hosp-lat').value = '';
  $('hosp-lng').value = '';
  $('hosp-save').textContent = 'إضافة مستشفى';
  $('hosp-cancel').hidden = true;
}
async function loadHospitals() {
  const title = selectedDistName
    ? 'مستشفيات: ' + selectedGovName + ' — ' + selectedDistName
    : selectedGovName
      ? 'مستشفيات: ' + selectedGovName
      : 'مستشفيات المركز المختار';
  $('hosp-title').textContent = title;
  resetHospForm();
  const tbody = $('hosp-body');
  tbody.replaceChildren();
  if (!selectedGovId) return;
  const params = new URLSearchParams({ governorateId: selectedGovId });
  if (selectedDistId) params.set('districtId', selectedDistId);
  const data = await api('/hospitals?' + params);
  for (const h of data.items) {
    const tr = document.createElement('tr');
    const coords = cell(h.latitude + ', ' + h.longitude); coords.dir = 'ltr';
    const badge = cell(h.isActive ? 'نشط' : 'موقوف', 'span');
    badge.className = 'badge ' + (h.isActive ? 'badge-open' : 'badge-cancelled');
    const stTd = document.createElement('td'); stTd.append(badge);
    const actTd = document.createElement('td');
    const wrap = document.createElement('div'); wrap.className = 'row-actions';
    const editBtn = document.createElement('button'); editBtn.className = 'secondary'; editBtn.textContent = 'تعديل';
    editBtn.onclick = () => {
      editingHospId = h.id;
      $('hosp-name-ar').value = h.nameAr || h.name || '';
      $('hosp-name-en').value = h.nameEn || '';
      $('hosp-lat').value = h.latitude;
      $('hosp-lng').value = h.longitude;
      $('hosp-save').textContent = 'حفظ التعديل';
      $('hosp-cancel').hidden = false;
    };
    const delBtn = document.createElement('button'); delBtn.className = 'secondary danger-btn'; delBtn.textContent = 'حذف';
    delBtn.onclick = async () => {
      if (!confirm('حذف المستشفى «' + (h.nameAr || h.name) + '»؟')) return;
      try {
        await api('/hospitals/' + h.id, null, 'DELETE');
        setLocStatus('تم حذف المستشفى.');
        await loadHospitals();
      } catch (err) { setLocStatus(err.message, true); }
    };
    wrap.append(editBtn, delBtn); actTd.append(wrap);
    tr.append(cell(h.nameAr || h.name), coords, stTd, actTd);
    tbody.append(tr);
  }
  if (!data.items.length) {
    const td = cell('لا توجد مستشفيات مسجلة لهذا المركز حتى الآن.'); td.colSpan = 4;
    const tr = document.createElement('tr'); tr.append(td); tbody.append(tr);
  }
}
async function loadDistricts(govId, govName) {
  selectedGovId = govId;
  selectedGovName = govName || '';
  $('dist-title').textContent = govName ? 'مراكز: ' + govName : 'المراكز والمدن';
  resetDistForm();
  const tbody = $('dist-body');
  tbody.replaceChildren();
  if (!govId) { selectedDistId = null; selectedDistName = ''; await loadHospitals(); return; }
  const data = await api('/locations/governorates/' + encodeURIComponent(govId) + '/districts');
  if (!data.items.some((d) => d.id === selectedDistId)) {
    selectedDistId = data.items[0]?.id || null;
    selectedDistName = data.items[0]?.ar || '';
  }
  for (const d of data.items) {
    if (d.id === selectedDistId) selectedDistName = d.ar;
    const tr = document.createElement('tr');
    if (d.id === selectedDistId) tr.className = 'selected-row';
    const idTd = cell(d.id); idTd.dir = 'ltr';
    const enTd = cell(d.en); enTd.dir = 'ltr';
    const actTd = document.createElement('td');
    const wrap = document.createElement('div'); wrap.className = 'row-actions';
    const hospBtn = document.createElement('button'); hospBtn.className = 'secondary'; hospBtn.textContent = 'المستشفيات';
    hospBtn.onclick = async () => { selectedDistId = d.id; selectedDistName = d.ar; await loadDistricts(selectedGovId, selectedGovName); };
    const editBtn = document.createElement('button'); editBtn.className = 'secondary'; editBtn.textContent = 'تعديل';
    editBtn.onclick = () => {
      editingDistId = d.id;
      $('dist-id').value = d.id; $('dist-id').disabled = true;
      $('dist-ar').value = d.ar; $('dist-en').value = d.en;
      $('dist-save').textContent = 'حفظ التعديل'; $('dist-cancel').hidden = false;
    };
    const delBtn = document.createElement('button'); delBtn.className = 'secondary danger-btn'; delBtn.textContent = 'حذف';
    delBtn.onclick = async () => {
      if (!confirm('حذف المركز «' + d.ar + '»؟')) return;
      try { await api('/locations/districts/' + encodeURIComponent(d.id), null, 'DELETE'); setLocStatus('تم حذف المركز.'); await loadDistricts(selectedGovId, govName); }
      catch (err) { setLocStatus(err.message, true); }
    };
    wrap.append(hospBtn, editBtn, delBtn); actTd.append(wrap);
    tr.append(idTd, cell(d.ar), enTd, actTd);
    tbody.append(tr);
  }
  if (!data.items.length) {
    const td = cell('لا توجد مراكز لهذه المحافظة.'); td.colSpan = 4;
    const tr = document.createElement('tr'); tr.append(td); tbody.append(tr);
  }
  await loadHospitals();
}
async function loadLocations(current) {
  const data = await api('/locations/governorates');
  if (current !== undefined && current !== generation) return;
  const tbody = $('gov-body');
  tbody.replaceChildren();
  if (!selectedGovId && data.items.length) selectedGovId = data.items[0].id;
  let selectedGov = null;
  for (const g of data.items) {
    if (g.id === selectedGovId) selectedGov = g;
    const tr = document.createElement('tr');
    if (g.id === selectedGovId) tr.className = 'selected-row';
    const idTd = cell(g.id); idTd.dir = 'ltr';
    const enTd = cell(g.en); enTd.dir = 'ltr';
    const actTd = document.createElement('td');
    const wrap = document.createElement('div'); wrap.className = 'row-actions';
    const distBtn = document.createElement('button'); distBtn.className = 'secondary'; distBtn.textContent = 'المراكز';
    distBtn.onclick = async () => { selectedGovId = g.id; await loadLocations(); };
    const editBtn = document.createElement('button'); editBtn.className = 'secondary'; editBtn.textContent = 'تعديل';
    editBtn.onclick = () => {
      editingGovId = g.id;
      $('gov-id').value = g.id; $('gov-id').disabled = true;
      $('gov-ar').value = g.ar; $('gov-en').value = g.en;
      $('gov-save').textContent = 'حفظ التعديل'; $('gov-cancel').hidden = false;
    };
    const delBtn = document.createElement('button'); delBtn.className = 'secondary danger-btn'; delBtn.textContent = 'حذف';
    delBtn.onclick = async () => {
      if (!confirm('حذف المحافظة «' + g.ar + '» وكل مراكزها؟')) return;
      try {
        await api('/locations/governorates/' + encodeURIComponent(g.id), null, 'DELETE');
        if (selectedGovId === g.id) selectedGovId = null;
        setLocStatus('تم حذف المحافظة.');
        await loadLocations();
      } catch (err) { setLocStatus(err.message, true); }
    };
    wrap.append(distBtn, editBtn, delBtn); actTd.append(wrap);
    tr.append(idTd, cell(g.ar), enTd, actTd);
    tbody.append(tr);
  }
  await loadDistricts(selectedGov?.id || null, selectedGov?.ar || '');
}
$('gov-cancel').onclick = resetGovForm;
$('dist-cancel').onclick = resetDistForm;
$('hosp-cancel').onclick = resetHospForm;
$('hosp-form').onsubmit = async (event) => {
  event.preventDefault();
  if (!selectedGovId) { setLocStatus('اختر محافظة ومركز أولًا.', true); return; }
  setLocStatus('');
  try {
    const payload = {
      nameAr: $('hosp-name-ar').value.trim(),
      nameEn: $('hosp-name-en').value.trim() || null,
      governorateId: selectedGovId,
      districtId: selectedDistId || null,
      latitude: Number($('hosp-lat').value),
      longitude: Number($('hosp-lng').value),
      isActive: true,
      verified: true
    };
    if (editingHospId) {
      await api('/hospitals/' + editingHospId, payload, 'PUT');
      setLocStatus('تم تعديل المستشفى بنجاح.');
    } else {
      await api('/hospitals', payload, 'POST');
      setLocStatus('تم إضافة المستشفى بنجاح.');
    }
    resetHospForm();
    await loadHospitals();
  } catch (err) { setLocStatus(err.message, true); }
};
$('gov-form').onsubmit = async (event) => {
  event.preventDefault();
  setLocStatus('');
  try {
    const ar = $('gov-ar').value.trim();
    const en = $('gov-en').value.trim();
    if (editingGovId) {
      await api('/locations/governorates/' + encodeURIComponent(editingGovId), { ar, en }, 'PUT');
      setLocStatus('تم تعديل المحافظة بنجاح.');
    } else {
      const id = $('gov-id').value.trim();
      await api('/locations/governorates', { id, ar, en }, 'POST');
      selectedGovId = id;
      setLocStatus('تم إضافة المحافظة بنجاح.');
    }
    resetGovForm();
    await loadLocations();
  } catch (err) { setLocStatus(err.message, true); }
};
$('dist-form').onsubmit = async (event) => {
  event.preventDefault();
  if (!selectedGovId) { setLocStatus('اختر محافظة أولًا.', true); return; }
  setLocStatus('');
  try {
    const ar = $('dist-ar').value.trim();
    const en = $('dist-en').value.trim();
    if (editingDistId) {
      await api('/locations/districts/' + encodeURIComponent(editingDistId), { governorateId: selectedGovId, ar, en }, 'PUT');
      setLocStatus('تم تعديل المركز بنجاح.');
    } else {
      const id = $('dist-id').value.trim();
      await api('/locations/districts', { id, governorateId: selectedGovId, ar, en }, 'POST');
      setLocStatus('تم إضافة المركز بنجاح.');
    }
    resetDistForm();
    await loadLocations();
  } catch (err) { setLocStatus(err.message, true); }
};
$('config-form').onsubmit = async (event) => {
  event.preventDefault();
  const btn = $('cfg-save');
  const statusEl = $('config-status');
  btn.disabled = true;
  statusEl.textContent = '';
  statusEl.className = '';
  try {
    await api('/force-update', {
      androidMinVersion: $('cfg-android-min').value.trim(),
      androidLatestVersion: $('cfg-android-latest').value.trim(),
      iosMinVersion: $('cfg-ios-min').value.trim(),
      iosLatestVersion: $('cfg-ios-latest').value.trim(),
      forceUpdate: $('cfg-force-update').checked,
      androidUrl: $('cfg-android-url').value.trim(),
      iosUrl: $('cfg-ios-url').value.trim(),
      messageAr: $('cfg-message-ar').value.trim(),
      messageEn: $('cfg-message-en').value.trim()
    }, 'PUT');
    statusEl.textContent = 'تم حفظ إعدادات التحديث الإجباري بنجاح.';
    statusEl.className = 'ok';
  } catch (err) {
    statusEl.textContent = err.message;
    statusEl.className = 'err';
  } finally {
    btn.disabled = false;
  }
};
if (token) openDashboard().catch(() => logout());
