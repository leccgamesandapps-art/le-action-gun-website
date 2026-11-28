/**
 * LE Action Gun — Website API Client
 * Works on Vercel without a separate backend (local account store).
 */
(function () {
  const REMOTE_DEFAULT = '';
  const STORAGE_KEY = 'le_accounts_v1';
  function loadAccounts() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); }
    catch { return {}; }
  }
  function saveAccounts(db) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }
  function hashPass(password) {
    let h = 0;
    const s = 'le_salt_' + password;
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i) | 0;
    return 'lh_' + Math.abs(h).toString(16) + '_' + password.length;
  }
  function generateLEID(db) {
    for (let i = 0; i < 30; i++) {
      const num = Math.floor(100000 + Math.random() * 900000);
      const leid = 'LE-' + String(num).padStart(6, '0');
      if (!db[leid]) return leid;
    }
    return 'LE-' + String(Date.now()).slice(-6);
  }
  function generateCode() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }
  const pendingCodes = {};
  const LE_API = {
    base: localStorage.getItem('le_api_base') || REMOTE_DEFAULT,
    setBase(url) {
      this.base = (url || '').replace(/\/$/, '');
      if (this.base) localStorage.setItem('le_api_base', this.base);
      else localStorage.removeItem('le_api_base');
    },
    getToken() { return localStorage.getItem('le_token') || ''; },
    setSession(token, account) {
      localStorage.setItem('le_token', token || 'local_session');
      localStorage.setItem('le_session', JSON.stringify(account));
    },
    clearSession() {
      localStorage.removeItem('le_token');
      localStorage.removeItem('le_session');
      localStorage.removeItem('le_refresh');
    },
    getAccount() {
      try { return JSON.parse(localStorage.getItem('le_session') || 'null'); }
      catch { return null; }
    },
    async request(method, path, body, auth) {
      if (!this.base) {
        const err = new Error('No remote API configured');
        err.status = 0;
        throw err;
      }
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
    async registerRequest(display_name, email, password) {
      try {
        if (this.base) return await this.request('POST', '/auth/register/request', { display_name, email, password });
      } catch (e) { if (e.status > 0) throw e; }
      const emailLower = String(email).toLowerCase().trim();
      const db = loadAccounts();
      if (Object.values(db).some(a => a.email === emailLower)) throw new Error('Email already registered');
      const code = generateCode();
      pendingCodes[emailLower] = { code, purpose: 'register', data: { display_name, email: emailLower, password }, expires: Date.now() + 20 * 60 * 1000 };
      return { message: 'Verification code created', dev_code: code };
    },
    async registerConfirm(display_name, email, password, code) {
      try {
        if (this.base) return await this.request('POST', '/auth/register/confirm', { display_name, email, password, code });
      } catch (e) { if (e.status > 0) throw e; }
      const emailLower = String(email).toLowerCase().trim();
      const pending = pendingCodes[emailLower];
      if (!pending || pending.purpose !== 'register') throw new Error('No pending registration');
      if (pending.code !== String(code).trim()) throw new Error('Invalid code');
      if (Date.now() > pending.expires) throw new Error('Code expired');
      const db = loadAccounts();
      const leid = generateLEID(db);
      const account = {
        leid,
        display_name: (display_name || pending.data.display_name).trim(),
        email: emailLower,
        password_hash: hashPass(password || pending.data.password),
        created_at: new Date().toISOString(),
        stats: { total_kills: 0, total_deaths: 0, matches: 0, best_kills: 0, wins: 0 }
      };
      db[leid] = account;
      saveAccounts(db);
      delete pendingCodes[emailLower];
      return { message: 'Account created', leid, account: { leid: account.leid, display_name: account.display_name, email: account.email, stats: account.stats } };
    },
    async login(leid, password) {
      try {
        if (this.base) return await this.request('POST', '/auth/login', { leid, password, device_info: navigator.userAgent });
      } catch (e) { if (e.status > 0) throw e; }
      const id = String(leid).trim().toUpperCase();
      const db = loadAccounts();
      const account = db[id];
      if (!account || account.password_hash !== hashPass(password)) throw new Error('Invalid LEID or password');
      const publicAccount = { leid: account.leid, display_name: account.display_name, email: account.email, stats: account.stats || {} };
      this.setSession('local_' + Date.now(), publicAccount);
      return { token: 'local_' + Date.now(), account: publicAccount };
    },
    async logout() {
      try { if (this.base) await this.request('POST', '/auth/logout', {}, true); } catch (_) {}
      this.clearSession();
    },
    async forgotPasswordRequest(email) {
      try {
        if (this.base) return await this.request('POST', '/auth/forgot-password/request', { email });
      } catch (e) { if (e.status > 0) throw e; }
      const emailLower = String(email).toLowerCase().trim();
      const db = loadAccounts();
      const found = Object.values(db).find(a => a.email === emailLower);
      const generic = { message: 'If that email is registered, a code was sent' };
      if (!found) return generic;
      const code = generateCode();
      pendingCodes[emailLower] = { code, purpose: 'reset_password', expires: Date.now() + 15 * 60 * 1000 };
      return { ...generic, dev_code: code };
    },
    async forgotPasswordReset(email, code, new_password) {
      try {
        if (this.base) return await this.request('POST', '/auth/forgot-password/reset', { email, code, new_password });
      } catch (e) { if (e.status > 0) throw e; }
      const emailLower = String(email).toLowerCase().trim();
      const pending = pendingCodes[emailLower];
      if (!pending || pending.purpose !== 'reset_password' || pending.code !== String(code).trim()) throw new Error('Invalid or expired code');
      const db = loadAccounts();
      const entry = Object.entries(db).find(([, a]) => a.email === emailLower);
      if (!entry) throw new Error('Invalid request');
      db[entry[0]].password_hash = hashPass(new_password);
      saveAccounts(db);
      delete pendingCodes[emailLower];
      return { message: 'Password updated' };
    },
    async forgotLeidRequest(email) {
      try {
        if (this.base) return await this.request('POST', '/auth/forgot-leid/request', { email });
      } catch (e) { if (e.status > 0) throw e; }
      const emailLower = String(email).toLowerCase().trim();
      const db = loadAccounts();
      const found = Object.values(db).find(a => a.email === emailLower);
      const generic = { message: 'If that email is registered, a code was sent' };
      if (!found) return generic;
      const code = generateCode();
      pendingCodes[emailLower] = { code, purpose: 'forgot_leid', expires: Date.now() + 15 * 60 * 1000 };
      return { ...generic, dev_code: code };
    },
    async forgotLeidConfirm(email, code) {
      try {
        if (this.base) return await this.request('POST', '/auth/forgot-leid/confirm', { email, code });
      } catch (e) { if (e.status > 0) throw e; }
      const emailLower = String(email).toLowerCase().trim();
      const pending = pendingCodes[emailLower];
      if (!pending || pending.purpose !== 'forgot_leid' || pending.code !== String(code).trim()) throw new Error('Invalid or expired code');
      const db = loadAccounts();
      const account = Object.values(db).find(a => a.email === emailLower);
      if (!account) throw new Error('Invalid request');
      delete pendingCodes[emailLower];
      return { leid: account.leid, display_name: account.display_name };
    },
    async topRankings() {
      try {
        if (this.base) return await this.request('GET', '/rankings/top?limit=50');
      } catch (_) {}
      const db = loadAccounts();
      const rankings = Object.values(db)
        .map(a => ({
          leid: a.leid,
          display_name: a.display_name,
          best_kills: (a.stats && a.stats.best_kills) || 0,
          total_kills: (a.stats && a.stats.total_kills) || 0,
          matches: (a.stats && a.stats.matches) || 0
        }))
        .sort((a, b) => b.best_kills - a.best_kills)
        .map((r, i) => ({ ...r, rank: i + 1 }));
      return { rankings };
    }
  };
  window.LE_API = LE_API;
})();
