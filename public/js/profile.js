API.requireLogin();

const view = document.getElementById('view');
const form = document.getElementById('edit-form');
const message = document.getElementById('message');
let profile = null;

function showMessage(text, ok) {
  message.textContent = text;
  message.className = ok ? 'notice ok' : 'notice';
  message.hidden = false;
}

function showView() {
  document.getElementById('view-username').textContent = profile.username;
  document.getElementById('view-email').textContent = profile.email;
  document.getElementById('view-since').textContent =
    new Date(profile.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  view.hidden = false;
  form.hidden = true;
}

function showForm() {
  document.getElementById('edit-username').value = profile.username;
  document.getElementById('edit-email').value = profile.email;
  message.hidden = true;
  view.hidden = true;
  form.hidden = false;
}

document.getElementById('edit-button').addEventListener('click', showForm);
document.getElementById('cancel-button').addEventListener('click', () => {
  message.hidden = true;
  showView();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('edit-username').value.trim();
  const email = document.getElementById('edit-email').value.trim();

  if (!username || !email) return showMessage('Username and email are required.');
  if (!/^\S+@\S+\.\S+$/.test(email)) return showMessage('Enter a valid email address.');

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await API.request('/profile', {
      method: 'PUT',
      body: JSON.stringify({ username, email }),
    });
    profile.username = username;
    profile.email = email.toLowerCase();
    API.setSession(API.token(), { ...API.user(), username: profile.username, email: profile.email });
    if (window.setNavUser) window.setNavUser(profile.username);
    showView();
    showMessage('Profile updated.', true);
  } catch (err) {
    showMessage(err.message);
  } finally {
    button.disabled = false;
  }
});

async function load() {
  try {
    profile = await API.request('/profile');
    showView();
  } catch (err) {
    showMessage(err.message);
  }
}

if (API.isLoggedIn()) load();