// src/services/sessionClient.ts
// RT-06 (Diretiva 008): a sessão é um cookie HttpOnly que o JavaScript não lê. A página só conhece o token
// anti-CSRF (cookie ontabs_csrf, legível) e o envia no cabeçalho X-CSRF-Token em toda requisição à própria
// origem que altera estado. Instalado uma vez em main.tsx, cobre qualquer fetch do app.

const CSRF_COOKIE = 'ontabs_csrf';
const LEGACY_TOKEN_KEY = 'ontabs_session_token';

export function readCsrfToken(): string | null {
  try {
    const m = new RegExp(`(?:^|;\\s*)${CSRF_COOKIE}=([a-f0-9]{64})`).exec(document.cookie || '');
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** Indício (não prova) de sessão: o servidor é quem decide, via /api/auth/me. */
export function hasSessionHint(): boolean {
  return readCsrfToken() !== null;
}

function isSameOrigin(input: RequestInfo | URL): boolean {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return new URL(raw, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

let installed = false;

export function installCsrfFetch(): void {
  if (installed || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  installed = true;
  // Migração: o token antigo no localStorage (anterior ao cookie HttpOnly) não vale mais; não fica guardado
  try { localStorage.removeItem(LEGACY_TOKEN_KEY); } catch { /* armazenamento indisponível */ }
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || !isSameOrigin(input)) return original(input, init);
    const csrf = readCsrfToken();
    if (!csrf) return original(input, init);
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    if (!headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', csrf);
    return original(input, { ...init, headers, credentials: init?.credentials ?? 'same-origin' });
  };
}
