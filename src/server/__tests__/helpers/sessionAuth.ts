// Utilitário de testes para a sessão por cookie HttpOnly + anti-CSRF (RT-06, Diretiva 008).
import { createSessionForUser } from '../../auth';
import type { Database } from '../../db';

export interface TestSession {
  /** valor do cabeçalho Cookie (sessão + anti-CSRF) */
  cookie: string;
  csrf: string;
}

/** Cabeçalhos de uma requisição autenticada (Cookie + X-CSRF-Token). Sem sessão: nenhum. */
export function authHeaders(s: TestSession | null | undefined): Record<string, string> {
  return s ? { Cookie: s.cookie, 'X-CSRF-Token': s.csrf } : {};
}

/** Só o cookie (simula uma requisição forjada por outro site: o navegador manda o cookie, mas não o cabeçalho). */
export function cookieOnly(s: TestSession): Record<string, string> {
  return { Cookie: s.cookie };
}

export function sessionForUser(db: Database, userId: string): TestSession {
  const s = createSessionForUser(db, userId);
  return { cookie: `ontabs_session=${s.token}; ontabs_csrf=${s.csrfToken}`, csrf: s.csrfToken };
}

/** Extrai a sessão dos Set-Cookie de uma resposta de login/cadastro. */
export function sessionFromHeaders(headers: Headers): TestSession | null {
  const list = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [headers.get('set-cookie') || ''];
  const pick = (name: string) => {
    for (const c of list) {
      const m = new RegExp(`(?:^|,\\s*)${name}=([^;]*)`).exec(c);
      if (m && m[1]) return decodeURIComponent(m[1]);
    }
    return null;
  };
  const token = pick('ontabs_session');
  const csrf = pick('ontabs_csrf');
  return token && csrf ? { cookie: `ontabs_session=${token}; ontabs_csrf=${csrf}`, csrf } : null;
}

/** POST JSON e devolve corpo + sessão emitida (para cadastro/login nos testes). */
export async function postForSession(url: string, body: unknown, extraHeaders: Record<string, string> = {}): Promise<{ status: number; json: any; session: TestSession | null }> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...extraHeaders }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, session: sessionFromHeaders(res.headers) };
}
