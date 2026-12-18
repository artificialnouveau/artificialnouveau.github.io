// Serves the site with the data files returning 404 and checks every page shows
// the visible data-error banner. Usage: PLAYWRIGHT_PATH=<pw> node failcheck.mjs <siteRoot>
const { chromium } = await import(process.env.PLAYWRIGHT_PATH + '/index.mjs');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = process.argv[2];
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (/nt2_exercises|vocabulary\.json|exercise_transcripts|data\/verbs/.test(f)) { r.writeHead(404); return r.end(); } fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'application/json' }); r.end(d); }); }).listen(0);
const port = srv.address().port; const b = await chromium.launch(); const p = await b.newPage();
p.on('pageerror', e => console.log('  pageerror', e.message));
for (const u of ['smalltools/dutchmaxxing/studieplan.html', 'smalltools/dutchmaxxing/nt2-oefenen.html', 'smalltools/dutchmaxxing/index.html', 'smalltools/dutchmaxxing/reader.html']) {
  await p.goto(`http://localhost:${port}/${u}`); await p.waitForTimeout(800);
  console.log(u, '=>', await p.evaluate(() => (document.getElementById('dmDataError') || {}).textContent || '(no banner)'));
}
await b.close(); srv.close();
