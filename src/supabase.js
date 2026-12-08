// Client adapter for the LinkShelf PostgreSQL/Express API.
// Keeps data access in one place while the app runs independently of hosted backend platforms.
const API = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ORIGIN = API.endsWith('/api') ? API.slice(0, -4) : API;
const tokenKey = 'linkshelf_token';
const userKey = 'linkshelf_user';
const token = () => localStorage.getItem(tokenKey);
const headers = (extra = {}) => ({ ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...extra });
async function request(url, options = {}) {
  const response = await fetch(`${API}${url}`, { ...options, headers: headers(options.headers || {}) });
  const body = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `Request failed (${response.status})`);
  return body;
}
const result = (data = null, error = null) => ({ data, error });
export const isConfigured = true;
export const supabase = {
  auth: {
    async signUp({ email, password, options = {} }) {
      try { const data = await request('/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, full_name: options.data?.full_name }) }); localStorage.setItem(tokenKey, data.token); localStorage.setItem(userKey, JSON.stringify(data.user)); return { data: { user: data.user, session: { access_token: data.token } }, error: null }; }
      catch (e) { return result(null, e); }
    },
    async signInWithPassword({ email, password }) {
      try { const data = await request('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }); localStorage.setItem(tokenKey, data.token); localStorage.setItem(userKey, JSON.stringify(data.user)); return { data: { user: data.user, session: { access_token: data.token } }, error: null }; }
      catch (e) { return result(null, e); }
    },
    async getUser() {
      try { if (!token()) return { data: { user: null }, error: null }; const data = await request('/auth/me'); localStorage.setItem(userKey, JSON.stringify(data.user)); return { data: { user: data.user }, error: null }; }
      catch (e) { localStorage.removeItem(tokenKey); localStorage.removeItem(userKey); return { data: { user: null }, error: e }; }
    },
    async signOut() { localStorage.removeItem(tokenKey); localStorage.removeItem(userKey); return { error: null }; }
  },
  from(table) { return new Query(table); },
  storage: { from() { return {
    async upload(_path, file) { try { const fd = new FormData(); fd.append('file', file); const data = await request('/uploads', { method: 'POST', body: fd }); return { data: { path: data.path }, error: null }; } catch (e) { return result(null, e); } },
    getPublicUrl(path) { const uploadPath = path.startsWith('/uploads/') ? path : `/uploads/${path}`; return { data: { publicUrl: `${API_ORIGIN}${uploadPath}` } }; }
  }; } }
};
class Query {
  constructor(table) { this.table = table; this.filters = []; this.action = 'select'; this.values = null; this.singleMode = false; }
  select() { return this; }
  eq(key, value) { this.filters.push([key, value]); return this; }
  order() { return this; }
  maybeSingle() { this.singleMode = true; return this.run(); }
  single() { this.singleMode = true; return this.run(); }
  upsert(values) { this.action = 'upsert'; this.values = values; return this; }
  insert(values) { this.action = 'insert'; this.values = values; return this.run(); }
  update(values) { this.action = 'update'; this.values = values; return this; }
  delete() { this.action = 'delete'; return this; }
  async run() {
    try {
      const f = Object.fromEntries(this.filters);
      let data;
      if (this.table === 'shops') {
        if (this.action === 'upsert') data = await request('/shops/mine', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.values) });
        else if (f.slug) data = await request(`/shops/by-slug/${encodeURIComponent(f.slug)}`);
        else data = await request('/shops/mine');
      } else if (this.table === 'products') {
        if (this.action === 'insert') data = await request('/products', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.values) });
        else if (this.action === 'update') { const id = f.id; data = await request(`/products/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.values) }); }
        else if (this.action === 'delete') { await request(`/products/${encodeURIComponent(f.id)}`, { method: 'DELETE' }); data = null; }
        else if (f.owner_id && f.is_available === true) data = await request(`/products/shop/${encodeURIComponent(f.owner_id)}`);
        else data = await request('/products/mine');
      } else throw new Error('Unknown data collection.');
      if (this.singleMode) data = Array.isArray(data) ? (data[0] || null) : data;
      return result(data, null);
    } catch (e) { return result(null, e); }
  }
  then(resolve, reject) { return this.run().then(resolve, reject); }
}
