const TOKEN_KEY = 'horizon_token';

export const auth = {
  get token() { try { return localStorage.getItem(TOKEN_KEY) ?? ''; } catch { return ''; } },
  set(token: string) { try { localStorage.setItem(TOKEN_KEY, token); } catch { /* ignore */ } },
  clear() { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } },
};

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}`, ...(init.headers ?? {}) },
  });
  if (res.status === 401 && !path.startsWith('/auth/login')) {
    auth.clear();
    window.location.href = '/login';
    throw new Error('Session expired');
  }
  if (res.status === 204) return null as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body as T;
}

export const post = <T = any>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const put = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });
export const del = (path: string) => api(path, { method: 'DELETE' });

export async function downloadCsv(resource: string) {
  const res = await fetch(`/api/export/${resource}.csv`, { headers: { Authorization: `Bearer ${auth.token}` } });
  if (!res.ok) throw new Error('Export failed');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `${resource}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export const gbp = (n: unknown) =>
  n === null || n === undefined || n === '' ? '' : new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(Number(n));
export const num = (n: unknown) => (n === null || n === undefined || n === '' ? '' : new Intl.NumberFormat('en-GB').format(Number(n)));
export const fmtDate = (d: unknown) => {
  if (!d) return '';
  const s = String(d);
  const dt = new Date(s.length === 10 ? s + 'T00:00:00' : s);
  return isNaN(dt.getTime()) ? s : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
