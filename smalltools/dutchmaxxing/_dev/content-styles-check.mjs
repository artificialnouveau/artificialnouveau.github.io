// Checks that the grammar HTML converted by inline_to_classes.py renders with the
// same computed styles as the old inline-styled HTML, both inside index.html
// (Op Niveau grammar box, Grammatica card) and in a print document.
// Usage: PLAYWRIGHT_PATH=<pw> node content-styles-check.mjs <siteRoot> <oldOpNiveau.json> <oldGrammarRules.json>
import http from 'http';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const [root, oldOnPath, oldGrPath] = process.argv.slice(2);
const DM = path.join(root, 'smalltools/dutchmaxxing');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
}).listen(0);
const base = `http://localhost:${srv.address().port}/smalltools/dutchmaxxing/`;

const fragments = [];
const load = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const onOld = load(oldOnPath), onNew = load(path.join(DM, 'data/op-niveau-chapters.json'));
onOld.forEach((c, ci) => c.grammar.forEach((g, gi) => { if (typeof g === 'object') fragments.push({ id: `op-niveau ch${c.ch}#${gi}`, kind: 'onv', old: g.content, neu: onNew[ci].grammar[gi].content }); }));
const grOld = load(oldGrPath), grNew = load(path.join(DM, 'data/grammar-rules.json'));
grOld.forEach((r, i) => { if (r.body) fragments.push({ id: `grammar ${r.id}`, kind: 'gr', old: r.body, neu: grNew[i].body }); });

const PROPS = ['display', 'color', 'background-color', 'font-size', 'font-weight', 'font-style', 'font-family', 'line-height',
  'text-align', 'vertical-align', 'width', 'height', 'border-collapse',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top', 'border-right', 'border-bottom', 'border-left'];

function collect(page, selector, html) {
  return page.evaluate(([sel, html, props]) => {
    const box = document.querySelector(sel);
    box.innerHTML = html;
    return [...box.querySelectorAll('*')].map(el => { const cs = getComputedStyle(el); return el.tagName + ' ' + props.map(p => p + '=' + cs.getPropertyValue(p)).join('|'); });
  }, [selector, html, PROPS]);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.route(/^(?!http:\/\/localhost)/, r => r.abort());
let bad = 0;
async function compare(label, sel) {
  for (const f of fragments) {
    const a = await collect(page, sel(f), f.old), b = await collect(page, sel(f), f.neu);
    if (a.length !== b.length) { bad++; console.log(label, f.id, 'element count', a.length, b.length); continue; }
    a.forEach((x, i) => { if (x !== b[i]) { bad++; if (bad < 40) console.log(label, f.id, '\n  old', x, '\n  new', b[i]); } });
  }
}

// In the app: a grammar box in the first Op Niveau card and the first grammar card body.
await page.goto(base + 'index.html');
await page.evaluate(() => Promise.all([runTabInit('opniveau'), runTabInit('grammar')]));
await page.waitForTimeout(500);
await page.evaluate(() => {
  const g = document.querySelector('[id^="onv-gram-"]'); g.id = 'chkOnv'; g.style.display = 'block';
  const c = document.querySelector('.grammar-card-body'); c.id = 'chkGr';
});
await compare('app', f => (f.kind === 'onv' ? '#chkOnv' : '#chkGr'));

// In a print document, built the way generatePDFContent builds it.
await page.evaluate(() => { window.open = () => ({ document: { open() {}, write(h) { window.__printHtml = h; }, close() {} } }); generatePDFContent('x', '<div id="chkPrint"></div>'); });
const printHtml = await page.evaluate(() => window.__printHtml);
await page.goto(base + '_dev/blank.html');
await page.setContent(printHtml, { waitUntil: 'load' });
await compare('print', () => '#chkPrint');

await browser.close();
srv.close();
console.log(fragments.length + ' fragments, ' + (bad ? bad + ' differences' : 'computed styles identical in app and print'));
process.exit(bad ? 1 : 0);
