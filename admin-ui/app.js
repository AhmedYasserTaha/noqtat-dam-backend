const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem('adminToken');
let view = 'overview';
let cursor = null;
let history = [];
let nextBefore = null;
let generation = 0;
let busy = false;
let requestGovFilter = null;
let allGovs = [];
let currentDists = [];
let currentHosps = [];
let locTab = 'hospitals';
let selectedGovId = null;
let selectedDistId = null;
let selectedGovName = '';
let editingGovId = null;
let editingDistId = null;
let editingHospId = null;
const names = { overview: 'نظرة عامة', users: 'المستخدمون', requests: 'طلبات الدم', posts: 'منشورات المجتمع', locations: 'المحافظات والمراكز والمستشفيات', 'app-config': 'التحديث الإجباري', 'ticker-settings': 'إعدادات شريط المتبرعين' };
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
    } else if (view === 'ticker-settings') {
      const t = await api('/ticker-settings');
      if (current !== generation) return;
      $('ticker-enabled').checked = Boolean(t.enabled);
      $('ticker-limit').value = String(t.limit ?? 15);
      $('ticker-source').value = t.source || 'all';
      $('ticker-status').textContent = '';
      $('ticker-status').className = '';
    } else if (view === 'locations') {
      await loadLocations(current);
    } else {
      const params = new URLSearchParams({ search: $('search').value.trim() }); if (cursor) params.set('before', cursor);
      if (view === 'requests') {
        params.set('status', $('request-status').value);
        if (requestGovFilter) params.set('governorateId', requestGovFilter);
      }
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
  const user = await api('/profile'); $('admin-name').textContent = user.name; $('admin-avatar').textContent = (user.name || '♥').trim().charAt(0) || '♥'; $('login').hidden = true; $('dashboard').hidden = false;
  const hashView = (location.hash || '').replace(/^#/, '');
  selectView(names[hashView] ? hashView : 'overview');
}
function selectView(name, opts = {}) {
  view = name; cursor = null; history = []; nextBefore = null; $('search').value = '';
  requestGovFilter = name === 'requests' ? (opts.governorateId || null) : null;
  $('page-title').textContent = opts.title || names[name];
  document.querySelectorAll('nav [data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
  $('overview').hidden = name !== 'overview';
  $('app-config').hidden = name !== 'app-config';
  $('ticker-settings').hidden = name !== 'ticker-settings';
  $('locations').hidden = name !== 'locations';
  $('listing').hidden = name === 'overview' || name === 'app-config' || name === 'ticker-settings' || name === 'locations';
  $('request-filter').hidden = name !== 'requests';
  $('request-status').value = opts.status || 'all';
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
function openGovDialog(gov) {
  editingGovId = gov ? gov.id : null;
  $('gov-dialog-title').textContent = gov ? 'تعديل محافظة' : 'إضافة محافظة جديدة';
  $('gov-id').value = gov ? gov.id : '';
  $('gov-id').disabled = Boolean(gov);
  $('gov-ar').value = gov ? gov.ar : '';
  $('gov-en').value = gov ? gov.en : '';
  $('gov-dialog').showModal();
}
function openDistDialog(dist) {
  if (!selectedGovId) { setLocStatus('اختر محافظة أولًا.', true); return; }
  editingDistId = dist ? dist.id : null;
  $('dist-dialog-title').textContent = dist ? 'تعديل مركز' : 'إضافة مركز في ' + selectedGovName;
  $('dist-id').value = dist ? dist.id : '';
  $('dist-id').disabled = Boolean(dist);
  $('dist-ar').value = dist ? dist.ar : '';
  $('dist-en').value = dist ? dist.en : '';
  $('dist-dialog').showModal();
}
function openHospDialog(hosp) {
  if (!selectedGovId) { setLocStatus('اختر محافظة أولًا.', true); return; }
  editingHospId = hosp ? hosp.id : null;
  if (hosp && hosp.districtId) selectedDistId = hosp.districtId;
  $('hosp-dialog-title').textContent = hosp ? 'تعديل مستشفى' : 'إضافة مستشفى في ' + selectedGovName;
  $('hosp-name-ar').value = hosp ? (hosp.nameAr || hosp.name || '') : '';
  $('hosp-name-en').value = hosp ? (hosp.nameEn || '') : '';
  $('hosp-lat').value = hosp ? hosp.latitude : '';
  $('hosp-lng').value = hosp ? hosp.longitude : '';
  $('hosp-dialog').showModal();
}
function setLocTab(tab) {
  locTab = tab;
  $('tab-hospitals').classList.toggle('active', tab === 'hospitals');
  $('tab-districts').classList.toggle('active', tab === 'districts');
  $('loc-hospitals-pane').hidden = tab !== 'hospitals';
  $('loc-districts-pane').hidden = tab !== 'districts';
}
function renderGovCards() {
  const q = $('gov-search').value.trim().toLowerCase();
  const grid = $('gov-cards');
  grid.replaceChildren();
  const filtered = allGovs.filter((g) => !q || g.ar.toLowerCase().includes(q) || g.en.toLowerCase().includes(q) || g.id.toLowerCase().includes(q));
  $('loc-gov-count').textContent = filtered.length.toLocaleString('ar-EG');
  for (const g of filtered) {
    const card = document.createElement('div'); card.className = 'gov-card';
    card.onclick = () => openGovDetail(g);

    const top = document.createElement('div'); top.className = 'gov-card-top';
    const titleWrap = document.createElement('div'); titleWrap.className = 'gov-card-title';
    const pin = document.createElement('div'); pin.className = 'gov-pin';
    pin.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';
    const nameBox = document.createElement('div'); nameBox.className = 'gov-card-name';
    nameBox.append(cell(g.ar, 'strong'), cell(g.en, 'small'));
    titleWrap.append(pin, nameBox);
    const code = cell(g.id, 'span'); code.className = 'loc-code';
    top.append(titleWrap, code);

    const stats = document.createElement('div'); stats.className = 'gov-mini-stats';
    const mkStat = (val, label, hot = false) => {
      const box = document.createElement('div');
      box.className = 'gov-mini-stat' + (hot ? ' hot' : '');
      box.append(cell(Number(val || 0).toLocaleString('ar-EG'), 'strong'), cell(label, 'span'));
      return box;
    };
    const openBox = mkStat(g.openRequestsCount, 'طلب مفتوح', (g.openRequestsCount || 0) > 0);
    if ((g.openRequestsCount || 0) > 0) {
      openBox.title = 'عرض تفاصيل الطلب المفتوح';
      openBox.onclick = async (e) => {
        e.stopPropagation();
        try {
          const data = await api('/requests?status=open&governorateId=' + encodeURIComponent(g.id));
          if (data.items && data.items.length === 1) {
            showDetails(data.items[0]);
          } else {
            selectView('requests', { status: 'open', governorateId: g.id, title: 'طلبات مفتوحة — ' + g.ar });
          }
        } catch (err) { setLocStatus(err.message, true); }
      };
    }
    stats.append(
      mkStat(g.districtsCount, 'مركز'),
      mkStat(g.hospitalsCount, 'مستشفى'),
      openBox
    );

    const foot = document.createElement('div'); foot.className = 'gov-card-foot';
    const openHint = document.createElement('span'); openHint.className = 'gov-open-hint';
    openHint.append(cell('عرض التفاصيل', 'span'), cell('←', 'span'));
    const actions = document.createElement('div'); actions.className = 'loc-item-actions';
    const editBtn = document.createElement('button'); editBtn.type = 'button'; editBtn.className = 'loc-icon-btn'; editBtn.textContent = 'تعديل';
    editBtn.onclick = (e) => { e.stopPropagation(); openGovDialog(g); };
    const delBtn = document.createElement('button'); delBtn.type = 'button'; delBtn.className = 'loc-icon-btn danger'; delBtn.textContent = 'حذف';
    delBtn.onclick = async (e) => {
      e.stopPropagation();
      if (!confirm('حذف المحافظة «' + g.ar + '» وكل مراكزها؟')) return;
      try {
        await api('/locations/governorates/' + encodeURIComponent(g.id), null, 'DELETE');
        setLocStatus('تم حذف المحافظة.');
        await loadLocations();
      } catch (err) { setLocStatus(err.message, true); }
    };
    actions.append(editBtn, delBtn);
    foot.append(openHint, actions);

    card.append(top, stats, foot);
    grid.append(card);
  }
  if (!filtered.length) {
    const empty = cell('لا توجد محافظات مطابقة.', 'div'); empty.className = 'loc-empty';
    grid.append(empty);
  }
}
function renderHospitalsTable() {
  const q = $('hosp-search').value.trim().toLowerCase();
  const distFilter = $('hosp-dist-filter').value;
  selectedDistId = distFilter || null;
  const tbody = $('hosp-table-body');
  tbody.replaceChildren();
  const distById = new Map(currentDists.map((d) => [d.id, d.ar]));
  const filtered = currentHosps.filter((h) => {
    if (distFilter && h.districtId !== distFilter) return false;
    if (!q) return true;
    return (h.nameAr || h.name || '').toLowerCase().includes(q) || (h.nameEn || '').toLowerCase().includes(q);
  });
  $('tab-hosp-badge').textContent = currentHosps.length.toLocaleString('ar-EG');
  for (const h of filtered) {
    const tr = document.createElement('tr');
    const nameTd = document.createElement('td');
    nameTd.append(cell(h.nameAr || h.name, 'strong'));
    if (h.nameEn) { const br = document.createElement('br'); const sm = cell(h.nameEn, 'small'); sm.dir = 'ltr'; nameTd.append(br, sm); }
    const distTd = cell(h.districtId ? (distById.get(h.districtId) || h.districtId) : '—');
    const mapTd = document.createElement('td');
    const mapLink = document.createElement('a');
    mapLink.className = 'hosp-map-link';
    mapLink.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(h.latitude + ',' + h.longitude);
    mapLink.target = '_blank'; mapLink.rel = 'noopener noreferrer';
    mapLink.textContent = 'خريطة ↗';
    mapTd.append(mapLink);
    const stTd = document.createElement('td');
    const badge = cell(h.isActive ? 'نشط' : 'موقوف', 'span');
    badge.className = 'badge ' + (h.isActive ? 'badge-open' : 'badge-cancelled');
    stTd.append(badge);
    const actTd = document.createElement('td');
    const actions = document.createElement('div'); actions.className = 'loc-item-actions';
    const editBtn = document.createElement('button'); editBtn.type = 'button'; editBtn.className = 'loc-icon-btn'; editBtn.textContent = 'تعديل';
    editBtn.onclick = () => openHospDialog(h);
    const delBtn = document.createElement('button'); delBtn.type = 'button'; delBtn.className = 'loc-icon-btn danger'; delBtn.textContent = 'حذف';
    delBtn.onclick = async () => {
      if (!confirm('حذف المستشفى «' + (h.nameAr || h.name) + '»؟')) return;
      try {
        await api('/hospitals/' + h.id, null, 'DELETE');
        setLocStatus('تم حذف المستشفى.');
        await reloadGovDetail();
      } catch (err) { setLocStatus(err.message, true); }
    };
    actions.append(editBtn, delBtn); actTd.append(actions);
    tr.append(nameTd, distTd, mapTd, stTd, actTd);
    tbody.append(tr);
  }
  if (!filtered.length) {
    const td = cell('لا توجد مستشفيات مطابقة. اضغط «+ إضافة مستشفى» لإضافة مستشفى جديد.'); td.colSpan = 5; td.className = 'loc-empty';
    const tr = document.createElement('tr'); tr.append(td); tbody.append(tr);
  }
}
function renderDistCards() {
  const q = $('dist-search').value.trim().toLowerCase();
  const grid = $('dist-cards');
  grid.replaceChildren();
  const filtered = currentDists.filter((d) => !q || d.ar.toLowerCase().includes(q) || d.en.toLowerCase().includes(q) || d.id.toLowerCase().includes(q));
  $('tab-dist-badge').textContent = currentDists.length.toLocaleString('ar-EG');
  for (const d of filtered) {
    const count = currentHosps.filter((h) => h.districtId === d.id).length;
    const card = document.createElement('div'); card.className = 'dist-card';
    card.onclick = () => {
      $('hosp-dist-filter').value = d.id;
      setLocTab('hospitals');
      renderHospitalsTable();
    };
    const top = document.createElement('div'); top.className = 'dist-card-top';
    const namesBox = document.createElement('div');
    namesBox.append(cell(d.ar, 'strong'), cell(d.en, 'small'));
    const code = cell(d.id, 'span'); code.className = 'loc-code';
    top.append(namesBox, code);

    const foot = document.createElement('div'); foot.className = 'dist-card-foot';
    const hBadge = cell(count + ' مستشفى', 'span'); hBadge.className = count ? 'loc-count-pill' : 'loc-code';
    const actions = document.createElement('div'); actions.className = 'loc-item-actions';
    const editBtn = document.createElement('button'); editBtn.type = 'button'; editBtn.className = 'loc-icon-btn'; editBtn.textContent = 'تعديل';
    editBtn.onclick = (e) => { e.stopPropagation(); openDistDialog(d); };
    const delBtn = document.createElement('button'); delBtn.type = 'button'; delBtn.className = 'loc-icon-btn danger'; delBtn.textContent = 'حذف';
    delBtn.onclick = async (e) => {
      e.stopPropagation();
      if (!confirm('حذف المركز «' + d.ar + '»؟')) return;
      try {
        await api('/locations/districts/' + encodeURIComponent(d.id), null, 'DELETE');
        setLocStatus('تم حذف المركز.');
        await reloadGovDetail();
      } catch (err) { setLocStatus(err.message, true); }
    };
    actions.append(editBtn, delBtn);
    foot.append(hBadge, actions);
    card.append(top, foot);
    grid.append(card);
  }
  if (!filtered.length) {
    const empty = cell('لا توجد مراكز مطابقة.', 'div'); empty.className = 'loc-empty';
    grid.append(empty);
  }
}
async function reloadGovDetail() {
  if (!selectedGovId) return;
  const [dData, hData] = await Promise.all([
    api('/locations/governorates/' + encodeURIComponent(selectedGovId) + '/districts'),
    api('/hospitals?governorateId=' + encodeURIComponent(selectedGovId))
  ]);
  currentDists = dData.items || [];
  currentHosps = hData.items || [];
  const prevFilter = $('hosp-dist-filter').value;
  const sel = $('hosp-dist-filter');
  sel.replaceChildren();
  const allOpt = document.createElement('option'); allOpt.value = ''; allOpt.textContent = 'كل المراكز (' + currentDists.length + ')';
  sel.append(allOpt);
  for (const d of currentDists) {
    const opt = document.createElement('option'); opt.value = d.id; opt.textContent = d.ar;
    sel.append(opt);
  }
  if (prevFilter && currentDists.some((d) => d.id === prevFilter)) sel.value = prevFilter;
  renderHospitalsTable();
  renderDistCards();
}
async function openGovDetail(gov) {
  selectedGovId = gov.id;
  selectedGovName = gov.ar;
  selectedDistId = null;
  $('loc-detail-name').textContent = gov.ar;
  $('loc-detail-code').textContent = gov.id;
  $('hosp-search').value = '';
  $('dist-search').value = '';
  $('hosp-dist-filter').value = '';
  $('loc-govs-view').hidden = true;
  $('loc-detail-view').hidden = false;
  setLocTab('hospitals');
  await reloadGovDetail();
}
async function loadLocations(current) {
  const data = await api('/locations/governorates');
  if (current !== undefined && current !== generation) return;
  allGovs = data.items || [];
  if (selectedGovId && allGovs.some((g) => g.id === selectedGovId)) {
    const g = allGovs.find((x) => x.id === selectedGovId);
    $('loc-detail-name').textContent = g.ar;
    $('loc-govs-view').hidden = true;
    $('loc-detail-view').hidden = false;
    await reloadGovDetail();
  } else {
    selectedGovId = null;
    $('loc-govs-view').hidden = false;
    $('loc-detail-view').hidden = true;
    renderGovCards();
  }
}
$('loc-back').onclick = () => {
  selectedGovId = null;
  selectedDistId = null;
  $('loc-detail-view').hidden = true;
  $('loc-govs-view').hidden = false;
  renderGovCards();
};
$('tab-hospitals').onclick = () => setLocTab('hospitals');
$('tab-districts').onclick = () => setLocTab('districts');
$('gov-search').oninput = renderGovCards;
$('hosp-search').oninput = renderHospitalsTable;
$('hosp-dist-filter').onchange = renderHospitalsTable;
$('dist-search').oninput = renderDistCards;
$('open-gov-modal').onclick = () => openGovDialog(null);
$('open-dist-modal').onclick = () => openDistDialog(null);
$('open-hosp-modal').onclick = () => openHospDialog(null);
$('close-gov-dialog').onclick = () => $('gov-dialog').close();
$('close-dist-dialog').onclick = () => $('dist-dialog').close();
$('close-hosp-dialog').onclick = () => $('hosp-dialog').close();
$('hosp-form').onsubmit = async (event) => {
  event.preventDefault();
  if (!selectedGovId) { setLocStatus('اختر محافظة أولًا.', true); return; }
  setLocStatus('');
  try {
    const payload = {
      nameAr: $('hosp-name-ar').value.trim(),
      nameEn: $('hosp-name-en').value.trim() || null,
      governorateId: selectedGovId,
      districtId: $('hosp-dist-filter').value || selectedDistId || null,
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
    $('hosp-dialog').close();
    await reloadGovDetail();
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
      setLocStatus('تم إضافة المحافظة بنجاح.');
    }
    $('gov-dialog').close();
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
    $('dist-dialog').close();
    await reloadGovDetail();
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

$('ticker-form').onsubmit = async (event) => {
  event.preventDefault();
  const btn = $('ticker-save');
  const statusEl = $('ticker-status');
  btn.disabled = true;
  statusEl.textContent = '';
  statusEl.className = '';
  try {
    await api('/ticker-settings', {
      enabled: $('ticker-enabled').checked,
      limit: Number($('ticker-limit').value),
      source: $('ticker-source').value
    }, 'PATCH');
    statusEl.textContent = 'تم حفظ إعدادات شريط المتبرعين بنجاح.';
    statusEl.className = 'ok';
  } catch (err) {
    statusEl.textContent = err.message;
    statusEl.className = 'err';
  } finally {
    btn.disabled = false;
  }
};
if (token) openDashboard().catch(() => logout());
