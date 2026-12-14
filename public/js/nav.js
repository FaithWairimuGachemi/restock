// Builds the navigation. api.js must be loaded before this file.
// App pages (body.app) get a sidebar and a top bar; public pages get a top nav.

// small line icons, drawn with SVG so they stay sharp at any size
const ICONS = {
  box: 'M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8',
  grid: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  chart: 'M4 21V11M10 21V4M16 21v-7M2 21h20',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  user: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  plus: 'M12 5v14M5 12h14',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  alert: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  check: 'M20 6L9 17l-5-5',
  trend: 'M22 7l-8.5 8.5-5-5L2 17M16 7h6v6',
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  bag: 'M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0',
  store: 'M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6',
};

function icon(name, extraClass) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon' + (extraClass ? ' ' + extraClass : ''));
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name] || '');
  svg.appendChild(path);
  return svg;
}

(function () {
  const header = document.getElementById('nav');
  if (!header) return;

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function logo(href) {
    const a = make('a', 'logo');
    a.href = href;
    const mark = make('span', 'logo-mark');
    mark.appendChild(icon('box'));
    a.appendChild(mark);
    a.appendChild(document.createTextNode('Restock'));
    return a;
  }

  function logout() {
    API.clearSession();
    window.location.href = 'index.html';
  }

  const initial = (name) => (name || '?').charAt(0).toUpperCase();
  const user = API.user() || {};
  const page = window.location.pathname.split('/').pop() || 'index.html';

  /* ---------- public pages ---------- */
  if (!document.body.classList.contains('app')) {
    header.className = 'site-nav';
    const inner = make('div', 'site-nav-inner');
    inner.appendChild(logo('index.html'));

    if (page === 'index.html') {
      const links = make('nav', 'links');
      [['#features', 'Features'], ['#how', 'How it works']].forEach(([href, text]) => {
        const a = make('a', '', text);
        a.href = href;
        links.appendChild(a);
      });
      inner.appendChild(links);
    }

    const right = make('div', 'right');
    if (API.isLoggedIn()) {
      const dash = make('a', 'btn btn-small', 'Go to dashboard');
      dash.href = 'dashboard.html';
      const avatar = make('a', 'avatar', initial(user.username));
      avatar.href = 'profile.html';
      avatar.title = 'My profile';
      right.appendChild(dash);
      right.appendChild(avatar);
      // the home page shows how many products are low
      API.request('/alerts').then((alerts) => {
        document.dispatchEvent(new CustomEvent('alerts-loaded', { detail: alerts }));
      }).catch(() => { /* nothing to show if this fails */ });
    } else {
      const login = make('a', 'btn btn-outline btn-small', 'Log in');
      login.href = 'login.html';
      const register = make('a', 'btn btn-small', 'Get started');
      register.href = 'login.html#register';
      right.appendChild(login);
      right.appendChild(register);
    }
    inner.appendChild(right);
    header.appendChild(inner);
    // the floating bar gets a stronger shadow once the page scrolls
    const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 10);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return;
  }

  /* ---------- app pages: sidebar ---------- */
  header.className = 'sidebar';
  header.appendChild(logo('dashboard.html'));
  header.appendChild(make('div', 'side-label', 'Menu'));

  const links = [
    ['dashboard.html', 'grid', 'Dashboard'],
    ['orders.html', 'bag', 'Orders'],
    ['dashboard.html#alerts', 'bell', 'Alerts'],
    ['report.html', 'chart', 'Sales report'],
    ['profile.html', 'user', 'Profile'],
  ];
  let alertLink = null;
  let orderLink = null;
  links.forEach(([href, iconName, text]) => {
    const a = make('a', 'side-link');
    a.href = href;
    a.appendChild(icon(iconName));
    a.appendChild(document.createTextNode(text));
    if (href === page) a.classList.add('active');
    if (iconName === 'bell') alertLink = a;
    if (iconName === 'bag') orderLink = a;
    // on a phone the menu slides over the page, so close it after a tap
    a.addEventListener('click', () => document.body.classList.remove('nav-open'));
    header.appendChild(a);
  });

  // the public shop opens in a new tab; its address comes from the profile
  const shopLink = make('a', 'side-link');
  shopLink.href = '#';
  shopLink.target = '_blank';
  shopLink.rel = 'noopener';
  shopLink.appendChild(icon('store'));
  shopLink.appendChild(document.createTextNode('View my shop'));
  header.appendChild(shopLink);

  const foot = make('div', 'side-foot');
  const tip = make('div', 'side-tip');
  tip.appendChild(make('b', '', 'Sold at the counter?'));
  tip.appendChild(document.createTextNode('Enter it under "Sold today". Online orders take stock off by themselves.'));
  foot.appendChild(tip);

  const who = make('div', 'side-user');
  const sideAvatar = make('span', 'avatar', initial(user.username));
  const text = make('div', 'who');
  const nameEl = make('b', '', user.username || 'My account');
  text.appendChild(nameEl);
  text.appendChild(make('span', '', user.email || ''));
  const out = make('button');
  out.type = 'button';
  out.title = 'Log out';
  out.setAttribute('aria-label', 'Log out');
  out.appendChild(icon('logout', 'sm'));
  out.addEventListener('click', logout);
  who.appendChild(sideAvatar);
  who.appendChild(text);
  who.appendChild(out);
  foot.appendChild(who);
  header.appendChild(foot);

  /* ---------- app pages: top bar ---------- */
  const topbar = document.getElementById('topbar');
  let bell = null;
  let topAvatar = null;
  if (topbar) {
    topbar.className = 'topbar';

    const menu = make('button', 'icon-btn menu');
    menu.type = 'button';
    menu.setAttribute('aria-label', 'Open menu');
    menu.appendChild(icon('menu'));
    menu.addEventListener('click', () => document.body.classList.toggle('nav-open'));
    topbar.appendChild(menu);

    // search goes to the dashboard as ?search=...
    const form = make('form', 'topbar-search');
    form.action = 'dashboard.html';
    form.setAttribute('role', 'search');
    form.appendChild(icon('search'));
    const input = make('input');
    input.type = 'search';
    input.name = 'search';
    input.placeholder = 'Search your products...';
    input.setAttribute('aria-label', 'Search products');
    form.appendChild(input);
    topbar.appendChild(form);

    topbar.appendChild(make('div', 'spacer'));

    bell = make('a', 'bell');
    bell.href = 'dashboard.html#alerts';
    bell.title = 'Low stock alerts';
    bell.setAttribute('aria-label', 'Low stock alerts');
    bell.appendChild(icon('bell'));
    topbar.appendChild(bell);

    topAvatar = make('a', 'avatar', initial(user.username));
    topAvatar.href = 'profile.html';
    topAvatar.title = 'My profile';
    topbar.appendChild(topAvatar);
  }

  // clicking outside the open phone menu closes it
  document.addEventListener('click', (e) => {
    if (document.body.classList.contains('nav-open') && !header.contains(e.target) && !e.target.closest('.menu')) {
      document.body.classList.remove('nav-open');
    }
  });

  // the profile page calls this after the username changes
  window.setNavUser = (name, email) => {
    sideAvatar.textContent = initial(name);
    nameEl.textContent = name;
    if (email !== undefined) text.lastChild.textContent = email;
    if (topAvatar) topAvatar.textContent = initial(name);
  };

  // other pages (the dashboard) call this to update the number of unread alerts
  function setBellCount(count) {
    [bell, alertLink].forEach((target) => {
      if (!target) return;
      const old = target.querySelector('.count');
      if (old) old.remove();
      if (count > 0) target.appendChild(make('span', 'count', String(count)));
    });
  }
  window.setBellCount = setBellCount;

  // paid orders that still need packing
  function setOrderCount(count) {
    if (!orderLink) return;
    const old = orderLink.querySelector('.count');
    if (old) old.remove();
    if (count > 0) orderLink.appendChild(make('span', 'count', String(count)));
  }
  window.setOrderCount = setOrderCount;

  API.request('/profile').then((me) => {
    if (me.shop_slug) shopLink.href = me.shop_slug === 'restock' ? '/' : '/shop/' + me.shop_slug;
  }).catch(() => { /* the link stays inert */ });
  API.request('/orders?view=active').then((data) => setOrderCount(data.counts.to_pack)).catch(() => {});

  API.request('/alerts').then((alerts) => {
    setBellCount(alerts.filter((a) => !a.is_read).length);
    document.dispatchEvent(new CustomEvent('alerts-loaded', { detail: alerts }));
  }).catch(() => { /* no count if this fails */ });
})();
