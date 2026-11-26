/* =========================================
   Lunera - نظام إدارة مخزن البانتي
   التخزين: localStorage
   ========================================= */

const STORAGE_KEY = 'lunera_inventory_v1';

// جدول المقاسات الافتراضي (بالسنتيمتر)
const DEFAULT_SIZES = [
  { id: 's',   name: 'S',   waistMin: 60, waistMax: 64,  hipMin: 86,  hipMax: 90,  notes: '' },
  { id: 'm',   name: 'M',   waistMin: 66, waistMax: 70,  hipMin: 92,  hipMax: 96,  notes: '' },
  { id: 'l',   name: 'L',   waistMin: 72, waistMax: 76,  hipMin: 98,  hipMax: 102, notes: '' },
  { id: 'xl',  name: 'XL',  waistMin: 78, waistMax: 84,  hipMin: 104, hipMax: 110, notes: '' },
  { id: 'xxl', name: 'XXL', waistMin: 86, waistMax: 92,  hipMin: 112, hipMax: 118, notes: '' },
  { id: '3xl', name: '3XL', waistMin: 94, waistMax: 100, hipMin: 120, hipMax: 126, notes: '' }
];

const TYPE_LABEL = { in: 'وارد', out: 'صادر', adjust: 'تعديل' };

/* ========== قاعدة البيانات ========== */
function freshDB() {
  return { sizes: DEFAULT_SIZES.map(s => ({ ...s })), products: [], movements: [] };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return {
        sizes: Array.isArray(d.sizes) ? d.sizes : [],
        products: Array.isArray(d.products) ? d.products : [],
        movements: Array.isArray(d.movements) ? d.movements : []
      };
    }
  } catch (e) {
    console.error('خطأ في قراءة البيانات', e);
  }
  return freshDB();
}

function saveDB() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    toast('تعذّر الحفظ في المتصفح', true);
  }
}

let db = loadDB();

/* ========== أدوات مساعدة ========== */
const $ = sel => document.querySelector(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmt = n => Number(n || 0).toLocaleString('ar-EG');
const money = n => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 }) + ' ج.م';

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function todayLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

const getProduct = id => db.products.find(p => p.id === id);
const getSize = id => db.sizes.find(s => s.id === id);
const qtyOf = (p, sizeId) => Number(p.stock?.[sizeId] || 0);
const totalQty = p => db.sizes.reduce((sum, s) => sum + qtyOf(p, s.id), 0);

function range(a, b) {
  if (a && b) return `${a} – ${b}`;
  return a || b || '—';
}

function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = 'toast'), 2600);
}

/* ========== التبويبات ========== */
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $('#tab-' + btn.dataset.tab).classList.add('active');
    renderAll();
  });
});

/* ========== النوافذ ========== */
function openModal(id) { $('#' + id).classList.add('open'); }
function closeModal(id) { $('#' + id).classList.remove('open'); }

document.querySelectorAll('.modal').forEach(m => {
  m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
});

/* ========== حركة المخزن (أساسية) ========== */
function addMovement({ productId, sizeId, type, qty, note = '', date = todayLocal() }) {
  const p = getProduct(productId);
  const current = qtyOf(p, sizeId);
  const change = type === 'out' ? -Math.abs(qty) : type === 'in' ? Math.abs(qty) : qty;
  const balance = current + change;
  p.stock[sizeId] = balance;
  db.movements.push({
    id: uid(), productId, sizeId, type, qty: change, balance, note, date, at: Date.now()
  });
}

/* ========== لوحة التحكم ========== */
function renderDashboard() {
  const pieces = db.products.reduce((s, p) => s + totalQty(p), 0);
  const value = db.products.reduce((s, p) => s + totalQty(p) * Number(p.price || 0), 0);

  const lows = [];
  db.products.forEach(p => db.sizes.forEach(s => {
    const q = qtyOf(p, s.id);
    if (q <= Number(p.minStock || 0)) lows.push({ p, s, q });
  }));
  lows.sort((a, b) => a.q - b.q);

  $('#stProducts').textContent = fmt(db.products.length);
  $('#stPieces').textContent = fmt(pieces);
  $('#stValue').textContent = money(value);
  $('#stLow').textContent = fmt(lows.length);

  // أعمدة المقاسات
  const bySize = db.sizes.map(s => ({ s, q: db.products.reduce((sum, p) => sum + qtyOf(p, s.id), 0) }));
  const max = Math.max(1, ...bySize.map(x => x.q));
  $('#sizeBars').innerHTML = db.sizes.length
    ? bySize.map(({ s, q }) => `
      <div class="bar-row">
        <b>${esc(s.name)}</b>
        <div class="bar-track"><div class="bar-fill" style="width:${(q / max) * 100}%"></div></div>
        <span>${fmt(q)} قطعة</span>
      </div>`).join('')
    : '<p class="empty">لا توجد مقاسات</p>';

  // النواقص
  $('#lowList').innerHTML = !db.products.length
    ? '<p class="empty">أضف منتجات لعرض التنبيهات</p>'
    : lows.length
      ? lows.slice(0, 10).map(({ p, s, q }) => `
        <div class="low-item">
          <div><span class="code">${esc(p.code)}</span> ${esc(p.name)} — <b>${esc(s.name)}</b></div>
          <span class="chip ${q === 0 ? 'zero' : 'low'}">${q === 0 ? 'نفد' : 'متبقي ' + fmt(q)}</span>
        </div>`).join('') + (lows.length > 10 ? `<p class="hint">و ${fmt(lows.length - 10)} مقاسات أخرى...</p>` : '')
      : '<p class="empty">✓ كل المقاسات فوق حد التنبيه</p>';

  // آخر الحركات
  const recent = [...db.movements].sort((a, b) => b.at - a.at).slice(0, 8);
  $('#recentTable').innerHTML = movementsTableHTML(recent, false);
}

/* ========== المنتجات ========== */
function renderProducts() {
  const q = $('#prodSearch').value.trim().toLowerCase();
  const cat = $('#prodCategory').value;

  const list = db.products.filter(p => {
    const text = `${p.code} ${p.name} ${p.color} ${p.category}`.toLowerCase();
    return (!q || text.includes(q)) && (!cat || p.category === cat);
  });

  if (!db.products.length) {
    $('#productsTable').innerHTML = `<tr><td class="empty">لا توجد منتجات بعد — اضغط "+ منتج جديد" للبدء</td></tr>`;
    return;
  }

  $('#productsTable').innerHTML = `
    <thead><tr>
      <th>الكود</th><th>المنتج</th><th>اللون</th><th>النوع</th>
      <th>الكميات حسب المقاس</th><th>الإجمالي</th><th>السعر</th><th></th>
    </tr></thead>
    <tbody>
    ${list.length ? list.map(p => `
      <tr>
        <td><span class="code">${esc(p.code)}</span></td>
        <td><b>${esc(p.name)}</b></td>
        <td>${esc(p.color) || '—'}</td>
        <td>${esc(p.category) || '—'}</td>
        <td><div class="size-chips">${db.sizes.map(s => {
          const qty = qtyOf(p, s.id);
          const cls = qty === 0 ? 'zero' : qty <= Number(p.minStock || 0) ? 'low' : '';
          return `<span class="chip ${cls}">${esc(s.name)}: ${fmt(qty)}</span>`;
        }).join('')}</div></td>
        <td><b>${fmt(totalQty(p))}</b></td>
        <td>${money(p.price)}</td>
        <td style="white-space:nowrap">
          <button class="icon-btn" title="حركة" onclick="openMovementModal('${p.id}')">⇅</button>
          <button class="icon-btn" title="تعديل" onclick="openProductModal('${p.id}')">✎</button>
          <button class="icon-btn" title="حذف" onclick="deleteProduct('${p.id}')">🗑</button>
        </td>
      </tr>`).join('') : `<tr><td colspan="8" class="empty">لا توجد نتائج مطابقة</td></tr>`}
    </tbody>`;
}

function refreshCategories() {
  const cats = [...new Set(db.products.map(p => p.category).filter(Boolean))].sort();
  const sel = $('#prodCategory');
  const cur = sel.value;
  sel.innerHTML = '<option value="">كل الأنواع</option>' + cats.map(c => `<option>${esc(c)}</option>`).join('');
  sel.value = cats.includes(cur) ? cur : '';
  $('#categoryList').innerHTML = cats.map(c => `<option value="${esc(c)}">`).join('');
}

function openProductModal(id) {
  const form = $('#productForm');
  form.reset();
  const p = id ? getProduct(id) : null;

  $('#productModalTitle').textContent = p ? 'تعديل منتج' : 'منتج جديد';
  $('#productEditHint').hidden = !p;
  form.id.value = p?.id || '';
  form.code.value = p?.code || '';
  form.name.value = p?.name || '';
  form.color.value = p?.color || '';
  form.category.value = p?.category || '';
  form.price.value = p?.price ?? 0;
  form.minStock.value = p?.minStock ?? 5;

  $('#productSizeInputs').innerHTML = db.sizes.length
    ? db.sizes.map(s => `
      <label>${esc(s.name)}
        <input type="number" min="0" name="qty-${s.id}" value="${p ? qtyOf(p, s.id) : 0}">
      </label>`).join('')
    : '<p class="hint">أضف مقاسات أولاً من تبويب "المقاسات".</p>';

  openModal('productModal');
  setTimeout(() => form.code.focus(), 50);
}

$('#productForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  const id = f.id.value;
  const code = f.code.value.trim();

  if (db.products.some(p => p.code.toLowerCase() === code.toLowerCase() && p.id !== id)) {
    toast('الكود ده مستخدم لمنتج تاني', true);
    return;
  }

  const data = {
    code,
    name: f.name.value.trim(),
    color: f.color.value.trim(),
    category: f.category.value.trim(),
    price: Number(f.price.value) || 0,
    minStock: Number(f.minStock.value) || 0
  };

  if (id) {
    const p = getProduct(id);
    Object.assign(p, data);
    db.sizes.forEach(s => {
      const newQty = Math.max(0, Number(f['qty-' + s.id]?.value) || 0);
      const diff = newQty - qtyOf(p, s.id);
      if (diff !== 0) addMovement({ productId: p.id, sizeId: s.id, type: 'adjust', qty: diff, note: 'تعديل يدوي للكمية' });
    });
    toast('تم تعديل المنتج');
  } else {
    const p = { id: uid(), ...data, stock: {}, createdAt: Date.now() };
    db.products.push(p);
    db.sizes.forEach(s => {
      const qty = Math.max(0, Number(f['qty-' + s.id]?.value) || 0);
      p.stock[s.id] = 0;
      if (qty > 0) addMovement({ productId: p.id, sizeId: s.id, type: 'in', qty, note: 'رصيد افتتاحي' });
    });
    toast('تمت إضافة المنتج');
  }

  saveDB();
  closeModal('productModal');
  renderAll();
});

function deleteProduct(id) {
  const p = getProduct(id);
  if (!confirm(`حذف المنتج "${p.name}" وكل حركاته؟`)) return;
  db.products = db.products.filter(x => x.id !== id);
  db.movements = db.movements.filter(m => m.productId !== id);
  saveDB();
  renderAll();
  toast('تم حذف المنتج');
}

/* ========== الحركات ========== */
function movementsTableHTML(list, showNote = true) {
  if (!list.length) return `<tr><td class="empty">لا توجد حركات</td></tr>`;
  return `
    <thead><tr>
      <th>التاريخ</th><th>المنتج</th><th>المقاس</th><th>النوع</th>
      <th>الكمية</th><th>الرصيد بعد</th>${showNote ? '<th>ملاحظة</th>' : ''}
    </tr></thead>
    <tbody>${list.map(m => {
      const p = getProduct(m.productId);
      const s = getSize(m.sizeId);
      return `<tr>
        <td>${fmtDate(m.date)}</td>
        <td>${p ? `<span class="code">${esc(p.code)}</span> ${esc(p.name)}` : '<span class="muted">محذوف</span>'}</td>
        <td><b>${s ? esc(s.name) : '—'}</b></td>
        <td><span class="badge ${m.type}">${TYPE_LABEL[m.type]}</span></td>
        <td dir="ltr" style="text-align:right"><b>${m.qty > 0 ? '+' : ''}${fmt(m.qty)}</b></td>
        <td>${fmt(m.balance)}</td>
        ${showNote ? `<td class="muted">${esc(m.note) || '—'}</td>` : ''}
      </tr>`;
    }).join('')}</tbody>`;
}

function renderMovements() {
  const q = $('#movSearch').value.trim().toLowerCase();
  const type = $('#movType').value;
  const from = $('#movFrom').value;
  const to = $('#movTo').value;

  const list = db.movements.filter(m => {
    const p = getProduct(m.productId);
    const text = `${p?.code || ''} ${p?.name || ''} ${m.note}`.toLowerCase();
    return (!q || text.includes(q))
      && (!type || m.type === type)
      && (!from || m.date >= from)
      && (!to || m.date <= to);
  }).sort((a, b) => b.at - a.at);

  $('#movementsTable').innerHTML = movementsTableHTML(list);
}

function openMovementModal(productId) {
  if (!db.products.length) { toast('أضف منتج الأول', true); return; }
  if (!db.sizes.length) { toast('أضف مقاسات الأول', true); return; }

  const form = $('#movementForm');
  form.reset();
  form.date.value = todayLocal();

  $('#movProduct').innerHTML = db.products
    .map(p => `<option value="${p.id}">${esc(p.code)} — ${esc(p.name)}${p.color ? ' (' + esc(p.color) + ')' : ''}</option>`)
    .join('');
  if (productId) $('#movProduct').value = productId;

  fillMovementSizes();
  openModal('movementModal');
}

function fillMovementSizes() {
  const p = getProduct($('#movProduct').value);
  const cur = $('#movSize').value;
  $('#movSize').innerHTML = db.sizes
    .map(s => `<option value="${s.id}">${esc(s.name)} (المتاح: ${fmt(qtyOf(p, s.id))})</option>`)
    .join('');
  if (cur && getSize(cur)) $('#movSize').value = cur;
  updateMovementHint();
}

function updateMovementHint() {
  const p = getProduct($('#movProduct').value);
  const s = getSize($('#movSize').value);
  if (p && s) $('#movCurrent').textContent = `الرصيد الحالي لمقاس ${s.name}: ${fmt(qtyOf(p, s.id))} قطعة`;
}

$('#movProduct').addEventListener('change', fillMovementSizes);
$('#movSize').addEventListener('change', updateMovementHint);

$('#movementForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  const productId = f.productId.value;
  const sizeId = f.sizeId.value;
  const type = f.type.value;
  const qty = Number(f.qty.value);
  const p = getProduct(productId);

  if (!qty || qty < 1) { toast('اكتب كمية صحيحة', true); return; }
  if (type === 'out' && qty > qtyOf(p, sizeId)) {
    toast(`الكمية المتاحة ${fmt(qtyOf(p, sizeId))} بس`, true);
    return;
  }

  addMovement({ productId, sizeId, type, qty, note: f.note.value.trim(), date: f.date.value });
  saveDB();
  closeModal('movementModal');
  renderAll();
  toast(type === 'in' ? 'تم تسجيل الوارد' : 'تم تسجيل الصادر');
});

['#movSearch', '#movType', '#movFrom', '#movTo'].forEach(sel =>
  $(sel).addEventListener('input', renderMovements));
['#prodSearch', '#prodCategory'].forEach(sel =>
  $(sel).addEventListener('input', renderProducts));

/* ========== المقاسات ========== */
function renderSizes() {
  if (!db.sizes.length) {
    $('#sizesTable').innerHTML = `<tr><td class="empty">لا توجد مقاسات</td></tr>`;
    return;
  }
  $('#sizesTable').innerHTML = `
    <thead><tr>
      <th>الترتيب</th><th>المقاس</th><th>محيط الوسط (سم)</th><th>محيط الأرداف (سم)</th>
      <th>ملاحظات</th><th>القطع في المخزن</th><th></th>
    </tr></thead>
    <tbody>${db.sizes.map((s, i) => `
      <tr>
        <td>
          <button class="icon-btn" title="لأعلى" onclick="moveSize(${i}, -1)" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button class="icon-btn" title="لأسفل" onclick="moveSize(${i}, 1)" ${i === db.sizes.length - 1 ? 'disabled' : ''}>▼</button>
        </td>
        <td><span class="code" style="font-size:15px">${esc(s.name)}</span></td>
        <td>${range(s.waistMin, s.waistMax)}</td>
        <td>${range(s.hipMin, s.hipMax)}</td>
        <td class="muted">${esc(s.notes) || '—'}</td>
        <td><b>${fmt(db.products.reduce((sum, p) => sum + qtyOf(p, s.id), 0))}</b></td>
        <td style="white-space:nowrap">
          <button class="icon-btn" title="تعديل" onclick="openSizeModal('${s.id}')">✎</button>
          <button class="icon-btn" title="حذف" onclick="deleteSize('${s.id}')">🗑</button>
        </td>
      </tr>`).join('')}
    </tbody>`;
}

function openSizeModal(id) {
  const form = $('#sizeForm');
  form.reset();
  const s = id ? getSize(id) : null;
  $('#sizeModalTitle').textContent = s ? 'تعديل مقاس' : 'مقاس جديد';
  ['id', 'name', 'waistMin', 'waistMax', 'hipMin', 'hipMax', 'notes'].forEach(k => {
    form[k].value = s?.[k] ?? '';
  });
  openModal('sizeModal');
  setTimeout(() => form.name.focus(), 50);
}

$('#sizeForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  const id = f.id.value;
  const name = f.name.value.trim();

  if (db.sizes.some(s => s.name.toLowerCase() === name.toLowerCase() && s.id !== id)) {
    toast('المقاس ده موجود بالفعل', true);
    return;
  }

  const num = v => (v === '' ? '' : Number(v));
  const data = {
    name,
    waistMin: num(f.waistMin.value), waistMax: num(f.waistMax.value),
    hipMin: num(f.hipMin.value), hipMax: num(f.hipMax.value),
    notes: f.notes.value.trim()
  };

  if (id) Object.assign(getSize(id), data);
  else db.sizes.push({ id: uid(), ...data });

  saveDB();
  closeModal('sizeModal');
  renderAll();
  toast(id ? 'تم تعديل المقاس' : 'تمت إضافة المقاس');
});

function deleteSize(id) {
  const s = getSize(id);
  const inStock = db.products.reduce((sum, p) => sum + qtyOf(p, id), 0);
  if (inStock > 0) {
    toast(`لا يمكن حذف ${s.name} — فيه ${fmt(inStock)} قطعة في المخزن`, true);
    return;
  }
  if (!confirm(`حذف المقاس "${s.name}"؟`)) return;
  db.sizes = db.sizes.filter(x => x.id !== id);
  db.products.forEach(p => delete p.stock[id]);
  saveDB();
  renderAll();
  toast('تم حذف المقاس');
}

function moveSize(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= db.sizes.length) return;
  [db.sizes[i], db.sizes[j]] = [db.sizes[j], db.sizes[i]];
  saveDB();
  renderAll();
}

/* ========== الإعدادات: تصدير واستيراد ========== */
function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function exportJSON() {
  download(`lunera-backup-${todayLocal()}.json`, JSON.stringify(db, null, 2), 'application/json');
  toast('تم تحميل النسخة الاحتياطية');
}

const csvCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;

function exportCSV() {
  const head = ['الكود', 'المنتج', 'اللون', 'النوع', 'السعر', ...db.sizes.map(s => s.name), 'الإجمالي'];
  const rows = db.products.map(p => [
    p.code, p.name, p.color, p.category, p.price,
    ...db.sizes.map(s => qtyOf(p, s.id)), totalQty(p)
  ]);
  const csv = '\uFEFF' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
  download(`lunera-stock-${todayLocal()}.csv`, csv, 'text/csv;charset=utf-8');
}

function exportMovementsCSV() {
  const head = ['التاريخ', 'الكود', 'المنتج', 'المقاس', 'النوع', 'الكمية', 'الرصيد بعد', 'ملاحظة'];
  const rows = [...db.movements].sort((a, b) => a.at - b.at).map(m => {
    const p = getProduct(m.productId);
    return [m.date, p?.code, p?.name, getSize(m.sizeId)?.name, TYPE_LABEL[m.type], m.qty, m.balance, m.note];
  });
  const csv = '\uFEFF' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
  download(`lunera-movements-${todayLocal()}.csv`, csv, 'text/csv;charset=utf-8');
}

$('#importFile').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const d = JSON.parse(reader.result);
      if (!Array.isArray(d.sizes) || !Array.isArray(d.products) || !Array.isArray(d.movements)) throw new Error();
      if (!confirm('استرجاع النسخة هيستبدل كل البيانات الحالية. متأكد؟')) return;
      db = { sizes: d.sizes, products: d.products, movements: d.movements };
      saveDB();
      renderAll();
      toast('تم استرجاع البيانات');
    } catch {
      toast('الملف غير صالح', true);
    } finally {
      e.target.value = '';
    }
  };
  reader.readAsText(file);
});

function resetAll() {
  if (!confirm('هيتم مسح كل المنتجات والحركات نهائيًا. متأكد؟')) return;
  if (!confirm('تأكيد أخير: مسح كل البيانات؟')) return;
  db = freshDB();
  saveDB();
  renderAll();
  toast('تم مسح البيانات');
}

/* ========== تشغيل ========== */
function renderAll() {
  refreshCategories();
  renderDashboard();
  renderProducts();
  renderMovements();
  renderSizes();
}

saveDB();
renderAll();
