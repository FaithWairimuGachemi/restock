// where to go after logging in
const AFTER_LOGIN = 'dashboard.html';

if (API.isLoggedIn()) window.location.href = AFTER_LOGIN;

const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const message = document.getElementById('message');

function showMessage(text, ok) {
  message.textContent = text;
  message.className = ok ? 'notice ok' : 'notice';
  message.hidden = false;
}

function showTab(name) {
  const isLogin = name === 'login';
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  tabLogin.classList.toggle('active', isLogin);
  tabRegister.classList.toggle('active', !isLogin);
  message.hidden = true;
}

function setBusy(form, busy) {
  const button = form.querySelector('button[type="submit"]');
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = 'Please wait...';
  } else {
    button.textContent = button.dataset.label;
  }
  button.disabled = busy;
}

tabLogin.addEventListener('click', () => showTab('login'));
tabRegister.addEventListener('click', () => showTab('register'));

// the nav bar Register button links to login.html#register
function checkHash() {
  if (window.location.hash === '#register') showTab('register');
}
window.addEventListener('hashchange', checkHash);
checkHash();

// api.js leaves a note here when the session ran out
try {
  const notice = sessionStorage.getItem('notice');
  if (notice) {
    sessionStorage.removeItem('notice');
    showMessage(notice);
  }
} catch { /* ignore */ }

// show or hide the password fields in the same form as the checkbox
document.querySelectorAll('.show-toggle').forEach((box) => {
  box.addEventListener('change', () => {
    const type = box.checked ? 'text' : 'password';
    box.closest('form').querySelectorAll('input[autocomplete$="password"]').forEach((input) => {
      input.type = type;
    });
  });
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  if (!email || !password) return showMessage('Email and password are required.');

  setBusy(loginForm, true);
  try {
    const data = await API.request('/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    API.setSession(data.token, data.user);
    window.location.href = AFTER_LOGIN;
  } catch (err) {
    showMessage(err.message);
    setBusy(loginForm, false);
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('reg-username').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const confirm = document.getElementById('reg-confirm').value;

  if (!username || !email || !password) return showMessage('Username, email and password are required.');
  if (!/^\S+@\S+\.\S+$/.test(email)) return showMessage('Enter a valid email address.');
  if (password.length < 8) return showMessage('Password must be at least 8 characters.');
  if (password.length > 72) return showMessage('Password must be 72 characters or fewer.');
  if (password !== confirm) return showMessage('Passwords do not match.');

  setBusy(registerForm, true);
  try {
    await API.request('/register', {
      method: 'POST',
      body: JSON.stringify({ username, email, password }),
    });
    registerForm.reset();
    document.getElementById('login-email').value = email;
    showTab('login');
    showMessage('Account created. Please log in.', true);
  } catch (err) {
    showMessage(err.message);
  } finally {
    setBusy(registerForm, false);
  }
});

// restock.co.ke is one store: when new accounts are closed, only the login form shows
fetch('/api/store')
  .then((r) => (r.ok ? r.json() : null))
  .then((d) => {
    if (!d || d.signup_open) return;
    tabRegister.hidden = true;
    registerForm.hidden = true;
    document.querySelector('.tabs').hidden = true;
    showTab('login');
  })
  .catch(() => {});

