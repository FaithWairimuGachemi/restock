// An aisle (/c/tvs), a search (/search?q=...) or a brand (/brand/Samsung), with filters.
// The filters live in the address, so a filtered page can be shared or reloaded.
(function () {
  const S = window.Store;
  const { el, icon, money } = S;

  const parts = location.pathname.split('/').filter(Boolean);
  const category = parts[0] === 'c' ? decodeURIComponent(parts[1] || '').toLowerCase() : '';
  const params = new URLSearchParams(location.search);
  if (parts[0] === 'brand' && parts[1]) params.set('brand', decodeURIComponent(parts[1]));

  const active = category || (params.get('flash') === '1' ? 'flash' : params.get('deals') === '1' ? 'deals' : '');
  S.header(active);
  S.footer();

  const $ = (id) => document.getElementById(id);
  const state = () => ({
    q: params.get('q') || '',
    brands: (params.get('brand') || '').split(',').filter(Boolean),
    min: params.get('min') || '',
    max: params.get('max') || '',
    instock: params.get('instock') === '1',
    deals: params.get('deals') === '1',
    flash: params.get('flash') === '1',
    sort: params.get('sort') || 'popular',
    page: Number(params.get('page')) || 1,
  });

  function go(changes, keepPage) {
    for (const [k, v] of Object.entries(changes)) {
      if (v === '' || v === null || v === false || (Array.isArray(v) && !v.length)) params.delete(k);
      else params.set(k, Array.isArray(v) ? v.join(',') : v === true ? '1' : String(v));
    }
    if (!keepPage) params.delete('page');
    const base = category ? `/c/${category}` : '/search';
    const qs = params.toString();
    history.pushState(null, '', base + (qs ? '?' + qs : ''));
    load();
  }
  window.addEventListener('popstate', () => {
    for (const k of [...params.keys()]) params.delete(k);
    new URLSearchParams(location.search).forEach((v, k) => params.set(k, v));
    load();
  });

  function title(data, s) {
    if (data.category) return data.category.name;
    if (s.q) return `Results for "${s.q}"`;
    if (s.flash) return 'Flash sale';
    if (s.deals) return 'Deals and discounts';
    if (s.brands.length === 1) return s.brands[0];
    if (s.sort === 'new') return 'New arrivals';
    return 'All products';
  }

  function crumbs(t) {
    $('crumbs').replaceChildren(el('a', { href: '/', text: 'Home' }), icon('right'), el('span', { text: t }));
  }

  function filters(data, s) {
    const box = $('filters');
    const brandBox = el('div', { class: 'fgroup' }, el('h3', { text: 'Brand' }),
      data.facets.brands.length
        ? data.facets.brands.map((b) => el('label', { class: 'check' },
            el('input', { type: 'checkbox', checked: s.brands.includes(b.name), onchange: (e) => {
              const next = e.target.checked ? [...s.brands, b.name] : s.brands.filter((x) => x !== b.name);
              go({ brand: next });
            } }),
            b.name, el('small', { text: String(b.count) })))
        : el('p', { class: 'muted', text: 'No brands here.' }),
    );

    const minIn = el('input', { type: 'number', min: 0, inputmode: 'numeric', placeholder: 'Min', value: s.min, 'aria-label': 'Lowest price' });
    const maxIn = el('input', { type: 'number', min: 0, inputmode: 'numeric', placeholder: 'Max', value: s.max, 'aria-label': 'Highest price' });
    const quick = [[0, 5000], [5000, 20000], [20000, 50000], [50000, '']].filter(([lo]) => lo <= (data.facets.price.max || 0));
    const priceBox = el('div', { class: 'fgroup' }, el('h3', { text: 'Price (KSh)' }),
      el('form', { onsubmit: (e) => { e.preventDefault(); go({ min: minIn.value.trim(), max: maxIn.value.trim() }); } },
        el('div', { class: 'price-row' }, minIn, el('span', { text: '-' }), maxIn, el('button', { type: 'submit', class: 'btn btn-small', text: 'Go' })),
      ),
      el('div', { class: 'quick-prices' }, quick.map(([lo, hi]) => el('button', { type: 'button', onclick: () => go({ min: lo || '', max: hi }), text: hi ? `${money(lo)} - ${Number(hi).toLocaleString('en-KE')}` : `Over ${money(lo)}` }))),
    );

    const toggle = (key, label) => el('label', { class: 'check' },
      el('input', { type: 'checkbox', checked: s[key], onchange: (e) => go({ [key]: e.target.checked }) }), label);

    const aisles = el('div', { class: 'fgroup' }, el('h3', { text: 'Aisle' }),
      el('a', { class: 'cat' + (category ? '' : ' on'), href: '/search' + (s.q ? `?q=${encodeURIComponent(s.q)}` : ''), text: 'All aisles' }),
      S.CATEGORIES.map((c) => el('a', { class: 'cat' + (c.slug === category ? ' on' : ''), href: `/c/${c.slug}` + (s.q ? `?q=${encodeURIComponent(s.q)}` : ''), text: c.name })),
    );

    box.replaceChildren(aisles,
      el('div', { class: 'fgroup' }, el('h3', { text: 'Show' }), toggle('instock', 'In stock only'), toggle('deals', 'On discount'), toggle('flash', 'Flash sale')),
      brandBox, priceBox);
  }

  function chips(s) {
    const list = [];
    if (s.q) list.push([`"${s.q}"`, { q: '' }]);
    s.brands.forEach((b) => list.push([b, { brand: s.brands.filter((x) => x !== b) }]));
    if (s.min || s.max) list.push([`${s.min ? money(s.min) : 'Any'} to ${s.max ? money(s.max) : 'any'}`, { min: '', max: '' }]);
    if (s.instock) list.push(['In stock', { instock: false }]);
    if (s.deals) list.push(['On discount', { deals: false }]);
    if (s.flash) list.push(['Flash sale', { flash: false }]);
    $('chips').replaceChildren(...list.map(([label, change]) => el('button', { type: 'button', onclick: () => go(change), 'aria-label': `Remove filter ${label}` }, label, icon('x'))),
      list.length > 1 ? el('button', { type: 'button', class: 'clear', onclick: () => go({ q: '', brand: [], min: '', max: '', instock: false, deals: false, flash: false }), text: 'Clear all' }) : null);
    $('chips').hidden = list.length === 0;
  }

  function pager(data) {
    const box = $('pager');
    box.replaceChildren();
    if (data.pages <= 1) return;
    for (let i = 1; i <= data.pages; i++) {
      if (i === data.page) box.appendChild(el('span', { class: 'on', text: String(i), 'aria-current': 'page' }));
      else box.appendChild(el('a', { href: '#', text: String(i), onclick: (e) => { e.preventDefault(); go({ page: i }, true); window.scrollTo({ top: 0, behavior: 'smooth' }); } }));
    }
  }

  let seq = 0;
  async function load() {
    const s = state();
    $('sort').value = s.sort;
    const q = new URLSearchParams();
    if (category) q.set('category', category);
    if (s.q) q.set('q', s.q);
    if (s.brands.length) q.set('brand', s.brands.join(','));
    if (s.min) q.set('min', s.min);
    if (s.max) q.set('max', s.max);
    if (s.instock) q.set('instock', '1');
    if (s.deals) q.set('deals', '1');
    if (s.flash) q.set('flash', '1');
    q.set('sort', s.sort);
    q.set('page', String(s.page));

    const mine = ++seq;
    $('grid').style.opacity = '0.5';
    let data;
    try {
      data = await S.api('/store/products?' + q.toString());
    } catch (err) {
      $('grid').style.opacity = '';
      $('title').textContent = err.status === 404 ? 'That aisle does not exist' : 'Could not load the products';
      $('count').textContent = '';
      $('grid').replaceChildren();
      return;
    }
    if (mine !== seq) return;
    $('grid').style.opacity = '';
    const t = title(data, s);
    document.title = `${t} | Restock`;
    $('title').textContent = t;
    $('count').textContent = `${data.total} ${data.total === 1 ? 'product' : 'products'}`;
    crumbs(t);
    filters(data, s);
    chips(s);
    $('grid').replaceChildren(...data.products.map((p) => S.card(p, { bar: s.flash })));
    $('empty').hidden = data.total > 0;
    pager(data);
  }

  $('sort').addEventListener('change', (e) => go({ sort: e.target.value === 'popular' ? '' : e.target.value }));
  $('filter-toggle').addEventListener('click', () => $('filters').classList.toggle('open'));
  load();
})();
