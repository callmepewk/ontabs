// src/pages/LoginPage.tsx
// Página de Autenticação do Ontabs

import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { safeNextPath } from '@/components/RequireAuth';
import { authService } from '@/services/authService';
import { Button, Card, Input } from '@/components/ui';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // D011: quem já tem sessão não precisa ver o formulário — segue para o app
  useEffect(() => {
    let alive = true;
    authService.getCurrentUser().then((u) => { if (alive && u) navigate(safeNextPath(params.get('next') || params.get('redirect')), { replace: true }); }).catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await authService.login(email, password);
      // Diretiva 011: volta para a página pedida (?next= do servidor/RequireAuth), só se for caminho interno
      navigate(safeNextPath(params.get('next') || params.get('redirect')));
    } catch (err: any) {
      setError(err?.message || 'Falha ao autenticar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page" style={{ maxWidth: 420, margin: '48px auto' }}>
      <Card elevation={2} style={{ padding: 32 }}>
        <h1 className="page-title" style={{ fontSize: 24, textAlign: 'center', marginBottom: 6 }}>
          Entrar no OnTabs
        </h1>
        <p className="page-subtitle" style={{ textAlign: 'center', marginBottom: 24 }}>
          Acesse suas tablaturas, músicas salvas e histórico de treino.
        </p>

        {error && (
          <div
            role="alert"
            style={{
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              borderRadius: 'var(--radius-md)',
              padding: '12px 14px',
              marginBottom: 20,
              fontSize: 13,
              color: 'var(--accent-coral)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span>⚠️</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Input
            label="E-mail"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="seu@email.com"
          />

          <Input
            label="Senha"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Sua senha"
          />

          <Button
            type="submit"
            variant="primary"
            disabled={loading}
            isLoading={loading}
            style={{ marginTop: 8, width: '100%' }}
          >
            {loading ? 'Entrando...' : 'Entrar'}
          </Button>
        </form>

        {/* Diretiva 011: conta de QA pública, provisionada pelo servidor a cada inicialização */}
        <div data-testid="demo-account-hint" style={{ marginTop: 18, padding: 12, borderRadius: 8, border: '1px dashed var(--border-subtle, #333)', fontSize: 13, color: 'var(--text-muted)' }}>
          Quer só conhecer o OnTabs? Use a conta de demonstração <strong>demo@ontabs.local</strong> (senha <strong>1234</strong>).
          Ela é pública e tem músicas de exemplo; não altera conta nem plano.{' '}
          <button type="button" data-testid="fill-demo-account" onClick={() => { setEmail('demo@ontabs.local'); setPassword('1234'); }}
            style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: 13 }}>
            Preencher
          </button>
        </div>

        <div style={{ marginTop: 24, textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
          Ainda não tem conta?{' '}
          <Link to="/register" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
            Criar conta (7 dias grátis)
          </Link>
        </div>
      </Card>
    </div>
  );
}
