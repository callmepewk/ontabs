// src/App.tsx
// Shell Principal da Aplicação Ontabs com Rotas Reconciliadas
// Diretiva 011: rotas do aplicativo protegidas (RequireAuth); públicas: /, /login, /register, /planos.

import { Routes, Route } from 'react-router-dom';
import { Sidebar, MobileNav } from '@/components/Navigation';
import { HomePage } from '@/pages/HomePage';
import { ConverterPage } from '@/pages/ConverterPage';
import { PlayPage } from '@/pages/PlayPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { PlansPage } from '@/pages/PlansPage';
import { TabViewerPage } from '@/pages/TabViewerPage';
import { SetlistsPage } from '@/pages/SetlistsPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RequireAuth } from '@/components/RequireAuth';

export default function App() {
  return (
    <div className="app-shell">
      <Sidebar />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/converter" element={<RequireAuth><ConverterPage /></RequireAuth>} />
          <Route path="/app/importar" element={<RequireAuth><ConverterPage /></RequireAuth>} />
          <Route path="/play" element={<RequireAuth><PlayPage /></RequireAuth>} />
          <Route path="/play/:songId" element={<RequireAuth><PlayPage /></RequireAuth>} />
          <Route path="/library" element={<RequireAuth><LibraryPage /></RequireAuth>} />
          <Route path="/app/biblioteca" element={<RequireAuth><LibraryPage /></RequireAuth>} />
          <Route path="/setlists" element={<RequireAuth><SetlistsPage /></RequireAuth>} />
          <Route path="/app/setlists" element={<RequireAuth><SetlistsPage /></RequireAuth>} />
          <Route path="/tab/:id" element={<RequireAuth><TabViewerPage /></RequireAuth>} />
          <Route path="/app/tab/:id" element={<RequireAuth><TabViewerPage /></RequireAuth>} />
          <Route path="/planos" element={<PlansPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
          <Route path="/configuracoes" element={<RequireAuth><SettingsPage /></RequireAuth>} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <MobileNav />
    </div>
  );
}
