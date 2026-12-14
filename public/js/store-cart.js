// The cart and checkout. The cart lives on this phone; prices and stock are read fresh
// from the store, so nobody pays an old price or for something that has sold out.
(function () {
  const S = window.Store;
  const { el, icon, money } = S;
  const $ = (id) => document.getElementById(id);
  S.header('');
  S.footer();

  let products = new Map();

  function myOrders() {
    const list = S.orders.list();
    $('orders').hidden = list.length === 0;
    $('order-list').replaceChildren(...list.map((o) =>
      el('a', { href: `/order/${encodeURIComponent(o.code)}?t=${encodeURIComponent(o.token)}` },
        el('span', {}, el('b', { text: o.code }), ` · ${o.items} ${o.items === 1 ? 'item' : 'items'}`),
        el('span', { text: `${money(o.total)} · ${new Date(o.at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}` }),
      )));
  }

  function lines() {
    const cart = S.cart.get();
    const ids = Object.keys(cart).map(Number);
    let subtotal = 0;
    let count = 0;
    let blocked = false;
    const rows = [];
    for (const id of ids) {
      const p = products.get(id);
      if (!p) { S.cart.set(id, 0); continue; }
      let qty = Number(cart[id]);
      // the shelf has less than the cart wants: lower the cart and say so
      let warn = null;
      if (p.stock === 'out') { warn = 'Sold out since you added it. Remove it to continue.'; blocked = true; }
      else if (qty > p.available) { qty = p.available; S.cart.set(id, qty); warn = `Only ${p.available} left, so we changed your quantity.`; }
      if (p.stock !== 'out') { subtotal += p.price * qty; count += qty; }

      const input = el('input', { type: 'number', min: 1, max: p.available, value: qty, 'aria-label': `Quantity of ${p.name}` });
      const setQty = (n) => { S.cart.set(id, Math.min(Math.max(1, n || 1), p.available)); render(); };
      input.addEventListener('change', () => setQty(parseInt(input.value, 10)));
      rows.push(el('div', { class: 'cline' },
        el('a', { class: 'pic', href: S.productUrl(p) }, S.photo(p)),
        el('div', {},
          el('a', { class: 'nm', href: S.productUrl(p), text: p.name }),
          el('div', { class: 'meta', text: `${money(p.price)} each${p.old_price ? ` (was ${money(p.old_price)})` : ''} · ${S.stockText(p)}` }),
          warn ? el('div', { class: 'warn', text: warn }) : null,
        ),
        el('div', { class: 'right' },
          el('span', { class: 'lp', text: p.stock === 'out' ? '-' : money(p.price * qty) }),
          p.stock === 'out' ? null : el('div', { class: 'qty' },
            el('button', { type: 'button', 'aria-label': 'One less', disabled: qty <= 1, onclick: () => setQty(qty - 1) }, icon('minus')),
            input,
            el('button', { type: 'button', 'aria-label': 'One more', disabled: qty >= p.available, onclick: () => setQty(qty + 1) }, icon('plus')),
          ),
          el('button', { type: 'button', class: 'remove', onclick: () => { S.cart.set(id, 0); render(); } }, icon('trash'), 'Remove'),
        ),
      ));
    }
    return { rows, subtotal, count, blocked };
  }

  function render() {
    const { rows, subtotal, count, blocked } = lines();
    $('lines').replaceChildren(...rows);
    $('empty').hidden = rows.length > 0;
    $('checkout').hidden = rows.length === 0;
    $('cart-title').textContent = rows.length ? `Your cart (${count})` : 'Your cart';
    $('items-label').textContent = `Items (${count})`;
    $('subtotal').textContent = money(subtotal);
    $('total').textContent = money(subtotal);
    $('pay').disabled = blocked || count === 0;
    $('pay').textContent = `Pay ${money(subtotal)} with M-PESA`;
    S.updateCount();
  }

  async function refresh() {
    const ids = Object.keys(S.cart.get());
    if (ids.length === 0) { products = new Map(); render(); return; }
    try {
      const data = await S.api('/store/products?ids=' + ids.join(','));
      products = new Map(data.products.map((p) => [p.id, p]));
      $('practice').hidden = !data.payment_notice;
      if (data.payment_notice) $('practice').querySelector('span').textContent = data.payment_notice;
    } catch (err) {
      $('lines').replaceChildren(el('div', { class: 'empty-state' }, el('h3', { text: 'Could not load your cart' }), el('p', { text: err.message })));
      return;
    }
    render();
  }

  $('checkout').addEventListener('submit', async (e) => {
    e.preventDefault();
    const error = $('error');
    error.hidden = true;
    const cart = S.cart.get();
    const items = Object.entries(cart).map(([id, q]) => ({ product_id: Number(id), quantity: Number(q) })).filter((i) => i.quantity > 0);
    const body = {
      customer_name: $('c-name').value.trim(),
      customer_phone: $('c-phone').value.trim(),
      delivery_note: $('c-note').value.trim(),
      items,
    };
    if (body.customer_name.length < 2) { error.textContent = 'Enter your name.'; error.hidden = false; $('c-name').focus(); return; }
    $('pay').disabled = true;
    $('pay').textContent = 'Sending the M-PESA prompt...';
    try {
      const o = await S.api('/shop/restock/orders', { method: 'POST', body: JSON.stringify(body) });
      S.orders.add({ code: o.code, token: o.token, total: o.total, items: items.reduce((a, i) => a + i.quantity, 0), at: Date.now() });
      // signed in with new details: keep them for next time (a failure here must not stop the payment)
      if (S.me.customer() && !$('save-row').hidden && $('c-save').checked && body.delivery_note) {
        const label = places.length ? `Place ${places.length + 1}` : 'Home';
        await S.api('/customer/addresses', { method: 'POST', body: JSON.stringify({ label, name: body.customer_name, phone: body.customer_phone, place: body.delivery_note }) }).catch(() => {});
      }
      try { localStorage.setItem('buyer:restock', JSON.stringify({ name: body.customer_name, phone: body.customer_phone, note: body.delivery_note })); } catch { /* ignore */ }
      location.href = `/order/${encodeURIComponent(o.code)}?t=${encodeURIComponent(o.token)}`;
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      // someone bought the last ones while this customer was checking out
      if (err.status === 409) await refresh();
      else render();
    }
  });

  // fill in the details used last time on this phone
  try {
    const b = JSON.parse(localStorage.getItem('buyer:restock')) || {};
    if (b.name) $('c-name').value = b.name;
    if (b.phone) $('c-phone').value = b.phone;
    if (b.note) $('c-note').value = b.note;
  } catch { /* nothing saved */ }

  /* ---------- signed in: saved delivery details ---------- */

  let places = [];
  const digits = (s) => String(s || '').replace(/\D/g, '').replace(/^254/, '0');
  const same = (a) => a.name === $('c-name').value.trim() && digits(a.phone) === digits($('c-phone').value) && a.place === $('c-note').value.trim();

  function fillFrom(a) {
    $('c-name').value = a.name;
    $('c-phone').value = a.phone;
    $('c-note').value = a.place;
    markPlace();
  }

  function markPlace() {
    document.querySelectorAll('#saved-places button').forEach((b) => b.classList.toggle('on', same(places[Number(b.dataset.i)])));
    // offer to save only details that are new and have a place
    $('save-row').hidden = !S.me.customer() || places.some(same) || !$('c-note').value.trim();
  }
  ['c-name', 'c-phone', 'c-note'].forEach((id) => $(id).addEventListener('input', markPlace));

  if (S.me.customer()) {
    const c = S.me.customer();
    if (!$('c-name').value) $('c-name').value = c.name;
    if (!$('c-phone').value && c.phone) $('c-phone').value = c.phone;
    S.api('/customer/addresses').then((list) => {
      places = list;
      if (list.length) {
        $('saved-places').replaceChildren(...list.map((a, i) => {
          const b = S.el('button', { type: 'button', 'data-i': i, title: a.place }, a.label);
          b.addEventListener('click', () => fillFrom(a));
          return b;
        }));
        $('saved-places').hidden = false;
        fillFrom(list[0]); // the default comes first
      }
      markPlace();
    }).catch(() => {});
  } else {
    $('signin-offer').hidden = false;
  }

  myOrders();
  refresh();
})();
