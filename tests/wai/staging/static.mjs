// Read-only static server for the PWA (P1-8/P1-10), own sandboxed identity, app origin http://localhost:8080 inside
// the isolated namespace. Serves the read-only checkout copy; supabase-config.js is replaced by the synthetic API
// origin and anon key from the service's EnvironmentFile. GET/HEAD only, no listing, no dotfiles.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
const [root] = process.argv.slice(2);
const api = process.env.WAI_STATIC_API, anon = process.env.WAI_STATIC_ANON;
if (!root || !/^http:\/\/localhost:\d+$/.test(api ?? '') || !anon) throw new Error('static server configuration missing');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const config = `window.SUPABASE_URL = ${JSON.stringify(api)};\nwindow.SUPABASE_KEY = ${JSON.stringify(anon)};\n`;
createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    if (path === '/supabase-config.js') return res.writeHead(200, { 'content-type': types['.js'], 'cache-control': 'no-store' }).end(config);
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep) || file.split(sep).some((p) => p.startsWith('.'))) return res.writeHead(404).end();
    if (!(await stat(file)).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404).end();
  }
}).listen(Number(process.env.WAI_STATIC_PORT ?? 8080), '127.0.0.1');
