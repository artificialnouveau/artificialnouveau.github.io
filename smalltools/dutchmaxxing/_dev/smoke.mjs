// Dev-only smoke test for Dutchmaxxing. Not published (underscore folder).
//
// Usage:
//   node smoke.mjs <siteRoot> <out.json>
//   siteRoot = folder that contains smalltools/dutchmaxxing (the repo root)
//
// Needs Playwright (any recent version). Set PLAYWRIGHT_PATH to the playwright
// package folder if it is not resolvable from here, e.g. from an npx cache.
//
// Records, per page / tab / subtab: console errors, element counts, text
// length and an order-insensitive hash of the visible text. Also captures
// every export/print/cheatsheet button output (document.write or URL).
// Compare two runs with compare.mjs.
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pwPath = process.env.PLAYWRIGHT_PATH || 'playwright';
const { chromium } = require(pwPath);

const ROOT = path.resolve(process.argv[2] || path.join(import.meta.dirname, '../../..'));
const OUT = process.argv[3] || 'smoke.json';
const BASE = '/smalltools/dutchmaxxing/';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, resp) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { resp.writeHead(404); resp.end('404'); return; }
      resp.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(resp);
    });
    srv.listen(0, '127.0.0.1', () => res(srv));
  });
}

const sha = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
function textSig(t) {
  const lines = String(t).split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return { len: lines.join('\n').length, lines: lines.length, sorted: sha(lines.slice().sort().join('\n')), ordered: sha(lines.join('\n')) };
}

const INIT = `(() => {
  let s = 42; Math.random = function () { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  window.__captures = [];
  window.open = function (url) {
    const cap = { url: url || '', html: '' };
    window.__captures.push(cap);
    const fakeDoc = { write: h => { cap.html += h; }, close() {}, open() {}, createElement: t => document.createElement(t), body: { prepend() {}, appendChild() {} }, title: '' };
    return { document: fakeDoc, print() {}, focus() {}, close() {}, addEventListener() {}, onload: null, location: { href: url } };
  };
  window.print = function () { window.__printed = (window.__printed || 0) + 1; };
})();`;

async function newPage(browser, errors, storage) {
  const ctx = await browser.newContext();
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1') return route.continue();
    return route.abort();
  });
  await ctx.addInitScript(INIT);
  if (storage) await ctx.addInitScript(`(() => { if (!sessionStorage.__seeded) { const d = ${JSON.stringify(storage)}; for (const k in d) localStorage.setItem(k, d[k]); sessionStorage.__seeded = 1; } })();`);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-18T10:00:00'));
  page.on('console', m => { if (m.type() === 'error') { const t = m.text(); if (!/Failed to load resource|ERR_FAILED|net::/.test(t)) errors.push(t.slice(0, 300)); } });
  page.on('pageerror', e => errors.push('pageerror: ' + String(e.message).slice(0, 300)));
  return { ctx, page };
}

async function snap(page, sel) {
  return page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const all = [...el.querySelectorAll('*')].filter(n => n.tagName !== 'STYLE' && n.tagName !== 'SCRIPT');
    return {
      text: el.innerText,
      els: all.length,
      buttons: el.querySelectorAll('button').length,
      rows: el.querySelectorAll('tr').length,
      inputs: el.querySelectorAll('input,textarea,select').length,
      inlineStyles: el.querySelectorAll('[style]').length,
      // Computed-style fingerprint (multiset, order-insensitive): catches CSS regressions
      // when rules move between files or inline styles become classes.
      styles: (() => {
        const P = ['display', 'position', 'color', 'background-color', 'font-size', 'font-weight', 'font-family', 'font-style', 'padding', 'margin', 'border-top', 'border-left', 'border-bottom', 'text-align', 'line-height', 'text-transform', 'letter-spacing'];
        const arr = [];
        for (const n of [el, ...all]) { const cs = getComputedStyle(n); arr.push(n.tagName + '|' + P.map(p => cs.getPropertyValue(p)).join('|') + '|' + Math.round(n.offsetWidth) + 'x' + Math.round(n.offsetHeight)); }
        return arr.sort().join('\n');
      })(),
    };
  }, sel);
}
function pack(s) { if (!s) return null; const { text, styles, ...rest } = s; return { ...rest, ...textSig(text), styles: sha(styles) }; }

// Visible text of a printable document, without on-screen-only controls.
const BODY_TEXT = () => { document.querySelectorAll('script,style,.no-print,.print-bar,body > button').forEach(n => n.remove()); return document.body ? document.body.innerText : ''; };
const settle = p => p.waitForTimeout(400);

async function captureExports(browser, page, result, errors) {
  const exprs = await page.evaluate(() => {
    const out = new Set();
    document.querySelectorAll('[onclick]').forEach(e => { const a = e.getAttribute('onclick'); if (/export|cheatsheet|print|download/i.test(a) && !/window\.print\(\)/.test(a)) out.add(a.trim()); });
    return [...out].sort();
  });
  for (const ex of exprs) {
    const r = await page.evaluate(async ex => {
      window.__captures = [];
      const ev = { stopPropagation() {}, preventDefault() {}, target: document.body, currentTarget: document.body };
      try { const v = new Function('event', ex).call(document.createElement('button'), ev); if (v && v.then) await v; } catch (e) { return { err: String(e) }; }
      await new Promise(r => setTimeout(r, 50));
      return { caps: window.__captures.map(c => ({ url: c.url, html: c.html })) };
    }, ex);
    if (r.err) { result[ex] = { err: r.err }; continue; }
    const caps = [];
    for (const c of r.caps) {
      if (c.html) {
        const { ctx, page: p2 } = await newPage(browser, errors);
        await p2.goto(`http://${HOST}${BASE}_dev/blank.html`);
        await p2.setContent(c.html.replace(/<script[\s\S]*?<\/script>/gi, ''), { waitUntil: 'load' });
        const text = await p2.evaluate(BODY_TEXT);
        caps.push({ kind: 'html', ...textSig(text) });
        await ctx.close();
      } else if (c.url) {
        const abs = new URL(c.url, page.url()).href;
        const { ctx, page: p2 } = await newPage(browser, errors);
        await p2.goto(abs, { waitUntil: 'load' }); await settle(p2);
        const text = await p2.evaluate(BODY_TEXT);
        caps.push({ kind: 'url', url: c.url.replace(/^.*\/dutchmaxxing\//, ''), ...textSig(text) });
        await ctx.close();
      }
    }
    result[ex] = caps;
  }
}

async function runIndex(browser, out) {
  const errors = [];
  const { ctx, page } = await newPage(browser, errors);
  await page.goto(`http://${HOST}${BASE}index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const r = { errors, tabs: {}, subtabs: {}, interactions: {}, exports: {} };
  const tabs = await page.$$eval('.tab-btn', bs => bs.map(b => b.dataset.tab));
  for (const t of tabs) {
    await page.click(`.tab-btn[data-tab="${t}"]`); await page.waitForTimeout(900);
    r.tabs[t] = pack(await snap(page, '#tab-' + t));
    if (t === 'examen') {
      for (const lvl of ['b1', 'b2']) {
        await page.click(`.exam-level-btn[data-level="${lvl}"]`); await page.waitForTimeout(700);
        const subs = await page.$$eval(`#tab-examen-${lvl} .subtab-btn`, bs => bs.map(b => b.dataset.subtab));
        for (const s of subs) {
          await page.click(`#tab-examen-${lvl} .subtab-btn[data-subtab="${s}"]`); await page.waitForTimeout(700);
          r.subtabs[s] = pack(await snap(page, '#sub-' + s));
          const setBtn = await page.$(`#sub-${s} .exam-set-btn`);
          if (setBtn) { await setBtn.click(); await settle(page); r.interactions[s + ':firstSet'] = pack(await snap(page, '#sub-' + s)); }
        }
      }
      await page.click(`.exam-level-btn[data-level="b1"]`); await settle(page);
    } else {
      const subs = await page.$$eval(`#tab-${t} .subtab-btn`, bs => bs.map(b => b.dataset.subtab));
      for (const s of subs) {
        await page.evaluate(([m, s]) => switchSubtab(m, s), [t, s]); await page.waitForTimeout(700);
        r.subtabs[s] = pack(await snap(page, '#sub-' + s));
      }
    }
    if (t === 'opniveau') {
      const card = await page.$('#opNiveauContent [onclick^="toggleOpNiveauCard"]');
      if (card) { await card.click(); await settle(page); r.interactions['opniveau:firstCard'] = pack(await snap(page, '#tab-opniveau')); }
    }
    if (t === 'spiekbriefjes') {
      await page.fill('#spiekSearch', 'werk'); await page.evaluate(() => searchSpiekbriefjes()); await settle(page);
      r.interactions['spiek:search-werk'] = pack(await snap(page, '#tab-spiekbriefjes'));
      await page.evaluate(() => clearSpiekSearch()); await settle(page);
    }
  }
  await captureExports(browser, page, r.exports, errors);
  r.storageKeys = await page.evaluate(() => Object.keys(localStorage).filter(k => !k.startsWith('_an')).sort());
  await ctx.close();
  out['index.html'] = r;
}

async function runSimple(browser, out, file, extra) {
  const errors = [];
  const { ctx, page } = await newPage(browser, errors);
  await page.goto(`http://${HOST}${BASE}${file}`, { waitUntil: 'load' });
  await page.waitForTimeout(1000);
  const r = { errors, body: pack(await snap(page, 'body')), interactions: {}, exports: {} };
  if (extra) await extra(page, r);
  await captureExports(browser, page, r.exports, errors);
  await ctx.close();
  out[file] = r;
}

async function examPageInteractions(page, r) {
  const types = await page.$$eval('.subtab-btn[data-type]', bs => bs.map(b => b.dataset.type));
  for (const t of types) {
    await page.click(`.subtab-btn[data-type="${t}"]`); await settle(page);
    r.interactions['type:' + t] = pack(await snap(page, 'body'));
    const setBtn = await page.$('.exam-set-btn:visible');
    if (setBtn) { await setBtn.click(); await settle(page); r.interactions['type:' + t + ':firstSet'] = pack(await snap(page, 'body')); }
  }
}

let HOST;
const srv = await serve();
HOST = '127.0.0.1:' + srv.address().port;
const browser = await chromium.launch();
const out = {};
try {
  await runIndex(browser, out);
  await runSimple(browser, out, 'nt2-oefenen.html', examPageInteractions);
  await runSimple(browser, out, 'nt2b1/index.html', examPageInteractions);
  await runSimple(browser, out, 'studieplan.html');
  await runSimple(browser, out, 'reader.html');
  for (const f of ['studieplan-print.html', 'spreken-b1-formules.html', 'spreken-b2-formules.html', 'marga-klompe.html']) await runSimple(browser, out, f);
} finally {
  await browser.close(); srv.close();
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log('wrote', OUT);
