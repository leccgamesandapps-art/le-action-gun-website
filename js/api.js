/**
 * LE Action Gun — Website API Client
 * Talks to the shared backend (same as the Godot game).
 */
const LE_API = {
  base: localStorage.getItem('le_api_base') || 'http://localhost:3000/v1',

  setBase(url) {
    this.base = url.replace(/\/$/, '');
    localStorage.setItem('le_api_base', this.base);
  },

  getToken() {
    return localStorage.getItem('le_token') || '';
  },

  setSession(token, account) {
    localStorage.setItem('le_token', token);
    localStorage.setItem('le_session', JSON.stringify(account));
  },

  clearSession() {
    localStorage.removeItem('le_token');
    localStorage.removeItem('le_session');
    localStorage.removeItem('le_refresh');
  },

  getAccount() {
    try {
      return JSON.parse(localStorage.getItem('le_session') || 'null');
    } catch {
      return null;
    }
  },

  async request(method, path, body, auth = false) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth) {
      const t = this.getToken();
      if (t) headers['Authorization'] = 'Bearer ' + t;
    }
    const res = await fetch(this.base + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const err = new Error(data.error || res.statusText || 'Request failed');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },

  registerRequest(display_name, email, password) {
    return this.request('POST', '/auth/register/request', { display_name, email, password });
  },
  registerConfirm(display_name, email, password, code) {
    return this.request('POST', '/auth/register/confirm', { display_name, email, password, code });
  },
  login(leid, password) {
    return this.request('POST', '/auth/login', { leid, password, device_info: navigator.userAgent });
  },
  logout() {
    const refresh = localStorage.getItem('le_refresh');
    return this.request('POST', '/auth/logout', { refresh_token: refresh }, true).finally(() => this.clearSession());
  },
  forgotPasswordRequest(email) {
    return this.request('POST', '/auth/forgot-password/request', { email });
  },
  forgotPasswordReset(email, code, new_password) {
    return this.request('POST', '/auth/forgot-password/reset', { email, code, new_password });
  },
  forgotLeidRequest(email) {
    return this.request('POST', '/auth/forgot-leid/request', { email });
  },
  forgotLeidConfirm(email, code) {
    return this.request('POST', '/auth/forgot-leid/confirm', { email, code });
  },
  me() {
    return this.request('GET', '/auth/me', undefined, true);
  },
  getPresence(leid) {
    return this.request('GET', '/presence/' + encodeURIComponent(leid));
  },
  topRankings(limit = 50, sort = 'best_kills') {
    return this.request('GET', `/rankings/top?limit=${limit}&sort=${encodeURIComponent(sort)}`);
  },
  profile(leid) {
    return this.request('GET', '/players/profile/' + encodeURIComponent(leid));
  }
};

window.LE_API = LE_API;
