// The customer's order page: /order/<code>?t=<token>
// Shows the payment step, then follows the order as the shop packs and sends it.
(function () {
  const code = decodeURIComponent(location.pathname.split('/')[2] || '');
  const token = new URLSearchParams(location.search).get('t') || '';

  const $ = (id) => document.getElementById(id);
  const money = (n) => 'KSh ' + Number(n).toLocaleString('en-KE');
  const STEPS = ['paid', 'packed', 'dispatched', 'delivered'];

  const TITLES = {
    awaiting_payment: ['Waiting for payment', 'Your items are held for you. Pay to confirm the order.'],
    paid: ['Order received', 'Payment confirmed. The shop will pack your order soon.'],
    packed: ['Packed', 'Your order is packed and will leave the shop soon.'],
    dispatched: ['On the way', 'Your order has left the shop and is coming to you.'],
    delivered: ['Delivered', 'Your order has been delivered. Thank you for shopping.'],
    cancelled: ['Order cancelled', 'This order was not paid, so the items went back on the shelf. Nothing was charged.'],
  };

  let order = null;
  let pollTimer = null;
  let holdTimer = null;

  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  async function api(path, options = {}) {
    const res = await fetch('/api' + path, { ...options, headers: { 'Content-Type': 'application/json' } });
    let data = {};
    try { data = await res.json(); } catch { /* no body */ }
    if (!res.ok) {
      const err = new Error(data.error || 'Something went wrong. Please try again.');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function when(value) {
    return new Date(value).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  function render() {
    const o = order;
    document.title = `${o.code} | ${o.shop.name}`;
    $('shop-name').textContent = o.shop.name;
    $('shop-initial').textContent = o.shop.name.trim().charAt(0).toUpperCase();
    $('shop-home').href = (o.shop.home || `/shop/${o.shop.slug}`);
    $('back-shop').href = (o.shop.home || `/shop/${o.shop.slug}`);

    $('order-code').textContent = `Order ${o.code}`;
    const [title, text] = TITLES[o.status];
    $('status-title').textContent = title;
    $('status-text').textContent = text;
    $('order').dataset.status = o.status;

    // timeline: everything up to the current step is done
    const reached = STEPS.indexOf(o.status);
    document.querySelectorAll('#timeline li').forEach((li, i) => {
      li.classList.toggle('done', i <= reached);
      li.classList.toggle('now', i === reached);
    });
    $('timeline').hidden = o.status === 'cancelled' || o.status === 'awaiting_payment';

    // payment step
    const waiting = o.status === 'awaiting_payment';
    $('pay-box').hidden = !waiting;
    const resend = waiting && o.payment === 'mpesa' && o.can_resend;
    $('wait-mpesa').hidden = !(waiting && o.payment === 'mpesa' && !o.can_resend);
    $('resend').hidden = !resend;
    $('resend-why').textContent = (o.mpesa_note || 'The prompt was not answered.') + ' Your items are still held.';
    const testMode = o.payment_env === 'test';
    const capped = o.prompt_amount !== o.total;
    $('sandbox-note').hidden = !(testMode || capped);
    $('sandbox-note').textContent = testMode
      ? 'Test mode: no real prompt is sent and no money moves.'
      : capped ? `Demo store: the prompt asks for ${money(o.prompt_amount)} instead of ${money(o.total)}.` : '';
    $('pin-prompt').hidden = !(waiting && o.payment === 'test');
    $('wait-phone').textContent = o.phone;
    $('pp-amount').textContent = money(o.total);
    $('pp-shop').textContent = o.shop.name;
    $('pp-code').textContent = o.code;

    // receipt
    $('lines').replaceChildren(...o.items.map((item) => {
      const row = make('div', 'receipt-line');
      row.appendChild(make('span', 'rl-qty', `${item.quantity} ×`));
      row.appendChild(make('span', 'rl-name', item.name));
      row.appendChild(make('b', '', money(item.unit_price * item.quantity)));
      return row;
    }));
    $('total').textContent = money(o.total);
    $('r-receipt').textContent = o.receipt
      ? o.receipt + (o.payment === 'test' ? ' (practice)' : o.payment_env === 'test' ? ' (test)' : '')
      : o.receipt_pending ? 'Paid, code on its way'
        : o.status === 'cancelled' ? 'Not paid' : 'Not paid yet';
    $('r-name').textContent = o.customer_name;
    $('r-phone').textContent = o.phone;
    $('r-note').textContent = o.delivery_note || 'Not given';
    $('r-time').textContent = when(o.created_at);

    const actions = $('actions');
    actions.replaceChildren();
    if (o.status === 'cancelled' || o.status === 'delivered') {
      const again = make('a', 'btn', o.status === 'cancelled' ? 'Back to the shop' : 'Shop again');
      again.href = (o.shop.home || `/shop/${o.shop.slug}`);
      actions.appendChild(again);
    }

    // paid: offer an account that keeps this order (the sign-in page claims the orders on this phone)
    let signedIn = false;
    try { signedIn = Boolean((JSON.parse(localStorage.getItem('customer:' + o.shop.slug)) || {}).token); } catch { /* not signed in */ }
    const paidish = o.status !== 'awaiting_payment' && o.status !== 'cancelled';
    $('save-order').hidden = !paidish;
    if (signedIn) {
      $('so-title').textContent = 'Saved in your account';
      $('so-text').textContent = 'Follow this order and all your others under My account.';
      $('so-link').textContent = 'My orders';
      $('so-link').href = '/account#orders';
    }

    // paid: the cart has become this order, so empty it
    if (o.status !== 'awaiting_payment' && o.status !== 'cancelled') {
      try { localStorage.removeItem('cart:' + o.shop.slug); } catch { /* ignore */ }
    }

    startHoldClock();
    schedulePoll();
  }

  // shows how long the items stay held while unpaid
  function startHoldClock() {
    clearInterval(holdTimer);
    if (!order || order.status !== 'awaiting_payment') return;
    const ends = new Date(order.created_at).getTime() + order.hold_minutes * 60 * 1000;
    const tick = () => {
      const left = Math.max(0, ends - Date.now());
      const m = Math.floor(left / 60000);
      const s = Math.floor((left % 60000) / 1000);
      $('hold').textContent = left > 0
        ? `Items held for you for ${m}:${String(s).padStart(2, '0')} more.`
        : 'Time is up. Checking the order...';
      if (left <= 0) { clearInterval(holdTimer); refresh(); }
    };
    tick();
    holdTimer = setInterval(tick, 1000);
  }

  // waiting for M-PESA: check often. Paid: check now and then for the shop's progress.
  function schedulePoll() {
    clearTimeout(pollTimer);
    if (!order || order.status === 'delivered' || order.status === 'cancelled') return;
    const wait = order.status === 'awaiting_payment' ? (order.payment === 'mpesa' ? 3000 : 15000) : 20000;
    pollTimer = setTimeout(refresh, wait);
  }

  async function refresh() {
    try {
      order = await api(`/shop/orders/${encodeURIComponent(code)}?t=${encodeURIComponent(token)}`);
      render();
    } catch (error) {
      if (error.status === 404) return notFound();
      schedulePoll();
    }
  }

  function notFound() {
    $('order').hidden = true;
    $('state').hidden = false;
    $('state').textContent = 'We could not find this order. Use the full link you got after ordering.';
  }

  /* ---------- the practice M-PESA prompt ---------- */

  $('pin-prompt').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = $('pp-pin').value.trim();
    const err = $('pp-error');
    err.hidden = true;
    if (!/^\d{4}$/.test(pin)) {
      err.textContent = 'Enter any 4 numbers as the PIN.';
      err.hidden = false;
      return;
    }
    $('pp-send').disabled = true;
    $('pp-send').textContent = 'Paying...';
    try {
      await api(`/shop/orders/${encodeURIComponent(code)}/test-pay`, { method: 'POST', body: JSON.stringify({ token, pin }) });
      await refresh();
    } catch (error) {
      err.textContent = error.message;
      err.hidden = false;
      await refresh();
    } finally {
      $('pp-send').disabled = false;
      $('pp-send').textContent = 'Pay';
      $('pp-pin').value = '';
    }
  });

  $('pp-cancel').addEventListener('click', async () => {
    $('pp-cancel').disabled = true;
    try {
      await api(`/shop/orders/${encodeURIComponent(code)}/cancel`, { method: 'POST', body: JSON.stringify({ token }) });
    } catch { /* the refresh shows whatever happened */ }
    $('pp-cancel').disabled = false;
    refresh();
  });

  /* ---------- real M-PESA: send the prompt again ---------- */

  $('resend').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('resend-error');
    err.hidden = true;
    const phone = $('resend-phone').value.trim();
    $('resend-btn').disabled = true;
    $('resend-btn').textContent = 'Sending...';
    try {
      await api(`/shop/orders/${encodeURIComponent(code)}/pay-again`, { method: 'POST', body: JSON.stringify({ token, phone }) });
      $('resend-phone').value = '';
      await refresh();
    } catch (error) {
      err.textContent = error.message;
      err.hidden = false;
    } finally {
      $('resend-btn').disabled = false;
      $('resend-btn').textContent = 'Send the prompt again';
    }
  });

  $('resend-cancel').addEventListener('click', async () => {
    $('resend-cancel').disabled = true;
    try {
      await api(`/shop/orders/${encodeURIComponent(code)}/cancel`, { method: 'POST', body: JSON.stringify({ token }) });
    } catch { /* the refresh shows whatever happened */ }
    $('resend-cancel').disabled = false;
    refresh();
  });

  $('print').addEventListener('click', () => window.print());

  (async () => {
    if (!code || !token) return notFound();
    try {
      order = await api(`/shop/orders/${encodeURIComponent(code)}?t=${encodeURIComponent(token)}`);
      $('state').hidden = true;
      $('order').hidden = false;
      render();
    } catch (error) {
      if (error.status === 404) return notFound();
      $('state').textContent = 'Could not load your order. Check your connection and refresh.';
    }
  })();
})();
