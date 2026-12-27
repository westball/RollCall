// Folds a build into one self-contained page. node tools/inline.mjs [from=dist] [to=dist-single/index.html]
import fs from 'node:fs'; import path from 'node:path';
const [from = 'dist', to = 'dist-single/index.html'] = process.argv.slice(2);
let html = fs.readFileSync(from + '/index.html', 'utf8');
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g, (_, f) => `<style>${fs.readFileSync(from + '/' + f, 'utf8')}</style>`);
let js = '';
html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/g, (_, f) => { js += fs.readFileSync(from + '/' + f, 'utf8'); return ''; });
html = html.replace('</body>', () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);
html = html.replace('</html>', () => `</html>\n<!--\n${fs.readFileSync(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8').replace(/--+/g, '-')}-->`); // the file travels alone, so its notices go with it
fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, html);
console.log(to, Math.round(html.length / 1024), 'KB');
