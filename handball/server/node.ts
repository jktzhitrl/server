// Self-Hosting unter Node.js (≥ 22.13) mit eingebautem SQLite – Alternative zu Cloudflare, um
// Anbieterabhängigkeit zu vermeiden. Start:  SETUP_CODE=geheim node --experimental-strip-types server/node.ts
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, type Env } from './app.ts';
import { SqliteDb } from './sqlite-adapter.ts';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dist = join(root, 'dist');
const dbPath = process.env.DB_PATH || join(root, 'data', 'handball.sqlite');
await import('node:fs').then((fs) => fs.mkdirSync(join(dbPath, '..'), { recursive: true }));
const db = new SqliteDb(dbPath);
db.migrate(join(root, 'migrations'));

const env: Env = {
  DB: db,
  SETUP_CODE: process.env.SETUP_CODE,
  PBKDF2_ITERATIONS: process.env.PBKDF2_ITERATIONS,
  COOKIE_INSECURE: process.env.COOKIE_INSECURE,
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain',
  '.woff2': 'font/woff2',
};

const port = Number(process.env.PORT || 8787);
createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method || 'GET') ? undefined : Buffer.concat(chunks) });
      const response = await app.fetch(request, env);
      res.statusCode = response.status;
      response.headers.forEach((v, k) => {
        if (k.toLowerCase() !== 'set-cookie') res.setHeader(k, v);
      });
      const cookies = response.headers.getSetCookie?.() ?? [];
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    // Statische Dateien mit SPA-Fallback
    let file = join(dist, decodeURIComponent(url.pathname));
    if (!file.startsWith(dist)) throw new Error('bad path');
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    } catch {
      file = join(dist, 'index.html');
    }
    const body = await readFile(file);
    res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cache-Control', file.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.end(body);
  } catch (e) {
    res.statusCode = 500;
    res.end('Fehler');
    console.error(e);
  }
}).listen(port, () => console.log(`Handball Analytics läuft auf http://localhost:${port} (Datenbank: ${dbPath})`));
