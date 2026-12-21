// Read-only static server for the PWA inside the isolated namespace (P1-8). Serves the checked-out files;
// supabase-config.js is replaced by the synthetic local gateway URL and anon key. GET/HEAD only, no listing.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
const [root, url, anonFile] = process.argv.slice(2);
const anon = (await readFile(anonFile, 'utf8')).trim();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const config = `window.SUPABASE_URL = ${JSON.stringify(url)};\nwindow.SUPABASE_KEY = ${JSON.stringify(anon)};\n`;
createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    if (path === '/supabase-config.js') return res.writeHead(200, { 'content-type': types['.js'], 'cache-control': 'no-store' }).end(config);
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep) || file.split(sep).some((p) => p.startsWith('.'))) return res.writeHead(404).end();
    if (!(await stat(file)).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : await readFile(file));
  } catch {
    if (!res.headersSent) res.writeHead(404).end();
  }
}).listen(8080, '127.0.0.1');
