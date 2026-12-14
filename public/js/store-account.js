// /account: the signed-in shopper's orders (with tracking and buy again), delivery details and own details.
(function () {
  const S = window.Store;
  const { el, icon, money } = S;
  const $ = (id) => document.getElementById(id);

  if (!S.me.customer()) {
    location.replace('/signin?next=' + encodeURIComponent('/account' + location.hash));
    return;
  }
  S.header();
  S.footer();
  $('account').hidden = false;

  const STATUS = {
    awaiting_payment: ['Waiting for payment', 'wait'],
    paid: ['Paid', 'ok'],
    packed: ['Packed', 'ok'],
    dispatched: ['On the way', 'go'],
    delivered: ['Delivered', 'done'],
    cancelled: ['Cancelled', 'off'],
  };
  const STEPS = [['paid', 'Paid'], ['packed', 'Packed'], ['dispatched', 'On the way'], ['delivered', 'Delivered']];
  const when = (v) => new Date(v).toLocaleString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  function fail(box, message) { $(box).textContent = message; $(box).hidden = false; }
  async function busy(button, label, work) {
    const was = $(button).textContent;
    $(button).disabled = true;
    $(button).textContent = label;
    try { await work(); } finally { $(button).disabled = false; $(button).textContent = was; }
  }

  function showWho() {
    const c = S.me.customer();
    $('who-name').textContent = c.name;
    $('who-email').textContent = c.email;
    $('avatar').textContent = c.name.trim().charAt(0).toUpperCase();
  }

  /* ---------- tabs ---------- */

  function openTab() {
    const tab = ['orders', 'addresses', 'details'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'orders';
    document.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
    document.querySelectorAll('#account-nav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  }
  window.addEventListener('hashchange', openTab);

  /* ---------- orders ---------- */

  function timeline(status) {
    const reached = STEPS.findIndex(([s]) => s === status);
    return el('ol', { class: 'mini-steps' }, STEPS.map(([, label], i) =>
      el('li', { class: (i <= reached ? 'done' : '') + (i === reached ? ' now' : '') }, el('span', { class: 'dot' }), label)));
  }

  async function buyAgain(order, button) {
    button.disabled = true;
    try {
      const ids = [...new Set(order.items.filter((i) => i.can_buy && i.product_id).map((i) => i.product_id))];
      const { products } = await S.api('/store/products?ids=' + ids.join(','));
      let added = 0;
      for (const p of products) {
        const line = order.items.find((i) => i.product_id === p.id);
        if (p.available > 0 && S.cart.add(p, line.quantity)) added += 1;
      }
      if (added) location.href = '/cart';
      else S.toast('Those items are sold out right now.');
    } catch (err) {
      S.toast(err.message);
    } finally {
      button.disabled = false;
    }
  }

  function orderCard(o) {
    const [label, tone] = STATUS[o.status] || [o.status, 'wait'];
    const track = `/order/${encodeURIComponent(o.code)}?t=${encodeURIComponent(o.token)}`;
    const canBuy = o.items.some((i) => i.can_buy);
    const again = el('button', { type: 'button', class: 'btn btn-ghost btn-small', disabled: !canBuy, title: canBuy ? null : 'Sold out right now' }, icon('refresh'), 'Buy again');
    again.addEventListener('click', () => buyAgain(o, again));
    return el('article', { class: 'panel order-card' },
      el('div', { class: 'oc-head' },
        el('div', {}, el('b', { text: o.code }), el('span', { class: 'oc-date', text: when(o.created_at) })),
        el('span', { class: 'status-chip ' + tone, text: label }),
      ),
      ['paid', 'packed', 'dispatched', 'delivered'].includes(o.status) ? timeline(o.status) : null,
      el('ul', { class: 'oc-items' }, o.items.map((i) => el('li', {},
        el('span', { class: 'oc-photo' }, S.photo({ image: i.image, name: i.name, brand: '' })),
        el('span', { class: 'oc-name', text: i.name }),
        el('span', { class: 'oc-qty', text: `${i.quantity} x ${money(i.unit_price)}` })))),
      el('div', { class: 'oc-foot' },
        el('span', { class: 'oc-total' }, 'Total ', el('b', { text: money(o.total) }),
          o.receipt ? el('span', { class: 'oc-receipt', text: ` M-PESA ${o.receipt}` }) : null),
        el('span', { class: 'oc-actions' }, again,
          el('a', { class: 'btn btn-small', href: track }, o.status === 'awaiting_payment' ? 'Pay now' : 'Track order')),
      ),
    );
  }

  async function loadOrders() {
    const box = $('order-cards');
    box.replaceChildren(el('div', { class: 'panel empty-state', text: 'Loading your orders...' }));
    try {
      const list = await S.api('/customer/orders');
      if (!list.length) {
        box.replaceChildren(el('div', { class: 'panel empty-state' }, el('h3', { text: 'No orders yet' }),
          el('p', { text: 'Orders you make while signed in show here, with live tracking.' }), el('p', {}, el('a', { class: 'btn', href: '/' }, 'Start shopping'))));
        return;
      }
      box.replaceChildren(...list.map(orderCard));
    } catch (err) {
      if (err.status === 401) return location.replace('/signin?next=/account');
      box.replaceChildren(el('div', { class: 'panel empty-state', text: err.message }));
    }
  }

  /* ---------- delivery details ---------- */

  let editing = null;

  function openAddressForm(a) {
    editing = a ? a.id : null;
    $('address-title').textContent = a ? 'Edit ' + a.label : 'Add a place';
    $('a-label').value = a ? a.label : '';
    $('a-name').value = a ? a.name : S.me.customer().name;
    $('a-phone').value = a ? a.phone : (S.me.customer().phone || '');
    $('a-place').value = a ? a.place : '';
    $('a-default').checked = a ? a.is_default : false;
    $('a-error').hidden = true;
    $('address-form').hidden = false;
    $('a-label').focus();
  }

  function addressCard(a) {
    const edit = el('button', { type: 'button', class: 'text-link' }, 'Edit');
    edit.addEventListener('click', () => openAddressForm(a));
    const del = el('button', { type: 'button', class: 'text-link danger' }, 'Delete');
    del.addEventListener('click', async () => {
      del.disabled = true;
      try { renderAddresses(await S.api('/customer/addresses/' + a.id, { method: 'DELETE' })); S.toast('Deleted.'); } catch (err) { S.toast(err.message); del.disabled = false; }
    });
    const first = el('button', { type: 'button', class: 'text-link' }, 'Use first');
    first.addEventListener('click', async () => {
      try { renderAddresses(await S.api(`/customer/addresses/${a.id}/default`, { method: 'POST' })); } catch (err) { S.toast(err.message); }
    });
    return el('div', { class: 'panel address-card' + (a.is_default ? ' is-default' : '') },
      el('div', { class: 'ac-head' }, icon('pin'), el('b', { text: a.label }), a.is_default ? el('span', { class: 'status-chip ok', text: 'Default' }) : null),
      el('p', {}, a.name, el('br'), a.phone, el('br'), a.place),
      el('div', { class: 'ac-actions' }, a.is_default ? null : first, edit, del),
    );
  }

  function renderAddresses(list) {
    $('address-form').hidden = true;
    $('address-list').replaceChildren(...(list.length ? list.map(addressCard)
      : [el('div', { class: 'panel empty-state' }, el('h3', { text: 'No saved places yet' }), el('p', { text: 'Add home, hostel or work, and checkout fills it in for you.' }))]));
  }

  $('add-address').addEventListener('click', () => openAddressForm(null));
  $('a-cancel').addEventListener('click', () => { $('address-form').hidden = true; });
  $('address-form').addEventListener('submit', (e) => {
    e.preventDefault();
    $('a-error').hidden = true;
    const body = { label: $('a-label').value, name: $('a-name').value, phone: $('a-phone').value, place: $('a-place').value, is_default: $('a-default').checked };
    busy('a-save', 'Saving...', async () => {
      try {
        renderAddresses(await S.api(editing ? '/customer/addresses/' + editing : '/customer/addresses',
          { method: editing ? 'PUT' : 'POST', body: JSON.stringify(body) }));
        S.toast('Saved.');
      } catch (err) { fail('a-error', err.message); }
    });
  });

  /* ---------- my details ---------- */

  function fillDetails() {
    const c = S.me.customer();
    $('d-name').value = c.name;
    $('d-email').value = c.email;
    $('d-phone').value = c.phone || '';
  }

  $('details-form').addEventListener('submit', (e) => {
    e.preventDefault();
    $('d-error').hidden = true;
    busy('d-save', 'Saving...', async () => {
      try {
        const c = await S.api('/customer/me', { method: 'PUT', body: JSON.stringify({ name: $('d-name').value, email: $('d-email').value, phone: $('d-phone').value }) });
        S.me.update(c);
        showWho();
        S.toast('Your details are saved.');
      } catch (err) { fail('d-error', err.message); }
    });
  });

  $('password-form').addEventListener('submit', (e) => {
    e.preventDefault();
    $('p-error').hidden = true;
    busy('p-save', 'Saving...', async () => {
      try {
        S.me.set(await S.api('/customer/password', { method: 'PUT', body: JSON.stringify({ current: $('p-current').value, password: $('p-new').value }) }));
        $('p-current').value = '';
        $('p-new').value = '';
        S.toast('Password changed.');
      } catch (err) { fail('p-error', err.message); }
    });
  });

  $('signout').addEventListener('click', () => {
    S.me.clear();
    location.href = '/';
  });

  showWho();
  fillDetails();
  openTab();
  loadOrders();
  S.api('/customer/addresses').then(renderAddresses).catch(() => {});
  // the latest name and email, in case they were changed on another device
  S.api('/customer/me').then((c) => { S.me.update(c); showWho(); fillDetails(); }).catch((err) => {
    if (err.status === 401) location.replace('/signin?next=/account');
  });
})();
