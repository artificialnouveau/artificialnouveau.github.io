// Dutchmaxxing Speelhal: hub, router and the four game engines
// (runner, mole, boss, build). Items come from core/games-banks.js.
(function () {
  'use strict';
  const { GAMES, loadAll, esc, itemsFor, allItems } = window.SpeelhalBanks;
  const $ = (s, r) => (r || document).querySelector(s);
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  const RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ROUND = { runner: 15, mole: 12, boss: 15, build: 8 };
  const ENGINE_LABEL = { runner: 'Renner', mole: 'Mollen', boss: 'Baasgevecht', build: 'Bouwer' };
  const ENGINE_HOW = {
    runner: 'Pijltjes omhoog/omlaag (of 1, 2, 3 of tikken) om van baan te wisselen. Enter = nu kiezen.',
    mole: 'Mep de mol met het goede antwoord. Klik, tik of druk 1 tot 9.',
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
  const Best = {
    get(id) { return (store.get('games.best', {})[id]) || 0; },
    set(id, v) { const b = store.get('games.best', {}); if (v > (b[id] || 0)) { b[id] = v; store.set('games.best', b); return true; } return false; },
  };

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
    this.hearts = 3; this.correct = 0; this.log = []; this.ended = false;
  }
  Session.prototype.mult = function () { return this.streak >= 10 ? 4 : this.streak >= 6 ? 3 : this.streak >= 3 ? 2 : 1; };
  Session.prototype.item = function () { return this.items[this.i]; };
  Session.prototype.right = function (item, bonus) {
    this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); this.correct++;
    const pts = (100 + (bonus || 0)) * this.mult();
    this.score += pts;
    this.log.push({ item, ok: true });
    Misses.clear(this.game.id, item.key);
    Sound.good(); hud();
    return pts;
  };
  Session.prototype.wrong = function (item, given) {
    this.streak = 0; this.hearts--;
    this.log.push({ item, ok: false, given });
    Misses.add(this.game.id, item.key);
    Sound.bad(); hud();
  };
  Session.prototype.advance = function () {
    this.i++;
    if (this.hearts <= 0 || this.i >= this.items.length) { endGame(); return false; }
    hud();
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
    $('#hudHearts').innerHTML = [0, 1, 2].map(i => '<span class="heart' + (i < S.hearts ? '' : ' lost') + '"></span>').join('');
    $('#hudProg').textContent = Math.min(S.i + 1, S.items.length) + '/' + S.items.length;
  }

  // feedback after a wrong answer: correct answer, explanation, Continue
  function showFeedback(html, onGo) {
    const fb = $('#feedback');
    fb.innerHTML = '<div class="fb-card"><div class="fb-title">Oeps!</div>' + html +
      '<button class="btn btn-go" id="fbGo">Verder <span class="kbd">Enter</span></button></div>';
    fb.hidden = false;
    const t0 = performance.now();
    const go = () => { if (performance.now() - t0 < 300) return; fb.hidden = true; fb.innerHTML = ''; feedbackGo = null; onGo(); };
    feedbackGo = go;
    $('#fbGo').onclick = go;
    $('#fbGo').focus({ preventScroll: true });
  }
  let feedbackGo = null;
  function explainHtml(item, correctHtml, given) {
    return '<div class="fb-answer">' + correctHtml + '</div>' +
      (given ? '<div class="fb-given">Jij: <s>' + esc(given) + '</s></div>' : '') +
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
      gate.innerHTML = opts.map(o => '<div class="rn-door"><span>' + esc(label(o)) + '</span></div>').join('');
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
        const pts = S.right(it, Math.round((1 - prog) * 0)); // no early bonus beyond Enter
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
          if (S.hearts <= 0) { S.advance(); return; }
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
    lanesEl.addEventListener('pointerdown', e => { const l = e.target.closest('.rn-lane'); if (l && live) setLane(+l.dataset.l); });
    setup();
    return {
      key(e) {
        if (!live) return;
        if (e.key === 'ArrowUp' || e.key === 'w') { setLane(lane - 1); e.preventDefault(); }
        else if (e.key === 'ArrowDown' || e.key === 's') { setLane(lane + 1); e.preventDefault(); }
        else if (/^[1-3]$/.test(e.key) && +e.key <= n) setLane(+e.key - 1);
        else if (e.key === 'Enter' || e.key === ' ') { prog = 1; place(); resolve(); e.preventDefault(); }
      },
      stop() { stopLoop(); },
    };
  }

  // ======================================================================
  // MOLE: options pop out of 9 holes, bonk the right one
  // ======================================================================
  function mole(S, field, prompt) {
    const COLORS = ['red', 'blue', 'yellow', 'green'];
    const grid = el('div', 'ml-grid');
    field.appendChild(grid);
    const holes = [];
    for (let i = 0; i < 9; i++) {
      const h = el('div', 'ml-hole', '<div class="ml-mole"><div class="ml-sign"></div>' + blob(COLORS[i % 4], 'mole-blob') + '</div><div class="ml-dirt"></div><span class="kbd">' + (i + 1) + '</span>');
      h.dataset.i = i;
      grid.appendChild(h);
      holes.push({ node: h, opt: null, t: 0 });
    }
    const timer = el('div', 'timer', '<i></i>');
    prompt.after(timer);
    let queue = [], since = 0, qTime = 0, Q_MAX = 14000, live = false;

    function setup() {
      const it = S.item();
      prompt.innerHTML = '<div class="q">' + gapHtml(it.q) + '</div>';
      holes.forEach(h => { h.opt = null; h.node.classList.remove('up', 'hit', 'dizzy', 'ok'); });
      queue = []; since = 9999; qTime = 0; live = true;
      Q_MAX = Math.max(9000, 15000 - S.streak * 400) + Math.min(5000, (it.q.replace(/<[^>]+>/g, '').length) * 40);
    }
    function upTime() { return Math.max(1300, 2600 - S.streak * 90); }
    function spawn() {
      const it = S.item();
      const upOpts = holes.filter(h => h.opt).map(h => h.opt);
      const maxUp = Math.min(3, it.o.length);
      if (upOpts.length >= maxUp) return;
      if (!queue.length) queue = shuffle(it.o);
      let opt = queue.shift();
      if (upOpts.includes(opt)) { queue.push(opt); return; }
      const free = holes.filter(h => !h.opt);
      const h = free[Math.floor(Math.random() * free.length)];
      h.opt = opt; h.t = 0;
      $('.ml-sign', h.node).textContent = label(opt);
      h.node.classList.remove('hit', 'dizzy', 'ok');
      h.node.classList.add('up');
    }
    function hide(h) { h.opt = null; h.node.classList.remove('up'); }
    function whack(i) {
      if (!live) return;
      const h = holes[i];
      if (!h.opt) return;
      const it = S.item();
      Sound.bonk();
      if (h.opt === it.a) {
        live = false;
        h.node.classList.add('hit');
        const pts = S.right(it, Math.round(Math.max(0, 1 - qTime / Q_MAX) * 50));
        floatText(grid, '+' + pts, 'good', h.node.offsetLeft + h.node.offsetWidth / 2, h.node.offsetTop);
        prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        setTimeout(() => { holes.forEach(hide); if (S.advance()) setup(); }, RM ? 300 : 700);
      } else {
        miss(label(h.opt), h);
      }
    }
    function miss(given, h) {
      live = false;
      const it = S.item();
      if (h) h.node.classList.add('dizzy');
      shake(grid);
      S.wrong(it, given);
      prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
      setTimeout(() => {
        holes.forEach(hide);
        if (S.hearts <= 0) { S.advance(); return; }
        showFeedback(explainHtml(it, gapHtml(it.q, label(it.a), 'filled'), given || '(te laat)'), () => { if (S.advance()) setup(); });
      }, 500);
    }
    grid.addEventListener('pointerdown', e => { const h = e.target.closest('.ml-hole'); if (h) whack(+h.dataset.i); });
    const stopLoop = loop(dt => {
      if (!live) return;
      qTime += dt; since += dt;
      $('i', timer).style.width = Math.max(0, 100 - qTime / Q_MAX * 100) + '%';
      if (qTime >= Q_MAX) { miss(null); return; }
      holes.forEach(h => { if (h.opt && !h.node.classList.contains('hit')) { h.t += dt; if (h.t > upTime()) hide(h); } });
      if (since > Math.max(450, 900 - S.streak * 30)) { since = 0; spawn(); }
    });
    setup();
    return {
      key(e) { if (/^[1-9]$/.test(e.key)) whack(+e.key - 1); },
      stop() { stopLoop(); timer.remove(); },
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
    let hp = HP, bi = 0, t = 0, T = 25000, live = false;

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
        if (S.hearts <= 0) { S.advance(); return; }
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
  function build(S, field, prompt) {
    const COLORS = ['red', 'blue', 'yellow', 'white'];
    const wrap = el('div', 'bd-wrap',
      '<div class="bd-line"></div><div class="bd-track"></div><div class="bd-tray"></div>' +
      '<div class="bd-actions"><button class="btn btn-ghost" type="button" data-act="reset">Opnieuw</button></div>');
    field.appendChild(wrap);
    const line = $('.bd-line', wrap), tray = $('.bd-tray', wrap);
    let placed = [], pool = [], live = false, t0 = 0;

    function setup() {
      const it = S.item();
      prompt.innerHTML = '<div class="q">' + esc(it.en) + '</div><div class="q-hint">Bouw de zin. Het eerste woord staat er al.</div>';
      const rest = it.t.slice(1).map((w, i) => ({ w, id: i, c: COLORS[i % COLORS.length] }));
      do { pool = shuffle(rest); } while (rest.length > 1 && pool.every((p, i) => p.id === i));
      placed = []; live = true; t0 = performance.now();
      line.classList.remove('ok', 'bad', 'go');
      render();
    }
    function render() {
      const it = S.item();
      line.innerHTML = '<span class="blk locked">' + esc(it.t[0]) + '</span>' +
        placed.map((p, i) => '<button type="button" class="blk ' + p.c + '" data-pi="' + i + '">' + esc(p.w) + '</button>').join('') +
        (pool.length ? '<span class="blk slot"></span>' : '');
      tray.innerHTML = pool.map((p, i) => '<button type="button" class="blk ' + p.c + '" data-ti="' + i + '"><span class="kbd">' + (i < 9 ? i + 1 : '') + '</span>' + esc(p.w) + '</button>').join('');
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
          if (S.hearts <= 0) { S.advance(); return; }
          showFeedback(explainHtml(it, '<b>' + esc(sentence) + '</b>', got.join(' ')), () => { if (S.advance()) setup(); });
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

  const ENGINES = { runner, mole, boss, build };
  // read-only hook for the dev smoke test (_dev/)
  window.SpeelhalCurrentItem = () => (current ? current.S.item() : null);

  // ---------- screens ----------
  function show(id) { ['hub', 'stage', 'end'].forEach(s => { $('#' + s).hidden = s !== id; }); window.scrollTo(0, 0); }

  function renderHub() {
    stopCurrent();
    const groups = [...new Set(GAMES.map(g => g.group))];
    const misses = Misses.all();
    $('#hubGroups').innerHTML = groups.map(gr =>
      '<section class="hub-group"><h2 class="hub-h">' + esc(gr) + '</h2><div class="tiles">' +
      GAMES.filter(g => g.group === gr).map(g => {
        const n = (misses[g.id] || []).length, best = Best.get(g.id);
        return '<article class="tile eng-' + g.engine + '">' +
          '<div class="tile-top"><span class="badge">' + ENGINE_LABEL[g.engine] + '</span>' + (best ? '<span class="best">record ' + best + '</span>' : '') + '</div>' +
          '<h3>' + esc(g.title) + '</h3><p>' + esc(g.sub) + '</p>' +
          (g.topics.length > 1 ? '<div class="chips"><span class="chips-l">Of kies:</span>' + g.topics.map(t => '<a class="chip" href="#/spel/' + g.id + '/' + t.id + '">' + esc(t.label) + '</a>').join('') + '</div>' : '') +
          '<div class="tile-btns"><a class="btn" href="#/spel/' + g.id + '">' + (g.topics.length > 1 ? 'Spelen (mix)' : 'Spelen') + '</a>' +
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
    items = items.slice(0, ROUND[game.engine]);
    const S = new Session(game, items, mode);
    $('#stageTitle').textContent = game.title + (mode === 'fouten' ? ': fouten' : topic && game.topics.length > 1 ? ': ' + topic.label : '');
    $('#stageHow').textContent = ENGINE_HOW[game.engine];
    const field = $('#field'), prompt = $('#prompt');
    field.innerHTML = ''; field.className = 'field field-' + game.engine;
    $('#stage').className = 'stage stage-' + game.engine;
    show('stage');
    current = { S };
    hud();
    current.engine = ENGINES[game.engine](S, field, prompt, game);
  }

  function endGame() {
    if (!current) return;
    const S = current.S;
    current.engine.stop();
    const total = S.log.length, pct = total ? S.correct / total : 0;
    const stars = S.hearts <= 0 ? (pct >= 0.5 ? 1 : 0) : pct >= 0.9 ? 3 : pct >= 0.7 ? 2 : 1;
    const record = S.mode !== 'fouten' && Best.set(S.game.id, S.score);
    if (stars >= 2) Sound.win();
    const missed = S.log.filter(l => !l.ok);
    $('#endBox').innerHTML =
      '<div class="end-head">' + blob(S.hearts > 0 ? 'yellow' : 'blue', S.hearts > 0 ? 'happy' : 'sad') +
      '<div><h2>' + (S.hearts <= 0 ? 'Game over' : stars === 3 ? 'Perfect!' : 'Goed gedaan!') + '</h2>' +
      '<div class="stars">' + [0, 1, 2].map(i => '<span class="star' + (i < stars ? ' on' : '') + '"></span>').join('') + '</div></div></div>' +
      '<div class="end-stats"><div><b>' + S.score + '</b><span>punten' + (record ? ' (nieuw record)' : '') + '</span></div>' +
      '<div><b>' + S.correct + '/' + total + '</b><span>goed</span></div><div><b>' + S.bestStreak + '</b><span>langste reeks</span></div></div>' +
      (missed.length ? '<h3>Fouten om te onthouden</h3><ul class="end-miss">' + missed.map(l => {
        const it = l.item;
        const ans = it.kind === 'order' ? esc(it.t.join(' ')) + '.' : it.kind === 'typed' ? gapHtml(it.q, it.show, 'filled') : gapHtml(it.q, label(it.a), 'filled');
        return '<li><div class="m-ans">' + ans + '</div>' + (it.x ? '<div class="m-x">' + it.x + '</div>' : '') + '</li>';
      }).join('') + '</ul>' : '') +
      '<div class="end-btns"><button class="btn" id="againBtn">Nog een keer</button>' +
      (Misses.list(S.game.id).length ? '<a class="btn btn-ghost" href="#/spel/' + S.game.id + '/fouten">Oefen mijn fouten</a>' : '') +
      '<a class="btn btn-ghost" href="#/">Naar de speelhal</a></div>';
    $('#againBtn').onclick = () => startGame(S.game.id, S.mode);
    current = null;
    show('end');
  }

  function route() {
    const m = /^#\/spel\/([\w-]+)(?:\/([\w-]+))?$/.exec(location.hash);
    if (m) startGame(m[1], m[2] || 'normal'); else renderHub();
  }

  // ---------- global input ----------
  keyHandler = e => {
    if (feedbackGo && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); feedbackGo(); return; }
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
