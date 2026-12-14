// Owner's orders page: lists online orders and moves each one a step forward.
API.requireLogin();

(function () {
  const $ = (id) => document.getElementById(id);
  const money = (n) => 'KSh ' + Number(n).toLocaleString('en-KE');

  const STATUS = {
    awaiting_payment: ['Waiting for M-PESA', 'low'],
    paid: ['Paid, to pack', 'ok'],
    packed: ['Packed', 'ok'],
    dispatched: ['On the way', 'ok'],
    delivered: ['Delivered', 'done'],
    cancelled: ['Cancelled', 'out'],
  };
  const NEXT_LABEL = { packed: 'Mark packed', dispatched: 'Mark sent out', delivered: 'Mark delivered' };
  const EMPTY = {
    active: 'No orders to handle right now. New paid orders show up here.',
    waiting: 'Nobody is in the middle of paying.',
    done: 'Delivered and cancelled orders show up here.',
    all: 'No orders yet. Share your shop link with customers to get the first one.',
  };

  let view = 'active';
  let timer = null;

  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function ago(value) {
    const mins = Math.round((Date.now() - new Date(value).getTime()) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} h ago`;
    return new Date(value).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
  }

  // 254712345678 -> 0712 345 678
  const localPhone = (p) => {
    const l = '0' + String(p).slice(3);
    return `${l.slice(0, 4)} ${l.slice(4, 7)} ${l.slice(7)}`;
  };

  function card(o) {
    const el = make('article', 'order-card status-' + o.status);

    const head = make('div', 'oc-head');
    const left = make('div');
    left.appendChild(make('b', 'oc-code', o.code));
    left.appendChild(make('span', 'muted', ' · ' + ago(o.paid_at || o.created_at)));
    head.appendChild(left);
    const [label, tone] = STATUS[o.status];
    head.appendChild(make('span', 'badge ' + tone, label));
    el.appendChild(head);

    const who = make('div', 'oc-who');
    who.appendChild(make('b', '', o.customer_name));
    const tel = make('a', '', localPhone(o.customer_phone));
    tel.href = 'tel:+' + o.customer_phone;
    who.appendChild(tel);
    if (o.delivery_note) who.appendChild(make('span', 'oc-note', o.delivery_note));
    el.appendChild(who);

    const items = make('ul', 'oc-items');
    for (const item of o.items) {
      const li = make('li');
      li.appendChild(make('span', 'rl-qty', `${item.quantity} ×`));
      li.appendChild(make('span', '', item.name));
      li.appendChild(make('span', 'muted', money(item.unit_price * item.quantity)));
      items.appendChild(li);
    }
    el.appendChild(items);

    const foot = make('div', 'oc-foot');
    const total = make('div', 'oc-total');
    total.appendChild(make('b', '', money(o.total)));
    if (o.mpesa_receipt) {
      total.appendChild(make('span', 'muted', `M-PESA ${o.mpesa_receipt}`));
      if (o.payment_mode === 'test') total.appendChild(make('span', 'pill-test', 'Practice payment'));
    }
    foot.appendChild(total);

    const actions = make('div', 'oc-actions');
    if (o.next_status) {
      const btn = make('button', 'btn btn-small', NEXT_LABEL[o.next_status]);
      btn.type = 'button';
      btn.addEventListener('click', () => move(o, o.next_status, btn));
      actions.appendChild(btn);
    }
    if (o.status === 'awaiting_payment') {
      const cancel = make('button', 'btn btn-small btn-outline', 'Cancel and free the stock');
      cancel.type = 'button';
      cancel.addEventListener('click', () => move(o, 'cancelled', cancel));
      actions.appendChild(cancel);
    }
    foot.appendChild(actions);
    el.appendChild(foot);
    return el;
  }

  async function move(order, status, btn) {
    btn.disabled = true;
    try {
      await API.request(`/orders/${order.id}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
      await load();
    } catch (error) {
      const banner = $('banner');
      banner.textContent = error.message;
      banner.className = 'notice';
      banner.hidden = false;
      btn.disabled = false;
    }
  }

  async function load() {
    clearTimeout(timer);
    try {
      const data = await API.request('/orders?view=' + view);
      $('c-pack').textContent = data.counts.to_pack;
      $('c-way').textContent = data.counts.on_the_way;
      $('c-wait').textContent = data.counts.waiting;
      $('c-today').textContent = money(data.counts.paid_today);
      if (window.setOrderCount) window.setOrderCount(data.counts.to_pack);

      $('list').replaceChildren(...data.orders.map(card));
      $('state').hidden = data.orders.length > 0;
      $('state').textContent = EMPTY[view];
      $('updated').textContent = 'Updated ' + new Date().toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit' });
    } catch (error) {
      $('state').hidden = false;
      $('state').textContent = error.message;
    }
    // new orders arrive on their own, so look again every 20 seconds
    timer = setTimeout(load, 20000);
  }

  document.querySelectorAll('#views button').forEach((btn) => {
    btn.addEventListener('click', () => {
      view = btn.dataset.view;
      document.querySelectorAll('#views button').forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
      $('state').hidden = false;
      $('state').textContent = 'Loading orders...';
      $('list').replaceChildren();
      load();
    });
  });

  API.request('/profile').then((me) => {
    $('open-shop').href = me.shop_slug === 'restock' ? '/' : '/shop/' + me.shop_slug;
  }).catch(() => { /* the button just stays inert */ });

  load();
})();
