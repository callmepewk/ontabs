// src/pages/RegisterPage.tsx
// Página de Cadastro do Ontabs com ativação de Trial de 7 Dias

import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '@/services/authService';
import { Button, Card, Input } from '@/components/ui';

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [registrationMode, setRegistrationMode] = useState<'open' | 'invite' | 'closed'>('open');
  useEffect(() => {
    fetch('/api/auth/registration-mode').then((r) => r.json()).then((d) => setRegistrationMode(d.mode ?? 'open')).catch(() => undefined);
  }, []);
  const navigate = useNavigate();
  // D011: quem já tem sessão não precisa ver o formulário — segue para o app
  useEffect(() => {
    let alive = true;
    authService.getCurrentUser().then((u) => { if (alive && u) navigate('/library', { replace: true }); }).catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await authService.register(email, password, name, registrationMode === 'invite' ? inviteCode : undefined);
      navigate('/converter');
    } catch (err: any) {
      setError(err?.message || 'Falha ao registrar conta.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page" style={{ maxWidth: 460, margin: '48px auto' }}>
      <Card elevation={2} style={{ padding: 32 }}>
        <h1 className="page-title" style={{ fontSize: 24, textAlign: 'center', marginBottom: 6 }}>
          Comece Grátis no OnTabs
        </h1>
        <p className="page-subtitle" style={{ textAlign: 'center', marginBottom: 20 }}>
          Crie sua conta e aproveite <strong>7 dias de Trial Pro completo</strong> sem compromisso.
        </p>

        <div
          style={{
            background: 'rgba(16, 185, 129, 0.08)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            borderRadius: 'var(--radius-md)',
            padding: '12px 14px',
            marginBottom: 20,
            fontSize: 13,
            color: 'var(--accent-neon)',
            lineHeight: 1.5,
          }}
        >
          ✨ Acesso total ao OnTabs Play, detecção de notas, afinações alternativas e biblioteca estendida liberados no seu período de teste.
        </div>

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

        <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Input
            label="Nome ou Apelido"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Seu nome"
          />

          <Input
            label="E-mail"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="seu@email.com"
          />

          <Input
            label="Senha (mínimo 8 caracteres)"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Crie sua senha"
          />

          {registrationMode === 'invite' && (
            <Input
              label="Código de convite"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Peça o código a quem administra este OnTabs"
            />
          )}
          {registrationMode === 'closed' && (
            <p role="alert" style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
              O cadastro de novas contas está fechado nesta instalação.
            </p>
          )}

          <Button
            type="submit"
            variant="primary"
            disabled={loading || registrationMode === 'closed'}
            isLoading={loading}
            style={{ marginTop: 8, width: '100%' }}
          >
            {loading ? 'Criando conta...' : 'Ativar 7 Dias Grátis'}
          </Button>
        </form>

        <div style={{ marginTop: 24, textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
          Já possui conta?{' '}
          <Link to="/login" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
            Fazer login
          </Link>
        </div>
      </Card>
    </div>
  );
}
