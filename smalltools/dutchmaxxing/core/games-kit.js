// Dutchmaxxing Speelhal: shared pieces for the engines and the hub. Saved state (misses, patterns,
// scores, stats), sound and speech, the wrong-answer feedback card, and small HTML helpers.
(function (global) {
  'use strict';
  const { esc } = global.SpeelhalBanks;
  const $ = (s, r) => (r || document).querySelector(s);

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  const RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- time limit: off means the gate, fuse and boss timer wait for your answer ----------
  const Timer = { on: false }; // no time limits anywhere: the game is for learning
  const Colors = { on: store.get('games.colors', false) }; // word order and grammar colours in answers: off unless switched on
  // ---------- sound ----------
  const Sound = {
    ctx: null, on: store.get('games.sound', true),
    tone(freqs, dur, type, vol) {
      if (!this.on) return;
      try {
        this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
        const t0 = this.ctx.currentTime;
        freqs.forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = type || 'square'; o.frequency.value = f;
          g.gain.setValueAtTime(vol || 0.05, t0 + i * dur);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + (i + 1) * dur);
          o.connect(g); g.connect(this.ctx.destination);
          o.start(t0 + i * dur); o.stop(t0 + (i + 1) * dur + 0.02);
        });
      } catch (e) { /* no audio */ }
    },
    good() { this.tone([660, 990], 0.08); },
    bad() { this.tone([220, 150], 0.15, 'sawtooth', 0.04); },
    bonk() { this.tone([140], 0.09, 'triangle', 0.15); },
    win() { this.tone([523, 659, 784, 1046], 0.1); },
  };

  // ---------- misses + best scores ----------
  const Misses = {
    all() { return store.get('games.misses', {}); },
    list(id) { return this.all()[id] || []; },
    add(id, key) { const a = this.all(); a[id] = [...new Set([...(a[id] || []), key])]; store.set('games.misses', a); },
    clear(id, key) { const a = this.all(); if (!a[id]) return; a[id] = a[id].filter(k => k !== key); store.set('games.misses', a); },
  };
  // Mistake patterns across rounds: which rule or which mix-up keeps coming back.
  // games.patterns = { gameId: { label: { n, x, topic, last, ex: [{ ans, given }] } } }
  const Patterns = {
    all() { return store.get('games.patterns', {}); },
    record(game, item, given) {
      const label = patternOf(item, given);
      const all = this.all(), g = all[game.id] || (all[game.id] = {});
      const p = g[label] || (g[label] = { n: 0, ex: [] });
      // remember which pattern this question fed, so a later correct answer can count it down
      const k = store.get('games.patternKeys', {}); k[game.id + '|' + item.key] = label; store.set('games.patternKeys', k);
      p.n++; p.last = Date.now(); p.x = item.x || ''; p.topic = item.topic || '';
      const ans = answerHtml(item);
      p.ex = [{ ans, given: given == null ? '' : String(given) }, ...p.ex.filter(e => e.ans !== ans)].slice(0, 3);
      // keep the 40 most relevant patterns per game
      const keys = Object.keys(g);
      if (keys.length > 40) keys.sort((a, b) => (g[a].n - g[b].n) || (g[a].last - g[b].last)).slice(0, keys.length - 40).forEach(k => delete g[k]);
      store.set('games.patterns', all);
      return label;
    },
    // a correct answer on a question you once missed lowers that pattern by one
    improve(gameId, item) {
      const k = store.get('games.patternKeys', {}), id = gameId + '|' + item.key, label = k[id];
      if (!label) return;
      delete k[id]; store.set('games.patternKeys', k);
      const all = this.all(), g = all[gameId];
      if (!g || !g[label]) return;
      if (--g[label].n <= 0) delete g[label];
      store.set('games.patterns', all);
    },
    clear(gameId) {
      if (!gameId) { store.remove('games.patterns'); store.remove('games.patternKeys'); store.remove('games.misses'); return; }
      const all = this.all(); delete all[gameId]; store.set('games.patterns', all);
      const k = store.get('games.patternKeys', {}); Object.keys(k).forEach(x => { if (x.startsWith(gameId + '|')) delete k[x]; }); store.set('games.patternKeys', k);
      const m = Misses.all(); delete m[gameId]; store.set('games.misses', m);
    },
    top(gameId, min, max) {
      const g = this.all()[gameId] || {};
      return Object.entries(g).filter(([, p]) => p.n >= min).sort((a, b) => (b[1].n - a[1].n) || (b[1].last - a[1].last)).slice(0, max);
    },
  };
  function patternOf(item, given) {
    if (item.diagnose) { const d = item.diagnose(given); if (d) return d; }
    if (item.rule) return item.rule;
    if (item.kind === 'choice') return given == null ? 'Niet op tijd geantwoord' : label(given) + ' in plaats van ' + label(item.a);
    return item.topic || 'Overig';
  }
  // an order item as text: words joined into one sentence, or (it.sentences) blocks that are sentences themselves
  // the end mark follows the English: a question gets ?, an exclamation !, the rest a full stop
  // a leading interjection gets its comma back (Nee, ik ...), and Natuurlijk too when the subject follows (Natuurlijk, ik zal ...)
  const LEAD_I = /^(Nee|Ja|Ja hoor|Nou|Ach|Oké|Jammer)$/, LEAD_A = /^(Natuurlijk|Inderdaad|Zeker)$/, SUBJ = /^(ik|je|jij|we|wij|ze|zij|hij|u|het|dat|daar)$/i;
  function leadComma(toks) {
    if (toks.length < 2 || /[,:]$/.test(toks[0])) return toks;
    return LEAD_I.test(toks[0]) || (LEAD_A.test(toks[0]) && SUBJ.test(toks[1])) ? [toks[0] + ',', ...toks.slice(1)] : toks;
  }
  // the comma after a leading bijzin (Hoewel het koud was, gingen we zwemmen), worked out in games-banks.js
  function subComma(toks) { const B = global.SpeelhalBanks, j = B && B.subCommaAt ? B.subCommaAt(toks) : -1; return j < 0 ? toks : toks.map((w, i) => i === j ? w + ',' : w); }
  function orderText(it, toks) { const end = (/[?!]$/.exec(String(it.en || '').trim()) || ['.'])[0]; if (!it.sentences) toks = subComma(leadComma(toks)); return it.sentences ? toks.map(s => /[.!?:]$/.test(s) ? s : s + '.').join(' ') : toks.join(' ') + end; }
  // sentence blocks in the correct order, the ones that were in another place marked
  function orderListHtml(it, got) {
    return '<ol class="ord-sent">' + it.t.map((s, i) => '<li' + (got && got[i] !== s ? ' class="bad"' : '') + '>' + esc(s) + '</li>').join('') + '</ol>';
  }
  function answerHtml(it) {
    if (it.kind === 'pair') return it.q;
    if (it.kind === 'set') return it.parts.map(pt => gapHtml(esc(pt.q), label(pt.a), 'filled')).join('<br>');
    if (it.kind === 'write') return esc(it.show);
    if (it.kind === 'read') return esc(it.q) + ' <b>' + esc(it.a) + '</b>';
    if (it.kind === 'opdracht') return esc(it.title || '');
    return it.kind === 'order' ? esc(orderText(it, it.t)) : it.kind === 'typed' ? filledHtml(it) : gapHtml(it.q, label(it.a), 'filled');
  }
  // a typed item with the answer in place: in its ___, or after the question when there is no gap (koos, heeft gekozen)
  function filledHtml(it) { return /___/.test(it.q) ? gapHtml(it.q, it.show, 'filled') : it.q + ' <b>' + esc(it.show) + '</b>'; }

  // Days played and per-topic results, for the streak, the calendar and #/voortgang.
  // games.days = { 'YYYY-MM-DD': answers },
  // games.stats = { 'gameId|topicId': { r, w, h: last 20 results as '1'/'0', rd: last 3 rounds [{ id, h }], last } }
  // The score is over the last 3 rounds with answers in that topic (a round only gets an entry once you answer).
  const dayKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const Stats = {
    // hard: a Zwaar answer, kept under its own key ('game|topic|zwaar') so it has its own score
    note(gameId, item, ok, hard, roundId) {
      const days = store.get('games.days', {}), t = dayKey(new Date());
      days[t] = (days[t] || 0) + 1; store.set('games.days', days);
      if (!item.topicId) return;
      const st = store.get('games.stats', {}), k = gameId + '|' + item.topicId + (hard ? '|zwaar' : '');
      const x = st[k] || (st[k] = { r: 0, w: 0, h: '' });
      if (ok) x.r++; else x.w++;
      x.h = (x.h + (ok ? '1' : '0')).slice(-20); x.last = Date.now();
      if (roundId) {
        const rd = x.rd || (x.rd = []);
        let cur = rd.find(z => z.id === roundId);
        if (!cur) { cur = { id: roundId, h: '' }; rd.push(cur); if (rd.length > 3) rd.shift(); }
        cur.h = (cur.h + (ok ? '1' : '0')).slice(-60);
      }
      store.set('games.stats', st);
    },
    get(gameId, topicId, hard) { return store.get('games.stats', {})[gameId + '|' + topicId + (hard ? '|zwaar' : '')] || null; },
    // consecutive days with play, counting back from today (or from yesterday if today is still empty)
    streak() {
      const days = store.get('games.days', {}), d = new Date();
      if (!days[dayKey(d)]) d.setDate(d.getDate() - 1);
      let n = 0;
      while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
      return n;
    },
    // the answers the score counts: the last 3 rounds, or the last 20 answers for results saved before rounds were kept
    recent(x) { return !x ? '' : x.rd && x.rd.length ? x.rd.map(z => z.h).join('') : x.h || ''; },
    // recent accuracy (last 3 rounds) and a plain-language verdict
    level(x) {
      if (x) x = Object.assign({}, x, { h: Stats.recent(x) });
      if (!x || x.h.length < 5) return { pct: null, cls: 'none', lab: x ? 'Te weinig gespeeld' : 'Nog niet gespeeld' };
      const pct = Math.round([...x.h].filter(c => c === '1').length / x.h.length * 100);
      if (pct >= 90 && x.h.length >= 10) return { pct, cls: 'good', lab: 'Zit erin' };
      if (pct >= 70) return { pct, cls: 'mid', lab: 'Bijna' };
      return { pct, cls: 'low', lab: 'Blijven oefenen' };
    },
  };
  // Dutch text to speech with the browser's own voices (no network, no key)
  const Speech = {
    ok: 'speechSynthesis' in window, voice: null,
    // the most natural Dutch voice there is: neural / online voices (Edge: Microsoft ... Online (Natural), Chrome: Google
    // Nederlands, macOS: Premium / Enhanced) before the compact robot voices; nl-NL before nl-BE. A voice chosen with
    // the Stem button (games.voice) wins.
    voices() { return speechSynthesis.getVoices().filter(v => /^nl/i.test(v.lang)); },
    score(v) { return (/natural|neural|online/i.test(v.name) ? 40 : 0) + (/premium/i.test(v.name) ? 30 : 0) + (/enhanced|verbeterd/i.test(v.name) ? 20 : 0) +
      (/google/i.test(v.name) ? 25 : 0) + (/^nl[-_]NL/i.test(v.lang) ? 5 : 0) + (v.localService === false ? 3 : 0); },
    pickVoice() {
      const vs = this.voices(), want = store.get('games.voice', '');
      this.voice = vs.find(v => v.name === want) || vs.slice().sort((a, b) => this.score(b) - this.score(a))[0] || null;
    },
    // next voice in the list (Stem button), remembered
    nextVoice() {
      const vs = this.voices().sort((a, b) => this.score(b) - this.score(a));
      if (!vs.length) return null;
      const i = vs.findIndex(v => this.voice && v.name === this.voice.name); // getVoices() can return new objects
      this.voice = vs[(i + 1) % vs.length]; store.set('games.voice', this.voice.name);
      return this.voice;
    },
    say(text, rate) {
      if (!this.ok || !text) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'nl-NL'; u.rate = rate || 0.9;
      if (this.voice) u.voice = this.voice;
      speechSynthesis.speak(u);
    },
  };
  if (Speech.ok) { Speech.pickVoice(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', () => Speech.pickVoice()); }
  const plainText = html => {
    const t = document.createElement('textarea');
    t.innerHTML = String(html || '').replace(/<span class="q-hint">[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, '');
    return t.value.replace(/\s+/g, ' ').trim();
  };
  function sayBtn(text, lab) {
    if (!Speech.ok || !text) return '';
    return '<button type="button" class="say" data-say="' + esc(text) + '" title="Luister (Nederlandse stem)"><span class="say-ic" aria-hidden="true"></span>' + (lab || 'Luister') + '</button>';
  }
  function sayText(it) { return it.kind === 'pair' ? it.nl : plainText(answerHtml(it)); }
  document.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) { e.preventDefault(); Speech.say(b.dataset.say); } });

  // ---------- shared bits ----------
  // one gap: the whole answer; several gaps (werkte ___, ik heb ___): each gap gets its part of "werkte, gewerkt"
  function gapHtml(q, fill, cls) {
    const gap = f => '<span class="gap ' + (cls || '') + '">' + (f != null ? esc(f) : '&nbsp;?&nbsp;') + '</span>';
    // a blank drawn as a line (q-gap, its text transparent): filled in, the answer replaces the whole line, else it stays invisible
    if (fill != null) q = q.replace(/<span class="q-gap">___<\/span>/g, '___');
    const n = q.split('___').length - 1;
    if (!n) return fill != null && cls === 'filled' ? q + ' ' + gap(fill) : q; // a question without a gap (Wat betekent ff?): the answer after it
    const parts = fill != null ? String(fill).split(/\s*,\s*|\s+\.\.\.\s+/) : []; // 'heb ... gedronken' fills two gaps
    if (n < 2 || (fill != null && parts.length !== n)) return q.replace('___', gap(fill));
    let i = 0;
    return q.replace(/___/g, () => gap(fill != null ? parts[i++] : null));
  }
  // '-' in a bank = nothing goes in the gap; shown as (niets). The word niets itself is just a word
  function label(o) { return o === '-' ? '(niets)' : o; }
  function blob(color, extra) {
    return '<div class="blob ' + (color || '') + ' ' + (extra || '') + '"><span class="eye l"><i></i></span><span class="eye r"><i></i></span><span class="mouth"></span></div>';
  }
  function floatText(parent, text, cls, x, y) {
    const f = el('div', 'float ' + (cls || ''), esc(text));
    if (x != null) { f.style.left = x + 'px'; f.style.top = y + 'px'; }
    parent.appendChild(f);
    setTimeout(() => f.remove(), 900);
  }
  function shake(node) { if (RM) return; node.classList.remove('shake'); void node.offsetWidth; node.classList.add('shake'); }
  // dt-clamped animation loop (a hidden tab does not jump ahead)
  // Pause.on: the rule sheet is open during a game, so moving games stand still
  const Pause = { on: false };
  function loop(fn) {
    let last = performance.now(), id = 0, stopped = false;
    function f(now) { if (stopped) return; const dt = Math.min(50, now - last); last = now; if (!Pause.on) fn(dt); if (!stopped) id = requestAnimationFrame(f); }
    id = requestAnimationFrame(f);
    return () => { stopped = true; cancelAnimationFrame(id); };
  }

  // feedback after a wrong answer: correct answer, explanation, Continue
  // Feedback.go is the pending Continue action (Enter / arrow keys call it); Feedback.final() is set by the
  // session code and says whether this was the last heart, so the button reads Naar de uitslag
  const Feedback = { go: null, final: () => false };
  // ok: the "Goed!" card after a right answer (same card, green, so you can reread the sentence and why it is right)
  function showFeedback(html, onGo, ok) {
    const fb = $('#feedback');
    fb.innerHTML = '<div class="fb-card' + (ok ? ' fb-ok' : '') + '"><div class="fb-title">' + (ok ? 'Goed!' : 'Oeps!') + '</div>' + html +
      '<button class="btn btn-go" id="fbGo">' + (Feedback.final() ? 'Naar de uitslag' : 'Verder') + ' <span class="kbd">&rarr;</span></button></div>';
    fb.hidden = false;
    const t0 = performance.now();
    const go = () => { if (performance.now() - t0 < 300) return; fb.hidden = true; fb.innerHTML = ''; Feedback.go = null; onGo(); };
    Feedback.go = go;
    $('#fbGo').onclick = go;
    $('#fbGo').focus({ preventScroll: true });
  }
  // a delayed step of a game: skipped once that round was stopped (you left, or another game started)
  function later(S, fn, ms) { return setTimeout(() => { if (!S.stopped) fn(); }, ms); }
  // note: plain text, or { html } for a note with markup (the accent note)
  function showRight(item, correctHtml, onGo, note) {
    const n = note && note.html ? note.html : note ? esc(note) : '';
    showFeedback(explainHtml(item, correctHtml, null, n ? '<div class="ty-note">' + n + '</div>' : ''), onGo, true);
  }
  // typed without accents (geinvesteerd, een): counts as right; the note shows the spelling with the accented letters marked
  function accentHtml(text) {
    return 'Goed! Met accent: ' + [...String(text || '')].map(c => c.normalize('NFD') !== c ? '<b class="acc">' + esc(c) + '</b>' : esc(c)).join('');
  }
  // an explanation line that only repeats what the card already shows (the answered question, the English, the rule line in
  // the question) or an earlier line is left out
  function dedupeX(x, shown) {
    if (typeof document === 'undefined') return x;
    const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const textOf = h => { const d = document.createElement('div'); d.innerHTML = String(h || ''); return d.textContent; };
    const seen = shown.map(h => norm(textOf(h))).filter(Boolean), done = new Set();
    const repeat = t => { const n = norm(t); if (!n) return false; if (done.has(n)) return true; done.add(n); return n.split(' ').length >= 4 && seen.some(s => s.includes(n)); };
    const tpl = document.createElement('template'); tpl.innerHTML = x;
    tpl.content.querySelectorAll('li').forEach(li => { if (repeat(li.textContent)) li.remove(); });
    tpl.content.querySelectorAll('ul').forEach(ul => { if (!ul.children.length) ul.remove(); });
    let html = tpl.innerHTML;
    // lines split by <br> outside a list
    if (!/<li/i.test(html) && /<br/i.test(html)) html = html.split(/<br\s*\/?>/i).filter(seg => !repeat(textOf(seg))).join('<br>');
    return html;
  }
  // colours in an answer: persoonsvorm, verbs at the end, the word that sends them there, de / het nouns,
  // fixed prepositions, the -e of an adjective, and stem + ending of a regular past form ('t kofschip).
  // Marks come from SpeelhalBanks.sentenceMarks; a clause it is unsure about stays plain.
  const VM_TOK = /[\p{L}\d'’-]+|[.,;:!?]/gu;
  const VM_KEYS = [
    ['vm-pv', 'persoonsvorm'], ['vm-end', 'werkwoorden achteraan'], ['vm-sub', 'voegwoord: werkwoorden naar het eind'],
    ['n-de', 'de-woord'], ['n-het', 'het-woord'], ['vm-lk', 'vaste combinatie'], ['adj-e', 'bijvoeglijk naamwoord + e'], ['ks', 'stam + uitgang']];
  function markAnswer(html, item) {
    const B = global.SpeelhalBanks;
    if (!Colors.on || !B || !B.sentenceMarks || !html || /^(pair|read|dict|speak|opdracht|vervoeg)$/.test(item.kind || '')) return { html, used: new Set() };
    const box = document.createElement('div'); box.innerHTML = html;
    const nodes = [], walk = n => n.childNodes.forEach(c => { if (c.nodeType === 3) nodes.push(c); else if (c.nodeType === 1 && !c.matches('button, .say, .fb-en, .q-hint')) walk(c); });
    walk(box);
    const per = nodes.map(nd => nd.nodeValue.match(VM_TOK) || []), toks = per.flat();
    const words = toks.filter(t => /\p{L}/u.test(t)).length;
    // a list of forms (investeerde, heb geïnvesteerd, had geïnvesteerd) is not a sentence: no colours
    if (toks.includes(',') && !/[.!?]$/.test(toks[toks.length - 1] || '') && !/^\p{Lu}/u.test(toks[0] || '')) return { html, used: new Set() };
    const { roles, marks } = words >= 3 ? B.sentenceMarks(toks) : { roles: toks.map(() => ''), marks: toks.map(() => new Set()) };
    const used = new Set();
    let k = 0;
    nodes.forEach((nd, ni) => {
      const inGap = !!(nd.parentNode && nd.parentNode.closest && nd.parentNode.closest('.gap')) || words === 1;
      const parts = per[ni].map(t => {
        const r = roles[k], m = marks[k]; k++;
        const cls = [];
        if (r) cls.push('vm-' + r);
        if (m.has('sub')) cls.push('vm-sub');
        if (m.has('n-de')) cls.push('n-de');
        if (m.has('n-het')) cls.push('n-het');
        if (m.has('lk-vp') || m.has('lk-er')) cls.push('vm-lk');
        let inner = esc(t);
        if (m.has('adj-e') && /e$/.test(t)) { inner = esc(t.slice(0, -1)) + '<span class="adj-e">e</span>'; used.add('adj-e'); }
        const ks = inGap && B.kofSplit ? B.kofSplit(t) : null;
        if (ks) { inner = ks.slice(0, -1).map(esc).join('<span class="ks-dot">·</span>') + '<span class="ks-dot">·</span><span class="ks">' + esc(ks[ks.length - 1]) + '</span>'; used.add('ks'); }
        cls.forEach(c => used.add(c));
        return cls.length || inner !== esc(t) ? '<span class="' + (cls.join(' ') || 'vm') + '">' + inner + '</span>' : null;
      });
      if (!parts.some(Boolean)) return;
      let q = 0;
      const out = esc(nd.nodeValue).replace(VM_TOK, m => { const p = parts[q++]; return p == null ? m : '\u0000' + q + '\u0001'; })
        .replace(/\u0000(\d+)\u0001/g, (_, n) => parts[n - 1]);
      const span = document.createElement('span'); span.innerHTML = out;
      nd.replaceWith(...span.childNodes);
    });
    return { html: box.innerHTML, used };
  }
  const vmLegend = used => used.size ? '<div class="vm-legend">' + VM_KEYS.filter(([c]) => used.has(c)).map(([c, t]) => '<span' + (c === 'adj-e' || c === 'ks' ? '' : ' class="' + c + '"') + '>' + (c === 'adj-e' ? 'mooi<span class="adj-e">e</span>' : c === 'ks' ? 'werk<span class="ks-dot">·</span><span class="ks">te</span>' : t) + '</span>' + (c === 'adj-e' ? ' = ' + t : c === 'ks' ? ' = ' + t : '')).join('') + '</div>' : '';

  // your answer letter by letter against the closest right answer: wrong or extra letters struck through, missing ones added
  function letterDiff(given, targets) {
    const g = String(given || '').trim();
    if (!g || g.length > 80) return null;
    let best = null;
    targets.forEach(t => {
      t = String(t || '').trim(); if (!t || t.length > 80) return;
      const a = g, b = t, n = a.length, m = b.length, D = [];
      for (let i = 0; i <= n; i++) { D.push(new Array(m + 1).fill(0)); D[i][0] = i; }
      for (let j = 0; j <= m; j++) D[0][j] = j;
      for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
      if (!best || D[n][m] < best.d) best = { d: D[n][m], D, a, b };
    });
    if (!best || best.d === 0 || best.d > Math.max(2, Math.floor(best.b.length * 0.34))) return null;
    const { D, a, b } = best, ops = [];
    let i = a.length, j = b.length;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && a[i - 1].toLowerCase() === b[j - 1].toLowerCase() && D[i][j] === D[i - 1][j - 1]) { ops.push(['=', a[i - 1]]); i--; j--; }
      else if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + 1) { ops.push(['+', b[j - 1]]); ops.push(['-', a[i - 1]]); i--; j--; }
      else if (i > 0 && D[i][j] === D[i - 1][j] + 1) { ops.push(['-', a[i - 1]]); i--; }
      else { ops.push(['+', b[j - 1]]); j--; }
    }
    return ops.reverse().map(([o, c]) => o === '=' ? esc(c) : o === '-' ? '<del class="ld-bad">' + esc(c) + '</del>' : '<ins class="ld-miss">' + esc(c) + '</ins>').join('');
  }
  const plain = h => { const d = document.createElement('div'); d.innerHTML = String(h || ''); d.querySelectorAll('button, .say, .q-hint, .fb-en').forEach(e => e.remove()); return d.textContent.replace(/\s+/g, ' ').trim(); };
  function givenHtml(item, correctHtml, given) {
    const targets = [];
    if (Array.isArray(item.a)) item.a.forEach(x => typeof x === 'string' && targets.push(x));
    else if (typeof item.a === 'string') targets.push(item.a);
    if (item.show) targets.push(plain(item.show));
    targets.push(plain(correctHtml));
    const d = letterDiff(given, targets);
    return d ? '<div class="fb-given">Jij: <span class="ld">' + d + '</span></div>' : '<div class="fb-given">Jij: <span class="nee">' + esc(given) + '</span></div>';
  }
  // the word you chose, in English next to the right one: lijkt = seems, blijkt = turns out
  function whyChoice(item, given) {
    const B = global.SpeelhalBanks; if (!given || !B || !B.glossOf || typeof given !== 'string') return '';
    const right = String(item.show || (Array.isArray(item.a) ? item.a[0] : item.a) || '').replace(/<[^>]+>/g, '');
    if (!right || given.trim().toLowerCase() === right.toLowerCase()) return '';
    if (item.gloss && item.gloss.some(([nl]) => nl.toLowerCase() === given.trim().toLowerCase())) return ''; // the table shows it already
    const g = B.glossOf(given.trim()), r = B.glossOf(right) || (item.pair && item.pair.en ? { nl: item.pair.nl, en: String(item.pair.en).split(' / ')[0] } : null);
    if (!g || r && g.nl === r.nl) return '';
    const line = (w, x) => '<b>' + esc(w) + '</b>' + (x.nl.toLowerCase() !== w.toLowerCase() ? ' (' + esc(x.nl) + ')' : '') + ' = ' + esc(x.en);
    return '<div class="fb-why"><span class="fb-why-h">Het verschil:</span> ' + line(given.trim(), g) + (r ? '<br>' + line(right, r) : '') + '</div>';
  }
  function explainHtml(item, correctHtml, given, extra) {
    const given0 = given ? givenHtml(item, correctHtml, given) : '';
    const cv = markAnswer(correctHtml, item); correctHtml = cv.html;
    // the English right under the Dutch answer; for word choices a table of every option with its English
    return '<div class="fb-answer">' + correctHtml + '</div>' + vmLegend(cv.used) + (item.en ? '<div class="fb-en fb-en-top">' + esc(item.en) + '</div>' : '') + sayBtn(sayText(item)) +
      given0 + whyChoice(item, given) + (extra || '') +
      (item.x ? '<div class="fb-x">' + dedupeX(item.x, [correctHtml, item.en, item.q]) + '</div>' : '') +
      (item.gloss && item.gloss.length ? '<table class="rule-table fb-gloss"><thead><tr><th>Nederlands</th><th>Engels</th></tr></thead><tbody>' +
        item.gloss.map(([nl, en]) => { const mine = given && typeof given === 'string' && nl.toLowerCase() === given.trim().toLowerCase() && nl !== label(item.a);
          return '<tr' + (nl === label(item.a) ? ' class="on"' : mine ? ' class="mine"' : '') + '><td><b>' + esc(nl) + '</b>' + (mine ? ' <span class="fb-mine">jouw keuze</span>' : '') + '</td><td>' + esc(en) + '</td></tr>'; }).join('') + '</tbody></table>' : '');
  }


  // a rules table: { t: caption, h: [headers], r: [[cells]] }; cells may hold simple HTML (b, i, s)
  function ruleTable(tb) {
    return '<div class="rule-table-wrap">' + (tb.t ? '<h3>' + tb.t + '</h3>' : '') + '<table class="rule-table">' +
      (tb.h ? '<thead><tr>' + tb.h.map(c => '<th>' + c + '</th>').join('') + '</tr></thead>' : '') +
      '<tbody>' + tb.r.map(row => '<tr>' + row.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }

  global.SpeelhalKit = { Timer, Colors, accentHtml, orderText, orderListHtml, el, RM, Sound, Misses, Patterns, answerHtml, dayKey, Stats, Speech, sayBtn, gapHtml, filledHtml, label, blob, floatText, shake, loop, later, Pause, Feedback, showFeedback, showRight, explainHtml, ruleTable };
})(window);
