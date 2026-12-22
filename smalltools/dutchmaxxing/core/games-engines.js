// Dutchmaxxing Speelhal: the game engines. Each one gets a session S (S.item(), S.right(), S.wrong(),
// S.advance()), the play field and the prompt box, and returns { key(e), stop() }.
// runner, bomb, boss, build, match: the arcade games; contrast: sentences side by side;
// typ: Zwaar mode (type everything); dictee, spreek, lezen: the B2 skills.
(function (global) {
  'use strict';
  const { esc } = global.SpeelhalBanks;
  const { orderText, orderListHtml, el, RM, Sound, Misses, Patterns, patternOf, answerHtml, Best, dayKey, Stats, Speech, plainText, sayBtn, sayText, gapHtml, label, blob, floatText, shake, loop, Feedback, showFeedback, showRight, explainHtml, ruleTable } = global.SpeelhalKit;
  const $ = (s, r) => (r || document).querySelector(s);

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
        setTimeout(() => showRight(it, gapHtml(it.q, label(it.a), 'filled'), () => { if (S.advance()) setup(); }), RM ? 150 : 450);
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
        setTimeout(() => showRight(it, gapHtml(it.q, label(it.a), 'filled'), () => { if (S.advance()) setup(); }), RM ? 150 : 450);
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
          const next = () => showRight(it, gapHtml(it.q, it.show, 'filled'), () => { if (S.advance()) setup(); }, r === 'accent' ? 'Let op de accenten: ' + it.show : '');
          if (hp <= 0) {
            bossEl.classList.add('ko'); Sound.win(); S.bonus(500);
            floatText(arena, 'K.O. +500', 'ko', arena.clientWidth / 2 - 60, 30);
            bi++;
            setTimeout(() => { newBoss(); next(); }, RM ? 400 : 1300);
          } else setTimeout(next, RM ? 0 : 450);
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
      const sentence = orderText(it, it.t);
      if (ok) {
        line.classList.add('ok');
        const secs = (performance.now() - t0) / 1000;
        const pts = S.right(it, Math.round(Math.max(0, 30 - secs) * 3));
        floatText(wrap, '+' + pts, 'good', wrap.clientWidth / 2, 0);
        setTimeout(() => showRight(it, it.sentences ? orderListHtml(it) : '<b>' + esc(sentence) + '</b>', () => { if (S.advance()) setup(); }), RM ? 150 : 450);
      } else {
        line.classList.add('bad'); shake(line);
        S.wrong(it, got.join(' '));
        setTimeout(() => {
          // last heart too: show the explanation first, game over comes after Verder
          showFeedback(it.sentences
            ? explainHtml(it, orderListHtml(it, got), null, '<div class="fb-given">Rood = stond op een andere plek.</div>')
            : explainHtml(it, '<b>' + esc(sentence) + '</b>', got.join(' '), orderHint(it.t, got)), () => { if (S.advance()) setup(); });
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

  // ======================================================================
  // ZWAAR (bonus): no options, no blocks; type the Dutch yourself.
  // choice -> the missing word, order -> the whole sentence, pair -> the Dutch word.
  // ======================================================================
  const NORM = { punct: 'all' };
  const words = s => normalizeAnswer(s, NORM).split(' ').filter(Boolean);
  // accepted forms of a word list entry: "toegeven (aan)" -> toegeven aan / toegeven,
  // "zich inzetten voor" -> also "inzetten voor", "de schaats" -> also "schaats"
  function pairForms(nl) {
    const out = new Set();
    String(nl).split(/\s*\/\s*/).forEach(f => {
      [f, f.replace(/[()]/g, ''), f.replace(/\s*\([^)]*\)/g, '')].forEach(v => {
        v = v.trim(); if (!v) return;
        out.add(v); out.add(v.replace(/^(de|het|een|zich)\s+/i, ''));
      });
    });
    return [...out];
  }
  const glosses = en => String(en || '').toLowerCase().split(/\s*[\/;]\s*/).map(g => g.replace(/\([^)]*\)/g, '').replace(/^to\s+/, '').trim()).filter(Boolean);
  function typ(S, field, prompt) {
    const wrap = el('div', 'ty-wrap',
      '<form class="bs-form ty-form"><input id="tyInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="200">' +
      '<button class="btn" type="submit">Check <span class="kbd">Enter</span></button></form>' +
      '<div class="ty-actions"><button class="btn btn-ghost btn-small" type="button" data-act="hint">Hint</button><button class="btn btn-ghost btn-small" type="button" data-act="skip">Weet ik niet</button></div>');
    field.appendChild(wrap);
    const form = $('form', wrap), input = $('input', wrap), hintBtn = $('[data-act="hint"]', wrap);
    let live = false, t0 = 0, hints = 0;

    // Hint, in two steps: 1) what to choose from (the options, or the words of the sentence jumbled;
    // for a word or a typed sentence the first letter of each word), 2) half of every word.
    // A right answer after a hint still counts, without the Zwaar bonus.
    const HINTS = 2;
    function answerText(it) {
      return it.kind === 'order' ? it.t.join(' ') : it.kind === 'pair' ? it.nl : it.kind === 'write' ? it.show : label(it.a);
    }
    function masked(text, half) {
      return text.split(' ').map(w => {
        const letters = [...w].filter(c => /\p{L}/u.test(c)).length;
        let keep = half ? Math.ceil(letters / 2) : 1;
        return [...w].map(c => !/\p{L}/u.test(c) ? c : keep-- > 0 ? c : '_').join('');
      }).join('  ');
    }
    function hintHtml(it, step) {
      if (step === 1 && it.kind === 'choice') return 'Kies uit: <b>' + shuffle(it.o).map(o => esc(label(o))).join('</b> / <b>') + '</b>';
      if (step === 1 && it.kind === 'order') return 'De woorden: <b>' + shuffle(it.t.slice()).map(esc).join('</b> &middot; <b>') + '</b>';
      return (step === 1 ? 'Eerste letters: ' : 'Half: ') + '<span class="ty-mask">' + esc(masked(answerText(it), step === 2)) + '</span>';
    }
    function giveHint() {
      if (!live || hints >= HINTS) return;
      hints++;
      const box = $('.ty-hintbox', prompt) || prompt.appendChild(el('div', 'ty-hintbox'));
      box.innerHTML = hintHtml(S.item(), hints);
      hintBtn.textContent = hints < HINTS ? 'Meer hint' : 'Hint (op)';
      hintBtn.disabled = hints >= HINTS;
      input.focus({ preventScroll: true });
    }

    function sentenceOf(it) { return orderText(it, it.t); }
    function setup() {
      const it = S.item();
      let q, hint;
      if (it.kind === 'order') {
        q = esc(it.en); hint = 'Typ de hele zin in het Nederlands.';
        input.placeholder = 'Typ de zin...';
      } else if (it.kind === 'pair') {
        q = esc(it.en); hint = 'Typ het Nederlandse woord of de uitdrukking.';
        input.placeholder = 'Typ het Nederlands...';
      } else if (it.kind === 'write') {
        q = esc(it.q); hint = it.hint || 'Typ de hele zin.';
        input.placeholder = 'Typ de zin...';
      } else {
        q = gapHtml(it.q);
        const long = String(it.a).split(' ').length > 2;
        hint = long ? 'Typ wat er op de plek van ? hoort (een hele zin).' + (it.en ? ' <i>' + esc(it.en) + '</i>' : '') : 'Typ wat er op de plek van ? hoort.';
        if ((it.o || []).includes('niets')) hint += ' Hoort er niets? Typ dan een streepje (-).';
        input.placeholder = 'Typ je antwoord...';
      }
      prompt.innerHTML = '<div class="q">' + q + '</div><div class="q-hint">' + hint + '</div>';
      input.value = ''; input.disabled = false; input.focus({ preventScroll: true });
      hints = 0; hintBtn.textContent = 'Hint'; hintBtn.disabled = false;
      live = true; t0 = performance.now();
    }
    // 'ok' | 'accent' (right but accents off) | { note } (right, with a remark) | false
    function judge(it, val) {
      const v = val.trim();
      const tryBoth = list => grade(v, list, NORM) ? 'ok' : grade(v, list, Object.assign({ diacritics: true }, NORM)) ? 'accent' : false;
      if (it.kind === 'order') return tryBoth([it.t, ...(it.alt || [])].map(s => s.join(' ')));
      if (it.kind === 'write') return tryBoth(it.a);
      if (it.kind === 'pair') {
        const r = tryBoth(pairForms(it.nl));
        if (r) return normalizeAnswer(v, NORM) === normalizeAnswer(it.nl, NORM) || r === 'accent' ? r : { note: 'Helemaal: ' + it.nl };
        // another word with the same meaning also counts
        const mine = new Set(glosses(it.en));
        const twin = (S.pool || []).find(p => p.kind === 'pair' && p.nl !== it.nl && glosses(p.en).some(g => mine.has(g)) && tryBoth(pairForms(p.nl)));
        return twin ? { note: 'Ook goed. Hier werd bedoeld: ' + it.nl } : false;
      }
      if (it.a === 'niets') return /^(-|–|niets|\(niets\)|0)?$/i.test(v) ? 'ok' : false;
      const r = tryBoth([it.a]);
      if (r) return r;
      // a verb that also takes another preposition (helpen met / bij)
      return (it.alsoOk || []).some(x => tryBoth([x])) ? { note: 'Kan ook. Hier: ' + it.a } : false;
    }
    function answerShown(it) {
      if (it.kind === 'order') return '<b>' + esc(sentenceOf(it)) + '</b>';
      if (it.kind === 'write') return '<b>' + esc(it.show) + '</b>' + (it.a.length > 1 ? '<div class="ty-alt">Ook goed: ' + it.a.filter(x => x !== it.show).map(esc).join(' &middot; ') + '</div>' : '');
      if (it.kind === 'pair') return '<b>' + esc(it.nl) + '</b> = ' + esc(it.en) + (it.example ? '<div class="mt-ex">' + esc(it.example) + ' ' + sayBtn(it.example, 'Zin') + '</div>' : '');
      return gapHtml(it.q, label(it.a), 'filled');
    }
    // for a sentence: same words in the wrong order -> the order explanation; else which words are missing or extra
    function sentenceHint(it, val) {
      const got = words(val);
      const cands = it.kind === 'write' ? it.a.map(words) : [words(it.t.join(' '))];
      const sameBag = (a, b) => a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ');
      const want = cands.find(c => sameBag(c, got)) || cands[0];
      const count = l => l.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map());
      const cw = count(want), cg = count(got);
      const missing = [...cw].flatMap(([w, n]) => Array(Math.max(0, n - (cg.get(w) || 0))).fill(w));
      const extra = [...cg].flatMap(([w, n]) => Array(Math.max(0, n - (cw.get(w) || 0))).fill(w));
      if (!missing.length && !extra.length) return orderHint(want, got);
      return '<div class="fb-x fb-where">' +
        (missing.length ? 'Ontbreekt of anders gespeld: <b>' + missing.map(esc).join(', ') + '</b>. ' : '') +
        (extra.length ? 'Hoort er niet in: <s>' + extra.map(esc).join(', ') + '</s>.' : '') + '</div>';
    }
    function submit(val) {
      if (!live) return;
      const it = S.item(), r = val == null ? false : judge(it, val);
      live = false; input.disabled = true;
      if (r) {
        const secs = (performance.now() - t0) / 1000;
        // typing is harder than picking: double base points, plus a little for speed
        const pts = S.right(it, hints ? 0 : 100 + Math.round(Math.max(0, 20 - secs) * 3));
        floatText(wrap, '+' + pts, 'good', wrap.clientWidth / 2 - 30, -10);
        const note = [r === 'accent' ? 'Let op de accenten: ' + (it.kind === 'pair' ? it.nl : it.kind === 'order' ? sentenceOf(it) : it.kind === 'write' ? it.show : it.a) : r.note,
          hints ? 'Met hint: zonder hint krijg je dubbele punten.' : ''].filter(Boolean).join(' ');
        if (it.kind === 'choice') prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        else prompt.querySelector('.q-hint').innerHTML = answerShown(it) + (note ? '<div class="ty-note">' + esc(note) + '</div>' : '');
        if (it.kind === 'choice' && note) prompt.querySelector('.q-hint').innerHTML = '<span class="ty-note">' + esc(note) + '</span>';
        setTimeout(() => showRight(it, it.kind === 'choice' ? gapHtml(it.q, label(it.a), 'filled') : answerShown(it), () => { if (S.advance()) setup(); }, note), RM ? 150 : 450);
      } else {
        shake(wrap);
        const given = val == null ? '(weet ik niet)' : val.trim() || '(niets)';
        S.wrong(it, given);
        const extra = (it.kind === 'order' || it.kind === 'write') && val ? sentenceHint(it, val) : '';
        setTimeout(() => {
          // last heart too: show the explanation first, game over comes after Verder
          showFeedback(explainHtml(it, answerShown(it), given, extra), () => { if (S.advance()) setup(); });
        }, 350);
      }
    }
    form.addEventListener('submit', e => {
      e.preventDefault();
      const it = S.item();
      // an empty answer only counts when nothing belongs in the gap
      const canEmpty = it.kind === 'choice' && (it.o || []).includes('niets');
      if (!input.value.trim() && !canEmpty) return;
      submit(input.value.trim() || canEmpty ? input.value : null);
    });
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (b && b.dataset.act === 'skip') submit(null);
      else if (b && b.dataset.act === 'hint') giveHint();
    });
    setup();
    return { key() {}, stop() {} };
  }

  // ======================================================================
  // CONTRAST: several sentences, the same few options; pick one per sentence.
  // Afterwards the sentences stay on screen next to a table of the differences.
  // ======================================================================
  function contrast(S, field, prompt) {
    const wrap = el('div', 'ct-wrap');
    field.appendChild(wrap);
    let picks = [], opts = [], live = false;
    const ready = () => picks.every(p => p != null && p !== '');
    function setup() {
      const it = S.item();
      opts = shuffle(it.o); picks = it.parts.map(() => null); live = true;
      const many = it.parts.length > 1;
      prompt.innerHTML = '<div class="q">' + (many ? 'Welk woord hoort in welke zin?' : 'Welk woord hoort hier?') + (it.title ? ' <span class="ct-title">' + esc(it.title) + '</span>' : '') + '</div>' +
        '<div class="q-hint">' + (S.hard ? 'Zwaar: typ in elke zin het ontbrekende woord.' : many ? 'Kies per zin. Een woord mag vaker voorkomen. Let op het verschil in betekenis.' : 'Kies het goede woord.') + '</div>';
      render();
      if (S.hard) { const f = $('.ct-in', wrap); if (f) f.focus({ preventScroll: true }); }
    }
    function rowHtml(it, pt, i) {
      const pick = picks[i];
      const q = gapHtml(esc(pt.q), pick != null && pick !== '' ? label(pick) : null, pick != null && pick !== '' ? 'chosen' : '');
      const ctl = S.hard
        ? '<input class="ct-in" data-r="' + i + '" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" placeholder="...">'
        : '<div class="ct-opts">' + opts.map((o, k) => '<button type="button" class="ct-opt' + (pick === o ? ' on' : '') + '" data-r="' + i + '" data-k="' + k + '">' + esc(label(o)) + '</button>').join('') + '</div>';
      return '<li class="ct-row" data-r="' + i + '"><div class="ct-q">' + q + '</div>' + ctl + '</li>';
    }
    function render() {
      const it = S.item();
      wrap.innerHTML = '<ol class="ct-list">' + it.parts.map((pt, i) => rowHtml(it, pt, i)).join('') + '</ol>' +
        '<div class="ct-actions"><button class="btn btn-go" type="button" data-act="check"' + (S.hard || ready() ? '' : ' disabled') + '>Check <span class="kbd">Enter</span></button></div>';
    }
    function choose(r, k) {
      if (!live || S.hard) return;
      picks[r] = opts[k];
      render();
    }
    function check() {
      if (!live) return;
      const it = S.item();
      if (S.hard) picks = [...wrap.querySelectorAll('.ct-in')].map(x => x.value.trim());
      if (!S.hard && !ready()) return;
      live = false;
      const ok = it.parts.map((pt, i) => S.hard
        ? (pt.a === 'niets' ? /^(-|niets)?$/i.test(picks[i]) : grade(picks[i], [pt.a], { punct: 'all' }))
        : picks[i] === pt.a);
      const all = ok.every(Boolean);
      let pts = 0;
      if (all) pts = S.right(it, 40 * it.parts.length);
      else S.wrong(it, it.parts.map((pt, i) => picks[i] ? label(picks[i]) : '-').join(' / '));
      // the sentences stay, each with its right answer; then the comparison
      wrap.innerHTML = '<ol class="ct-list done">' + it.parts.map((pt, i) =>
        '<li class="ct-row ' + (ok[i] ? 'ok' : 'bad') + '"><div class="ct-q">' + gapHtml(esc(pt.q), label(pt.a), 'filled') +
        (!ok[i] ? ' <span class="ct-was">jij: <s>' + esc(picks[i] ? label(picks[i]) : '(leeg)') + '</s></span>' : '') + ' ' + sayBtn(pt.q.replace('___', pt.a === 'niets' ? '' : pt.a).replace(/\s+/g, ' ')) + '</div>' +
        (pt.en ? '<div class="ct-en">' + esc(pt.en) + '</div>' : '') + '</li>').join('') + '</ol>' +
        (it.table && it.table.length ? ruleTable({ t: 'Het verschil', h: it.th, r: it.table }) : '') +
        (it.x ? '<div class="fb-x">' + it.x + '</div>' : '') +
        '<div class="ct-actions"><span class="ct-score ' + (all ? 'good' : 'bad') + '">' + (all ? 'Alles goed! +' + pts : ok.filter(Boolean).length + ' van ' + ok.length + ' goed') + '</span>' +
        '<button class="btn btn-go" type="button" data-act="next">' + (S.hearts <= 0 ? 'Naar de uitslag' : 'Verder') + ' <span class="kbd">&rarr;</span></button></div>';
      if (!all) shake(wrap);
      const t0 = performance.now();
      const go = () => { if (performance.now() - t0 < 300) return; Feedback.go = null; if (S.advance()) setup(); };
      Feedback.go = go;
      $('[data-act="next"]', wrap).focus({ preventScroll: true });
    }
    wrap.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k != null) choose(+b.dataset.r, +b.dataset.k);
      else if (b.dataset.act === 'check') check();
      else if (b.dataset.act === 'next' && Feedback.go) Feedback.go();
    });
    // Zwaar: Enter in a field jumps to the next one, Enter in the last one checks
    wrap.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !e.target.classList.contains('ct-in')) return;
      e.preventDefault();
      const ins = [...wrap.querySelectorAll('.ct-in')], i = ins.indexOf(e.target);
      if (i < ins.length - 1) ins[i + 1].focus(); else check();
    });
    setup();
    return {
      key(e) {
        if (!live || S.hard) return;
        if (/^[1-9]$/.test(e.key) && +e.key <= opts.length) { const r = picks.findIndex(p => p == null); if (r >= 0) choose(r, +e.key - 1); }
        else if (e.key === 'Backspace') { for (let r = picks.length - 1; r >= 0; r--) if (picks[r] != null) { picks[r] = null; render(); break; } e.preventDefault(); }
        else if (e.key === 'Enter') { check(); e.preventDefault(); }
      },
      stop() {},
    };
  }

  // ---------- word-by-word comparison (dictee, spreken) ----------
  // longest common subsequence over normalized words: which target words were heard / typed
  function wordMatch(target, got) {
    const T = words(target), G = words(got);
    const L = Array.from({ length: T.length + 1 }, () => new Array(G.length + 1).fill(0));
    for (let i = T.length - 1; i >= 0; i--) for (let j = G.length - 1; j >= 0; j--)
      L[i][j] = T[i] === G[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const hit = new Array(T.length).fill(false), extra = [];
    let i = 0, j = 0;
    while (i < T.length && j < G.length) {
      if (T[i] === G[j]) { hit[i] = true; i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) i++;
      else { extra.push(G[j]); j++; }
    }
    while (j < G.length) extra.push(G[j++]);
    const shown = String(target).split(/\s+/);
    return { ratio: T.length ? hit.filter(Boolean).length / T.length : 0, hit, extra,
      html: shown.map((w, k) => hit[k] ? '<span class="wm-ok">' + esc(w) + '</span>' : '<span class="wm-miss">' + esc(w) + '</span>').join(' ') };
  }

  // ======================================================================
  // DICTEE: hear a sentence (browser voice), type it
  // ======================================================================
  function dictee(S, field, prompt) {
    const wrap = el('div', 'ty-wrap dc-wrap',
      '<div class="dc-play"><button class="btn btn-go" type="button" data-act="play">&#9654; Luister</button><button class="btn btn-ghost" type="button" data-act="slow">Langzaam</button></div>' +
      '<form class="bs-form ty-form"><input id="tyInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="300" placeholder="Typ wat je hoort...">' +
      '<button class="btn" type="submit">Check <span class="kbd">Enter</span></button></form>' +
      '<div class="ty-actions"><button class="btn btn-ghost btn-small" type="button" data-act="skip">Toon de zin</button></div>');
    field.appendChild(wrap);
    const form = $('form', wrap), input = $('input', wrap);
    let live = false;
    function setup() {
      const it = S.item();
      prompt.innerHTML = '<div class="q">Dictee: typ wat je hoort</div><div class="q-hint">' + (Speech.ok ? 'Luister zo vaak als je wilt.' + (it.focus ? ' Let op: ' + esc(it.focus) + '.' : '') : 'Je browser heeft geen stem; de zin staat hieronder. Lees hem, verberg hem en typ hem uit je hoofd.<br><b>' + esc(it.text) + '</b>') + '</div>';
      input.value = ''; input.disabled = false; input.focus({ preventScroll: true });
      live = true;
      setTimeout(() => Speech.say(it.text, 0.85), 250);
    }
    function submit(val) {
      if (!live) return;
      live = false; input.disabled = true;
      const it = S.item();
      const ok = val != null && grade(val, [it.text], NORM), near = val != null && !ok && grade(val, [it.text], Object.assign({ diacritics: true }, NORM));
      if (ok || near) {
        const pts = S.right(it, 60);
        floatText(wrap, '+' + pts, 'good', wrap.clientWidth / 2 - 30, -10);
        prompt.querySelector('.q-hint').innerHTML = '<b>' + esc(it.text) + '</b>' + (near ? '<div class="ty-note">Let op de accenten.</div>' : '');
        setTimeout(() => showRight(it, '<b>' + esc(it.text) + '</b>', () => { if (S.advance()) setup(); }, near ? 'Let op de accenten.' : ''), RM ? 150 : 450);
      } else {
        shake(wrap);
        const given = val == null ? '(niet getypt)' : val.trim();
        S.wrong(it, given);
        const m = val ? wordMatch(it.text, val) : null;
        showFeedback('<div class="fb-answer">' + esc(it.text) + '</div>' + sayBtn(it.text) +
          (val ? '<div class="fb-given">Jij: ' + esc(given) + '</div><div class="fb-x fb-where">Woord voor woord (rood = fout of gemist): ' + m.html + (m.extra.length ? '<br>Anders geschreven of te veel: <s>' + m.extra.map(esc).join(', ') + '</s>' : '') + '</div>' : '') +
          (it.focus ? '<div class="fb-x">Let op: ' + esc(it.focus) + '</div>' : '') + (it.en ? '<div class="fb-en">' + esc(it.en) + '</div>' : ''),
          () => { if (S.advance()) setup(); });
      }
    }
    form.addEventListener('submit', e => { e.preventDefault(); if (input.value.trim()) submit(input.value); });
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const it = S.item();
      if (b.dataset.act === 'play') Speech.say(it.text, 0.9);
      else if (b.dataset.act === 'slow') Speech.say(it.text, 0.6);
      else if (b.dataset.act === 'skip') submit(null);
      input.focus({ preventScroll: true });
    });
    setup();
    return { key() {}, stop() { if (Speech.ok) speechSynthesis.cancel(); } };
  }

  // ======================================================================
  // SPREEK: say a sentence; the browser's speech recognition writes it down
  // modes: read (Dutch shown), say (English shown, say it in Dutch), opinion (free answer, no score)
  // ======================================================================
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  function spreek(S, field, prompt) {
    const wrap = el('div', 'sp-wrap');
    field.appendChild(wrap);
    let rec = null, live = false, heard = '';
    function targets(it) { return it.mode === 'read' ? [it.text] : (it.a || []); }
    function setup() {
      const it = S.item();
      heard = ''; live = true;
      if (it.mode === 'opinion') {
        prompt.innerHTML = '<div class="q">' + esc(it.stelling) + '</div><div class="q-hint">Geef je mening in 3 of 4 zinnen. Gebruik een paar van deze zinnen:</div>' +
          '<div class="sp-phr">' + (it.zinnen || []).map(z => '<span class="chip">' + esc(z) + '</span>').join('') + '</div>';
      } else {
        prompt.innerHTML = it.mode === 'read'
          ? '<div class="q">' + esc(it.text) + '</div><div class="q-hint">Lees deze zin hardop voor. ' + sayBtn(it.text, 'Hoe klinkt het?') + '</div>'
          : '<div class="q">' + esc(it.en) + '</div><div class="q-hint">Zeg dit in het Nederlands.</div>';
      }
      wrap.innerHTML = (Rec
        ? '<div class="sp-mic"><button class="btn btn-go sp-btn" type="button" data-act="mic"><span class="sp-dot"></span> Spreek</button><span class="sp-state" aria-live="polite">Druk op Spreek en praat.</span></div>'
        : '<p class="hc-note">Je browser ondersteunt geen spraakherkenning (probeer Chrome, Edge of Safari). Typ wat je zou zeggen:</p>') +
        '<form class="bs-form ty-form sp-form"' + (Rec ? ' hidden' : '') + '><input type="text" autocomplete="off" spellcheck="false" maxlength="400" placeholder="Wat je zei..."><button class="btn" type="submit">Check</button></form>' +
        '<div class="sp-heard"></div>' +
        '<div class="ty-actions">' + (Rec ? '<button class="btn btn-ghost btn-small" type="button" data-act="type">Liever typen</button>' : '') +
        (it.mode === 'opinion' ? '<button class="btn btn-ghost btn-small" type="button" data-act="model">Toon voorbeeld</button><button class="btn btn-small" type="button" data-act="done">Klaar</button>' : '<button class="btn btn-ghost btn-small" type="button" data-act="skip">Weet ik niet</button>') + '</div>';
    }
    function listen() {
      if (!Rec || !live) return;
      if (rec) { rec.stop(); return; }
      rec = new Rec(); rec.lang = 'nl-NL'; rec.interimResults = true; rec.continuous = S.item().mode === 'opinion';
      const btn = $('[data-act="mic"]', wrap), state = $('.sp-state', wrap);
      btn.classList.add('on'); state.textContent = 'Ik luister... (druk nog een keer om te stoppen)';
      let finalText = '';
      rec.onresult = e => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) finalText += e.results[i][0].transcript + ' '; else interim += e.results[i][0].transcript;
        }
        $('.sp-heard', wrap).innerHTML = '<span class="sp-lab">Ik hoorde:</span> ' + esc((finalText + interim).trim());
      };
      rec.onerror = e => { state.textContent = e.error === 'not-allowed' ? 'Geef de browser toegang tot je microfoon, of kies Liever typen.' : 'Ik hoorde niets. Probeer het nog eens.'; };
      rec.onend = () => {
        rec = null; btn.classList.remove('on');
        if (finalText.trim()) { state.textContent = ''; evaluate(finalText.trim()); }
        else if (live && state.textContent.startsWith('Ik luister')) state.textContent = 'Ik hoorde niets. Probeer het nog eens.';
      };
      rec.start();
    }
    function evaluate(said) {
      const it = S.item();
      heard = said;
      if (it.mode === 'opinion') {
        $('.sp-heard', wrap).innerHTML = '<span class="sp-lab">Jij zei:</span> ' + esc(said) +
          '<div class="hc-note">Gebruikte zinnen: ' + ((it.zinnen || []).filter(z => normalizeAnswer(said, NORM).includes(normalizeAnswer(z.replace(/\.\.\.|…/g, ''), NORM).trim())).length) + ' van ' + (it.zinnen || []).length + '.</div>';
        return;
      }
      const best = targets(it).map(t => ({ t, m: wordMatch(t, said) })).sort((a, b) => b.m.ratio - a.m.ratio)[0];
      const pct = Math.round(best.m.ratio * 100);
      live = false;
      if (best.m.ratio >= 0.85) {
        const pts = S.right(it, pct - 50);
        floatText(wrap, '+' + pts, 'good', wrap.clientWidth / 2 - 30, -10);
        $('.sp-heard', wrap).innerHTML = '<span class="sp-lab">Ik hoorde:</span> ' + esc(said) + '<div class="sp-res good">' + pct + '% van de woorden goed: ' + best.m.html + '</div>';
        setTimeout(() => showRight(it, '<b>' + esc(best.t) + '</b>', () => { if (S.advance()) setup(); }, pct < 100 ? pct + '% van de woorden goed' : ''), RM ? 300 : 900);
      } else {
        S.wrong(it, said);
        showFeedback('<div class="fb-answer">' + esc(best.t) + '</div>' + sayBtn(best.t) +
          '<div class="fb-given">Ik hoorde: ' + esc(said) + '</div><div class="fb-x fb-where">' + pct + '% van de woorden gehoord (rood = gemist): ' + best.m.html + '</div>' +
          '<div class="fb-x">Spraakherkenning is niet perfect. Luister naar het voorbeeld, zeg het rustig en duidelijk, en probeer het nog eens in een volgende ronde.</div>' +
          (it.en && it.mode === 'read' ? '<div class="fb-en">' + esc(it.en) + '</div>' : ''),
          () => { if (S.advance()) setup(); });
      }
    }
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const it = S.item(), act = b.dataset.act;
      if (act === 'mic') listen();
      else if (act === 'type') { const f = $('.sp-form', wrap); f.hidden = false; $('input', f).focus(); }
      else if (act === 'model') $('.sp-heard', wrap).insertAdjacentHTML('beforeend', '<div class="sp-model"><span class="sp-lab">Voorbeeld:</span> ' + esc(it.voorbeeld) + ' ' + sayBtn(it.voorbeeld) + '</div>');
      else if (act === 'done' && live) { live = false; S.right(it, 0); if (S.advance()) setup(); }
      else if (act === 'skip' && live) { live = false; S.wrong(it, null); const t = targets(it)[0]; showFeedback('<div class="fb-answer">' + esc(t) + '</div>' + sayBtn(t), () => { if (S.advance()) setup(); }); }
    });
    wrap.addEventListener('submit', e => { e.preventDefault(); const v = $('.sp-form input', wrap).value.trim(); if (v && live) evaluate(v); });
    setup();
    return { key() {}, stop() { live = false; if (rec) { rec.onend = null; rec.abort(); rec = null; } } };
  }

  // ======================================================================
  // LEZEN: a text with exam-style questions, no timer
  // ======================================================================
  function lezen(S, field, prompt) {
    const wrap = el('div', 'rd-wrap');
    field.appendChild(wrap);
    let opts = [], live = false, shownText = null;
    function setup() {
      const it = S.item();
      opts = shuffle(it.o); live = true;
      prompt.innerHTML = '<div class="q">' + esc(it.q) + '</div><div class="q-hint">Vraag ' + it.qi + ' van ' + it.qn + ' bij deze tekst.</div>';
      if (shownText !== it.textKey) {
        shownText = it.textKey;
        wrap.innerHTML = '<article class="rd-text"><h3>' + esc(it.title) + '</h3>' + it.text.split(/\n\s*\n/).map((p, i) => '<p><span class="rd-n">' + (i + 1) + '</span>' + esc(p) + '</p>').join('') + '</article><div class="rd-opts"></div>';
      }
      $('.rd-opts', wrap).innerHTML = opts.map((o, i) => '<button type="button" class="bm-opt rd-opt" data-i="' + i + '"><span class="kbd">' + (i + 1) + '</span>' + esc(o) + '</button>').join('');
    }
    function choose(i) {
      if (!live || i >= opts.length) return;
      live = false;
      const it = S.item(), btns = wrap.querySelectorAll('.rd-opt');
      btns[opts.indexOf(it.a)].classList.add('ok');
      if (opts[i] === it.a) {
        S.right(it, 40);
        setTimeout(() => showRight(it, esc(it.a), () => { if (S.advance()) setup(); }), RM ? 150 : 400);
      } else {
        btns[i].classList.add('bad');
        S.wrong(it, opts[i]);
        setTimeout(() => showFeedback('<div class="fb-answer">' + esc(it.a) + '</div><div class="fb-given">Jij: <s>' + esc(opts[i]) + '</s></div>' + (it.x ? '<div class="fb-x">' + it.x + '</div>' : ''), () => { if (S.advance()) setup(); }), 400);
      }
    }
    wrap.addEventListener('click', e => { const b = e.target.closest('.rd-opt'); if (b) choose(+b.dataset.i); });
    setup();
    return { key(e) { if (/^[1-9]$/.test(e.key)) choose(+e.key - 1); }, stop() {} };
  }

  // Every engine with what the rest of the Speelhal needs to know about it:
  // how (the help line under the game), round (questions per round), hard (offers the Zwaar mode, which plays with typ)
  global.SpeelhalEngines = {
    runner: { mount: runner, round: 15, hard: true, how: 'Tik op het goede poortje of druk 1, 2 of 3: je kiest meteen (sneller = meer punten). Toetsenbord: pijltje omhoog/omlaag wisselt van baan, rechts rent meteen door het poortje, links stapt terug voor meer bedenktijd.' },
    bomb: { mount: bomb, round: 12, hard: true, how: 'Kies het goede antwoord voordat de lont op is. Tik, klik of druk 1 tot 5.' },
    boss: { mount: boss, round: 15, hard: false, how: 'Typ het antwoord en druk Enter. Elk goed antwoord is een klap voor de baas.' },
    build: { mount: build, round: 8, hard: true, how: 'Klik de blokjes in de goede volgorde (of druk 1 tot 9). Backspace = terug.' },
    match: { mount: match, round: 18, hard: true, how: 'Tik een Nederlands woord en dan de betekenis. Elk goed paar laat de voorbeeldzin zien.' },
    contrast: { mount: contrast, round: 6, hard: true, how: 'Kies voor elke zin het goede woord (tik, of druk 1 tot 3 voor de eerste lege zin) en druk op Check. Daarna zie je de zinnen naast elkaar met het verschil in een tabel.' },
    typ: { mount: typ, round: 10, hard: false, how: 'Zwaar: geen keuzes en geen blokjes. Typ het Nederlands en druk Enter. Hoofdletters en leestekens tellen niet, spelling wel. Dubbele punten per goed antwoord. Vast? Hint geeft je eerst de keuzes of de woorden, daarna de helft van elk woord (dan zonder dubbele punten).' },
    dictee: { mount: dictee, round: 8, hard: false, how: 'Luister naar de zin (Luister, of Langzaam) en typ wat je hoort. Hoofdletters en leestekens tellen niet, spelling wel.' },
    spreek: { mount: spreek, round: 6, hard: false, how: 'Druk op de microfoon en spreek de zin in. Je browser zet je stem om in tekst; daarna zie je welke woorden goed waren. Werkt in Chrome, Edge en Safari.' },
    lezen: { mount: lezen, round: 8, hard: false, how: 'Lees de tekst en kies het goede antwoord. Er is geen tijdslimiet: lees rustig.' },
  };
})(window);
