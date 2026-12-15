// src/components/RequireAuth.tsx
// Diretiva 011 (Fase B): páginas do aplicativo só com sessão. O servidor já recusa (302 na navegação direta,
// 401 nas APIs); esta camada cobre a navegação interna do SPA, onde nenhum pedido de página chega ao servidor.
import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { authService } from '@/services/authService';

type State = 'checking' | 'allowed' | 'denied';

export function RequireAuth({ children }: { children: React.ReactElement }) {
  const location = useLocation();
  const [state, setState] = useState<State>('checking');

  useEffect(() => {
    let alive = true;
    setState('checking');
    authService.getCurrentUser().then((u) => { if (alive) setState(u ? 'allowed' : 'denied'); }).catch(() => { if (alive) setState('denied'); });
    return () => { alive = false; };
  }, [location.pathname]);

  if (state === 'checking') {
    return <div data-testid="auth-checking" role="status" style={{ padding: 40, color: 'var(--text-muted)' }}>Verificando sua sessão…</div>;
  }
  if (state === 'denied') {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return children;
}

/** Só aceita destino interno ("/algo"), nunca "//host" nem URL absoluta (evita redirecionamento aberto). */
export function safeNextPath(raw: string | null | undefined, fallback = '/library'): string {
  if (!raw) return fallback;
  return /^\/(?!\/)[^\s\\]*$/.test(raw) ? raw : fallback;
}
