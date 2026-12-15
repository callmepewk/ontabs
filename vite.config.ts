/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    // Diretiva 009: limpa ao fim os bancos e pastas temporárias criados pelos testes desta rodada
    globalSetup: ['./scripts/test/vitestGlobalSetup.ts'],
  },
  build: {
    outDir: 'dist',
    // Diretiva Mestre: 'hidden' gera os mapas para depuração local, sem referência no JS publicado.
    // Antes ('true') o código-fonte inteiro saía pelo túnel público em /assets/*.map.
    sourcemap: 'hidden',
  },
  server: {
    port: 5173,
    // Segurança (Diretiva 005 §10): escuta só em localhost. Antes: 0.0.0.0 (exposto à rede local).
    // O túnel Cloudflare roda nesta máquina e conecta em localhost, então não precisa de 0.0.0.0.
    host: 'localhost',
    // Domínios de túnel só com opt-in explícito (scripts/start_tunnel.ps1 define ONTABS_EXPOSE_DEV=1).
    allowedHosts: process.env.ONTABS_EXPOSE_DEV === '1' ? ['.trycloudflare.com', 'localhost', '127.0.0.1'] : ['localhost', '127.0.0.1'],
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
