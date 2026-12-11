// Backwards-compatible client adapter: the UI keeps its existing data calls,
// while all authentication, data and uploads are handled by the Express API.
const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ORIGIN = API_BASE.startsWith('http') ? new URL(API_BASE).origin : window.location.origin;
const TOKEN_KEY = 'linkshelf_token';

function token() { return localStorage.getItem(TOKEN_KEY); }
async function request(path, options = {}) {
  const headers = { ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(options.headers || {}) };
  if (token()) headers.Authorization = `Bearer ${token()}`;
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const type = response.headers.get('content-type') || '';
  const payload = type.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) throw new Error(payload?.error || payload || `Request failed (${response.status})`);
  return payload;
}
const result = (data = null, error = null) => ({ data, error });

const auth = {
  async signUp({ email, password, options = {} }) {
    try {
      const data = await request('/auth/signup', { method: 'POST', body: JSON.stringify({ email, password, full_name: options.data?.full_name || '' }) });
      localStorage.setItem(TOKEN_KEY, data.token);
      return result({ user: data.user, session: { access_token: data.token } });
    } catch (error) { return result(null, error); }
  },
  async signInWithPassword({ email, password }) {
    try {
      const data = await request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      localStorage.setItem(TOKEN_KEY, data.token);
      return result({ user: data.user, session: { access_token: data.token } });
    } catch (error) { return result(null, error); }
  },
  async forgotPasswordForEmail(email) { try { return result(await request('/auth/forgot-password',{method:'POST',body:JSON.stringify({email})})); } catch(error) { return result(null,error); } },
  async resetPassword(token,password) { try { return result(await request('/auth/reset-password',{method:'POST',body:JSON.stringify({token,password})})); } catch(error) { return result(null,error); } },
  setSession(accessToken) { localStorage.setItem(TOKEN_KEY,accessToken); },
  async getUser() {
    try { const data = await request('/auth/me'); return result({ user: data.user }); }
    catch (error) { return result({ user: null }, error); }
  },
  async signOut() { localStorage.removeItem(TOKEN_KEY); return result({}); }
};

class Query {
  constructor(table) { this.table = table; this.action = 'select'; this.filters = {}; this.payload = null; this.sort = ''; }
  select() { return this; }
  eq(key, value) { this.filters[key] = value; return this; }
  order(key, { ascending = true } = {}) { this.sort = `${key}:${ascending ? 'asc' : 'desc'}`; return this; }
  upsert(values) { this.action = 'upsert'; this.payload = values; return this; }
  insert(values) { this.action = 'insert'; this.payload = values; return this; }
  update(values) { this.action = 'update'; this.payload = values; return this; }
  delete() { this.action = 'delete'; return this; }
  async maybeSingle() { return this.execute(true); }
  async single() { return this.execute(true); }
  then(resolve, reject) { return this.execute(false).then(resolve, reject); }
  async execute(single) {
    try {
      let data;
      if (this.table === 'shops') {
        if (this.action === 'select') {
          data = this.filters.slug ? await request(`/shops/by-slug/${encodeURIComponent(this.filters.slug)}`) : await request('/shops/mine');
        } else if (this.action === 'upsert') data = await request('/shops/mine', { method: 'PUT', body: JSON.stringify(this.payload) });
      } else if (this.table === 'categories') {
        if (this.action === 'select') data = await request('/categories/mine');
        else if (this.action === 'insert') data = await request('/categories', { method: 'POST', body: JSON.stringify(this.payload) });
        else if (this.action === 'delete') data = await request(`/categories/${encodeURIComponent(this.filters.id)}`, { method: 'DELETE' });
      } else if (this.table === 'products') {
        if (this.action === 'select') {
          data = this.filters.is_available === true
            ? await request(`/products/shop/${encodeURIComponent(this.filters.owner_id)}`)
            : await request('/products/mine');
        } else if (this.action === 'insert') data = await request('/products', { method: 'POST', body: JSON.stringify(this.payload) });
        else if (this.action === 'update') data = await request(`/products/${encodeURIComponent(this.filters.id)}`, { method: 'PUT', body: JSON.stringify(this.payload) });
        else if (this.action === 'delete') data = await request(`/products/${encodeURIComponent(this.filters.id)}`, { method: 'DELETE' });
      }
      return result(data ?? null);
    } catch (error) { return result(null, error); }
  }
}

const storage = {
  from() {
    return {
      async upload(_path, file) {
        try {
          const form = new FormData(); form.append('file', file);
          const data = await request('/uploads', { method: 'POST', body: form });
          return result(data);
        } catch (error) { return result(null, error); }
      },
      getPublicUrl(path) { return { data: { publicUrl: `${API_ORIGIN}/uploads/${path}` } }; }
    };
  }
};

export const supabase = { auth, storage, from: (table) => new Query(table) };
export const isConfigured = true;
