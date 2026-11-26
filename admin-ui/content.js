const el = id => document.getElementById(id);
let loadedSlug = null;
let dirty = false;
async function call(method, path, body) {
  const token = sessionStorage.getItem('adminToken');
  if (!token) throw new Error('سجّل دخول الأدمن من الداش بورد أولًا.');
  const response = await fetch('/admin/api/content/' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'تعذّر حفظ أو تحميل المحتوى.');
  return data;
}
function field(label, value, lang, multiline) {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = document.createElement(multiline ? 'textarea' : 'input');
  input.value = value; input.required = true; input.maxLength = 10000; input.dir = lang === 'en' ? 'ltr' : 'rtl';
  wrapper.append(input); return { wrapper, input };
}
function addSection(section) {
  const box = document.createElement('section'); box.className = 'content-section'; box.dataset.id = section.id;
  const fields = document.createElement('div'); fields.className = 'languages';
  for (const lang of ['ar', 'en']) {
    const column = document.createElement('div');
    for (const key of ['heading', 'body']) {
      const f = field((key === 'heading' ? 'عنوان القسم ' : 'النص ') + (lang === 'ar' ? 'بالعربي' : 'بالإنجليزي'), section[key][lang], lang, key === 'body');
      f.input.dataset.key = key; f.input.dataset.lang = lang; column.append(f.wrapper);
    }
    fields.append(column);
  }
  const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'حذف القسم';
  remove.onclick = () => { box.remove(); dirty = true; };
  box.append(fields, remove); el('sections').append(box);
}
el('editor').oninput = () => { dirty = true; };
el('load').onclick = async () => {
  if (dirty && !confirm('تجاهل التعديلات غير المحفوظة؟')) return;
  el('load').disabled = true; el('save').disabled = true;
  try {
    const data = await call('GET', el('document').value);
    loadedSlug = data.slug; const doc = data.document;
    el('draft').checked = doc.draft;
    for (const lang of ['ar', 'en']) el('title-' + lang).value = doc.title[lang];
    el('sections').replaceChildren(); doc.sections.forEach(addSection);
    el('editor').hidden = false; dirty = false; el('message').textContent = 'تم تحميل الصفحة.';
  } catch (error) { el('message').textContent = error.message; }
  finally { el('load').disabled = false; el('save').disabled = false; }
};
el('add').onclick = () => {
  addSection({ id: 'section-' + crypto.randomUUID(), heading: {ar:'',en:''}, body:{ar:'',en:''} }); dirty = true;
};
el('editor').onsubmit = async event => {
  event.preventDefault(); el('save').disabled = true; el('load').disabled = true;
  try {
    const sections = [...el('sections').children].map(box => {
      const section = { id: box.dataset.id, heading: {}, body: {} };
      box.querySelectorAll('[data-key]').forEach(input => { section[input.dataset.key][input.dataset.lang] = input.value; });
      return section;
    });
    if (!sections.length) throw new Error('أضف قسمًا واحدًا على الأقل.');
    await call('PUT', loadedSlug, { draft: el('draft').checked, title: { ar: el('title-ar').value, en: el('title-en').value }, sections });
    dirty = false; el('message').textContent = 'تم حفظ ونشر التعديلات.';
  } catch (error) { el('message').textContent = error.message; }
  finally { el('save').disabled = false; el('load').disabled = false; }
};
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
el('load').click();
