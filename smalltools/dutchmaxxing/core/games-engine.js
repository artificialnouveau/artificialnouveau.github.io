// Dutchmaxxing Speelhal: hub, router and the four game engines
// (runner, bomb, boss, build, match), the Dagmix (#/mix) and the progress page
// (#/voortgang). Items come from core/games-banks.js.
(function () {
  'use strict';
  const { GAMES, loadAll, esc, itemsFor, allItems } = window.SpeelhalBanks;
  const $ = (s, r) => (r || document).querySelector(s);
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  const RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ROUND = { runner: 15, bomb: 12, boss: 15, build: 8, match: 18 };
  const ENGINE_LABEL = { runner: 'Renner', bomb: 'Bom', boss: 'Baasgevecht', build: 'Bouwer', match: 'Koppelen' };
  const ENGINE_HOW = {
    runner: 'Tik op het goede poortje of druk 1, 2 of 3: je kiest meteen (sneller = meer punten). Toetsenbord: pijltje omhoog/omlaag wisselt van baan, rechts rent meteen door het poortje, links stapt terug voor meer bedenktijd.',
    match: 'Tik een Nederlands woord en dan de betekenis. Elk goed paar laat de voorbeeldzin zien.',
    bomb: 'Kies het goede antwoord voordat de lont op is. Tik, klik of druk 1 tot 5.',
    boss: 'Typ het antwoord en druk Enter. Elk goed antwoord is een klap voor de baas.',
    build: 'Klik de blokjes in de goede volgorde (of druk 1 tot 9). Backspace = terug.',
  };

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
  function answerHtml(it) {
    if (it.kind === 'pair') return it.q;
    return it.kind === 'order' ? esc(it.t.join(' ')) + '.' : it.kind === 'typed' ? gapHtml(it.q, it.show, 'filled') : gapHtml(it.q, label(it.a), 'filled');
  }
  const Best = {
    get(id) { return (store.get('games.best', {})[id]) || 0; },
    set(id, v) { const b = store.get('games.best', {}); if (v > (b[id] || 0)) { b[id] = v; store.set('games.best', b); return true; } return false; },
  };

  // Days played and per-topic results, for the streak, the calendar and #/voortgang.
  // games.days = { 'YYYY-MM-DD': answers }, games.mixDays = { 'YYYY-MM-DD': 1 },
  // games.stats = { 'gameId|topicId': { r, w, h: last 20 results as '1'/'0', last } }
  const dayKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const Stats = {
    note(gameId, item, ok) {
      const days = store.get('games.days', {}), t = dayKey(new Date());
      days[t] = (days[t] || 0) + 1; store.set('games.days', days);
      if (!item.topicId) return;
      const st = store.get('games.stats', {}), k = gameId + '|' + item.topicId;
      const x = st[k] || (st[k] = { r: 0, w: 0, h: '' });
      if (ok) x.r++; else x.w++;
      x.h = (x.h + (ok ? '1' : '0')).slice(-20); x.last = Date.now();
      store.set('games.stats', st);
    },
    get(gameId, topicId) { return store.get('games.stats', {})[gameId + '|' + topicId] || null; },
    // consecutive days with play, counting back from today (or from yesterday if today is still empty)
    streak() {
      const days = store.get('games.days', {}), d = new Date();
      if (!days[dayKey(d)]) d.setDate(d.getDate() - 1);
      let n = 0;
      while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
      return n;
    },
    // recent accuracy (last 20 answers) and a plain-language verdict
    level(x) {
      if (!x || x.h.length < 5) return { pct: null, cls: 'none', lab: x ? 'Te weinig gespeeld' : 'Nog niet gespeeld' };
      const pct = Math.round([...x.h].filter(c => c === '1').length / x.h.length * 100);
      if (pct >= 90 && x.h.length >= 10) return { pct, cls: 'good', lab: 'Zit erin' };
      if (pct >= 70) return { pct, cls: 'mid', lab: 'Bijna' };
      return { pct, cls: 'low', lab: 'Blijven oefenen' };
    },
  };
  function calendarHtml(weeks) {
    const days = store.get('games.days', {}), mix = store.get('games.mixDays', {});
    const end = new Date(), start = new Date();
    start.setDate(end.getDate() - ((end.getDay() + 6) % 7) - (weeks - 1) * 7); // a Monday
    const cells = [];
    for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const k = dayKey(d), n = days[k] || 0;
      const lv = !n ? 0 : n < 15 ? 1 : n < 40 ? 2 : 3;
      cells.push('<i class="cal-d l' + lv + (mix[k] ? ' mix' : '') + (k === dayKey(end) ? ' today' : '') + '" title="' + k + ': ' + n + ' antwoorden' + (mix[k] ? ', dagmix gedaan' : '') + '"></i>');
    }
    return '<div class="cal" style="--weeks:' + weeks + '">' + cells.join('') + '</div>';
  }

  // Dutch text to speech with the browser's own voices (no network, no key)
  const Speech = {
    ok: 'speechSynthesis' in window, voice: null,
    pickVoice() { const vs = speechSynthesis.getVoices(); this.voice = vs.find(v => /^nl[-_]NL/i.test(v.lang)) || vs.find(v => /^nl/i.test(v.lang)) || null; },
    say(text) {
      if (!this.ok || !text) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'nl-NL'; u.rate = 0.9;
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
  function gapHtml(q, fill, cls) {
    return q.replace('___', '<span class="gap ' + (cls || '') + '">' + (fill != null ? esc(fill) : '&nbsp;?&nbsp;') + '</span>');
  }
  function label(o) { return o === 'niets' ? '(niets)' : o; }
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
  function loop(fn) {
    let last = performance.now(), id = 0, stopped = false;
    function f(now) { if (stopped) return; const dt = Math.min(50, now - last); last = now; fn(dt); if (!stopped) id = requestAnimationFrame(f); }
    id = requestAnimationFrame(f);
    return () => { stopped = true; cancelAnimationFrame(id); };
  }

  // ---------- session ----------
  let current = null; // { S, engine }
  let keyHandler = null;

  function Session(game, items, mode) {
    this.game = game; this.items = items; this.mode = mode;
    this.i = 0; this.score = 0; this.streak = 0; this.bestStreak = 0;
    this.maxHearts = game.engine === 'match' || game.id === 'mix' ? 5 : 3; this.hearts = this.maxHearts; this.correct = 0; this.log = []; this.ended = false;
  }
  Session.prototype.mult = function () { return this.streak >= 10 ? 4 : this.streak >= 6 ? 3 : this.streak >= 3 ? 2 : 1; };
  Session.prototype.item = function () { return this.items[this.i]; };
  Session.prototype.right = function (item, bonus) {
    this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); this.correct++;
    const pts = (100 + (bonus || 0)) * this.mult();
    this.score += pts;
    this.log.push({ item, ok: true });
    const gid = item.gameId || this.game.id;
    Misses.clear(gid, item.key);
    Patterns.improve(gid, item);
    Stats.note(gid, item, true);
    Sound.good(); hud();
    return pts;
  };
  Session.prototype.wrong = function (item, given) {
    this.streak = 0; this.hearts--;
    const gid = item.gameId || this.game.id;
    const pattern = Patterns.record(GAMES.find(g => g.id === gid) || this.game, item, given);
    this.log.push({ item, ok: false, given, pattern });
    Misses.add(gid, item.key);
    Stats.note(gid, item, false);
    Sound.bad(); hud();
  };
  Session.prototype.advance = function () {
    this.i++;
    if (this.hearts <= 0 || this.i >= this.items.length) { endGame(); return false; }
    hud();
    // Dagmix: the next item may belong to another engine; swap engines and let the new one set up
    if (this.mixed && this.items[this.i].engine !== this.items[this.i - 1].engine) { mountEngine(this); return false; }
    if (this.mixed) mixTitle(this);
    return true;
  };

  function hud() {
    if (!current) return;
    const S = current.S;
    $('#hudScore').textContent = S.score;
    const m = S.mult();
    const c = $('#hudCombo');
    c.textContent = m > 1 ? 'x' + m : '';
    c.className = 'hud-combo' + (m > 1 ? ' on m' + m : '');
    $('#hudHearts').innerHTML = Array.from({ length: S.maxHearts }, (_, i) => i).map(i => '<span class="heart' + (i < S.hearts ? '' : ' lost') + '"></span>').join('');
    $('#hudProg').textContent = Math.min(S.i + 1, S.items.length) + '/' + S.items.length;
  }

  // feedback after a wrong answer: correct answer, explanation, Continue
  function showFeedback(html, onGo) {
    const fb = $('#feedback');
    fb.innerHTML = '<div class="fb-card"><div class="fb-title">Oeps!</div>' + html +
      '<button class="btn btn-go" id="fbGo">' + (current && current.S && current.S.hearts <= 0 ? 'Naar de uitslag' : 'Verder') + ' <span class="kbd">&rarr;</span></button></div>';
    fb.hidden = false;
    const t0 = performance.now();
    const go = () => { if (performance.now() - t0 < 300) return; fb.hidden = true; fb.innerHTML = ''; feedbackGo = null; onGo(); };
    feedbackGo = go;
    $('#fbGo').onclick = go;
    $('#fbGo').focus({ preventScroll: true });
  }
  let feedbackGo = null;
  function explainHtml(item, correctHtml, given, extra) {
    return '<div class="fb-answer">' + correctHtml + '</div>' + sayBtn(sayText(item)) +
      (given ? '<div class="fb-given">Jij: <s>' + esc(given) + '</s></div>' : '') + (extra || '') +
      (item.x ? '<div class="fb-x">' + item.x + '</div>' : '') +
      (item.en ? '<div class="fb-en">' + esc(item.en) + '</div>' : '');
  }

  // ======================================================================
  // RUNNER: 2-3 lanes, a gate of options rushes in, stand in the right lane
  // ======================================================================
  function runner(S, field, prompt) {
    const world = el('div', 'rn-world');
    field.appendChild(world);
    world.innerHTML = '<div class="rn-bg"></div><div class="rn-lanes"></div><div class="rn-player">' + blob('yellow', 'runner-blob') + '<div class="rn-legs"><i></i><i></i></div></div><div class="rn-gate"></div>';
    const lanesEl = $('.rn-lanes', world), player = $('.rn-player', world), gate = $('.rn-gate', world);
    let lane = 0, n = 2, prog = 0, travel = 5000, live = false, opts = [];

    function setLane(l) { lane = Math.max(0, Math.min(n - 1, l)); player.style.top = ((lane + 0.5) / n * 100) + '%'; }
    function setup() {
      const it = S.item();
      opts = shuffle(it.o);
      n = opts.length;
      prompt.innerHTML = '<div class="q">' + gapHtml(it.q) + '</div>';
      lanesEl.innerHTML = opts.map((o, i) => '<div class="rn-lane" data-l="' + i + '"><span class="kbd">' + (i + 1) + '</span></div>').join('');
      lanesEl.style.gridTemplateRows = 'repeat(' + n + ',1fr)';
      gate.innerHTML = opts.map((o, i) => '<div class="rn-door" data-l="' + i + '"><span>' + esc(label(o)) + '</span></div>').join('');
      gate.style.gridTemplateRows = 'repeat(' + n + ',1fr)';
      gate.className = 'rn-gate';
      setLane(Math.min(lane, n - 1));
      const len = (it.q || '').replace(/<[^>]+>/g, '').length;
      travel = Math.min(9000, 3600 + len * 45) * Math.max(0.55, 1 - S.streak * 0.035);
      prog = 0; live = true; place();
    }
    function place() {
      const W = world.clientWidth, px = player.offsetLeft + player.offsetWidth / 2;
      const x = W + 20 - (W + 20 - px) * prog;
      gate.style.transform = 'translateX(' + x + 'px)';
    }
    function resolve() {
      live = false;
      const it = S.item(), chosen = opts[lane];
      const doors = gate.querySelectorAll('.rn-door');
      if (chosen === it.a) {
        doors[lane].classList.add('ok');
        const pts = S.right(it, Math.round((1 - prog) * 60)); // answering early pays
        floatText(world, '+' + pts, 'good', player.offsetLeft + 40, player.offsetTop - 30);
        player.classList.remove('hop'); void player.offsetWidth; player.classList.add('hop');
        prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        setTimeout(() => { if (S.advance()) setup(); }, RM ? 250 : 550);
      } else {
        doors[lane].classList.add('bad');
        doors[opts.indexOf(it.a)].classList.add('ok');
        shake(world); player.classList.add('ouch');
        S.wrong(it, label(chosen));
        prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        setTimeout(() => {
          player.classList.remove('ouch');
          // last heart too: show the explanation first, game over comes after Verder
          showFeedback(explainHtml(it, gapHtml(it.q, label(it.a), 'filled'), label(chosen)), () => { if (S.advance()) setup(); });
        }, 450);
      }
    }
    const stopLoop = loop(dt => {
      if (!live) return;
      prog += dt / travel;
      if (prog >= 1) { prog = 1; place(); resolve(); return; }
      place();
    });
    // tapping a lane or a gate door answers right away
    function go() { if (!live) return; prog = Math.min(prog, 1); place(); resolve(); }
    world.addEventListener('pointerdown', e => {
      const l = e.target.closest('.rn-lane, .rn-door');
      if (l && live) { e.preventDefault(); setLane(+l.dataset.l); go(); }
    });
    setup();
    return {
      key(e) {
        if (!live) return;
        if (e.key === 'ArrowUp' || e.key === 'w') { setLane(lane - 1); e.preventDefault(); }
        else if (e.key === 'ArrowDown' || e.key === 's') { setLane(lane + 1); e.preventDefault(); }
        else if (/^[1-3]$/.test(e.key) && +e.key <= n) { setLane(+e.key - 1); go(); }
        else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'Enter' || e.key === ' ') { go(); e.preventDefault(); }
        // left: step back from the gate for more thinking time
        else if (e.key === 'ArrowLeft' || e.key === 'a') { prog = Math.max(0, prog - 0.25); place(); e.preventDefault(); }
      },
      stop() { stopLoop(); },
    };
  }

  // ======================================================================
  // BOMB: all options stay on screen; answer before the fuse burns down
  // ======================================================================
  function bomb(S, field, prompt) {
    const stage = el('div', 'bm-stage',
      '<div class="bm-bomb"><div class="bm-fuse"><i></i><span class="bm-spark"></span></div>' +
      '<div class="bm-body"><span class="eye l"><i></i></span><span class="eye r"><i></i></span><span class="bm-shine"></span></div></div>' +
      '<div class="bm-opts"></div>');
    field.appendChild(stage);
    const optsEl = $('.bm-opts', stage), fuse = $('.bm-fuse i', stage), spark = $('.bm-spark', stage), bombEl = $('.bm-bomb', stage);
    let opts = [], t = 0, T = 15000, live = false;

    function setup() {
      const it = S.item();
      prompt.innerHTML = '<div class="q">' + gapHtml(it.q) + '</div>';
      opts = shuffle(it.o);
      optsEl.className = 'bm-opts n' + opts.length;
      optsEl.innerHTML = opts.map((o, i) => '<button type="button" class="bm-opt" data-i="' + i + '"><span class="kbd">' + (i + 1) + '</span>' + esc(label(o)) + '</button>').join('');
      bombEl.classList.remove('boom', 'safe', 'hurry');
      t = 0; live = true;
      T = Math.max(8000, 16000 - S.streak * 450) + Math.min(6000, it.q.replace(/<[^>]+>/g, '').length * 45);
    }
    function choose(i) {
      if (!live || i >= opts.length) return;
      live = false;
      const it = S.item(), btns = optsEl.querySelectorAll('.bm-opt'), chosen = opts[i];
      if (chosen === it.a) {
        btns[i].classList.add('ok'); bombEl.classList.add('safe');
        const pts = S.right(it, Math.round(Math.max(0, 1 - t / T) * 60));
        floatText(stage, '+' + pts, 'good', 20, 10);
        prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        setTimeout(() => { if (S.advance()) setup(); }, RM ? 300 : 750);
      } else explode(label(chosen), btns[i]);
    }
    function explode(given, btn) {
      live = false;
      const it = S.item(), btns = optsEl.querySelectorAll('.bm-opt');
      if (btn) btn.classList.add('bad');
      btns[opts.indexOf(it.a)].classList.add('ok');
      bombEl.classList.add('boom'); shake(stage); Sound.bonk();
      S.wrong(it, given);
      prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
      setTimeout(() => {
        // last heart too: show the explanation first, game over comes after Verder
        showFeedback(explainHtml(it, gapHtml(it.q, label(it.a), 'filled'), given || '(te laat)'), () => { if (S.advance()) setup(); });
      }, 600);
    }
    optsEl.addEventListener('click', e => { const b = e.target.closest('.bm-opt'); if (b) choose(+b.dataset.i); });
    const stopLoop = loop(dt => {
      if (!live) return;
      t += dt;
      const left = Math.max(0, 1 - t / T);
      fuse.style.width = (left * 100) + '%';
      spark.style.left = (left * 100) + '%';
      bombEl.classList.toggle('hurry', left < 0.3);
      if (t >= T) explode(null);
    });
    setup();
    return {
      key(e) { if (/^[1-9]$/.test(e.key)) choose(+e.key - 1); },
      stop() { stopLoop(); },
    };
  }

  // ======================================================================
  // BOSS: type the answer, every correct answer hits the boss
  // ======================================================================
  function boss(S, field, prompt, game) {
    const COLORS = ['red', 'blue', 'green'];
    const HP = 5;
    const arena = el('div', 'bs-arena');
    arena.innerHTML =
      '<div class="bs-hero">' + blob('yellow', 'hero-blob') + '</div>' +
      '<div class="bs-boss"><div class="bs-name"></div><div class="bs-hp"><i></i></div><div class="bs-body">' + blob('red', 'boss-blob') + '<span class="horn l"></span><span class="horn r"></span></div></div>' +
      '<div class="bs-shot"></div>';
    field.appendChild(arena);
    const form = el('form', 'bs-form', '<input id="bsInput" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" placeholder="Typ je antwoord..."><button class="btn" type="submit">Aanval <span class="kbd">Enter</span></button>');
    field.appendChild(form);
    const timer = el('div', 'timer', '<i></i>');
    prompt.after(timer);
    const input = $('input', form), bossEl = $('.bs-boss', arena), shot = $('.bs-shot', arena), hero = $('.bs-hero', arena);
    let hp = HP, t = 0, T = 25000, live = false;
    // a single topic starts with its own boss (bosses are listed in topic order)
    let bi = Math.max(0, game.topics.findIndex(tp => tp.id === S.mode));

    function newBoss() {
      hp = HP;
      $('.bs-name', arena).textContent = (game.bosses || ['De Baas'])[bi % (game.bosses || [1]).length];
      const b = $('.boss-blob', arena);
      b.className = 'blob ' + COLORS[bi % COLORS.length] + ' boss-blob';
      bossEl.classList.remove('ko'); bossEl.classList.add('enter');
      setTimeout(() => bossEl.classList.remove('enter'), 600);
      hpBar();
    }
    function hpBar() { $('.bs-hp i', arena).style.width = (hp / HP * 100) + '%'; }
    function setup() {
      const it = S.item();
      prompt.innerHTML = '<div class="q">' + gapHtml(it.q) + '</div>';
      input.value = ''; input.disabled = false; input.focus({ preventScroll: true });
      t = 0; T = Math.max(12000, 25000 - S.streak * 600); live = true;
    }
    function check(val) {
      const it = S.item();
      if (grade(val, it.a, { punct: 'all' })) return 'ok';
      if (grade(val, it.a, { punct: 'all', diacritics: true })) return 'accent';
      return 'no';
    }
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!live || !input.value.trim()) return;
      const it = S.item(), val = input.value, r = check(val);
      live = false; input.disabled = true;
      if (r !== 'no') {
        const pts = S.right(it, Math.round(Math.max(0, 1 - t / T) * 50));
        shot.style.setProperty('--shot-x', Math.max(80, bossEl.offsetLeft - shot.offsetLeft + 30) + 'px');
        if (!RM) { shot.classList.remove('fly'); void shot.offsetWidth; shot.classList.add('fly'); }
        setTimeout(() => {
          Sound.bonk(); hp--; hpBar(); shake(bossEl);
          floatText(arena, '+' + pts, 'good', bossEl.offsetLeft + 40, bossEl.offsetTop + 10);
          if (r === 'accent') floatText(arena, 'let op: ' + it.show, 'warn', bossEl.offsetLeft - 60, bossEl.offsetTop + 60);
          prompt.querySelector('.q').innerHTML = gapHtml(it.q, it.show, 'filled');
          const next = () => { if (S.advance()) setup(); };
          if (hp <= 0) {
            bossEl.classList.add('ko'); Sound.win(); S.score += 500; hud();
            floatText(arena, 'K.O. +500', 'ko', arena.clientWidth / 2 - 60, 30);
            bi++;
            setTimeout(() => { newBoss(); next(); }, RM ? 400 : 1300);
          } else setTimeout(next, r === 'accent' ? 1300 : 500);
        }, RM ? 0 : 280);
      } else miss(val);
    });
    function miss(given) {
      live = false; input.disabled = true;
      const it = S.item();
      bossEl.classList.remove('lunge'); void bossEl.offsetWidth; bossEl.classList.add('lunge');
      shake(hero);
      S.wrong(it, given);
      prompt.querySelector('.q').innerHTML = gapHtml(it.q, it.show, 'filled');
      setTimeout(() => {
        // last heart too: show the explanation first, game over comes after Verder
        showFeedback(explainHtml(it, '<b>' + esc(it.show) + '</b>', given || '(te laat)'), () => { if (S.advance()) setup(); });
      }, 450);
    }
    const stopLoop = loop(dt => {
      if (!live) return;
      t += dt;
      $('i', timer).style.width = Math.max(0, 100 - t / T * 100) + '%';
      if (t >= T) miss(input.value || null);
    });
    newBoss(); setup();
    return { key() {}, stop() { stopLoop(); timer.remove(); } };
  }

  // ======================================================================
  // BUILD: put word blocks in the right order
  // ======================================================================
  // Sentence builder feedback: which block is in the wrong place, and where it belongs
  const NIET_RULE = 'Niet staat <b>na</b> het vervoegde werkwoord, een bepaald object (het boek) en tijd (morgen), en <b>v&oacute;&oacute;r</b> het deelwoord of de infinitief aan het eind, een voorzetsel(groep) en een bijvoeglijk naamwoord.';
  const PREP_WORDS = /^(mee|over|op|aan|in|voor|van|tegen|toe|naar|met|uit|bij|om|naartoe)$/i;
  // why a word sits where it sits (only for the words that have a clear rule)
  function orderReason(w) {
    if (/^het$/i.test(w)) return '<b>het</b> staat vlak na het werkwoord (en het onderwerp), nog v&oacute;&oacute;r er en niet.';
    if (/^er$/i.test(w)) return '<b>er</b> staat vlak na het werkwoord (en het onderwerp); alleen het gaat ervóór.';
    if (/^niet$/i.test(w)) return NIET_RULE;
    if (/^eens$/i.test(w)) return '<b>eens</b> hoort bij het werkwoord (het eens zijn) en staat aan het eind, na het voorzetsel.';
    if (PREP_WORDS.test(w)) return 'Het <b>voorzetsel</b> (' + esc(w) + ') staat achteraan: na de rest van het midden, vlak v&oacute;&oacute;r eens of het laatste werkwoord.';
    return '';
  }
  function orderHint(correct, got) {
    const n = correct.length;
    if (got.length !== n) return '';
    const box = html => '<div class="fb-x fb-where">' + html + '</div>';
    // one block moved: removing it leaves the rest in the right order
    for (let k = 0; k < n; k++) {
      const w = got[k];
      const restGot = got.slice(0, k).concat(got.slice(k + 1));
      const ci = correct.indexOf(w);
      if (ci < 0) continue;
      const restOk = correct.slice(0, ci).concat(correct.slice(ci + 1));
      if (restGot.every((x, i) => x === restOk[i]) && got.some((x, i) => x !== correct[i])) {
        const before = correct[ci - 1], after = correct[ci + 1];
        const where = before && after ? 'tussen <b>' + esc(before) + '</b> en <b>' + esc(after) + '</b>'
          : after ? 'v&oacute;&oacute;r <b>' + esc(after) + '</b>' : 'na <b>' + esc(before) + '</b>, aan het eind';
        const why = orderReason(w);
        return box('<b>' + esc(w) + '</b> staat op de verkeerde plek: het hoort ' + where + '.' + (why ? '<br>' + why : ''));
      }
    }
    // several blocks: mark them, then name every neighbouring pair that is the wrong way round
    const marked = got.map((w, i) => w === correct[i] ? esc(w) : '<mark>' + esc(w) + '</mark>').join(' ');
    const pos = w => got.indexOf(w), seen = new Set();
    const pairs = [];
    for (let i = 0; i < n - 1; i++) {
      const x = correct[i], y = correct[i + 1];
      if (pos(x) > pos(y)) {
        const why = [orderReason(x), orderReason(y)].find(r => r && !seen.has(r)) || '';
        if (why) seen.add(why);
        pairs.push('<li><b>' + esc(x) + '</b> komt v&oacute;&oacute;r <b>' + esc(y) + '</b>' + (why ? ': ' + why : '.') + '</li>');
      }
    }
    return box('Op de verkeerde plek (rood): ' + marked + '.' + (pairs.length ? '<ul class="fb-pairs">' + pairs.join('') + '</ul>' : ''));
  }

  function build(S, field, prompt) {
    const wrap = el('div', 'bd-wrap',
      '<div class="bd-line"></div><div class="bd-track"></div><div class="bd-tray"></div>' +
      '<div class="bd-actions"><button class="btn btn-ghost" type="button" data-act="reset">Opnieuw</button></div>');
    field.appendChild(wrap);
    const line = $('.bd-line', wrap), tray = $('.bd-tray', wrap);
    let placed = [], pool = [], live = false, t0 = 0;

    function setup() {
      const it = S.item();
      prompt.innerHTML = '<div class="q">' + esc(it.en) + '</div><div class="q-hint">Bouw de zin. <span class="bd-key"><i class="k-locked"></i>staat er al</span> <span class="bd-key"><i class="k-placed"></i>geplaatst (tik om terug te leggen)</span> <span class="bd-key"><i class="k-tray"></i>nog plaatsen</span></div>';
      const rest = it.t.slice(1).map((w, i) => ({ w, id: i }));
      do { pool = shuffle(rest); } while (rest.length > 1 && pool.every((p, i) => p.id === i));
      placed = []; live = true; t0 = performance.now();
      line.classList.remove('ok', 'bad', 'go');
      render();
    }
    function render() {
      const it = S.item();
      line.innerHTML = '<span class="blk locked">' + esc(it.t[0]) + '</span>' +
        placed.map((p, i) => '<button type="button" class="blk placed" data-pi="' + i + '">' + esc(p.w) + '</button>').join('') +
        (pool.length ? '<span class="blk slot"></span>' : '');
      tray.innerHTML = pool.map((p, i) => '<button type="button" class="blk" data-ti="' + i + '"><span class="kbd">' + (i < 9 ? i + 1 : '') + '</span>' + esc(p.w) + '</button>').join('');
    }
    function take(i) { if (!live || !pool[i]) return; placed.push(pool.splice(i, 1)[0]); render(); if (!pool.length) check(); }
    function back(i) { if (!live || !placed[i]) return; pool.push(...placed.splice(i, 1)); render(); }
    function check() {
      live = false;
      const it = S.item();
      const got = [it.t[0], ...placed.map(p => p.w)];
      const ok = [it.t, ...(it.alt || [])].some(seq => seq.length === got.length && seq.every((w, i) => w === got[i]));
      const sentence = it.t.join(' ') + '.';
      if (ok) {
        line.classList.add('ok');
        const secs = (performance.now() - t0) / 1000;
        const pts = S.right(it, Math.round(Math.max(0, 30 - secs) * 3));
        floatText(wrap, '+' + pts, 'good', wrap.clientWidth / 2, 0);
        setTimeout(() => { line.classList.add('go'); }, RM ? 0 : 250);
        setTimeout(() => { if (S.advance()) setup(); }, RM ? 400 : 1000);
      } else {
        line.classList.add('bad'); shake(line);
        S.wrong(it, got.join(' '));
        setTimeout(() => {
          // last heart too: show the explanation first, game over comes after Verder
          showFeedback(explainHtml(it, '<b>' + esc(sentence) + '</b>', got.join(' '), orderHint(it.t, got)), () => { if (S.advance()) setup(); });
        }, 500);
      }
    }
    wrap.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ti != null) take(+b.dataset.ti);
      else if (b.dataset.pi != null) back(+b.dataset.pi);
      else if (b.dataset.act === 'reset' && live) { pool.push(...placed); placed = []; render(); }
    });
    setup();
    return {
      key(e) {
        if (/^[1-9]$/.test(e.key)) take(+e.key - 1);
        else if (e.key === 'Backspace' && placed.length) { back(placed.length - 1); e.preventDefault(); }
      },
      stop() {},
    };
  }

  // ======================================================================
  // MATCH: tap a Dutch word and its meaning; boards of 6 pairs
  // ======================================================================
  function match(S, field, prompt) {
    const BOARD = 6;
    const wrap = el('div', 'mt-wrap', '<div class="mt-cols"><div class="mt-col mt-nl"></div><div class="mt-col mt-en"></div></div><div class="mt-note" aria-live="polite"></div>');
    field.appendChild(wrap);
    const colNl = $('.mt-nl', wrap), colEn = $('.mt-en', wrap), note = $('.mt-note', wrap);
    let board = [], start = 0, selNl = null, selEn = null, left = 0, busy = false;

    function setupBoard() {
      board = S.items.slice(start, start + BOARD);
      left = board.length;
      const boardNo = Math.floor(start / BOARD) + 1, boards = Math.ceil(S.items.length / BOARD);
      prompt.innerHTML = '<div class="q">Koppel elk woord aan de betekenis</div><div class="q-hint">Bord ' + boardNo + ' van ' + boards + '. Tik een Nederlands woord en dan de Engelse betekenis.</div>';
      colNl.innerHTML = shuffle(board.map((it, i) => i)).map(i => '<button type="button" class="mt-card nl" data-i="' + i + '">' + esc(board[i].nl) + '</button>').join('');
      colEn.innerHTML = shuffle(board.map((it, i) => i)).map(i => '<button type="button" class="mt-card en" data-i="' + i + '">' + esc(board[i].enShort) + '</button>').join('');
      note.innerHTML = '';
      selNl = selEn = null; busy = false;
    }
    function pick(btn) {
      if (busy || btn.classList.contains('done')) return;
      const isNl = btn.classList.contains('nl');
      if (isNl) { if (selNl) selNl.classList.remove('sel'); selNl = selNl === btn ? null : btn; }
      else { if (selEn) selEn.classList.remove('sel'); selEn = selEn === btn ? null : btn; }
      if (selNl) selNl.classList.add('sel');
      if (selEn) selEn.classList.add('sel');
      if (selNl && selEn) check();
    }
    function check() {
      const a = selNl, b = selEn;
      const it = board[+a.dataset.i];
      selNl = selEn = null;
      a.classList.remove('sel'); b.classList.remove('sel');
      if (a.dataset.i === b.dataset.i) {
        a.classList.add('ok', 'done'); b.classList.add('ok', 'done');
        // keep the meaning on the board, in small text under each word
        a.insertAdjacentHTML('beforeend', '<small class="mt-tr">' + esc(it.enShort) + '</small>');
        b.insertAdjacentHTML('beforeend', '<small class="mt-tr">' + esc(it.nl) + '</small>');
        const pts = S.right(it);
        floatText(wrap, '+' + pts, 'good', a.offsetLeft + 20, a.offsetTop);
        note.innerHTML = '<b>' + esc(it.nl) + '</b> = ' + esc(it.en) + ' ' + sayBtn(it.nl) +
          (it.example ? '<div class="mt-ex">' + esc(it.example) + ' ' + sayBtn(it.example, 'Zin') + '</div>' : '');
        if (Sound.on) Speech.say(it.nl);
        left--;
        if (!S.advance()) return;
        if (left === 0) {
          busy = true; Sound.win();
          start += BOARD;
          setTimeout(setupBoard, RM ? 300 : 1100);
        }
      } else {
        busy = true;
        const wrongEn = board[+b.dataset.i];
        a.classList.add('bad'); b.classList.add('bad'); shake(a); shake(b);
        S.wrong(it, wrongEn.enShort);
        note.innerHTML = '<span class="mt-no">Niet goed.</span> <b>' + esc(it.nl) + '</b> = ' + esc(it.en) + '. <b>' + esc(wrongEn.enShort) + '</b> = ' + esc(wrongEn.nl) + '.';
        setTimeout(() => {
          a.classList.remove('bad'); b.classList.remove('bad'); busy = false;
          if (S.hearts <= 0) showFeedback('<b>' + esc(it.nl) + '</b> = ' + esc(it.en) + ' ' + sayBtn(it.nl) + (it.example ? '<div class="mt-ex">' + esc(it.example) + '</div>' : '') +
            '<div class="fb-given">Jij koos: <b>' + esc(wrongEn.enShort) + '</b> = ' + esc(wrongEn.nl) + '</div>', () => S.advance());
        }, 700);
      }
    }
    wrap.addEventListener('click', e => { const c = e.target.closest('.mt-card'); if (c) pick(c); });
    setupBoard();
    return { key() {}, stop() {} };
  }

  const ENGINES = { runner, bomb, boss, build, match };
  function mountEngine(S) {
    if (current && current.engine) current.engine.stop();
    const it = S.item(), eng = S.mixed ? it.engine : S.game.engine;
    const game = S.mixed ? (GAMES.find(g => g.id === it.gameId) || S.game) : S.game;
    const field = $('#field'), prompt = $('#prompt');
    $('.timer') && $('.timer').remove();
    field.innerHTML = ''; field.className = 'field field-' + eng;
    $('#stage').className = 'stage stage-' + eng;
    $('#stageHow').textContent = ENGINE_HOW[eng];
    if (S.mixed) mixTitle(S);
    current.engine = ENGINES[eng](S, field, prompt, game);
  }
  function mixTitle(S) {
    const g = GAMES.find(x => x.id === S.item().gameId);
    $('#stageTitle').textContent = 'Dagmix' + (g ? ': ' + g.title : '');
  }
  // read-only hook for the dev smoke test (_dev/)
  window.SpeelhalCurrentItem = () => (current ? current.S.item() : null);
  window.SpeelhalCurrentItems = () => (current ? current.S.items : null);

  // ---------- screens ----------
  function show(id) { ['hub', 'stage', 'end', 'rules'].forEach(s => { $('#' + s).hidden = s !== id; }); window.scrollTo(0, 0); }

  function renderHub() {
    stopCurrent();
    const groups = [...new Set(GAMES.map(g => g.group))];
    const misses = Misses.all();
    $('#hubGroups').innerHTML = hubTodayHtml() + hubCommonHtml() + groups.map(gr =>
      '<section class="hub-group"><h2 class="hub-h">' + esc(gr) + '</h2><div class="tiles">' +
      GAMES.filter(g => g.group === gr).map(g => {
        const n = (misses[g.id] || []).length, best = Best.get(g.id);
        return '<article class="tile eng-' + g.engine + '">' +
          '<div class="tile-top"><span class="badge">' + ENGINE_LABEL[g.engine] + '</span>' + (best ? '<span class="best">record ' + best + '</span>' : '') + '</div>' +
          '<h3>' + esc(g.title) + '</h3><p>' + esc(g.sub) + '</p>' +
          (g.topics.length > 1 ? '<div class="chips"><span class="chips-l">Of kies:</span>' + g.topics.map(t => '<a class="chip" href="#/spel/' + g.id + '/' + t.id + '">' + esc(t.label) + '</a>').join('') + '</div>' : '') +
          '<div class="tile-btns"><a class="btn" href="#/spel/' + g.id + '">' + (g.topics.length > 1 ? 'Spelen (mix)' : 'Spelen') + '</a>' +
          '<a class="btn btn-ghost" href="#/regels/' + g.id + '">Regels</a>' +
          (n ? '<a class="btn btn-ghost" href="#/spel/' + g.id + '/fouten">Fouten (' + n + ')</a>' : '') + '</div></article>';
      }).join('') + '</div></section>').join('');
    show('hub');
  }

  function stopCurrent() {
    if (current && current.engine) current.engine.stop();
    current = null;
    const fb = $('#feedback'); fb.hidden = true; fb.innerHTML = ''; feedbackGo = null;
  }

  async function startGame(id, mode) {
    const game = GAMES.find(g => g.id === id);
    if (!game) { location.hash = '#/'; return; }
    const topic = game.topics.find(t => t.id === mode) || null;
    if (mode !== 'normal' && mode !== 'fouten' && !topic) { location.hash = '#/spel/' + id; return; }
    stopCurrent();
    let data;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    let items;
    if (mode === 'fouten') {
      const keys = new Set(Misses.list(id));
      const seen = new Set();
      items = shuffle(allItems(game, data).filter(it => keys.has(it.key) && !seen.has(it.key) && seen.add(it.key)));
      if (!items.length) { location.hash = '#/'; return; }
    } else if (topic) items = shuffle(itemsFor(game, data, topic.id));
    else items = itemsFor(game, data, null);
    if (game.engine === 'match' && mode !== 'fouten') {
      // words you missed come back first (one board's worth), then new ones
      const missed = new Set(Misses.list(id));
      items = [...items.filter(it => missed.has(it.key)).slice(0, 6), ...items.filter(it => !missed.has(it.key))];
    }
    items = items.slice(0, ROUND[game.engine]);
    const S = new Session(game, items, mode);
    $('#stageTitle').textContent = game.title + (mode === 'fouten' ? ': fouten' : topic && game.topics.length > 1 ? ': ' + topic.label : '');
    show('stage');
    current = { S };
    hud();
    mountEngine(S);
  }

  // Dagmix: one round across all games. Your saved mistakes first, then
  // questions from topics you score low on, then a random spread.
  const MIX_GAME = { id: 'mix', title: 'Dagmix', engine: 'mix', topics: [] };
  const MIX_ORDER = ['runner', 'bomb', 'build', 'boss'];
  function toChoice(it, pool) {
    // a word pair becomes a three-option question so it fits the bomb engine
    const others = shuffle(pool.filter(p => p.enShort !== it.enShort)).slice(0, 2).map(p => p.enShort);
    return Object.assign({}, it, {
      kind: 'choice', q: '<b>' + esc(it.nl) + '</b> = ___', o: [it.enShort, ...others], a: it.enShort,
      x: (it.x ? it.x + '<br>' : '') + '<b>' + esc(it.nl) + '</b> = ' + esc(it.en),
    });
  }
  async function startMix() {
    stopCurrent();
    let data;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    const byGame = GAMES.map(g => {
      const seen = new Set();
      const items = allItems(g, data).filter(it => !seen.has(it.key) && seen.add(it.key));
      items.forEach(it => { it.gameId = g.id; it.engine = g.engine === 'match' ? 'bomb' : g.engine; });
      return { g, items: g.engine === 'match' ? items.map(it => toChoice(it, items)) : items };
    });
    const N = 15, out = [], used = new Set();
    const add = it => { const k = it.gameId + '|' + it.key; if (used.has(k) || out.length >= N) return; used.add(k); out.push(it); };
    // 1. saved mistakes (at most 9, spread over games)
    const missed = shuffle(byGame.flatMap(({ g, items }) => { const m = new Set(Misses.list(g.id)); return items.filter(it => m.has(it.key)); }));
    missed.slice(0, 9).forEach(add);
    // 2. topics with a low recent score
    const weak = byGame.flatMap(({ g, items }) => g.topics.filter(t => { const l = Stats.level(Stats.get(g.id, t.id)); return l.cls === 'low' || l.cls === 'mid'; })
      .map(t => items.filter(it => it.topicId === t.id)));
    for (let i = 0; out.length < 12 && weak.length && i < 30; i++) { const l = weak[i % weak.length]; if (l.length) add(l[Math.floor(Math.random() * l.length)]); }
    // 3. a random spread over games and topics
    for (let i = 0; out.length < N && i < 200; i++) {
      const { g, items } = byGame[Math.floor(Math.random() * byGame.length)];
      const t = g.topics[Math.floor(Math.random() * g.topics.length)];
      const l = items.filter(it => it.topicId === t.id);
      if (l.length) add(l[Math.floor(Math.random() * l.length)]);
    }
    // same engine together, so the screen does not change after every question
    const items = MIX_ORDER.flatMap(e => out.filter(it => it.engine === e));
    const S = new Session(MIX_GAME, items, 'mix');
    S.mixed = true;
    show('stage');
    current = { S };
    hud();
    mountEngine(S);
  }

  function endGame() {
    if (!current) return;
    const S = current.S;
    current.engine.stop();
    const total = S.log.length, pct = total ? S.correct / total : 0;
    const stars = S.hearts <= 0 ? (pct >= 0.5 ? 1 : 0) : pct >= 0.9 ? 3 : pct >= 0.7 ? 2 : 1;
    const record = S.mode !== 'fouten' && Best.set(S.game.id, S.score);
    const isMix = S.game.id === 'mix';
    if (isMix && S.hearts > 0) { const m = store.get('games.mixDays', {}); m[dayKey(new Date())] = 1; store.set('games.mixDays', m); }
    if (stars >= 2) Sound.win();
    const missed = S.log.filter(l => !l.ok);
    $('#endBox').innerHTML =
      '<div class="end-head">' + blob(S.hearts > 0 ? 'yellow' : 'blue', S.hearts > 0 ? 'happy' : 'sad') +
      '<div><h2>' + (S.hearts <= 0 ? 'Game over' : stars === 3 ? 'Perfect!' : 'Goed gedaan!') + '</h2>' +
      '<div class="stars">' + [0, 1, 2].map(i => '<span class="star' + (i < stars ? ' on' : '') + '"></span>').join('') + '</div></div></div>' +
      '<div class="end-stats"><div><b>' + S.score + '</b><span>punten' + (record ? ' (nieuw record)' : '') + '</span></div>' +
      '<div><b>' + S.correct + '/' + total + '</b><span>goed</span></div><div><b>' + S.bestStreak + '</b><span>langste reeks</span></div></div>' +
      (missed.length ? '<h3>Fouten van deze ronde</h3><ul class="end-miss">' + missed.map(l => {
        const it = l.item;
        return '<li><div class="m-tag">' + esc(l.pattern) + (isMix ? ' ' + ruleLink(it.gameId, it.topic) : '') + '</div><div class="m-ans">' + answerHtml(it) + '</div>' +
          (l.given ? '<div class="m-given">Jij: <s>' + esc(l.given) + '</s></div>' : '') +
          (it.x ? '<div class="m-x">' + it.x + '</div>' : '') + '</li>';
      }).join('') + '</ul>' : '') +
      (isMix ? '' : commonHtml(S.game.id, new Set(missed.map(l => l.pattern)))) +
      '<div class="end-btns"><button class="btn" id="againBtn">' + (isMix ? 'Nog een mix' : 'Nog een keer') + '</button>' +
      (!isMix && Misses.list(S.game.id).length ? '<a class="btn btn-ghost" href="#/spel/' + S.game.id + '/fouten">Oefen mijn fouten</a>' : '') +
      (isMix ? '<a class="btn btn-ghost" href="#/voortgang">Voortgang</a>' : '<a class="btn btn-ghost" href="#/regels/' + S.game.id + '">Regels van dit spel</a>') +
      '<a class="btn btn-ghost" href="#/">Naar de speelhal</a></div>';
    $('#againBtn').onclick = () => (isMix ? startMix() : startGame(S.game.id, S.mode));
    current = null;
    show('end');
  }

  // link from a pattern to the rules of its topic
  function ruleLink(gameId, topicLabel) {
    const g = GAMES.find(x => x.id === gameId);
    const t = g && (g.topics.find(x => x.label === topicLabel) || (g.topics.length === 1 ? g.topics[0] : null));
    return '<a class="rule-link" href="#/regels/' + gameId + (t ? '/' + t.id : '') + '">Regel lezen</a>';
  }
  // "Je vaakst gemaakte fouten" for one game (end screen)
  function commonHtml(gameId, thisRound) {
    const top = Patterns.top(gameId, 2, 5);
    if (!top.length) {
      return '<h3>Je vaakst gemaakte fouten</h3><p class="m-empty">Nog geen patronen. Na een paar rondes zie je hier welke fouten steeds terugkomen.</p>';
    }
    return '<h3>Je vaakst gemaakte fouten <span class="h-sub">(alle rondes van dit spel)</span></h3><ul class="end-common">' + top.map(([lab, p]) =>
      '<li><div class="c-head"><span class="c-n">' + p.n + 'x</span><b>' + esc(lab) + '</b>' + (thisRound.has(lab) ? '<span class="c-now">ook deze ronde</span>' : '') + ruleLink(gameId, p.topic) + '</div>' +
      (p.x ? '<div class="m-x">' + p.x + '</div>' : '') +
      '<div class="c-ex">' + p.ex.map(e => '<div>' + e.ans + (e.given ? ' <span class="m-given">jij: <s>' + esc(e.given) + '</s></span>' : '') + '</div>').join('') + '</div></li>'
    ).join('') + '</ul>';
  }
  // hub: Dagmix, streak and the last weeks
  function hubTodayHtml() {
    const streak = Stats.streak(), mixed = store.get('games.mixDays', {})[dayKey(new Date())];
    const nMiss = Object.values(Misses.all()).reduce((a, l) => a + l.length, 0);
    return '<section class="hub-today"><div class="ht-main"><h2>Dagmix</h2>' +
      '<p>' + (mixed ? 'Vandaag gedaan. Nog een keer mag altijd.' : '15 vragen uit alle spellen: eerst je bewaarde fouten' + (nMiss ? ' (' + nMiss + ')' : '') + ', dan onderwerpen waar je score laag is.') + '</p>' +
      '<div class="tile-btns"><a class="btn btn-go" href="#/mix">Start de dagmix</a><a class="btn btn-ghost" href="#/voortgang">Voortgang</a></div></div>' +
      '<div class="ht-side"><div class="ht-streak"><b>' + streak + '</b><span>' + (streak === 1 ? 'dag' : 'dagen') + ' op rij</span></div>' + calendarHtml(5) + '</div></section>';
  }

  // #/voortgang: every topic with its recent score
  function renderProgress() {
    stopCurrent();
    const days = store.get('games.days', {});
    const total = Object.values(days).reduce((a, n) => a + n, 0), nDays = Object.keys(days).length;
    $('#rulesBox').innerHTML =
      '<div class="rules-head"><a class="btn btn-small btn-ghost" href="#/">&larr; Speelhal</a><h1>Voortgang</h1></div>' +
      '<section class="rule-card pg-top"><div class="ht-streak"><b>' + Stats.streak() + '</b><span>dagen op rij</span></div>' +
      '<div class="pg-cal">' + calendarHtml(12) + '<p class="hc-note">' + nDays + (nDays === 1 ? ' dag' : ' dagen') + ' gespeeld, ' + total + ' antwoorden. Een omrand vakje = dagmix gedaan.</p></div></section>' +
      '<p class="hc-note pg-note">Per onderwerp: je score over de laatste 20 antwoorden. <b>Zit erin</b> = 90% of meer over minstens 10 antwoorden.</p>' +
      GAMES.map(g => '<section class="rule-card"><h2>' + esc(g.title) + '</h2><ul class="pg-list">' + g.topics.map(t => {
        const x = Stats.get(g.id, t.id), l = Stats.level(x);
        return '<li class="pg-' + l.cls + '"><a class="pg-name" href="#/spel/' + g.id + '/' + t.id + '">' + esc(t.label) + '</a>' +
          '<span class="pg-bar"><i style="width:' + (l.pct || 0) + '%"></i></span>' +
          '<span class="pg-pct">' + (l.pct == null ? '' : l.pct + '%') + '</span><span class="pg-lab">' + l.lab + '</span>' +
          '<a class="rule-link" href="#/regels/' + g.id + '/' + t.id + '">Regel</a></li>';
      }).join('') + '</ul></section>').join('');
    show('rules');
  }

  // overview across all games (hub)
  function hubCommonHtml() {
    const rows = GAMES.flatMap(g => Patterns.top(g.id, 2, 5).map(([lab, p]) => ({ g, lab, p })))
      .sort((a, b) => (b.p.n - a.p.n) || (b.p.last - a.p.last)).slice(0, 6);
    if (!rows.length) return '';
    return '<section class="hub-common"><div class="hc-top"><h2 class="hub-h">Je veelgemaakte fouten</h2><button type="button" class="btn btn-small btn-ghost" data-clear="">Wis alles</button></div>' +
      '<p class="hc-note">Elk goed antwoord op een vraag die je eerder fout had, telt een fout af. Op 0 verdwijnt hij.</p><ul>' + rows.map(r =>
      '<li><span class="c-n">' + r.p.n + 'x</span><span class="hc-lab"><b>' + esc(r.lab) + '</b><span class="hc-game">' + esc(r.g.title) + ' &middot; ' + ruleLink(r.g.id, r.p.topic) + '</span></span>' +
      (Misses.list(r.g.id).length ? '<a class="btn btn-small" href="#/spel/' + r.g.id + '/fouten">Oefen</a>' : '') + '</li>'
    ).join('') + '</ul></section>';
  }

  // Rules page: #/regels/<game>[/<topic>]
  // a rules table: { t: caption, h: [headers], r: [[cells]] }; cells may hold simple HTML (b, i, s)
  function ruleTable(tb) {
    return '<div class="rule-table-wrap">' + (tb.t ? '<h3>' + tb.t + '</h3>' : '') + '<table class="rule-table">' +
      (tb.h ? '<thead><tr>' + tb.h.map(c => '<th>' + c + '</th>').join('') + '</tr></thead>' : '') +
      '<tbody>' + tb.r.map(row => '<tr>' + row.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  async function renderRules(id, topicId) {
    stopCurrent();
    const game = GAMES.find(g => g.id === id);
    if (!game) { location.hash = '#/'; return; }
    let data;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    const rules = data.rules[id] || {};
    const top = Patterns.top(id, 2, 4);
    $('#rulesBox').innerHTML =
      '<div class="rules-head"><a class="btn btn-small btn-ghost" href="#/">&larr; Speelhal</a><h1>Regels: ' + esc(game.title) + '</h1></div>' +
      (top.length ? '<div class="rules-mine"><h2>Hier ga jij vaak de mist in</h2><ul>' + top.map(([lab, p]) =>
        '<li><span class="c-n">' + p.n + 'x</span> ' + esc(lab) + '</li>').join('') + '</ul>' +
        '<button type="button" class="btn btn-small" data-clear="' + id + '">Wis fouten van dit spel</button></div>' : '') +
      game.topics.map(t => {
        const r = rules[t.id];
        if (!r) return '';
        const l = Stats.level(Stats.get(id, t.id));
        return '<section class="rule-card" id="r-' + t.id + '"><h2>' + esc(t.label) + (l.pct != null ? ' <span class="pg-chip pg-' + l.cls + '">' + l.pct + '% &middot; ' + l.lab + '</span>' : '') + '</h2>' + (r.tables || []).map(ruleTable).join('') +
          ((r.points || []).length ? '<ul>' + r.points.map(p => '<li>' + p + '</li>').join('') + '</ul>' : '') +
          (r.trick ? '<div class="rule-trick"><span class="trick-lab">Trucje</span> ' + r.trick + '</div>' : '') +
          '<div class="rule-btns"><a class="btn" href="#/spel/' + id + '/' + t.id + '">Speel: ' + esc(t.label) + '</a>' +
          (r.more || []).map(m => '<a class="btn btn-ghost" href="' + esc(m.href) + '">' + esc(m.label) + '</a>').join('') + '</div></section>';
      }).join('');
    show('rules');
    if (topicId) { const sec = document.getElementById('r-' + topicId); if (sec) { sec.classList.add('flash'); sec.scrollIntoView({ block: 'start' }); } }
  }

  // "Wis" buttons (hub: all games, rules page: one game)
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-clear]');
    if (!b) return;
    const id = b.dataset.clear;
    const g = id && GAMES.find(x => x.id === id);
    if (!confirm(g ? 'Alle fouten van ' + g.title + ' wissen?' : 'Alle bewaarde fouten van alle spellen wissen?')) return;
    Patterns.clear(id || null);
    route();
  });

  // top-left back link: hub goes back to Dutchmaxxing, everything else back to the hub
  function backLink() {
    const b = $('.sh-back'); if (!b) return;
    const inHub = !location.hash || location.hash === '#' || location.hash === '#/';
    b.href = inHub ? './' : '#/';
    b.classList.toggle('to-hub', !inHub);
    b.setAttribute('aria-label', inHub ? 'Terug naar Dutchmaxxing' : 'Terug naar de Speelhal');
    b.innerHTML = '&larr;<span> ' + (inHub ? 'Dutchmaxxing' : 'Speelhal') + '</span>';
  }
  function route() {
    backLink();
    if (location.hash === '#/mix') { startMix(); return; }
    if (location.hash === '#/voortgang') { renderProgress(); return; }
    const r = /^#\/regels\/([\w-]+)(?:\/([\w-]+))?$/.exec(location.hash);
    if (r) { renderRules(r[1], r[2]); return; }
    const m = /^#\/spel\/([\w-]+)(?:\/([\w-]+))?$/.exec(location.hash);
    if (m) startGame(m[1], m[2] || 'normal'); else renderHub();
  }


  // ---------- global input ----------
  keyHandler = e => {
    if (feedbackGo && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) { e.preventDefault(); feedbackGo(); return; }
    if (e.key === 'Escape' && !$('#stage').hidden) { location.hash = '#/'; return; }
    if (e.target.tagName === 'INPUT') return;
    if (current && current.engine && !feedbackGo) current.engine.key(e);
  };
  document.addEventListener('keydown', keyHandler);

  function soundBtn() { const b = $('#soundBtn'); b.textContent = Sound.on ? 'Geluid aan' : 'Geluid uit'; b.setAttribute('aria-pressed', Sound.on); }
  $('#soundBtn').onclick = () => { Sound.on = !Sound.on; store.set('games.sound', Sound.on); soundBtn(); };
  soundBtn();
  window.addEventListener('hashchange', route);
  route();
})();
