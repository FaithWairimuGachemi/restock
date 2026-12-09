API.requireLogin();

const period = document.getElementById('period');
const summary = document.getElementById('summary');
const state = document.getElementById('state');
const tableWrap = document.getElementById('table-wrap');
const rows = document.getElementById('rows');
const unsoldBox = document.getElementById('unsold-box');
const unsoldList = document.getElementById('unsold-list');
const note = document.getElementById('note');

// adds text safely, product names are never treated as HTML
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function cell(label) {
  const td = el('td');
  td.setAttribute('data-label', label);
  return td;
}

// how long the current stock lasts at the average selling rate
function stockLasts(p, days) {
  if (p.in_stock === 0) return 'Out of stock';
  const perDay = p.units_sold / days;
  const left = Math.floor(p.in_stock / perDay);
  if (left < 1) return 'Less than a day';
  if (left > 365) return 'More than a year';
  return 'About ' + left + (left === 1 ? ' day' : ' days');
}

function showState(lines, button) {
  state.replaceChildren();
  lines.forEach((text, i) => state.appendChild(el('p', i === 0 ? '' : 'muted', text)));
  if (button) state.appendChild(button);
  state.hidden = false;
}

function render(data) {
  const sold = data.products.filter((p) => p.units_sold > 0);
  const unsold = data.products.filter((p) => p.units_sold === 0);
  const maxUnits = sold.length > 0 ? sold[0].units_sold : 1;

  rows.replaceChildren();
  unsoldList.replaceChildren();
  state.hidden = true;

  if (data.products.length === 0) {
    summary.textContent = 'No products yet.';
    tableWrap.hidden = true;
    unsoldBox.hidden = true;
    note.hidden = true;
    const link = el('a', 'btn', 'Go to the dashboard');
    link.href = 'dashboard.html';
    showState(['No products yet.', 'Add products and record sales on the dashboard to see them here.'], link);
    return;
  }

  summary.textContent = data.total_units + (data.total_units === 1 ? ' unit' : ' units') +
    ' sold in the last ' + data.days + ' days.';

  sold.forEach((p, i) => {
    const tr = el('tr');

    const rank = cell('Rank');
    rank.textContent = String(i + 1);
    tr.appendChild(rank);

    const name = cell('Product');
    name.textContent = p.name;
    tr.appendChild(name);

    const units = cell('Units sold');
    const number = el('span', 'units', String(p.units_sold));
    const bar = el('span', 'bar');
    const fill = el('span');
    fill.style.width = Math.max(4, Math.round((p.units_sold / maxUnits) * 100)) + '%';
    bar.appendChild(fill);
    units.appendChild(number);
    units.appendChild(bar);
    tr.appendChild(units);

    const daysCell = cell('Days with sales');
    daysCell.textContent = String(p.days_with_sales);
    tr.appendChild(daysCell);

    const stock = cell('In stock now');
    stock.textContent = String(p.in_stock);
    tr.appendChild(stock);

    const lasts = cell('Stock lasts');
    lasts.textContent = stockLasts(p, data.days);
    tr.appendChild(lasts);

    rows.appendChild(tr);
  });

  tableWrap.hidden = sold.length === 0;
  note.hidden = sold.length === 0;

  if (sold.length === 0) {
    showState([
      'No sales recorded in the last ' + data.days + ' days.',
      'Use "Sold today" on the dashboard to record sales.',
    ]);
  }

  unsold.forEach((p) => unsoldList.appendChild(el('span', 'chip', p.name)));
  unsoldBox.hidden = unsold.length === 0;
  document.getElementById('unsold-title').textContent =
    sold.length === 0 ? 'Your products' : 'No sales in this period';
}

async function load() {
  summary.textContent = 'Loading...';
  try {
    render(await API.request('/reports/sales?days=' + period.value));
  } catch (err) {
    tableWrap.hidden = true;
    unsoldBox.hidden = true;
    note.hidden = true;
    summary.textContent = '';
    const retry = el('button', 'btn btn-outline', 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', load);
    showState(['Could not load the report. ' + err.message], retry);
  }
}

period.addEventListener('change', load);
if (API.isLoggedIn()) load();