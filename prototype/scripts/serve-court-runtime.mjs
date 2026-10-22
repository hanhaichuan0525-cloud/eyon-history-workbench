import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const routes = new Map([
  ['/prototype/workbench-runtime.html', ['prototype/workbench-runtime.html', 'text/html; charset=utf-8']],
  ['/dist/workbench.js', ['dist/workbench.js', 'text/javascript; charset=utf-8']],
]);
http.createServer(async (req, res) => {
  const route = routes.get(new URL(req.url, 'http://127.0.0.1').pathname);
  if (!route) { res.writeHead(404); res.end('Not found'); return; }
  try {
    const bytes = await readFile(path.join(root, route[0]));
    res.writeHead(200, { 'Content-Type': route[1], 'Cache-Control': 'no-store' });
    res.end(bytes);
  } catch { res.writeHead(500); res.end('Preview build unavailable'); }
}).listen(54486, '127.0.0.1', () => console.info('Local production UI preview: http://127.0.0.1:54486/prototype/workbench-runtime.html'));
