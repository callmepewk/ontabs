// src/server/server.ts
// Servidor HTTP Soberano e Independente do Ontabs
// Inicializa na porta 3001 e escuta requisições de API REST.

import http from 'node:http';
import { db } from './db';
import { dispatchApiRequest } from './routes';

export const PORT = parseInt(process.env.PORT || '3001', 10);
export const HOST = process.env.HOST || '127.0.0.1';

export function createOntabsServer() {
  return http.createServer(async (req, res) => {
    try {
      await dispatchApiRequest(req, res, db);
    } catch (err: any) {
      // O detalhe fica só no log local. Antes ia para o cliente em `details` (vazamento de informação
      // interna, relevante com o túnel público).
      console.error('Unhandled Server Error:', err);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro interno no servidor.' }));
    }
  });
}

export function startServer(port = PORT, host = HOST): Promise<http.Server> {
  return new Promise((resolve, reject) => {
    const server = createOntabsServer();
    // Porta ocupada: mensagem clara e código de saída próprio (antes: exceção não tratada).
    server.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`[Ontabs Server] A porta ${port} em ${host} já está em uso por outro processo. Feche-o ou defina PORT.`);
      } else {
        console.error('[Ontabs Server] Falha ao abrir o servidor:', err.message);
      }
      reject(err);
    });
    server.listen(port, host, () => {
      console.log(`[Ontabs Server] Servidor soberano rodando em http://${host}:${port}`);
      resolve(server);
    });
  });
}

// Se executado diretamente
if (process.argv[1]?.includes('server.ts') || process.argv[1]?.includes('server.js')) {
  startServer().catch((err: NodeJS.ErrnoException) => {
    process.exit(err?.code === 'EADDRINUSE' ? 98 : 1);
  });
  // Encerramento ordenado (Ctrl+C, taskkill sem /F, fim do Job Object do inicializador)
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) {
    process.on(sig, () => process.exit(0));
  }
}

