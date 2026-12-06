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
  const [p, a] = await Promise.all([API.request('/products'), API.request('/alerts')]);
  products = p;
  alerts = a;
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
  renderStats();
  renderAlerts();
  renderTable();
}

function renderStats() {
  document.getElementById('stat-total').textContent = products.length;
  document.getElementById('stat-out').textContent = products.filter((p) => statusOf(p) === 'out').length;
  document.getElementById('stat-low').textContent = products.filter((p) => statusOf(p) === 'low').length;
}

function renderAlerts() {
  document.getElementById('alerts-title').textContent =
    alerts.length > 0 ? 'Low stock alerts (' + alerts.length + ')' : 'Low stock alerts';
  alertsList.replaceChildren();

  if (alerts.length === 0) {
    alertsList.appendChild(el('p', 'muted', 'None of your products are low on stock.'));
  }

  alerts.forEach((a) => {
    const item = el('div', a.is_read ? 'alert-item read' : 'alert-item');
    item.appendChild(el('span', 'alert-text', a.message));
    if (!a.is_read) {
      const button = el('button', 'btn btn-outline btn-small', 'Mark as read');
      button.type = 'button';
      button.addEventListener('click', () => markRead(a, button));
      item.appendChild(button);
    }
    alertsList.appendChild(item);
  });

  // the number in the nav bar counts unread alerts
  if (window.setBellCount) window.setBellCount(alerts.filter((a) => !a.is_read).length);
}

function cell(text, label) {
  const td = el('td', '', text);
  td.setAttribute('data-label', label);
  return td;
}

function buildRow(p) {
  const tr = el('tr');
  const s = statusOf(p);

  tr.appendChild(cell(p.name, 'Product'));
  tr.appendChild(cell(String(p.quantity), 'Quantity'));
  tr.appendChild(cell(String(p.low_stock_level), 'Alert at'));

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
  const update = el('button', 'btn btn-small', 'Update');
  update.type = 'button';
  const send = () => sellStock(p, input, update);
  update.addEventListener('click', send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  sold.appendChild(input);
  sold.appendChild(update);
  soldCell.appendChild(sold);
  tr.appendChild(soldCell);

  const actions = cell('', 'Actions');
  const box = el('div', 'actions');
  const edit = el('button', 'btn btn-outline btn-small', 'Edit');
  edit.type = 'button';
  edit.addEventListener('click', () => openProductModal(p));
  const del = el('button', 'btn btn-danger btn-small', 'Delete');
  del.type = 'button';
  del.addEventListener('click', () => openDeleteModal(p));
  box.appendChild(edit);
  box.appendChild(del);
  actions.appendChild(box);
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
  productError.hidden = true;
  openModal(productModal, document.getElementById('p-name'));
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
  const quantity = Number(quantityText);
  const level = Number(levelText);

  if (!name) return showProductError('Product name is required.');
  if (quantityText === '' || levelText === '' || !Number.isInteger(quantity) || !Number.isInteger(level)
      || quantity < 0 || level < 0) {
    return showProductError('Quantity and alert level must be whole numbers, 0 or more.');
  }

  const save = document.getElementById('product-save');
  save.disabled = true;
  try {
    const adding = editingId === null;
    await API.request(adding ? '/products' : '/products/' + editingId, {
      method: adding ? 'POST' : 'PUT',
      body: JSON.stringify({ name, quantity, low_stock_level: level }),
    });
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

if (API.isLoggedIn()) loadFirstTime();