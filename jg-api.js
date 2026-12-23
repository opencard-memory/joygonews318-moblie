/* OpenCard 커뮤니티 API 클라이언트 (조이고뉴스 2 · JEGA TV) — HeatWave MySQL + OpenCard One 세션 */
export const API = 'https://api.opencard.uk';
export const TOKEN_KEY = 'oc_jg_session';
export function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
export function setToken(t) { try { localStorage.setItem(TOKEN_KEY, t || ''); } catch (e) {} }
export function clearToken() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }
export async function api(path, opts) {
  opts = opts || {};
  const headers = Object.assign({}, opts.headers || {});
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const t = getToken();
  if (t) headers.Authorization = 'Bearer ' + t;
  const res = await fetch(API + path, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, cache: 'no-store' });
  let j = null;
  try { j = await res.json(); } catch (e) {}
  if (!res.ok) {
    const err = new Error((j && j.error) || ('요청에 실패했어요 (' + res.status + ')'));
    err.status = res.status;
    throw err;
  }
  return j || {};
}
function b64u(buf) { const b = new Uint8Array(buf); let x = ''; for (let i = 0; i < b.length; i++) x += String.fromCharCode(b[i]); return btoa(x).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export async function loginOne(clientId) {
  const a = new Uint8Array(32); crypto.getRandomValues(a); const verifier = b64u(a);
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)); const challenge = b64u(d);
  const stA = new Uint8Array(16); crypto.getRandomValues(stA); const st = b64u(stA);
  const redirectUri = location.origin + '/oauth/callback';
  localStorage.setItem('ocone_pkce_' + st, JSON.stringify({ verifier, clientId: clientId || 'joygonews2', redirectUri }));
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId || 'joygonews2', redirect_uri: redirectUri, scope: 'openid email profile services', state: st, code_challenge: challenge, code_challenge_method: 'S256' });
  location.href = 'https://account.opencard.uk/oauth/authorize?' + q.toString();
}
export async function loadMe() {
  if (!getToken()) return null;
  try { const j = await api('/api/joygonews2/me'); return j.user || null; }
  catch (e) { if (e.status === 401) clearToken(); return null; }
}
export function logout() { clearToken(); }
