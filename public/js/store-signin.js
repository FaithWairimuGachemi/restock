// /signin: sign in, create an account, forgot password. /reset?token=...: choose a new password.
(function () {
  const S = window.Store;
  const $ = (id) => document.getElementById(id);
  S.header();
  S.footer();

  const params = new URLSearchParams(location.search);
  // only go back to a page on this site
  const next = /^\/(?!\/)/.test(params.get('next') || '') ? params.get('next') : '/account';
  const forms = ['form-in', 'form-up', 'form-forgot', 'form-reset'];

  function show(id) {
    forms.forEach((f) => { $(f).hidden = f !== id; });
    $('auth-tabs').hidden = id === 'form-forgot' || id === 'form-reset';
    $('tab-in').classList.toggle('on', id === 'form-in');
    $('tab-up').classList.toggle('on', id === 'form-up');
    const first = $(id).querySelector('input');
    if (first && window.innerWidth > 760) first.focus();
  }

  function fail(box, message) {
    $(box).textContent = message;
    $(box).hidden = false;
  }

  async function busy(button, label, work) {
    const was = $(button).textContent;
    $(button).disabled = true;
    $(button).textContent = label;
    try { await work(); } finally { $(button).disabled = false; $(button).textContent = was; }
  }

  // signed in: bring in the orders made on this phone, then go on
  async function done(session) {
    S.me.set(session);
    const mine = S.orders.list().map((o) => ({ code: o.code, token: o.token })).filter((o) => o.code && o.token);
    if (mine.length) {
      try { await S.api('/customer/orders/claim', { method: 'POST', body: JSON.stringify({ orders: mine }) }); } catch { /* they can still open them by link */ }
    }
    location.replace(next);
  }

  $('tab-in').addEventListener('click', () => show('form-in'));
  $('tab-up').addEventListener('click', () => show('form-up'));
  $('to-forgot').addEventListener('click', () => { $('fg-email').value = $('in-email').value; show('form-forgot'); });
  $('back-in').addEventListener('click', () => show('form-in'));

  $('form-in').addEventListener('submit', (e) => {
    e.preventDefault();
    $('in-error').hidden = true;
    busy('in-go', 'Signing in...', async () => {
      try {
        await done(await S.api('/customer/login', { method: 'POST', body: JSON.stringify({ email: $('in-email').value, password: $('in-password').value }) }));
      } catch (err) { fail('in-error', err.message); }
    });
  });

  $('form-up').addEventListener('submit', (e) => {
    e.preventDefault();
    $('up-error').hidden = true;
    const body = { name: $('up-name').value, email: $('up-email').value, phone: $('up-phone').value, password: $('up-password').value };
    busy('up-go', 'Creating...', async () => {
      try {
        await done(await S.api('/customer/register', { method: 'POST', body: JSON.stringify(body) }));
      } catch (err) { fail('up-error', err.message); }
    });
  });

  $('form-forgot').addEventListener('submit', (e) => {
    e.preventDefault();
    $('fg-error').hidden = true;
    $('fg-ok').hidden = true;
    busy('fg-go', 'Sending...', async () => {
      try {
        const r = await S.api('/customer/forgot', { method: 'POST', body: JSON.stringify({ email: $('fg-email').value }) });
        $('fg-ok').textContent = r.message + ' Check spam too.';
        $('fg-ok').hidden = false;
      } catch (err) { fail('fg-error', err.message); }
    });
  });

  $('form-reset').addEventListener('submit', (e) => {
    e.preventDefault();
    $('rs-error').hidden = true;
    if ($('rs-password').value !== $('rs-confirm').value) return fail('rs-error', 'The two passwords are not the same.');
    busy('rs-go', 'Saving...', async () => {
      try {
        await done(await S.api('/customer/reset', { method: 'POST', body: JSON.stringify({ token: params.get('token') || '', password: $('rs-password').value }) }));
      } catch (err) { fail('rs-error', err.message); }
    });
  });

  if (location.pathname === '/reset') {
    document.title = 'New password | Restock';
    show('form-reset');
  } else if (S.me.customer()) {
    location.replace(next); // already signed in
  } else {
    show(params.get('tab') === 'up' ? 'form-up' : 'form-in');
  }
})();
