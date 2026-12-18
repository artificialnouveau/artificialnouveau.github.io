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
let packN = 0;
function pack(s) {
  if (!s) return null;
  const { text, styles, ...rest } = s;
  if (process.env.DUMP) fs.writeFileSync(path.join(process.env.DUMP, 'snap' + String(++packN).padStart(3, '0') + '.txt'), text + '\n-----\n' + styles);
  return { ...rest, ...textSig(text), styles: sha(styles) };
}

// Visible text of a printable document, without on-screen-only controls.
const BODY_TEXT = () => { document.querySelectorAll('script,.no-print,.print-bar,body > button').forEach(n => n.remove()); return document.body ? document.body.innerText : ''; };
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
        const styles = (await snap(p2, 'body')).styles;
        const text = await p2.evaluate(BODY_TEXT);
        if (process.env.DUMP) fs.writeFileSync(path.join(process.env.DUMP, sha(ex) + '.txt'), ex + '\n' + text + '\n-----\n' + styles);
        caps.push({ kind: 'html', ...textSig(text), styles: sha(styles) });
        await ctx.close();
      } else if (c.url) {
        const abs = new URL(c.url, page.url()).href;
        const { ctx, page: p2 } = await newPage(browser, errors);
        await p2.goto(abs, { waitUntil: 'load' }); await settle(p2);
        const styles = (await snap(p2, 'body')).styles;
        const text = await p2.evaluate(BODY_TEXT);
        if (process.env.DUMP) fs.writeFileSync(path.join(process.env.DUMP, sha(ex) + '.txt'), ex + '\n' + text + '\n-----\n' + styles);
        caps.push({ kind: 'url', url: c.url.replace(/^.*\/dutchmaxxing\//, ''), ...textSig(text), styles: sha(styles) });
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
    if (t === 'vocab') {
      await page.evaluate(() => switchSubtab('vocab', 'vocab-themas')); await page.waitForTimeout(500);
      await page.evaluate(() => vtSetLevel('B2')); await settle(page);
      r.interactions['vocab-themas:B2'] = pack(await snap(page, '#sub-vocab-themas'));
      await page.evaluate(() => vtSetLevel('B1')); await settle(page);
    }
    if (t === 'opniveau') {
      const card = await page.$('#opNiveauContent [onclick^="toggleOpNiveauCard"]');
      if (card) { await card.click(); await settle(page); r.interactions['opniveau:firstCard'] = pack(await snap(page, '#tab-opniveau')); }
    }
    if (t === 'spiekbriefjes') {
      await page.evaluate(() => showHelp('sheets')); await page.waitForTimeout(500);
      r.interactions['help:sheets'] = pack(await snap(page, '#helpModal'));
      await page.evaluate(() => closeHelp());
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

// Legacy storage snapshot (pre-refactor key names) to prove progress survives.
const SEED = {
  nt2vocabthemas_v1: JSON.stringify({ 'B2|Gevoel & emotie': true, 'B2|Cultuur': true }),
  nt2vocablevel_v1: 'B2',
  dutchmaxxing_exam_level: 'b2',
  dutchmaxxing_srs: JSON.stringify({ cards: { zalig: { interval: 1, repetition: 1, efactor: 2.5, due: 1, correct: 1, total: 1 }, melden: { interval: 6, repetition: 2, efactor: 2.6, due: 9e12, correct: 2, total: 2 } }, streak: 3, lastDate: '2026-12-17', reviewed: 5 }),
  'dutchmaxxing_d10_2026-12-18': JSON.stringify({ words: ['zalig', 'melden', 'nota bene', 'afbrokkelen', 'ontsnappen', 'verwezenlijken', 'wappie', 'uitbuiken', 'gedogen', 'aanraken'] }),
  'dutchmaxxing_d10_progress_2026-12-18': JSON.stringify({ results: [{ nl: 'zalig', knew: true }] }),
  'dutchmaxxing_d10_2026-10-01': JSON.stringify({ words: ['oud'] }),
  'dutchmaxxing_d10_progress_2026-10-01': JSON.stringify({ results: [] }),
  nt2quiz_v1: JSON.stringify({ level: 'B2', cat: 'gemengd', qs: [], ans: {} }),
  nt2round_v1: JSON.stringify({ done: { 'B1|vocab': true }, streak: 2, last: '2026-12-17' }),
  dutchquest_state: JSON.stringify({ xp: 10 }),
};

async function runSeeded(browser, out) {
  const errors = [];
  const { ctx, page } = await newPage(browser, errors, SEED);
  await page.goto(`http://${HOST}${BASE}index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const r = { errors, tabs: {}, subtabs: {} };
  await page.click('.tab-btn[data-tab="vocab"]'); await page.waitForTimeout(900);
  r.tabs.d10 = pack(await snap(page, '#d10Container'));
  await page.evaluate(() => switchSubtab('vocab', 'vocab-themas')); await page.waitForTimeout(700);
  r.subtabs['vocab-themas'] = pack(await snap(page, '#sub-vocab-themas'));
  await page.evaluate(() => switchSubtab('vocab', 'vocab-flashcards')); await page.waitForTimeout(700);
  r.subtabs['vocab-flashcards'] = pack(await snap(page, '#sub-vocab-flashcards'));
  await page.click('.tab-btn[data-tab="examen"]'); await page.waitForTimeout(900);
  r.tabs.examen = pack(await snap(page, '#tab-examen'));
  await page.goto(`http://${HOST}${BASE}studieplan.html`, { waitUntil: 'load' }); await page.waitForTimeout(1000);
  r.tabs.studieplan = pack(await snap(page, 'body'));
  r.storage = await page.evaluate(() => { const o = {}; for (const k of Object.keys(localStorage).sort()) if (!k.startsWith('_an')) o[k] = localStorage.getItem(k); return o; });
  await ctx.close();
  out['index.html (legacy storage)'] = r;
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
  if (await page.evaluate(() => typeof onPickMode === 'function')) {
    // Op Niveau cloze: answer 6 questions (right, stem, wrong, ...).
    r.interactions.cloze = await page.evaluate(() => {
      onPickMode('cloze'); onStart(); const out = [];
      for (let k = 0; k < 6; k++) {
        const w = onState.queue[onState.idx]; const inp = document.getElementById('onClozeInput'); if (!inp) break;
        inp.value = k % 3 === 0 ? w.nl.toUpperCase() + '!' : k % 3 === 1 ? w.nl.slice(0, -1) + 'x' : 'zzz';
        onClozeCheck(); out.push(onState.score); onNext();
      }
      onQuit(); return out.join(',');
    });
  }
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
  await runSeeded(browser, out);
  await runSimple(browser, out, 'nt2-oefenen.html', examPageInteractions);
  await runSimple(browser, out, 'nt2b1/index.html', examPageInteractions);
  await runSimple(browser, out, 'studieplan.html', async (page, r) => {
    // Answer every fill-in question: even ones correctly (with noise), odd ones wrong.
    r.interactions.fill = await page.evaluate(() => {
      const res = [];
      (QBUILT.hub || []).forEach((q, i) => {
        const inp = document.getElementById('fi-hub-' + i); if (!inp) return;
        const a = Array.isArray(q.a) ? q.a[0] : q.a;
        inp.value = i % 2 ? 'xx' + a : '  ' + String(a).toUpperCase() + '.';
        checkFill('hub', i);
        res.push(inp.classList.contains('ok') ? 1 : 0);
      });
      return res.join('');
    });
    r.interactions.afterFill = pack(await snap(page, 'body'));
  });
  await runSimple(browser, out, 'reader.html', async (page, r) => {
    // Render a fixed article (no network) and save two words, then print.
    await page.evaluate(() => renderArticle('Testartikel', 'https://nos.nl/artikel/1', ['Gisteren schreef ik een lange brief aan mijn moeder over de reis.', 'Wij hebben veel gegeten en daarna zijn we naar huis gegaan.']));
    await settle(page);
    r.interactions.article = pack(await snap(page, '#articleArea'));
    r.interactions.verbForms = await page.$$eval('#articleArea .verb-form', els => els.map(e => e.textContent));
    const words = await page.$$('#articleArea .word');
    for (const i of [1, 2]) { await words[i].click(); await page.waitForTimeout(200); }
    r.interactions.sidebar = pack(await snap(page, '#sidebar'));
  });
  for (const f of ['studieplan-print.html', 'spreken-b1-formules.html', 'spreken-b2-formules.html', 'marga-klompe.html']) await runSimple(browser, out, f);
} finally {
  await browser.close(); srv.close();
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log('wrote', OUT);
