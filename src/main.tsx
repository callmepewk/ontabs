import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppStoreProvider } from '@/stores/appStore';
import '@/styles/global.css';
import '@/styles/utilities-subset.css';
import { installCsrfFetch } from '@/services/sessionClient';

// RT-06: anexa o token anti-CSRF às requisições do app que alteram estado (a sessão é cookie HttpOnly)
installCsrfFetch();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppStoreProvider>
        <App />
      </AppStoreProvider>
    </BrowserRouter>
  </React.StrictMode>
);
