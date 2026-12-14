// One product: photo, price, live stock, add to cart, "tell me when it's back", specs, similar items.
(function () {
  const S = window.Store;
  const { el, icon, money } = S;
  const $ = (id) => document.getElementById(id);
  const id = parseInt((location.pathname.split('/')[2] || ''), 10);
  S.footer();

  function crumbs(p) {
    $('crumbs').replaceChildren(
      el('a', { href: '/', text: 'Home' }), icon('right'),
      p.category ? el('a', { href: `/c/${p.category}`, text: p.category_name }) : null, p.category ? icon('right') : null,
      el('span', { text: p.name }),
    );
  }

  function gallery(p) {
    const zoom = el('div', { class: 'zoom' }, S.photo(p), p.discount > 0 ? el('span', { class: 'pc-off', text: `-${p.discount}%` }) : null);
    // move the zoomed photo with the pointer, like a magnifier
    zoom.addEventListener('mousemove', (e) => {
      const img = zoom.querySelector('img');
      if (!img) return;
      const r = zoom.getBoundingClientRect();
      img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
    });
    zoom.addEventListener('mouseenter', () => zoom.classList.add('on'));
    zoom.addEventListener('mouseleave', () => zoom.classList.remove('on'));

    const link = location.origin + S.productUrl(p);
    const share = el('div', { class: 'share' },
      el('a', { href: `https://wa.me/?text=${encodeURIComponent(`${p.name}, ${money(p.price)} at Restock: ${link}`)}`, target: '_blank', rel: 'noopener' }, icon('whatsapp'), 'Share on WhatsApp'),
      el('button', { type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(link); S.toast('Link copied'); } catch { S.toast(link); }
      } }, icon('share'), 'Copy link'),
    );
    return el('section', { class: 'panel gallery' }, zoom, share);
  }

  function stockBox(p) {
    const box = el('div', { class: 'stockbox ' + p.stock });
    if (p.stock === 'out') {
      box.appendChild(el('div', { class: 'stockline out', text: 'Sold out right now' }));
      box.appendChild(el('p', { class: 'sub', text: 'We will not take your money for something that is not on the shelf.' }));
      const phone = el('input', { type: 'tel', inputmode: 'tel', placeholder: '0712 345 678', 'aria-label': 'Your phone number', autocomplete: 'tel' });
      const msg = el('p', { class: 'msg', hidden: true });
      const btn = el('button', { type: 'submit', class: 'btn', text: 'Notify me' });
      const form = el('form', { onsubmit: async (e) => {
        e.preventDefault();
        btn.disabled = true;
        msg.hidden = false;
        try {
          const r = await S.api(`/store/products/${p.id}/notify`, { method: 'POST', body: JSON.stringify({ phone: phone.value }) });
          msg.className = 'msg ok';
          msg.textContent = r.message;
          form.hidden = true;
        } catch (err) {
          msg.className = 'msg err';
          msg.textContent = err.message;
        } finally {
          btn.disabled = false;
        }
      } }, phone, btn);
      box.appendChild(el('div', { class: 'notify' }, el('b', {}, icon('bell'), 'Tell me when it is back'), el('p', { text: 'Leave your number and we will let you know as soon as it is restocked.' }), form, msg));
      return box;
    }
    const line = p.stock === 'low' ? `Only ${p.available} left` : 'In stock';
    const sub = p.stock === 'low'
      ? `${p.sold_recently} sold in the last 30 days. Order soon.`
      : `${p.available} on the shelf right now.`;
    box.append(el('div', { class: 'stockline ' + p.stock, text: line }), el('p', { class: 'sub', text: sub }),
      el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${Math.round(p.left_share * 100)}%` })));
    return box;
  }

  function buyBox(p) {
    if (p.stock === 'out') return null;
    let qty = 1;
    const input = el('input', { type: 'number', min: 1, max: p.available, value: 1, 'aria-label': 'Quantity' });
    const minus = el('button', { type: 'button', 'aria-label': 'One less' }, icon('minus'));
    const plus = el('button', { type: 'button', 'aria-label': 'One more' }, icon('plus'));
    const room = () => Math.max(p.available - S.cart.qty(p.id), 0);
    function set(n) {
      qty = Math.min(Math.max(1, n || 1), Math.max(room(), 1));
      input.value = qty;
      minus.disabled = qty <= 1;
      plus.disabled = qty >= room();
    }
    minus.addEventListener('click', () => set(qty - 1));
    plus.addEventListener('click', () => set(qty + 1));
    input.addEventListener('change', () => set(parseInt(input.value, 10)));
    set(1);
    const add = el('button', { type: 'button', class: 'btn btn-ghost' }, icon('cart'), 'Add to cart');
    const now = el('button', { type: 'button', class: 'btn' + (p.flash_ends_at ? ' btn-deal' : '') }, 'Buy now');
    add.addEventListener('click', () => { if (S.addToCart(p, qty)) set(1); });
    now.addEventListener('click', () => {
      if (room() > 0) S.cart.add(p, qty);
      location.href = '/cart';
    });
    return el('div', { class: 'buy' }, el('div', { class: 'qty' }, minus, input, plus), add, now);
  }

  function info(p) {
    const keys = p.specs.slice(0, 4);
    return el('section', { class: 'panel pinfo' },
      p.brand && p.brand !== 'Generic'
        ? el('div', { class: 'brandline' }, 'Brand: ', el('a', { href: `/search?brand=${encodeURIComponent(p.brand)}`, text: p.brand }), ` | More ${p.brand} products`)
        : null,
      el('h1', { text: p.name }),
      p.flash_ends_at ? el('div', { class: 'flashline' }, icon('bolt'), 'Flash sale', el('span', { class: 'ends-at' }, 'Ends in', S.clock(p.flash_ends_at, () => location.reload()))) : null,
      el('div', { class: 'price-block' },
        el('span', { class: 'now', text: money(p.price) }),
        p.old_price ? el('span', { class: 'was', text: money(p.old_price) }) : null,
        p.discount ? el('span', { class: 'off', text: `-${p.discount}%` }) : null,
        p.old_price ? el('span', { class: 'save', text: `You save ${money(p.old_price - p.price)}` }) : null,
      ),
      stockBox(p),
      buyBox(p),
      keys.length ? el('ul', { class: 'keyspecs' }, keys.map((s) => el('li', {}, el('span', { text: s.label }), el('b', { text: s.value })))) : null,
    );
  }

  function sideBox(p, payment) {
    const warranty = (p.specs.find((s) => /warranty|condition/i.test(s.label)) || {}).value;
    const item = (ic, title, text) => el('div', { class: 'side-item' }, el('span', { class: 'ic' }, icon(ic)), el('div', {}, el('b', { text: title }), el('span', { text })));
    return el('aside', { class: 'panel side-box' },
      el('h3', { text: 'Delivery and payment' }),
      item('pin', 'Pick up or delivery', 'Tell us where at checkout. We call you to agree the time and any delivery fee.'),
      item('phone', payment === 'test' ? 'M-PESA (practice)' : 'Pay with M-PESA', 'The prompt comes to your phone. Your items are held for 15 minutes while you pay.'),
      item('truck', 'Track your order', 'Paid, packed, on the way, delivered. Follow it from your phone.'),
      warranty ? item('shield', 'Warranty', warranty) : item('shield', 'Checked before it leaves', 'Every item is tested at the counter before it is packed.'),
    );
  }

  function details(p) {
    if (!p.description && !p.specs.length) return null;
    return el('div', { class: 'pdetails' },
      el('section', { class: 'panel' }, el('h2', { text: 'About this product' }), el('p', { text: p.description || p.name })),
      p.specs.length
        ? el('section', { class: 'panel' }, el('h2', { text: 'Specifications' }),
            el('table', { class: 'spec-table' }, el('tbody', {}, p.specs.map((s) => el('tr', {}, el('th', { scope: 'row', text: s.label }), el('td', { text: s.value }))))))
        : null,
    );
  }

  async function start() {
    let data;
    try {
      if (!id) throw Object.assign(new Error('missing'), { status: 404 });
      data = await S.api(`/store/products/${id}`);
    } catch (err) {
      S.header('');
      $('missing').hidden = false;
      if (err.status !== 404) $('missing').querySelector('h3').textContent = 'The product could not load. Please refresh.';
      return;
    }
    const p = data.product;
    S.header(p.category || '');
    document.title = `${p.name} | Restock`;
    // keep the address readable if it was opened with an old or short link
    const want = S.productUrl(p);
    if (location.pathname !== want) history.replaceState(null, '', want);
    crumbs(p);
    $('product').replaceChildren(el('div', { class: 'pp' }, gallery(p), info(p), sideBox(p, data.payment)), details(p) || '');
    if (data.similar.length) {
      $('similar-wrap').hidden = false;
      $('similar-more').href = p.category ? `/c/${p.category}` : '/';
      $('similar').replaceChildren(...data.similar.map((x) => S.card(x)));
    }
  }

  start();
})();
