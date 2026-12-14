API.requireLogin();

const banner = document.getElementById('banner');
const search = document.getElementById('search');
const lowOnly = document.getElementById('low-only');
const state = document.getElementById('state');
const tableWrap = document.getElementById('table-wrap');
const rows = document.getElementById('rows');
const alertsList = document.getElementById('alerts-list');

const productModal = document.getElementById('product-modal');
const productForm = document.getElementById('product-form');
const productError = document.getElementById('product-error');
const deleteModal = document.getElementById('delete-modal');

let products = [];
let alerts = [];
let week = null;        // sales report for the last 7 days
let editingId = null;   // null means we are adding a new product
let deletingId = null;
let bannerTimer;

// small helper so product names are always added as text, never as HTML
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function flash(text, ok = true) {
  banner.textContent = text;
  banner.className = ok ? 'notice ok' : 'notice';
  banner.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { banner.hidden = true; }, 5000);
}

function statusOf(p) {
  if (p.quantity === 0) return 'out';
  return p.status === 'low' ? 'low' : 'ok';
}

// popups: move focus in, keep Tab inside, give focus back when closed
let lastFocus = null;

function openModal(overlay, focusTarget) {
  lastFocus = document.activeElement;
  overlay.hidden = false;
  focusTarget.focus();
}

function closeModal(overlay) {
  if (overlay.hidden) return;
  overlay.hidden = true;
  if (lastFocus && lastFocus.isConnected) lastFocus.focus();
}

function keepTabInside(e, overlay) {
  if (e.key !== 'Tab') return;
  const items = [...overlay.querySelectorAll('button, input')].filter((n) => !n.disabled);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

/* ---------- loading data ---------- */

async function fetchData() {
  const [p, a, w] = await Promise.all([
    API.request('/products'),
    API.request('/alerts'),
    // the dashboard still works if the report cannot load
    API.request('/reports/sales?days=7').catch(() => null),
  ]);
  products = p;
  alerts = a;
  week = w;
  render();
}

async function loadFirstTime() {
  state.textContent = 'Loading your products...';
  state.hidden = false;
  try {
    await fetchData();
  } catch (err) {
    tableWrap.hidden = true;
    state.replaceChildren(el('p', '', 'Could not load your products. ' + err.message));
    const retry = el('button', 'btn btn-outline', 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', loadFirstTime);
    state.appendChild(retry);
    state.hidden = false;
  }
}

// used after a change, so the page does not flash "Loading"
async function reload() {
  try {
    await fetchData();
  } catch (err) {
    flash(err.message, false);
  }
}

/* ---------- drawing the page ---------- */

function render() {
  renderShop();
  renderStats();
  renderHealth();
  renderAlerts();
  renderTopSellers();
  renderTable();
}

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

function renderGreeting() {
  const hour = new Date().getHours();
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const user = API.user() || {};
  document.getElementById('greeting').textContent = part + (user.username ? ', ' + user.username : '');
  document.getElementById('today').textContent =
    new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

function renderStats() {
  const units = products.reduce((sum, p) => sum + p.quantity, 0);
  document.getElementById('stat-total').textContent = products.length;
  document.getElementById('stat-units').textContent = plural(units, 'unit', 'units') + ' on the shelf';
  document.getElementById('stat-out').textContent = products.filter((p) => statusOf(p) === 'out').length;
  document.getElementById('stat-low').textContent = products.filter((p) => statusOf(p) === 'low').length;
  document.getElementById('stat-sold').textContent = week ? week.total_units : '-';
}

function renderHealth() {
  const count = { ok: 0, low: 0, out: 0 };
  products.forEach((p) => { count[statusOf(p)] += 1; });
  const total = products.length;
  const bar = document.getElementById('health-bar');
  ['ok', 'low', 'out'].forEach((k) => {
    bar.querySelector('.' + k).style.width = total ? (count[k] / total) * 100 + '%' : '0';
    document.getElementById('h-' + k).textContent = count[k];
  });
  document.getElementById('health-text').textContent = total === 0
    ? 'Add products to see this'
    : Math.round((count.ok / total) * 100) + '% of your products are well stocked';
}

// "3 hours ago" style times for alerts
function timeAgo(value) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return 'Just now';
  const steps = [[60, 'minute'], [3600, 'hour'], [86400, 'day']];
  let label = 'minute';
  let size = 60;
  steps.forEach(([s, name]) => { if (seconds >= s) { size = s; label = name; } });
  const n = Math.floor(seconds / size);
  return plural(n, label, label + 's') + ' ago';
}

function renderAlerts() {
  document.getElementById('alerts-title').textContent =
    alerts.length > 0 ? 'Low stock alerts (' + alerts.length + ')' : 'Low stock alerts';
  alertsList.replaceChildren();

  if (alerts.length === 0) {
    const clear = el('div', 'all-clear');
    const mark = el('span', 'ai');
    mark.appendChild(icon('check'));
    clear.appendChild(mark);
    clear.appendChild(el('span', '', 'All clear. None of your products are low on stock.'));
    alertsList.appendChild(clear);
  }

  alerts.forEach((a) => {
    const product = products.find((p) => p.id === a.product_id);
    const isOut = product && product.quantity === 0;
    const item = el('div', 'alert-item' + (isOut ? ' out' : '') + (a.is_read ? ' read' : ''));
    const mark = el('span', 'ai');
    mark.appendChild(icon('alert', 'sm'));
    item.appendChild(mark);
    const body = el('div', 'alert-body');
    // the saved message keeps the count from when the alert started, so show today's count instead
    let text = a.message;
    if (product) {
      text = product.quantity === 0
        ? product.name + ' is out of stock.'
        : product.name + ' is low: ' + product.quantity + ' left (alert at ' + product.low_stock_level + ').';
    }
    body.appendChild(el('span', 'alert-text', text));
    body.appendChild(el('span', 'alert-time', 'Since ' + timeAgo(a.created_at).toLowerCase() + (a.is_read ? ' · read' : '')));
    item.appendChild(body);
    if (!a.is_read) {
      const button = el('button', 'link-btn', 'Mark read');
      button.type = 'button';
      button.addEventListener('click', () => markRead(a, button));
      item.appendChild(button);
    }
    alertsList.appendChild(item);
  });

  // the number in the nav bar counts unread alerts
  if (window.setBellCount) window.setBellCount(alerts.filter((a) => !a.is_read).length);
}

function renderTopSellers() {
  const list = document.getElementById('top-list');
  list.replaceChildren();
  const sold = week ? week.products.filter((p) => p.units_sold > 0).slice(0, 5) : [];
  if (sold.length === 0) {
    list.appendChild(el('li', 'empty', week ? 'No sales recorded this week yet.' : 'Could not load sales.'));
    return;
  }
  sold.forEach((p) => {
    const li = el('li');
    li.appendChild(el('span', 'tn', p.name));
    li.appendChild(el('span', 'tu', plural(p.units_sold, 'unit', 'units')));
    list.appendChild(li);
  });
}

function cell(text, label) {
  const td = el('td', '', text);
  td.setAttribute('data-label', label);
  return td;
}

function buildRow(p) {
  const tr = el('tr');
  const s = statusOf(p);

  const nameCell = cell('', 'Product');
  const box = el('div', 'product-cell');
  if (p.image) {
    const thumb = el('span', 'thumb has-photo');
    const img = el('img');
    img.src = p.image;
    img.alt = '';
    img.loading = 'lazy';
    // a missing photo falls back to the first letter
    img.addEventListener('error', () => {
      thumb.className = 'thumb';
      thumb.textContent = p.name.charAt(0).toUpperCase();
    }, { once: true });
    thumb.appendChild(img);
    box.appendChild(thumb);
  } else {
    box.appendChild(el('span', 'thumb', p.name.charAt(0).toUpperCase()));
  }
  const names = el('div', 'product-names');
  names.appendChild(el('span', 'product-name', p.name));
  names.appendChild(el('span', 'product-price' + (p.price > 0 ? '' : ' none'),
    p.price > 0 ? 'KSh ' + Number(p.price).toLocaleString('en-KE') : 'Not in the shop'));
  box.appendChild(names);
  nameCell.appendChild(box);
  tr.appendChild(nameCell);

  // the bar is full at three times the alert level
  const stockCell = cell('', 'Stock');
  const stock = el('div', 'stock-cell');
  stock.appendChild(el('span', 'qty', String(p.quantity)));
  stock.appendChild(el('span', 'of', ' · alert at ' + p.low_stock_level));
  const meter = el('div', 'meter ' + s);
  const fill = el('span');
  const full = Math.max(p.low_stock_level * 3, 1);
  fill.style.width = (p.quantity === 0 ? 0 : Math.max(4, Math.min(100, (p.quantity / full) * 100))) + '%';
  meter.appendChild(fill);
  stock.appendChild(meter);
  stockCell.appendChild(stock);
  tr.appendChild(stockCell);

  const statusCell = cell('', 'Status');
  const labels = { ok: 'In stock', low: 'Low stock', out: 'Out of stock' };
  statusCell.appendChild(el('span', 'badge ' + s, labels[s]));
  tr.appendChild(statusCell);

  const soldCell = cell('', 'Sold today');
  const sold = el('div', 'sold');
  const input = el('input');
  input.type = 'number';
  input.min = '1';
  input.step = '1';
  input.placeholder = '0';
  input.setAttribute('aria-label', 'Sold today for ' + p.name);
  const update = el('button', 'btn btn-small', 'Save');
  update.type = 'button';
  const send = () => sellStock(p, input, update);
  update.addEventListener('click', send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  sold.appendChild(input);
  sold.appendChild(update);
  soldCell.appendChild(sold);
  tr.appendChild(soldCell);

  const actions = cell('', 'Actions');
  const buttons = el('div', 'actions');
  const edit = el('button', 'icon-btn');
  edit.type = 'button';
  edit.title = 'Edit';
  edit.setAttribute('aria-label', 'Edit ' + p.name);
  edit.appendChild(icon('edit', 'sm'));
  edit.addEventListener('click', () => openProductModal(p));
  const del = el('button', 'icon-btn danger');
  del.type = 'button';
  del.title = 'Delete';
  del.setAttribute('aria-label', 'Delete ' + p.name);
  del.appendChild(icon('trash', 'sm'));
  del.addEventListener('click', () => openDeleteModal(p));
  buttons.appendChild(edit);
  buttons.appendChild(del);
  actions.appendChild(buttons);
  tr.appendChild(actions);

  return tr;
}

function renderTable() {
  const term = search.value.trim().toLowerCase();
  const shown = products.filter((p) =>
    p.name.toLowerCase().includes(term) && (!lowOnly.checked || statusOf(p) !== 'ok'));

  rows.replaceChildren();
  shown.forEach((p) => rows.appendChild(buildRow(p)));
  tableWrap.hidden = shown.length === 0;

  state.replaceChildren();
  if (products.length === 0) {
    state.appendChild(el('p', '', 'No products yet.'));
    state.appendChild(el('p', 'muted', 'Add your first product to start tracking stock.'));
    const add = el('button', 'btn', 'Add product');
    add.type = 'button';
    add.addEventListener('click', () => openProductModal(null));
    state.appendChild(add);
    state.hidden = false;
  } else if (shown.length === 0) {
    const text = term
      ? 'No products match "' + search.value.trim() + '".'
      : 'None of your products are low on stock.';
    state.appendChild(el('p', '', text));
    if (term) {
      const clear = el('button', 'btn btn-outline', 'Clear search');
      clear.type = 'button';
      clear.addEventListener('click', () => { search.value = ''; renderTable(); });
      state.appendChild(clear);
    }
    state.hidden = false;
  } else {
    state.hidden = true;
  }
}

/* ---------- actions ---------- */

async function sellStock(p, input, button) {
  const raw = input.value.trim();
  const sold = Number(raw);
  if (raw === '' || !Number.isInteger(sold) || sold <= 0) {
    return flash('Quantity sold must be a whole number greater than 0.', false);
  }

  button.disabled = true;
  try {
    const updated = await API.request('/products/' + p.id + '/update-stock', {
      method: 'POST',
      body: JSON.stringify({ quantity_sold: sold }),
    });
    let text = updated.name + ' updated: ' + updated.quantity + ' left.';
    if (updated.status === 'low' && p.status !== 'low') text += ' Low stock alert created.';
    flash(text);
    await reload();
  } catch (err) {
    flash(err.message, false);
    button.disabled = false;
  }
}

async function markRead(alert, button) {
  button.disabled = true;
  try {
    await API.request('/alerts/' + alert.id + '/read', { method: 'PUT' });
    await reload();
  } catch (err) {
    flash(err.message, false);
    button.disabled = false;
  }
}

/* ---------- add and edit popup ---------- */

function openProductModal(p) {
  editingId = p ? p.id : null;
  document.getElementById('product-title').textContent = p ? 'Edit product' : 'Add product';
  document.getElementById('p-name').value = p ? p.name : '';
  document.getElementById('p-quantity').value = p ? p.quantity : 0;
  document.getElementById('p-level').value = p ? p.low_stock_level : 20;
  document.getElementById('p-price').value = p && p.price > 0 ? p.price : '';
  fillStoreFields(p);
  productError.hidden = true;
  openModal(productModal, document.getElementById('p-name'));
}

/* the store details part of the form */
let chosenPhoto = null;
const $f = (id) => document.getElementById(id);

// a date from the server -> the value a datetime-local box wants, in this computer's time
function toLocalInput(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function showPhoto(src) {
  const box = $f('p-photo-preview');
  box.replaceChildren();
  if (!src) {
    box.appendChild(el('span', '', 'No photo'));
    return;
  }
  const img = el('img');
  img.src = src;
  img.alt = 'Product photo';
  img.addEventListener('error', () => box.replaceChildren(el('span', '', 'No photo yet')), { once: true });
  box.appendChild(img);
}

function fillStoreFields(p) {
  chosenPhoto = null;
  $f('p-photo').value = '';
  showPhoto(p && p.image);
  $f('p-category').value = (p && p.category) || '';
  $f('p-brand').value = (p && p.brand) || '';
  $f('p-old').value = p && p.old_price ? p.old_price : '';
  $f('p-sale').value = toLocalInput(p && p.sale_ends_at);
  $f('p-desc').value = (p && p.description) || '';
  let specs = {};
  try { specs = p && p.specs ? JSON.parse(p.specs) : {}; } catch { specs = {}; }
  $f('p-specs').value = Object.entries(specs).map(([k, v]) => `${k}: ${v}`).join('\n');
  // open the section when the product already has store details, so they are seen
  $f('store-fields').open = Boolean(p && (p.image || p.category || p.brand));
}

$f('p-photo').addEventListener('change', () => {
  const file = $f('p-photo').files[0];
  if (!file) return;
  if (file.size > 3 * 1024 * 1024) {
    $f('p-photo').value = '';
    return showProductError('That photo is bigger than 3 MB. Please choose a smaller one.');
  }
  chosenPhoto = file;
  showPhoto(URL.createObjectURL(file));
});

function readStoreFields() {
  const specs = {};
  for (const line of $f('p-specs').value.split('\n')) {
    const at = line.indexOf(':');
    if (at <= 0) continue;
    const label = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim();
    if (label && value) specs[label] = value;
  }
  const oldText = $f('p-old').value.trim();
  const sale = $f('p-sale').value;
  return {
    category: $f('p-category').value,
    brand: $f('p-brand').value.trim(),
    old_price: oldText === '' ? null : Number(oldText),
    sale_ends_at: sale ? new Date(sale).toISOString() : null,
    description: $f('p-desc').value.trim(),
    specs,
  };
}

async function uploadPhoto(productId, file) {
  const res = await fetch('/api/products/' + productId + '/photo', {
    method: 'POST',
    headers: { 'Content-Type': file.type, Authorization: 'Bearer ' + API.token() },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'The photo could not be saved.');
}

function closeProductModal() {
  closeModal(productModal);
}

function showProductError(text) {
  productError.textContent = text;
  productError.hidden = false;
}

productForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('p-name').value.trim();
  const quantityText = document.getElementById('p-quantity').value.trim();
  const levelText = document.getElementById('p-level').value.trim();
  const priceText = document.getElementById('p-price').value.trim();
  const quantity = Number(quantityText);
  const level = Number(levelText);
  const price = priceText === '' ? 0 : Number(priceText);

  if (!name) return showProductError('Product name is required.');
  if (quantityText === '' || levelText === '' || !Number.isInteger(quantity) || !Number.isInteger(level)
      || quantity < 0 || level < 0) {
    return showProductError('Quantity and alert level must be whole numbers, 0 or more.');
  }
  if (!Number.isInteger(price) || price < 0) return showProductError('Price must be whole shillings, 0 or more.');

  const save = document.getElementById('product-save');
  save.disabled = true;
  try {
    const adding = editingId === null;
    const store = readStoreFields();
    if (store.old_price !== null && (!Number.isInteger(store.old_price) || store.old_price < 0)) {
      throw new Error('The old price must be whole shillings.');
    }
    const saved = await API.request(adding ? '/products' : '/products/' + editingId, {
      method: adding ? 'POST' : 'PUT',
      body: JSON.stringify({ name, quantity, low_stock_level: level, price, ...store }),
    });
    if (chosenPhoto) await uploadPhoto(adding ? saved.id : editingId, chosenPhoto);
    closeProductModal();
    flash(adding ? 'Product added.' : 'Product updated.');
    await reload();
  } catch (err) {
    showProductError(err.message);
  } finally {
    save.disabled = false;
  }
});

document.getElementById('add-button').addEventListener('click', () => openProductModal(null));
document.getElementById('product-close').addEventListener('click', closeProductModal);
document.getElementById('product-cancel').addEventListener('click', closeProductModal);

/* ---------- delete popup ---------- */

function openDeleteModal(p) {
  deletingId = p.id;
  document.getElementById('delete-title').textContent = 'Delete "' + p.name + '"?';
  openModal(deleteModal, document.getElementById('delete-cancel'));
}

function closeDeleteModal() {
  closeModal(deleteModal);
  deletingId = null;
}

document.getElementById('delete-cancel').addEventListener('click', closeDeleteModal);
document.getElementById('delete-confirm').addEventListener('click', async () => {
  const button = document.getElementById('delete-confirm');
  button.disabled = true;
  try {
    await API.request('/products/' + deletingId, { method: 'DELETE' });
    closeDeleteModal();
    flash('Product deleted.');
    await reload();
  } catch (err) {
    closeDeleteModal();
    flash(err.message, false);
  } finally {
    button.disabled = false;
  }
});

// clicking the dark area or pressing Escape closes a popup
[productModal, deleteModal].forEach((overlay) => {
  overlay.addEventListener('keydown', (e) => keepTabInside(e, overlay));
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeProductModal();
      closeDeleteModal();
    }
  });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeProductModal();
    closeDeleteModal();
  }
});

/* ---------- search and filter ---------- */

search.addEventListener('input', renderTable);
lowOnly.addEventListener('change', renderTable);

// the nav bar search sends people here as dashboard.html?search=...
const startSearch = new URLSearchParams(window.location.search).get('search');
if (startSearch) search.value = startSearch;

if (API.isLoggedIn()) {
  renderGreeting();
  loadFirstTime();
}

/* ---------- online shop panel ---------- */

let shopUrl = '';

function renderShop() {
  const live = products.filter((p) => p.price > 0).length;
  document.getElementById('s-count').textContent = live;
}

async function loadShopPanel() {
  try {
    const [me, orders] = await Promise.all([API.request('/profile'), API.request('/orders?view=active')]);
    shopUrl = location.origin + (me.shop_slug === 'restock' ? '/' : '/shop/' + me.shop_slug);
    document.getElementById('shop-url').value = shopUrl;
    document.getElementById('s-live').href = shopUrl;
    document.getElementById('s-live').target = '_blank';
    document.getElementById('s-pack').textContent = orders.counts.to_pack;
    document.getElementById('s-today').textContent = 'KSh ' + Number(orders.counts.paid_today).toLocaleString('en-KE');
  } catch { /* the panel keeps its placeholders */ }
}

document.getElementById('copy-shop').addEventListener('click', async () => {
  const btn = document.getElementById('copy-shop');
  try {
    await navigator.clipboard.writeText(shopUrl);
  } catch {
    document.getElementById('shop-url').select();
  }
  btn.textContent = 'Copied';
  setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
});

if (API.isLoggedIn()) loadShopPanel();

/* ---------- customers waiting for a sold-out product ---------- */

async function loadWaiting() {
  let list;
  try {
    list = await API.request('/products/waiting');
  } catch {
    return;
  }
  const panel = document.getElementById('waiting-panel');
  panel.hidden = list.length === 0;
  document.getElementById('waiting-count').textContent = list.length ? String(list.length) : '';
  const ul = document.getElementById('waiting-list');
  ul.replaceChildren();
  for (const w of list) {
    const li = el('li');
    const main = el('div', 'w-main');
    main.appendChild(el('span', 'w-name', w.name));
    const phone = el('a', 'w-phone', w.phone);
    phone.href = 'tel:' + w.phone;
    main.appendChild(phone);
    li.appendChild(main);
    li.appendChild(el('span', 'badge ' + (w.back_in_stock ? 'ok' : 'out'), w.back_in_stock ? 'Back in stock' : 'Still out'));
    const done = el('button', 'btn btn-small btn-outline', 'Told');
    done.type = 'button';
    done.title = 'Mark this customer as told';
    done.addEventListener('click', async () => {
      done.disabled = true;
      try {
        await API.request('/products/waiting/' + w.id + '/done', { method: 'POST' });
        await loadWaiting();
      } catch {
        done.disabled = false;
      }
    });
    li.appendChild(done);
    ul.appendChild(li);
  }
}

if (API.isLoggedIn()) loadWaiting();

