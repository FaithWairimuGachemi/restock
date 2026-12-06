if (API.isLoggedIn()) {
  document.getElementById('hero-guest').hidden = true;
  document.getElementById('hero-user').hidden = false;

  const user = API.user() || {};
  document.getElementById('welcome').textContent =
    'Welcome back' + (user.username ? ', ' + user.username : '') + '!';

  // nav.js loads the alerts and sends them here
  document.addEventListener('alerts-loaded', (e) => {
    const n = e.detail.length;
    const summary = document.getElementById('alert-summary');
    if (n === 0) {
      summary.textContent = 'None of your products are low on stock.';
    } else {
      summary.textContent = n === 1
        ? '1 product is low on stock.'
        : n + ' products are low on stock.';
      document.getElementById('view-alerts').hidden = false;
    }
  });
}