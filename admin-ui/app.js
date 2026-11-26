const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem('adminToken');
let view = 'overview';
let cursor = null;
let history = [];
let nextBefore = null;
let generation = 0;
let busy = false;
const names = { overview: 'نظرة عامة', users: 'المستخدمون', requests: 'طلبات الدم', posts: 'منشورات المجتمع' };
const labels = { id: 'المعرّف', name: 'الاسم', phone: 'الموبايل', blood_type: 'فصيلة الدم', governorate_id: 'كود المحافظة', district_id: 'كود المركز', is_available: 'متاح للتبرع', donations_count: 'عدد التبرعات المبلّغ عنها', created_at: 'تاريخ الإنشاء', author_id: 'معرّف صاحب المنشور', author_name: 'صاحب المنشور', type: 'النوع', text: 'المحتوى', bags_needed: 'الأكياس المطلوبة', bags_collected: 'الأكياس المجمّعة', hospital_name: 'المستشفى', urgency: 'الاستعجال', deadline: 'الموعد النهائي', contact_phone: 'رقم التواصل', notes: 'ملاحظات', status: 'الحالة', is_verified: 'موثّق' };
const translations = { open: 'مفتوح', fulfilled: 'مكتمل', cancelled: 'ملغي', expired: 'منتهي', critical: 'عاجل جدًا', within_24h: 'خلال 24 ساعة', scheduled: 'بموعد', blood_request: 'طلب دم', normal: 'منشور' };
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
async function api(path, body) {
  const res = await fetch('/admin/api' + path, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  if (!res.ok) {
    if ((res.status === 401 || res.status === 403) && path !== '/login') logout();
    const messages = { 400: 'راجع البيانات المدخلة.', 401: 'رقم الموبايل أو كلمة المرور غير صحيحة، أو الحساب غير مصرح له.', 403: 'الحساب غير مصرح له بالإدارة.', 429: 'محاولات كتير. حاول بعد ربع ساعة.' };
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
      for (const [key, label] of [['users', 'مستخدم مسجّل'], ['open', 'طلب دم مفتوح'], ['fulfilled', 'طلب مكتمل'], ['posts', 'منشور في المجتمع']]) {
        const card = document.createElement('div'); card.className = 'stat'; card.append(cell(label, 'span'), cell(data[key].toLocaleString('ar-EG'), 'strong')); $('stats').append(card);
      }
      $('updated').textContent = new Date().toLocaleTimeString('ar-EG');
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
  const user = await api('/profile'); $('admin-name').textContent = user.name; $('login').hidden = true; $('dashboard').hidden = false; selectView('overview');
}
function selectView(name) {
  view = name; cursor = null; history = []; nextBefore = null; $('search').value = ''; $('page-title').textContent = names[name];
  document.querySelectorAll('[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
  $('overview').hidden = name !== 'overview'; $('listing').hidden = name === 'overview';
  $('request-filter').hidden = name !== 'requests';
  $('request-status').value = 'all';
  $('search').placeholder = name === 'users' ? 'بحث بالاسم أو رقم الموبايل' : name === 'requests' ? 'بحث بالمستشفى أو اسم صاحب الطلب' : 'بحث بالمحتوى أو اسم الكاتب';
  load();
}
$('login-form').onsubmit = async (event) => {
  event.preventDefault(); $('login-button').disabled = true; $('login-error').textContent = '';
  try { const data = await api('/login', { phone: $('phone').value, password: $('password').value }); token = data.token; sessionStorage.setItem('adminToken', token); $('password').value = ''; await openDashboard(); }
  catch (err) { $('login-error').textContent = err.message; }
  finally { $('login-button').disabled = false; }
};
document.querySelectorAll('[data-view]').forEach((button) => { button.onclick = () => selectView(button.dataset.view); });
$('logout').onclick = logout;
$('refresh').onclick = () => load();
$('request-status').onchange = () => { cursor = null; history = []; nextBefore = null; load(); };
$('search-form').onsubmit = (event) => { event.preventDefault(); cursor = null; history = []; nextBefore = null; load(); };
$('next').onclick = () => { if (!busy && nextBefore) { history.push(cursor); cursor = nextBefore; load(); } };
$('previous').onclick = () => { if (!busy && history.length) { cursor = history.pop(); load(); } };
$('close-details').onclick = () => $('details').close();
if (token) openDashboard().catch(() => logout());
