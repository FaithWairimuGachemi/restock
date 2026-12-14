// The store home page: banners, flash sale, aisles, best sellers, one row per aisle, brands.
(function () {
  const S = window.Store;
  const { el, icon, money } = S;
  S.header('home');
  S.footer();

  // the banners; "from" prices come from the shelf so they stay true
  const SLIDES = [
    { cat: 'tvs', image: '/img/banners/banner-tv.jpg', kicker: 'Smart TVs', title: 'Big screens for the big game', text: (p) => `From ${money(p)}, with live stock on every size.` },
    { cat: 'phones', image: '/img/banners/banner-phone.jpg', kicker: 'Phones', title: 'A phone that lasts all day', text: (p) => `Tecno, Infinix, Samsung and more from ${money(p)}.` },
    { cat: 'laptops', image: '/img/banners/banner-laptop.jpg', kicker: 'Laptops', title: 'Ready for the semester', text: (p) => `New and refurbished laptops from ${money(p)}.` },
    { cat: 'audio', image: '/img/banners/banner-audio.jpg', kicker: 'Audio', title: 'Bring the bass home', text: (p) => `Subwoofers, soundbars and party speakers from ${money(p)}.` },
  ];

  function slider(categories) {
    const box = document.getElementById('slider');
    const fromOf = new Map(categories.map((c) => [c.slug, c.from_price]));
    const slides = SLIDES.filter((s) => fromOf.get(s.cat)).map((s, i) => {
      const slide = el('div', { class: 'slide' + (i === 0 ? ' on' : ''), role: 'group', 'aria-roledescription': 'slide' },
        el('div', { class: 'slide-copy' },
          el('span', { class: 'kicker', text: s.kicker }),
          el(i === 0 ? 'h1' : 'h2', { text: s.title }),
          el('p', { text: s.text(fromOf.get(s.cat)) }),
          el('a', { class: 'btn', href: `/c/${s.cat}` }, 'Shop now', icon('right')),
        ),
      );
      // the photo loads behind the gradient; without it the slide is still readable
      slide.style.backgroundImage = `url("${s.image}")`;
      return slide;
    });
    if (!slides.length) return;
    let at = 0;
    const dots = el('div', { class: 'dots' }, slides.map((_, i) => el('button', { type: 'button', class: i === 0 ? 'on' : null, 'aria-label': `Banner ${i + 1}`, onclick: () => show(i, true) })));
    function show(i, byHand) {
      at = (i + slides.length) % slides.length;
      slides.forEach((s, j) => s.classList.toggle('on', j === at));
      [...dots.children].forEach((d, j) => d.classList.toggle('on', j === at));
      if (byHand) restart();
    }
    let timer;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function restart() {
      clearInterval(timer);
      if (!reduce) timer = setInterval(() => show(at + 1), 6000);
    }
    box.append(...slides, dots,
      el('button', { type: 'button', class: 'arrow prev', 'aria-label': 'Previous banner', onclick: () => show(at - 1, true) }, icon('left')),
      el('button', { type: 'button', class: 'arrow next', 'aria-label': 'Next banner', onclick: () => show(at + 1, true) }, icon('right')),
    );
    restart();
  }

  function row(title, products, more, opts) {
    if (!products.length) return null;
    return el('section', { class: 'section panel' },
      el('div', { class: 'sec-head' }, el('h2', { text: title }), more ? el('a', { class: 'more', href: more }, 'See all', icon('right')) : null),
      el('div', { class: 'row-scroll' }, products.map((p) => S.card(p, opts))),
    );
  }

  async function start() {
    let data;
    try {
      data = await S.api('/store');
    } catch (err) {
      document.getElementById('rows').appendChild(el('div', { class: 'panel empty-state section' }, el('h3', { text: 'The store could not load' }), el('p', { text: err.message })));
      return;
    }
    const practice = document.getElementById('practice');
    practice.hidden = !data.payment_notice;
    if (data.payment_notice) practice.querySelector('span').textContent = data.payment_notice;

    // side menu with aisle counts
    const icons = new Map(S.CATEGORIES.map((c) => [c.slug, c.icon]));
    document.getElementById('side-menu').append(
      ...data.categories.map((c) => el('a', { href: `/c/${c.slug}` }, icon(icons.get(c.slug) || 'box'), c.name, el('span', { class: 'n', text: String(c.count) }))),
      el('hr'),
      el('a', { href: '/search?deals=1&sort=discount' }, icon('tag'), 'Deals'),
      el('a', { href: '/search?sort=new' }, icon('clock'), 'New arrivals'),
    );

    slider(data.categories);

    // flash sale
    const flash = data.flash;
    if (flash.products.length) {
      document.getElementById('flash').hidden = false;
      document.getElementById('flash-clock').replaceWith(S.clock(flash.ends_at, () => location.reload()));
      document.getElementById('flash-row').append(...flash.products.map((p) => S.card(p, { bar: true })));
      const best = Math.max(...flash.products.map((p) => p.discount));
      document.getElementById('flash-tile-off').textContent = `Up to -${best}%`;
      document.getElementById('flash-tile-text').textContent = `${flash.products.length} products with a countdown. When they are gone, they are gone.`;
    }

    // aisle tiles
    document.getElementById('aisles').append(...data.categories.filter((c) => c.count).map((c) =>
      el('a', { class: 'aisle', href: `/c/${c.slug}` },
        el('span', { class: 'pic' }, c.image ? S.photo({ image: c.image, name: c.name, brand: c.short }) : icon(icons.get(c.slug) || 'box')),
        el('b', { text: c.name }),
        el('span', { text: c.from_price ? `From ${money(c.from_price)}` : `${c.count} products` }),
      )));

    const rows = document.getElementById('rows');
    rows.append(...[
      row('Best sellers this month', data.top, '/search?sort=popular'),
      row('Biggest discounts', data.deals, '/search?deals=1&sort=discount'),
      ...data.rows.map((r) => row(r.name, r.products, `/c/${r.slug}`)),
    ].filter(Boolean));

    document.getElementById('brands').append(...data.brands.map((b) =>
      el('a', { href: `/search?brand=${encodeURIComponent(b.name)}` }, b.name, el('small', { text: `(${b.count})` }))));
  }

  start();
})();
