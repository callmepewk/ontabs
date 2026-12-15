// src/pages/NotFoundPage.tsx — Diretiva 011: rota inexistente mostrava uma tela vazia.
import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div data-testid="page-not-found" style={{ padding: '60px 32px', maxWidth: 640 }}>
      <h1 style={{ fontSize: 28, marginBottom: 12 }}>Página não encontrada</h1>
      <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>O endereço não existe no OnTabs.</p>
      <Link to="/">Voltar ao início</Link>
    </div>
  );
}
