// node bench-server.mjs [folder] [port]  Serves the benchmark build on this computer only, and writes bench-report.json plus stills beside it.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(process.argv[2] ?? '.'), port = Number(process.argv[3] ?? 8123), type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (q.method === 'POST' && u === '/report') {
    const parts = []; q.on('data', c => parts.push(c)).on('end', () => {
      const { shots = [], ...rep } = JSON.parse(Buffer.concat(parts).toString()), out = path.join(root, 'report'); fs.mkdirSync(out, { recursive: true });
      for (const s of shots) fs.writeFileSync(path.join(out, s.name.replace(/[^\w-]/g, '') + '.jpg'), Buffer.from(s.data.split(',')[1], 'base64'));
      fs.writeFileSync(path.join(out, 'bench-report.json'), JSON.stringify(rep, null, 1)); console.log(rep.final ? 'final report written' : 'interim report written', rep.gpu, JSON.stringify(rep.all)); r.writeHead(204).end();
    }); return;
  }
  const f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': type[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
