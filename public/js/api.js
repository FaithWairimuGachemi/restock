// Keeps the login token and sends requests to the backend.
const API = {
  token() {
    try { return localStorage.getItem('token'); } catch { return null; }
  },
  user() {
    try { return JSON.parse(localStorage.getItem('user')); } catch { return null; }
  },
  setSession(token, user) {
    try {
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
    } catch { /* storage blocked, user has to log in again */ }
  },
  clearSession() {
    try {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    } catch { /* nothing to clear */ }
  },
  isLoggedIn() {
    return Boolean(this.token());
  },
  // call this on pages that need a login
  requireLogin() {
    if (!this.isLoggedIn()) window.location.href = 'login.html';
  },
  async request(path, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = this.token();
    if (token) headers.Authorization = 'Bearer ' + token;

    const res = await fetch('/api' + path, { ...options, headers });
    let data = {};
    try { data = await res.json(); } catch { /* no body */ }

    if (res.status === 401 && token) {
      this.clearSession();
      try { sessionStorage.setItem('notice', 'Session expired. Please log in again.'); } catch { /* ignore */ }
      window.location.href = 'login.html';
    }
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    return data;
  },
};