// Serves dist/ from a subdirectory, to prove the build does not depend on being at the site root.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve('dist'), base = '/games/roll-call/', type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x').pathname, f = path.join(root, u.slice(base.length) || 'index.html');
  if (!u.startsWith(base) || !f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': type[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(Number(process.argv[2] ?? 5191), '127.0.0.1');
