// Minimaler statischer Server (ES-Module funktionieren nicht über file://). Start: node serve.mjs [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url)), port = +process.argv[2] || 8080;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root)) { r.writeHead(403).end(); return; }
  fs.readFile(f, (e, d) => e ? r.writeHead(404).end('404') : r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }).end(d));
}).listen(port, () => console.log(`Gleisplan-Editor: http://localhost:${port}`));
