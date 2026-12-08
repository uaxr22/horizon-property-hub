import { config } from '../config';

/**
 * Microsoft Entra ID (Azure AD) OAuth 2.0 client-credentials flow.
 * One app registration is used for both Dataverse (Dynamics 365) and Business Central.
 */
const cache = new Map<string, { token: string; expires: number }>();

export async function getToken(scope: string): Promise<string> {
  const hit = cache.get(scope);
  if (hit && hit.expires > Date.now() + 60_000) return hit.token;

  const { tenantId, clientId, clientSecret } = config.azure;
  const res = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret, scope }),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Entra ID token error (${res.status}): ${body.error_description || body.error || 'unknown'}`);
  cache.set(scope, { token: body.access_token, expires: Date.now() + Number(body.expires_in) * 1000 });
  return body.access_token;
}

/** fetch wrapper that throws readable errors from Microsoft APIs */
export async function msFetch(url: string, token: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 204) return null;
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const msg = body?.error?.message || (typeof body === 'string' ? body : JSON.stringify(body));
    throw new Error(`${init.method ?? 'GET'} ${url.split('?')[0]} -> ${res.status}: ${msg}`);
  }
  return body;
}
