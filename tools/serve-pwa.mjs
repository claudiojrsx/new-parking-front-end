// Serve o build de produção do Parking (com service worker) na porta 4200
// e repassa as chamadas da API para http://localhost:5096 — o mesmo papel
// do proxy.conf.json no desenvolvimento, mas para o build de produção.
//
// É o que permite testar o PWA instalável de verdade:
//   API na 5096 + npm run start:pwa + ngrok http 4200
// e abrir a URL https do ngrok no celular para instalar o aplicativo.
//
// Sem dependências: só Node (>= 20). Uso direto: node tools/serve-pwa.mjs
// Porta e destino da API podem mudar por variável de ambiente:
//   PORT=4300 API_URL=http://localhost:5096 node tools/serve-pwa.mjs

import { createServer, request as httpRequest } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../dist/parking-frontend/browser/', import.meta.url));
const PORT = Number(process.env.PORT ?? 4200);
const API_URL = new URL(process.env.API_URL ?? 'http://localhost:5096');
const API_PREFIXES = ['/auth', '/parking-lots', '/public', '/uploads'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

// Arquivos que nunca podem ficar presos em cache do navegador:
// são eles que apontam para a versão atual do app.
const NO_CACHE = new Set(['/index.html', '/ngsw-worker.js', '/ngsw.json', '/manifest.webmanifest']);

function isApiPath(pathname) {
  return API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function proxyToApi(req, res) {
  const target = new URL(req.url, API_URL);
  const proxyReq = httpRequest(
    target,
    { method: req.method, headers: { ...req.headers, host: target.host } },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(
      JSON.stringify({
        error: `Não consegui falar com a API em ${API_URL.origin}. Ela está rodando no perfil http (porta 5096)?`,
      }),
    );
  });
  req.pipe(proxyReq);
}

async function serveFile(res, filePath, pathname) {
  const body = await readFile(filePath);
  const headers = {
    'Content-Type': MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': body.length,
  };
  if (NO_CACHE.has(pathname)) {
    headers['Cache-Control'] = 'no-cache';
  } else if (/-[A-Z0-9]{8}\.(js|css)$/i.test(pathname)) {
    // JS/CSS do build têm hash no nome: podem ficar em cache para sempre.
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  } else {
    headers['Cache-Control'] = 'public, max-age=3600';
  }
  res.writeHead(200, headers);
  res.end(body);
}

const server = createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    const decoded = decodeURIComponent(pathname);

    if (isApiPath(decoded)) {
      proxyToApi(req, res);
      return;
    }

    // Arquivo real do build (JS, CSS, ícones, manifest, ngsw-worker.js...).
    const relative = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
    const filePath = join(ROOT, relative);
    const info = await stat(filePath).catch(() => null);
    if (info?.isFile()) {
      await serveFile(res, filePath, decoded);
      return;
    }

    // Rota da SPA (/, /login, /estacionamento/<id>...): entrega o index.
    // Arquivo com extensão que não existe é 404 de verdade, não o index.
    if (extname(decoded)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Não encontrado.');
      return;
    }
    await serveFile(res, join(ROOT, 'index.html'), '/index.html');
  } catch (error) {
    console.error(error);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Erro interno do servidor local.');
  }
});

server.listen(PORT, () => {
  console.log(`Parking (build de produção + PWA) em http://localhost:${PORT}`);
  console.log(`Proxy da API: ${API_PREFIXES.join(', ')} -> ${API_URL.origin}`);
  console.log('Para instalar no celular: ngrok http ' + PORT + ' e abra a URL https no Chrome do aparelho.');
});
