import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleOwners } from './owners.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const port = Number(process.env.PORT) || 8080;
const UPSTREAMS = [
  ['/api/', 'https://explorer.arc.extended.exchange/api/'],
  ['/ext/', 'https://api.starknet.extended.exchange/'],
];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
};

async function proxy(req, res, target) {
  try {
    const r = await fetch(target, { headers: { accept: 'application/json' } });
    const body = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, {
      'content-type': r.headers.get('content-type') || 'application/json',
      'cache-control': r.headers.get('cache-control') || 'no-store',
    });
    res.end(body);
  } catch (e) {
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'upstream unreachable: ' + e.message }));
  }
}

async function file(res, path) {
  const safe = normalize(path).replace(/^([/\\])+/, '');
  let full = join(root, safe);
  if (!full.startsWith(root)) full = join(root, 'index.html');
  try {
    if (!(await stat(full)).isFile()) throw new Error();
  } catch {
    full = join(root, 'index.html');
  }
  const type = TYPES[extname(full)] || 'application/octet-stream';
  const cache = full.includes(join('dist', 'assets')) ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'content-type': type, 'cache-control': cache });
  res.end(await readFile(full));
}

createServer((req, res) => {
  if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
  const url = req.url || '/';
  if (url.startsWith('/owners?')) return handleOwners(url, res);
  for (const [prefix, upstream] of UPSTREAMS) {
    if (url.startsWith(prefix)) return proxy(req, res, upstream + url.slice(prefix.length));
  }
  return file(res, decodeURIComponent(url.split('?')[0]));
}).listen(port, () => console.log(`Extended Explorer on http://localhost:${port}`));
