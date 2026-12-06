// Builds the nav bar. api.js must be loaded before this file.
(function () {
  const header = document.getElementById('nav');
  if (!header) return;

  const inner = document.createElement('div');
  inner.className = 'nav-inner';

  const logo = document.createElement('a');
  logo.className = 'logo';
  logo.href = 'index.html';
  logo.textContent = 'Restock';
  inner.appendChild(logo);

  if (API.isLoggedIn()) {
    const user = API.user() || {};

    const dash = document.createElement('a');
    dash.className = 'link';
    dash.href = 'dashboard.html';
    dash.textContent = 'Dashboard';
    inner.appendChild(dash);

    const sales = document.createElement('a');
    sales.className = 'link';
    sales.href = 'report.html';
    sales.textContent = 'Sales';
    inner.appendChild(sales);

    // search goes to the dashboard as ?search=...
    const form = document.createElement('form');
    form.className = 'nav-search';
    form.action = 'dashboard.html';
    const input = document.createElement('input');
    input.type = 'search';
    input.name = 'search';
    input.placeholder = 'Search products...';
    input.setAttribute('aria-label', 'Search products');
    form.appendChild(input);
    inner.appendChild(form);

    const bell = document.createElement('a');
    bell.className = 'bell';
    bell.href = 'dashboard.html#alerts';
    bell.title = 'Low stock alerts';
    bell.textContent = 'Alerts';
    inner.appendChild(bell);

    const avatar = document.createElement('a');
    avatar.className = 'avatar';
    avatar.href = 'profile.html';
    avatar.title = 'My profile';
    avatar.textContent = (user.username || '?').charAt(0).toUpperCase();
    inner.appendChild(avatar);
    // the profile page calls this after the username changes
    window.setNavUser = (name) => { avatar.textContent = (name || '?').charAt(0).toUpperCase(); };

    const logout = document.createElement('a');
    logout.className = 'link';
    logout.href = '#';
    logout.textContent = 'Logout';
    logout.addEventListener('click', (e) => {
      e.preventDefault();
      API.clearSession();
      window.location.href = 'index.html';
    });
    inner.appendChild(logout);

    // other pages (the dashboard) call this to update the number
    function setBellCount(count) {
      const old = bell.querySelector('.count');
      if (old) old.remove();
      if (count > 0) {
        const badge = document.createElement('span');
        badge.className = 'count';
        badge.textContent = count;
        bell.appendChild(badge);
      }
    }
    window.setBellCount = setBellCount;

    API.request('/alerts').then((alerts) => {
      setBellCount(alerts.filter((a) => !a.is_read).length);
      document.dispatchEvent(new CustomEvent('alerts-loaded', { detail: alerts }));
    }).catch(() => { /* no count if this fails */ });
  } else {
    const login = document.createElement('a');
    login.className = 'btn btn-outline btn-small';
    login.href = 'login.html';
    login.textContent = 'Login';
    const register = document.createElement('a');
    register.className = 'btn btn-small';
    register.href = 'login.html#register';
    register.textContent = 'Register';
    inner.appendChild(login);
    inner.appendChild(register);
  }

  header.className = 'nav';
  header.appendChild(inner);
})();