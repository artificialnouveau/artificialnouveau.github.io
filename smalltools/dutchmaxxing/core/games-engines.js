// Dutchmaxxing Speelhal: the game engines. Each one gets a session S (S.item(), S.right(), S.wrong(),
// S.advance()), the play field and the prompt box, and returns { key(e), stop() }.
// runner, bomb, boss, build: the arcade games; contrast: sentences side by side;
// typ: Zwaar mode (type everything); dictee, spreek, lezen: the B2 skills.
(function (global) {
  'use strict';
  const { esc } = global.SpeelhalBanks;
  // the English of a text, folded away: open it only to check what you did not understand
  function enDetails(t, lab) {
    return t ? '<details class="en-det"><summary>' + (lab || 'Vertaling (English)') + '</summary><div class="en-det-t">' + esc(t).replace(/\n/g, '<br>') + '</div></details>' : '';
  }
  // a word with about a quarter of its letters hidden (at most three) (never the first letter of a word, words of 1 to 3 letters stay whole),
  // the same mask every time for the same word, so the options do not change when you look again
  // choose, then spell, for any choice with a real word as the answer (not op / er / het, not whole sentences):
  // { word, maskOpts } or null. Look-alike options (werkte / werkde) stay whole on the buttons, since the gaps
  // could hide the very letter that differs; the gaps then show only in the typing step
  const HELPER = /^(zou|zouden|zal|zult|zullen|wordt|worden|werd|werden|word|waren|hebben|hadden|heeft|kunnen|konden|kon|moeten|moesten|moest|mochten|mogen|willen|wilden|wilde|hoeven|hoefden|hoefde|gaan|gingen|ging|laten|liet|lieten)$/i;
  function autoSpell(it, opts) {
    if (it.kind !== 'choice' || it.wide || it.noSpell) return null;
    const a = String(label(it.a)).trim(), ws = s => String(label(s)).trim().split(/\s+/);
    // forms of a helper verb (zou / zouden / zal, worden / werden, kunnen / konden): you know how to spell them, the choice is the lesson
    if (opts.some(o => ws(o).some(w => HELPER.test(w)))) return null;
    if (it.a === '-' || opts.includes('-') || a.length > 30 || ws(a).length > 3 || !ws(a).some(w => [...w].filter(c => /\p{L}/u.test(c)).length >= 5)) return null;
    if (opts.some(o => ws(o).length > 3)) return null;
    const lab = opts.map(o => String(label(o)).toLowerCase());
    const near = lab.some((x, i) => lab.some((y, k) => k > i && editDist(x, y) <= 2));
    const masked = opts.map(o => maskWord(String(label(o))).toLowerCase());
    return { word: a, maskOpts: !near && new Set(masked).size === masked.length };
  }
  function editDist(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let k = 1; k <= b.length; k++) cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)); prev = cur; }
    return prev[b.length];
  }
  function maskWord(t) {
    let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return t.replace(/\p{L}+/gu, w => {
      if (w.length < 4) return w;
      const chars = [...w], n = Math.min(3, Math.max(1, Math.round(chars.length / 4))), idx = chars.map((_, i) => i).slice(1);
      for (let k = 0; k < n && idx.length; k++) { h = (h * 1103515245 + 12345) >>> 0; const at = idx.splice(h % idx.length, 1)[0]; chars[at] = '_'; }
      return chars.join('');
    });
  }
  const { Timer, orderText, orderListHtml, el, RM, Sound, Speech, sayBtn, gapHtml, filledHtml, label, blob, floatText, shake, loop, later, Pause, Feedback, showFeedback, showRight, explainHtml, ruleTable, accentHtml } = global.SpeelhalKit;
  // the accepted answer that the typed text matches once accents are ignored (to show its spelling)
  const accentOf = (val, list, opts) => { const o = Object.assign({ punct: 'all' }, opts, { diacritics: true }), k = normalizeAnswer(val, o); return [].concat(list).map(String).find(a => normalizeAnswer(a, o) === k) || [].concat(list)[0]; };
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
      gate.innerHTML = opts.map((o, i) => '<div class="rn-door" role="button" tabindex="0" data-l="' + i + '" aria-label="Antwoord ' + (i + 1) + ': ' + esc(label(o)) + '"><span>' + esc(label(o)) + '</span></div>').join('');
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
        const cheer = S.right(it);
        floatText(world, cheer, 'good', player.offsetLeft + 40, player.offsetTop - 30);
        player.classList.remove('hop'); void player.offsetWidth; player.classList.add('hop');
        prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        later(S, () => showRight(it, gapHtml(it.q, label(it.a), 'filled'), () => { if (S.advance()) setup(); }), RM ? 150 : 450);
      } else {
        doors[lane].classList.add('bad');
        doors[opts.indexOf(it.a)].classList.add('ok');
        shake(world); player.classList.add('ouch');
        S.wrong(it, label(chosen));
        prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        later(S, () => {
          player.classList.remove('ouch');
          // last heart too: show the explanation first, game over comes after Verder
          showFeedback(explainHtml(it, gapHtml(it.q, label(it.a), 'filled'), label(chosen)), () => { if (S.advance()) setup(); });
        }, 450);
      }
    }
    const stopLoop = loop(dt => {
      if (!live) return;
      prog += dt / travel;
      if (!Timer.on && prog > 0.8) { prog = 0.8; place(); return; }
      if (prog >= 1) { prog = 1; place(); resolve(); return; }
      place();
    });
    // tapping a lane or a gate door answers right away
    function go() { if (!live) return; prog = Math.min(prog, 1); place(); resolve(); }
    world.addEventListener('pointerdown', e => {
      const l = e.target.closest('.rn-lane, .rn-door');
      if (l && live) { e.preventDefault(); setLane(+l.dataset.l); go(); }
    });
    // a door that has keyboard focus answers with Enter or Space
    gate.addEventListener('keydown', e => {
      const d = e.target.closest('.rn-door');
      if (d && live && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); setLane(+d.dataset.l); go(); }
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
    let wide = false, calm = false, auto = null;
    const howEl = document.getElementById('stageHow'), howText = howEl ? howEl.textContent : '';
    const optsEl = $('.bm-opts', stage), fuse = $('.bm-fuse i', stage), spark = $('.bm-spark', stage), bombEl = $('.bm-bomb', stage);
    let opts = [], t = 0, T = 15000, live = false;

    function setup() {
      const it = S.item();
      prompt.innerHTML = '<div class="q">' + gapHtml(it.q) + '</div>';
      opts = shuffle(it.o);
      // long options (sentences, phrases of 3+ words) stand one per row, so they are easy to read
      wide = it.wide || opts.some(o => String(label(o)).trim().split(/\s+/).length >= 3 || String(label(o)).length > 18);
      optsEl.className = 'bm-opts n' + opts.length + (wide ? ' rows' : '');
      // learning (a word you have not got right yet, it.grad) or reading long options: no fuse and no timer
      calm = wide || !!it.grad || !!it.calm;
      auto = it.spell ? null : autoSpell(it, opts);
      const show = o => it.spell || (auto && auto.maskOpts) ? maskWord(label(o)) : label(o);
      optsEl.innerHTML = opts.map((o, i) => '<button type="button" class="bm-opt" data-i="' + i + '"><span class="kbd">' + (i + 1) + '</span>' + esc(show(o)) + '</button>').join('');
      bombEl.classList.remove('boom', 'safe', 'hurry');
      t = 0; live = true;
      T = Math.max(8000, 16000 - S.streak * 450) + Math.min(6000, it.q.replace(/<[^>]+>/g, '').length * 45);
      // reading three long options takes time: about twice as long, and it does not shrink with a streak
      if (calm) T = 26000 + Math.min(12000, opts.join(' ').length * 60);
      stage.classList.toggle('calm', calm);
      if (howEl) howEl.textContent = calm ? 'Rustig aan, er is geen tijdslimiet. Kies de goede (tik, klik of druk 1 tot ' + opts.length + ').' : howText;
    }
    function choose(i) {
      if (!live || i >= opts.length) return;
      live = false;
      const it = S.item(), btns = optsEl.querySelectorAll('.bm-opt'), chosen = opts[i];
      if (chosen === it.a && (it.spell || auto)) { spellStep(it, btns[i]); return; }
      if (chosen === it.a) {
        btns[i].classList.add('ok'); bombEl.classList.add('safe');
        const cheer = S.right(it);
        floatText(stage, cheer, 'good', 20, 10);
        prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        later(S, () => showRight(it, gapHtml(it.q, label(it.a), 'filled'), () => { if (S.advance()) setup(); }), RM ? 150 : 450);
      } else explode(label(chosen), btns[i]);
    }
    // the right word is picked; now spell it: the masked word stays as the clue, you type it in full
    function spellStep(it, btn) {
      btn.classList.add('ok');
      if (howEl) howEl.textContent = 'Typ het hele woord en druk Enter. De streepjes zijn de letters die ontbreken.';
      const want = it.spell || auto.word, masked = it.spell ? btn.textContent.replace(/^\d/, '') : maskWord(auto.word);
      optsEl.className = 'bm-opts rows';
      optsEl.innerHTML = '<form class="bm-spell"><div class="bm-spell-q">Goed gekozen. Typ het nu helemaal: <b>' + esc(masked) + '</b></div>' +
        '<div class="bm-spell-row"><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" placeholder="Typ het woord..." aria-label="Typ het woord">' +
        '<button class="btn" type="submit">Check <span class="kbd">Enter</span></button></div></form>';
      const form = $('form', optsEl), input = $('input', form);
      input.focus({ preventScroll: true });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const v = input.value.trim();
        if (!v) return;
        input.disabled = true;
        const ok = grade(v, [want, label(it.a)], { punct: 'all' }), acc = !ok && grade(v, [want, label(it.a)], { punct: 'all', diacritics: true });
        if (ok || acc) {
          bombEl.classList.add('safe');
          floatText(stage, S.right(it), 'good', 20, 10);
          const filled = gapHtml(it.q, label(it.a), 'filled');
          prompt.querySelector('.q').innerHTML = filled;
          later(S, () => showRight(it, filled, () => { if (S.advance()) setup(); }, acc ? { html: accentHtml(accentOf(v, [want, label(it.a)])) } : ''), RM ? 150 : 450);
        } else {
          Sound.bonk();
          S.wrong(it, v);
          const filled = gapHtml(it.q, label(it.a), 'filled');
          prompt.querySelector('.q').innerHTML = filled;
          later(S, () => showFeedback(explainHtml(it, filled, v + ' (spelling: ' + want + ')'), () => { if (S.advance()) setup(); }), 400);
        }
      });
    }
    function explode(given, btn) {
      live = false;
      const it = S.item(), btns = optsEl.querySelectorAll('.bm-opt');
      if (btn) btn.classList.add('bad');
      btns[opts.indexOf(it.a)].classList.add('ok');
      if (!calm) { bombEl.classList.add('boom'); shake(stage); }
      Sound.bonk();
      S.wrong(it, given);
      prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
      later(S, () => {
        // last heart too: show the explanation first, game over comes after Verder
        showFeedback(explainHtml(it, gapHtml(it.q, label(it.a), 'filled'), given || '(te laat)'), () => { if (S.advance()) setup(); });
      }, 600);
    }
    optsEl.addEventListener('click', e => { const b = e.target.closest('.bm-opt'); if (b) choose(+b.dataset.i); });
    const stopLoop = loop(dt => {
      if (!live || !Timer.on || calm) return;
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
    const form = el('form', 'bs-form', '<input id="bsInput" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" placeholder="Typ je antwoord..."><button class="btn" type="submit">Check <span class="kbd">Enter</span></button>');
    field.appendChild(form);
    const timer = el('div', 'timer', '<i></i>');
    prompt.after(timer);
    const input = $('input', form);
    let t = 0, T = 25000, live = false;
    // questions with several gaps in rows (werkte / heeft gewerkt / had gewerkt): one box per gap, in its row
    const rowInputs = () => [...prompt.querySelectorAll('.qd-in')];
    function setup() {
      const it = S.item();
      if (it.rowInputs) {
        let k = 0;
        prompt.innerHTML = '<div class="q">' + it.q.replace(/___/g, () => '<input class="qd-in" data-k="' + (k++) + '" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" aria-label="vorm ' + k + '">') + '</div>';
        input.hidden = true;
        rowInputs().forEach((x, i, all) => x.addEventListener('keydown', e => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const next = all.slice(i + 1).find(y => !y.value.trim());
          if (next && x.value.trim()) next.focus(); else form.requestSubmit();
        }));
        const first = rowInputs()[0]; if (first) first.focus({ preventScroll: true });
      } else {
        prompt.innerHTML = '<div class="q">' + gapHtml(it.q) + '</div>';
        input.hidden = false; input.value = ''; input.disabled = false; input.focus({ preventScroll: true });
      }
      t = 0; T = Math.max(12000, 25000 - S.streak * 600); live = true;
    }
    function check(val) {
      const it = S.item();
      if (grade(val, it.a, { punct: 'all' })) return 'ok';
      if (grade(val, it.a, { punct: 'all', diacritics: true })) return 'accent';
      return 'no';
    }
    const valueNow = () => S.item().rowInputs ? rowInputs().map(x => x.value.trim()).join(', ') : input.value;
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!live) return;
      const it = S.item();
      if (it.rowInputs) { const empty = rowInputs().find(x => !x.value.trim()); if (empty) { empty.focus(); return; } }
      else if (!input.value.trim()) return;
      const val = valueNow(), r = check(val);
      live = false; input.disabled = true; rowInputs().forEach(x => { x.disabled = true; });
      if (r !== 'no') {
        S.right(it);
        prompt.querySelector('.q').innerHTML = filledHtml(it);
        later(S, () => showRight(it, filledHtml(it), () => { if (S.advance()) setup(); }, r === 'accent' ? { html: accentHtml(accentOf(val, it.a)) } : ''), RM ? 0 : 250);
      } else miss(val);
    });
    function miss(given) {
      live = false; input.disabled = true; rowInputs().forEach(x => { x.disabled = true; });
      const it = S.item();
      S.wrong(it, given);
      prompt.querySelector('.q').innerHTML = gapHtml(it.q, it.show, 'filled');
      later(S, () => {
        // last heart too: show the explanation first, game over comes after Verder
        showFeedback(explainHtml(it, '<b>' + esc(it.show) + '</b>', given || '(te laat)', it.feedback ? it.feedback(given) : ''), () => { if (S.advance()) setup(); });
      }, 300);
    }
    const stopLoop = loop(dt => {
      if (!live || !Timer.on) return;
      // the three-form typing drills (werkte, heeft gewerkt, had gewerkt): no clock
      const cur = S.item(); timer.style.visibility = cur && cur.noTimer ? 'hidden' : '';
      if (cur && cur.noTimer) return;
      t += dt;
      $('i', timer).style.width = Math.max(0, 100 - t / T * 100) + '%';
      if (t >= T) miss(valueNow() || null);
    });
    setup();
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
    let placed = [], pool = [], live = false;

    function setup() {
      const it = S.item();
      prompt.innerHTML = '<div class="q">' + esc(it.en) + '</div><div class="q-hint">Bouw de zin. <span class="bd-key"><i class="k-locked"></i>staat er al</span> <span class="bd-key"><i class="k-placed"></i>geplaatst (tik om terug te leggen)</span> <span class="bd-key"><i class="k-tray"></i>nog plaatsen</span></div>';
      const rest = it.t.slice(1).map((w, i) => ({ w, id: i }));
      do { pool = shuffle(rest); } while (rest.length > 1 && pool.every((p, i) => p.id === i));
      placed = []; live = true;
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
        const cheer = S.right(it);
        floatText(wrap, cheer, 'good', wrap.clientWidth / 2, 0);
        later(S, () => showRight(it, it.sentences ? orderListHtml(it) : '<b>' + esc(sentence) + '</b>', () => { if (S.advance()) setup(); }), RM ? 150 : 450);
      } else {
        line.classList.add('bad'); shake(line);
        S.wrong(it, got.join(' '));
        later(S, () => {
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
  // ZWAAR (bonus): no options, no blocks; type the Dutch yourself.
  // choice -> the missing word, order -> the whole sentence, pair -> the Dutch word.
  // ======================================================================
  const NORM = { punct: 'all' };
  // other accepted answers that differ in words (punctuation never counts, so those copies are not shown), at most 3
  const altAnswers = it => {
    const seen = new Set([normalizeAnswer(it.show, NORM)]);
    return (it.a || []).filter(x => { const k = normalizeAnswer(x, NORM); return !seen.has(k) && seen.add(k); }).slice(0, 3);
  };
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
    let live = false, hints = 0;

    // Hint, in two steps: 1) what to choose from (the options, or the words of the sentence jumbled;
    // for a word or a typed sentence the first letter of each word), 2) half of every word.
    // A right answer after a hint still counts, without the Zwaar bonus.
    const HINTS = 2;
    function answerText(it) {
      return it.kind === 'order' ? it.t.join(' ') : it.kind === 'pair' ? it.nl : it.kind === 'write' ? it.show : it.promoted && it.spell ? it.spell : label(it.a);
    }
    function masked(text, half) {
      return text.split(' ').map(w => {
        const letters = [...w].filter(c => /\p{L}/u.test(c)).length;
        let keep = half ? Math.ceil(letters / 2) : 1;
        return [...w].map(c => !/\p{L}/u.test(c) ? c : keep-- > 0 ? c : '_').join('');
      }).join('  ');
    }
    function hintHtml(it, step) {
      if (step === 1 && it.kind === 'choice' && !it.promoted) return 'Kies uit: <b>' + shuffle(it.o).map(o => esc(label(o))).join('</b> / <b>') + '</b>';
      if (step === 1 && it.kind === 'order') return 'De woorden: <b>' + shuffle(it.t.slice()).map(esc).join('</b> &middot; <b>') + '</b>';
      return (step === 1 ? 'Eerste letters: ' : 'Half: ') + '<span class="ty-mask">' + esc(masked(answerText(it), step === 2)) + '</span>';
    }
    function giveHint() {
      const max = HINTS;
      if (!live || hints >= max) return;
      hints++;
      const box = $('.ty-hintbox', prompt) || prompt.appendChild(el('div', 'ty-hintbox'));
      box.innerHTML = hintHtml(S.item(), hints);
      hintBtn.textContent = hints < max ? 'Meer hint' : 'Hint (op)';
      hintBtn.disabled = hints >= max;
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
        // a gap (___): only the missing part; otherwise the whole sentence
        const gap = /_{3}/.test(String(it.q));
        q = it.html ? it.q : esc(it.q); hint = it.hint || (gap ? 'Typ wat er op de lege plek hoort.' : 'Typ de hele zin.');
        input.placeholder = it.placeholder || (gap ? 'Typ wat er op de lege plek hoort...' : 'Typ de zin...');
      } else {
        q = gapHtml(it.q);
        const long = String(it.a).split(' ').length > 2;
        hint = long ? 'Typ wat er op de plek van ? hoort (een hele zin).' + (it.en ? ' <i>' + esc(it.en) + '</i>' : '') : 'Typ wat er op de plek van ? hoort.';
        if ((it.o || []).includes('-')) hint += ' Hoort er niets? Typ dan een streepje (-).';
        input.placeholder = 'Typ je antwoord...';
      }
      prompt.innerHTML = '<div class="q">' + q + '</div><div class="q-hint">' + hint + '</div>';
      input.value = ''; input.disabled = false; input.focus({ preventScroll: true });
      hints = 0; hintBtn.textContent = 'Hint'; hintBtn.disabled = false; hintBtn.hidden = !!it.noHint;
      if (it.promoted) prompt.insertAdjacentHTML('beforeend', '<div class="q-hint ty-lvl">' + (it.noHint ? 'Dit woord ken je goed: typ het zonder hint.' : 'Je hebt dit woord twee keer goed gekozen: typ het nu zelf.') + '</div>');
      live = true;
    }
    // 'ok' | 'accent' (right but accents off) | { note } (right, with a remark) | false
    function judge(it, val) {
      const v = val.trim();
      const N = it.keepPunct ? { punct: 'trailing' } : NORM; // keepPunct: the apostrophe counts (auto's)
      const tryBoth = list => grade(v, list, N) ? 'ok' : grade(v, list, Object.assign({ diacritics: true }, N)) ? 'accent' : false;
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
      if (it.a === '-') return /^(-|–|niets|\(niets\)|0)?$/i.test(v) ? 'ok' : false;
      const r = tryBoth([it.a]);
      if (r) return r;
      // a word question typed: the forms of the word (zich, iets, (on)verstandig, a / b) count too
      if (it.pair) { const r2 = tryBoth(pairForms(it.pair.nl)); if (r2) return r2; }
      // a verb that also takes another preposition (helpen met / bij)
      return (it.alsoOk || []).some(x => tryBoth([x])) ? { note: 'Kan ook. Hier: ' + it.a } : false;
    }
    function answerShown(it) {
      if (it.kind === 'order') return '<b>' + esc(sentenceOf(it)) + '</b>';
      if (it.kind === 'write') { const alt = altAnswers(it); return '<b>' + esc(it.show) + '</b>' + (alt.length ? '<div class="ty-alt">Ook goed: ' + alt.map(esc).join(' &middot; ') + '</div>' : ''); }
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
      if (want.length <= 2) return ''; // one word (de dekens): the rule below says more than a word diff
      return '<div class="fb-x fb-where">' +
        (missing.length ? 'Ontbreekt of anders gespeld: <b>' + missing.map(esc).join(', ') + '</b>. ' : '') +
        (extra.length ? 'Hoort er niet in: <s>' + extra.map(esc).join(', ') + '</s>.' : '') + '</div>';
    }
    function submit(val) {
      if (!live) return;
      const it = S.item(), r = val == null ? false : judge(it, val);
      live = false; input.disabled = true;
      if (r) {
        const cheer = S.right(it, hints > 0);
        floatText(wrap, cheer, 'good', wrap.clientWidth / 2 - 30, -10);
        const accList = it.kind === 'pair' ? pairForms(it.nl) : it.kind === 'order' ? [sentenceOf(it)] : it.kind === 'write' ? it.a : [label(it.a)];
        const note = { html: [r === 'accent' ? accentHtml(accentOf(val, accList)) : r.note ? esc(r.note) : '', hints ? 'Met hint.' : ''].filter(Boolean).join(' ') };
        if (!note.html) note.html = '';
        if (it.kind === 'choice') prompt.querySelector('.q').innerHTML = gapHtml(it.q, label(it.a), 'filled');
        else prompt.querySelector('.q-hint').innerHTML = answerShown(it) + (note.html ? '<div class="ty-note">' + note.html + '</div>' : '');
        if (it.kind === 'choice' && note.html) prompt.querySelector('.q-hint').innerHTML = '<span class="ty-note">' + note.html + '</span>';
        later(S, () => showRight(it, it.kind === 'choice' ? gapHtml(it.q, label(it.a), 'filled') : answerShown(it), () => { if (S.advance()) setup(); }, note.html ? note : ''), RM ? 150 : 450);
      } else {
        shake(wrap);
        const given = val == null ? '(weet ik niet)' : val.trim() || '(niets)';
        S.wrong(it, given);
        const own = it.feedback && val ? it.feedback(val) : '';
        const extra = own || ((it.kind === 'order' || it.kind === 'write') && val ? sentenceHint(it, val) : '');
        later(S, () => {
          // last heart too: show the explanation first, game over comes after Verder
          showFeedback(explainHtml(it, answerShown(it), given, extra), () => { if (S.advance()) setup(); });
        }, 350);
      }
    }
    form.addEventListener('submit', e => {
      e.preventDefault();
      const it = S.item();
      // an empty answer only counts when nothing belongs in the gap
      const canEmpty = it.kind === 'choice' && (it.o || []).includes('-');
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
    // step 1 (when the set has a table of meanings): what does each word mean? Pick the word for every meaning, see the
    // meanings with an example, then step 2: the sentences. So you learn every word, not only the one you knew.
    let phase = 'sent', mRows = [], mPicks = [], mWords = [];
    const plainTxt = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    function setup() {
      const it = S.item();
      if (!S.hard && it.table && it.table.length >= 2) {
        phase = 'meaning'; live = true;
        mWords = it.table.map(r => plainTxt(r[0]));
        mRows = shuffle(it.table.map((r, i) => ({ i, mean: r[1], ex: r[2] || '' })));
        mPicks = mRows.map(() => null);
        prompt.innerHTML = '<div class="q">Wat betekent elk woord?' + (it.title ? ' <span class="ct-title">' + esc(it.title) + '</span>' : '') + '</div>' +
          '<div class="q-hint">Kies bij elke betekenis het woord. Daarna gebruik je de woorden in zinnen.</div>';
        renderMeaning();
        return;
      }
      setupSent();
    }
    function renderMeaning() {
      wrap.innerHTML = '<ol class="ct-list ct-means">' + mRows.map((m, r) =>
        '<li class="ct-row"><div class="ct-q ct-mean">' + m.mean + '</div><div class="ct-opts">' + mWords.map((w, k) =>
          '<button type="button" class="ct-opt' + (mPicks[r] === k ? ' on' : '') + '" data-mr="' + r + '" data-mk="' + k + '">' + esc(w) + '</button>').join('') + '</div></li>').join('') + '</ol>' +
        '<div class="ct-actions"><button class="btn btn-go" type="button" data-act="mcheck"' + (mPicks.every(x => x != null) ? '' : ' disabled') + '>Check <span class="kbd">Enter</span></button></div>';
    }
    function checkMeaning() {
      if (!live || phase !== 'meaning' || !mPicks.every(x => x != null)) return;
      live = false;
      const ok = mRows.map((m, r) => mPicks[r] === m.i), n = ok.filter(Boolean).length;
      wrap.innerHTML = '<ol class="ct-list ct-means done">' + mRows.map((m, r) =>
        '<li class="ct-row ' + (ok[r] ? 'ok' : 'bad') + '"><div class="ct-q"><b>' + esc(mWords[m.i]) + '</b> = ' + m.mean +
        (!ok[r] ? ' <span class="ct-was">jij: <s>' + esc(mWords[mPicks[r]]) + '</s></span>' : '') + '</div>' +
        (m.ex ? '<div class="ct-en">' + m.ex + '</div>' : '') + '</li>').join('') + '</ol>' +
        '<div class="ct-actions"><span class="ct-score ' + (n === ok.length ? 'good' : 'bad') + '">' + (n === ok.length ? 'Alle betekenissen goed!' : n + ' van ' + ok.length + ' goed') + '</span>' +
        '<button class="btn btn-go" type="button" data-act="tosent">Nu in zinnen <span class="kbd">&rarr;</span></button></div>';
      if (n < ok.length) shake(wrap);
      $('[data-act="tosent"]', wrap).focus({ preventScroll: true });
    }
    function setupSent() {
      const it = S.item();
      phase = 'sent';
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
        ? (pt.a === '-' ? /^(-|–|niets|\(niets\)|0)?$/i.test(picks[i]) : grade(picks[i], [pt.a], { punct: 'all' }) || grade(picks[i], [pt.a], { punct: 'all', diacritics: true }))
        : picks[i] === pt.a);
      const all = ok.every(Boolean);
      if (all) S.right(it);
      else S.wrong(it, it.parts.map((pt, i) => picks[i] ? label(picks[i]) : '-').join(' / '));
      // the sentences stay, each with its right answer; then the comparison
      wrap.innerHTML = '<ol class="ct-list done">' + it.parts.map((pt, i) =>
        '<li class="ct-row ' + (ok[i] ? 'ok' : 'bad') + '"><div class="ct-q">' + gapHtml(esc(pt.q), label(pt.a), 'filled') +
        (!ok[i] ? ' <span class="ct-was">jij: <s>' + esc(picks[i] ? label(picks[i]) : '(leeg)') + '</s></span>' : '') + ' ' + sayBtn(pt.q.replace('___', pt.a === '-' ? '' : pt.a).replace(/\s+/g, ' ')) + '</div>' +
        (pt.en ? '<div class="ct-en">' + esc(pt.en) + '</div>' : '') + '</li>').join('') + '</ol>' +
        (it.table && it.table.length ? ruleTable({ t: 'Het verschil', h: it.th, r: it.table }) : '') +
        (it.x ? '<div class="fb-x">' + it.x + '</div>' : '') +
        '<div class="ct-actions"><span class="ct-score ' + (all ? 'good' : 'bad') + '">' + (all ? 'Alles goed!' : ok.filter(Boolean).length + ' van ' + ok.length + ' goed') + '</span>' +
        '<button class="btn btn-go" type="button" data-act="next">' + (Feedback.final() ? 'Naar de uitslag' : 'Verder') + ' <span class="kbd">&rarr;</span></button></div>';
      if (!all) shake(wrap);
      const t0 = performance.now();
      const go = () => { if (performance.now() - t0 < 300) return; Feedback.go = null; if (S.advance()) setup(); };
      Feedback.go = go;
      $('[data-act="next"]', wrap).focus({ preventScroll: true });
    }
    wrap.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mk != null) { if (live && phase === 'meaning') { mPicks[+b.dataset.mr] = +b.dataset.mk; renderMeaning(); } }
      else if (b.dataset.act === 'mcheck') checkMeaning();
      else if (b.dataset.act === 'tosent') setupSent();
      else if (b.dataset.k != null) choose(+b.dataset.r, +b.dataset.k);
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
        if (phase === 'meaning') {
          if (!live) { if (e.key === 'Enter' || e.key === 'ArrowRight') { setupSent(); e.preventDefault(); } return; }
          if (/^[1-9]$/.test(e.key) && +e.key <= mWords.length) { const r = mPicks.findIndex(p => p == null); if (r >= 0) { mPicks[r] = +e.key - 1; renderMeaning(); } }
          else if (e.key === 'Enter') { checkMeaning(); e.preventDefault(); }
          return;
        }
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
      later(S, () => Speech.say(it.text, 0.85), 250);
    }
    function submit(val) {
      if (!live) return;
      live = false; input.disabled = true;
      const it = S.item();
      const ok = val != null && grade(val, [it.text], NORM), near = val != null && !ok && grade(val, [it.text], Object.assign({ diacritics: true }, NORM));
      if (ok || near) {
        const cheer = S.right(it);
        floatText(wrap, cheer, 'good', wrap.clientWidth / 2 - 30, -10);
        prompt.querySelector('.q-hint').innerHTML = '<b>' + esc(it.text) + '</b>' + (near ? '<div class="ty-note">' + accentHtml(it.text) + '</div>' : '');
        later(S, () => showRight(it, '<b>' + esc(it.text) + '</b>', () => { if (S.advance()) setup(); }, near ? { html: accentHtml(it.text) } : ''), RM ? 150 : 450);
      } else {
        shake(wrap);
        const given = val == null ? '(niet getypt)' : val.trim();
        S.wrong(it, given);
        const m = val ? wordMatch(it.text, val) : null;
        showFeedback('<div class="fb-answer">' + esc(it.text) + '</div>' + sayBtn(it.text) +
          (val ? '<div class="fb-given">Jij: ' + esc(given) + '</div><div class="fb-x fb-where">Woord voor woord (rood = fout of gemist): ' + m.html + (m.extra.length ? '<br>Anders geschreven of te veel: <s>' + m.extra.map(esc).join(', ') + '</s>' : '') + '</div>' : '') +
          (it.focus ? '<div class="fb-x">Let op: ' + esc(it.focus) + '</div>' : '') + (it.en ? '<div class="fb-en fb-en-top">' + esc(it.en) + '</div>' : ''),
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
  // modes: read (Dutch shown), say (English shown, say it in Dutch), opinion (an exam task: bedenktijd, spreektijd, review)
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
      if (it.mode === 'opinion') { examSetup(it); return; } // every opinion task is an exam simulation
      prompt.innerHTML = it.mode === 'read'
        ? '<div class="q">' + esc(it.text) + '</div><div class="q-hint">Lees deze zin hardop voor. ' + sayBtn(it.text, 'Hoe klinkt het?') + '</div>'
        : '<div class="q">' + esc(it.en) + '</div><div class="q-hint">Zeg dit in het Nederlands.</div>';
      wrap.innerHTML = (Rec
        ? '<div class="sp-mic"><button class="btn btn-go sp-btn" type="button" data-act="mic"><span class="sp-dot"></span> Spreek</button><span class="sp-state" aria-live="polite">Druk op Spreek en praat.</span></div>'
        : '<p class="hc-note">Je browser ondersteunt geen spraakherkenning (probeer Chrome, Edge of Safari). Typ wat je zou zeggen:</p>') +
        '<form class="bs-form ty-form sp-form"' + (Rec ? ' hidden' : '') + '><input type="text" autocomplete="off" spellcheck="false" maxlength="400" placeholder="Wat je zei..."><button class="btn" type="submit">Check</button></form>' +
        '<div class="sp-heard"></div>' +
        '<div class="ty-actions">' + (Rec ? '<button class="btn btn-ghost btn-small" type="button" data-act="type">Liever typen</button>' : '') +
        '<button class="btn btn-ghost btn-small" type="button" data-act="skip">Weet ik niet</button></div>';
    }
    // ---- exam simulation: preparation countdown, then a speaking countdown (the mic listens), then the review ----
    let phase = '', tLeft = 0, tick = null, examText = '';
    const fmt = t => { const s = Math.max(0, Math.ceil(t)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    const LINK = ['omdat', 'want', 'daarom', 'dus', 'maar', 'bovendien', 'ten eerste', 'ten tweede', 'ten slotte', 'aan de andere kant', 'kortom', 'hoewel', 'toch', 'eerst', 'daarna', 'uiteindelijk', 'als', 'zodat', 'doordat', 'daardoor', 'volgens mij', 'ik vind', 'ik denk'];
    function examSetup(it) {
      examText = ''; phase = 'prep';
      prompt.innerHTML = '<div class="sp-tag">Spreken ' + esc(it.level || '') + ' &middot; ' + fmt(it.prep) + ' bedenktijd, ' + fmt(it.speak) + ' spreektijd</div>' +
        '<div class="q sp-sit">' + esc(it.stelling).replace(/\n/g, '<br>') + '</div>' + (it.task ? '<div class="q-hint">' + esc(it.task) + '</div>' : '');
      wrap.innerHTML = '<div class="sp-clock"><span class="sp-phase">Bedenktijd</span><b class="sp-time">' + fmt(it.prep) + '</b></div><div class="sp-bar"><i></i></div>' +
        '<div class="sp-heard"></div>' +
        (Rec ? '' : '<p class="hc-note">Je browser kan niet meeluisteren (probeer Chrome, Edge of Safari). Spreek hardop en typ daarna kort wat je zei, of typ meteen:</p><textarea class="sp-type" rows="4" placeholder="Wat je zei..."></textarea>') +
        '<div class="ty-actions"><button class="btn btn-small" type="button" data-act="go">Ik ben klaar, begin met spreken</button></div>';
      runClock(it.prep, () => examSpeak(it));
    }
    function runClock(sec, done) {
      clearInterval(tick); tLeft = sec;
      let start = Date.now(), last = start;
      const timeEl = $('.sp-time', wrap), bar = $('.sp-bar i', wrap);
      const step = () => {
        const now = Date.now();
        if (Pause.on) start += now - last; // the rule sheet is open: the clock waits
        last = now;
        tLeft = sec - (now - start) / 1000;
        if (timeEl) timeEl.textContent = fmt(Math.max(0, tLeft));
        if (bar) bar.style.width = Math.max(0, tLeft / sec * 100) + '%';
        if (tLeft <= 0) { clearInterval(tick); done(); }
      };
      step(); tick = setInterval(step, 250);
    }
    function examSpeak(it) {
      if (!live || phase !== 'prep') return;
      phase = 'speak';
      $('.sp-phase', wrap).textContent = 'Spreek nu';
      wrap.classList.add('sp-speaking');
      $('.ty-actions', wrap).innerHTML = '<button class="btn btn-small" type="button" data-act="finish">Klaar met spreken</button>';
      if (Rec) examListen();
      else { const t = $('.sp-type', wrap); if (t) t.focus(); }
      runClock(it.speak, () => examReview(it));
    }
    function examListen() {
      rec = new Rec(); rec.lang = 'nl-NL'; rec.interimResults = true; rec.continuous = true;
      let interim = '', fatal = false;
      const show = () => { $('.sp-heard', wrap).innerHTML = '<span class="sp-lab">Ik hoor:</span> ' + esc((examText + ' ' + interim).trim() || '...'); };
      rec.onresult = e => {
        interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) examText += ' ' + e.results[i][0].transcript; else interim += e.results[i][0].transcript;
        }
        show();
      };
      rec.onerror = e => { if (/not-allowed|service-not-allowed|audio-capture|network/.test(e.error)) fatal = true; if (/not-allowed/.test(e.error)) $('.sp-heard', wrap).innerHTML = '<span class="hc-note">Geef de browser toegang tot je microfoon. Spreek gewoon door; na de tijd zie je het voorbeeldantwoord.</span>'; };
      // the recognizer stops after a silence: start again while the speaking time runs
      rec.onend = () => { rec = null; if (live && phase === 'speak' && !fatal) { try { examListen(); } catch (err) { /* no restart */ } } };
      try { rec.start(); } catch (err) { /* already running */ }
      show();
    }
    function examReview(it) {
      if (!live || phase === 'review') return;
      phase = 'review'; clearInterval(tick); hush();
      wrap.classList.remove('sp-speaking');
      const typed = $('.sp-type', wrap);
      const said = (examText + ' ' + (typed ? typed.value : '')).replace(/\s+/g, ' ').trim();
      heard = said;
      const n = said ? said.split(' ').length : 0, low = ' ' + said.toLowerCase() + ' ';
      const links = LINK.filter(w => low.includes(' ' + w + ' '));
      const used = (it.zinnen || []).filter(z => normalizeAnswer(said, NORM).includes(normalizeAnswer(z.replace(/\.\.\.|…/g, ''), NORM).trim()));
      $('.sp-phase', wrap).textContent = 'Klaar'; $('.sp-time', wrap).textContent = '';
      $('.sp-heard', wrap).innerHTML =
        '<div class="sp-said"><span class="sp-lab">Jij zei:</span> ' + (said ? esc(said) : '<i>(niets gehoord)</i>') + '</div>' +
        '<ul class="sp-stats"><li class="' + (n >= it.min ? 'ok' : 'no') + '"><b>' + n + '</b> woorden (doel: ' + it.min + ' of meer)</li>' +
        '<li class="' + (links.length >= 2 ? 'ok' : 'no') + '">Verbindingswoorden: ' + (links.length ? links.map(esc).join(', ') : 'geen') + '</li></ul>' +
        '<div class="sp-check"><span class="sp-lab">Check jezelf: zat dit erin?</span>' + (it.points || []).map((p, i) => '<label><input type="checkbox" data-pt="' + i + '"> ' + esc(p) + '</label>').join('') + '</div>' +
        (it.zinnen && it.zinnen.length ? '<div class="sp-phr"><span class="sp-lab">Handige zinnen:</span> ' + it.zinnen.map((z, zi) => '<span class="chip' + (used.includes(z) ? ' on' : '') + '">' + esc(z) + ((it.zinnen_en || [])[zi] ? ' <small class="en-sm">' + esc(it.zinnen_en[zi]) + '</small>' : '') + '</span>').join('') + '</div>' : '') +
        '<div class="sp-model"><span class="sp-lab">Voorbeeldantwoord:</span> ' + esc(it.voorbeeld || '') + ' ' + sayBtn(it.voorbeeld || '') + enDetails(it.voorbeeld_en) + '</div>' +
        ((it.stelling_en || it.task_en) ? enDetails([it.stelling_en, it.task_en].filter(Boolean).join(' '), 'De opdracht in het Engels') : '');
      $('.ty-actions', wrap).innerHTML = '<button class="btn btn-go btn-small" type="button" data-act="good">Gelukt</button><button class="btn btn-ghost btn-small" type="button" data-act="again">Nog oefenen</button>';
    }
    function listen() {
      if (!Rec || !live) return;
      if (rec) { rec.stop(); return; }
      rec = new Rec(); rec.lang = 'nl-NL'; rec.interimResults = true; rec.continuous = false;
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
      try { rec.start(); } catch (err) { rec = null; btn.classList.remove('on'); state.textContent = ''; }
    }
    // stop listening without the recognizer reporting back (after Weet ik niet, Klaar or a typed answer)
    function hush() { if (rec) { rec.onend = null; rec.onresult = null; rec.abort(); rec = null; const b = $('[data-act="mic"]', wrap); if (b) b.classList.remove('on'); } }
    function evaluate(said) {
      if (!live) return; // this question was already answered
      const it = S.item();
      heard = said;
      const best = targets(it).map(t => ({ t, m: wordMatch(t, said) })).sort((a, b) => b.m.ratio - a.m.ratio)[0];
      const pct = Math.round(best.m.ratio * 100);
      live = false;
      if (best.m.ratio >= 0.85) {
        const cheer = S.right(it);
        floatText(wrap, cheer, 'good', wrap.clientWidth / 2 - 30, -10);
        $('.sp-heard', wrap).innerHTML = '<span class="sp-lab">Ik hoorde:</span> ' + esc(said) + '<div class="sp-res good">' + pct + '% van de woorden goed: ' + best.m.html + '</div>';
        later(S, () => showRight(it, '<b>' + esc(best.t) + '</b>', () => { if (S.advance()) setup(); }, pct < 100 ? pct + '% van de woorden goed' : ''), RM ? 300 : 900);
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
      if (act === 'go') { clearInterval(tick); examSpeak(it); return; }
      if (act === 'finish') { examReview(it); return; }
      if ((act === 'good' || act === 'again') && live && phase === 'review') {
        live = false; phase = '';
        if (act === 'good') S.right(it); else S.wrong(it, heard || null, true); // your own check: no heart
        if (S.advance()) setup(); return;
      }
      if (act === 'mic') listen();
      else if (act === 'type') { const f = $('.sp-form', wrap); f.hidden = false; $('input', f).focus(); }
      else if (act === 'skip' && live) { hush(); live = false; S.wrong(it, null); const t = targets(it)[0]; showFeedback('<div class="fb-answer">' + esc(t) + '</div>' + sayBtn(t), () => { if (S.advance()) setup(); }); }
    });
    wrap.addEventListener('submit', e => { e.preventDefault(); const v = $('.sp-form input', wrap).value.trim(); if (v && live) { hush(); evaluate(v); } });
    setup();
    return { key() {}, stop() { live = false; clearInterval(tick); phase = ''; if (rec) { rec.onend = null; rec.abort(); rec = null; } } };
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
      // after an answer: the translation of the text (once per text) and of this question
      const art = $('.rd-text', wrap);
      if (it.text_en && art && !$('.rd-en', art)) art.insertAdjacentHTML('beforeend', '<details class="en-det rd-en"><summary>Vertaling van de tekst (English)</summary>' + it.text_en.split(/\n\s*\n/).map((p, k) => '<p><span class="rd-n">' + (k + 1) + '</span>' + esc(p) + '</p>').join('') + '</details>');
      const qEn = it.q_en ? '<div class="fb-en">' + esc(it.q_en) + (it.a_en ? ' <b>' + esc(it.a_en) + '</b>' : '') + '</div>' : '';
      if (opts[i] === it.a) {
        S.right(it);
        later(S, () => showRight(it, esc(it.a) + qEn, () => { if (S.advance()) setup(); }), RM ? 150 : 400);
      } else {
        btns[i].classList.add('bad');
        S.wrong(it, opts[i]);
        later(S, () => showFeedback('<div class="fb-answer">' + esc(it.a) + '</div>' + qEn + '<div class="fb-given">Jij: <s>' + esc(opts[i]) + '</s></div>' + (it.x ? '<div class="fb-x">' + it.x + '</div>' : ''), () => { if (S.advance()) setup(); }), 400);
      }
    }
    wrap.addEventListener('click', e => { const b = e.target.closest('.rd-opt'); if (b) choose(+b.dataset.i); });
    setup();
    return { key(e) { if (/^[1-9]$/.test(e.key)) choose(+e.key - 1); }, stop() {} };
  }

  // ======================================================================
  // OPDRACHT: a free B2 exam task (schrijven, or spreken practised by typing). Live help while you type:
  // the target words light up when you use them, word count, linking words; sentence starters on request.
  // Then a checklist of the task points, the model answer, and you say yourself how it went.
  // Your last text per task is kept (games.opdrachten), so you can improve it next time.
  // ======================================================================
  const LINKERS = ['want', 'omdat', 'doordat', 'daarom', 'daardoor', 'bovendien', 'echter', 'hoewel', 'toch', 'dus', 'kortom', 'ten eerste', 'ten tweede',
    'ten slotte', 'enerzijds', 'anderzijds', 'aan de ene kant', 'aan de andere kant', 'zodat', 'terwijl', 'nadat', 'voordat', 'uiteindelijk', 'daarnaast',
    'volgens mij', 'als ik jou was', 'opvallend is', 'tot slot', 'al met al', 'maar', 'toen'];
  function opdracht(S, field, prompt) {
    const wrap = el('div', 'op-wrap');
    field.appendChild(wrap);
    let live = false;
    const saved = () => store.get('games.opdrachten', {});
    const wordCount = t => (t.trim().match(/[\p{L}\d'-]+/gu) || []).length;
    const used = (w, t) => { try { return new RegExp(w.re, 'iu').test(t); } catch (e) { return false; } };
    const linkersIn = t => { const low = ' ' + t.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ') + ' '; return LINKERS.filter(l => low.includes(' ' + l + ' ')); };
    function setup() {
      const it = S.item();
      live = true;
      const tag = it.type === 'spreken' ? 'Spreken: typ wat je zou zeggen' : 'Schrijven';
      prompt.innerHTML = '<div class="op-tag op-' + esc(it.type) + '">' + tag + '</div><div class="q op-title">' + esc(it.title) + '</div>' +
        '<p class="op-q">' + esc(it.q) + '</p><ul class="op-points">' + it.points.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul>' +
        (it.q_en ? enDetails(it.q_en + ((it.points_en || []).length ? '\n' + it.points_en.map(p => '- ' + p).join('\n') : ''), 'De opdracht in het Engels') : '');
      const prev = saved()[it.key];
      wrap.innerHTML =
        '<div class="op-words"><span class="op-h">Gebruik er minstens 3:</span>' + it.words.map((w, i) => w.extra ? '' : '<span class="op-w" data-w="' + i + '"' + (w.en ? ' title="' + esc(w.en) + '"' : '') + '>' + esc(w.w) + (w.en ? ' <small>' + esc(String(w.en).split(' / ')[0]) + '</small>' : '') + '</span>').join('') + '</div>' +
        (it.words.some(w => w.extra) ? '<div class="op-words"><span class="op-h">Bonuswoorden:</span>' + it.words.map((w, i) => w.extra ? '<span class="op-w op-w-x" data-w="' + i + '" title="' + esc(w.en) + '">' + esc(w.w) + ' <small>' + esc(String(w.en).split(' / ')[0]) + '</small></span>' : '').join('') + '</div>' : '') +
        '<textarea class="op-text" rows="9" spellcheck="false" autocapitalize="sentences" placeholder="' + (it.type === 'spreken' ? 'Typ wat je zou zeggen, in hele zinnen...' : 'Typ je tekst...') + '"></textarea>' +
        '<div class="op-meter"><span class="op-count">0 / ' + it.min + ' woorden</span><span class="op-link">0 signaalwoorden</span></div>' +
        '<div class="op-btns"><button type="button" class="btn btn-ghost btn-small" data-act="start">Hulp: zinsbegin</button>' +
        (prev ? '<button type="button" class="btn btn-ghost btn-small" data-act="prev">Mijn vorige versie</button>' : '') +
        '<button type="button" class="btn btn-go" data-act="done">Klaar: vergelijk</button></div><div class="op-help" hidden></div>';
      const ta = $('.op-text', wrap);
      ta.addEventListener('input', meter);
      ta.focus({ preventScroll: true });
    }
    function meter() {
      const it = S.item(), t = $('.op-text', wrap).value, n = wordCount(t), ls = linkersIn(t);
      it.words.forEach((w, i) => $('[data-w="' + i + '"]', wrap).classList.toggle('on', used(w, t)));
      const c = $('.op-count', wrap);
      c.textContent = n + ' / ' + it.min + ' woorden'; c.classList.toggle('ok', n >= it.min);
      const l = $('.op-link', wrap);
      l.textContent = ls.length + ' signaalwoord' + (ls.length === 1 ? '' : 'en') + (ls.length ? ': ' + ls.join(', ') : ''); l.classList.toggle('ok', ls.length >= 3);
    }
    function help(kind) {
      const it = S.item(), box = $('.op-help', wrap);
      box.hidden = false;
      box.innerHTML = kind === 'prev'
        ? '<b>Je vorige versie</b> (tik om hem in je tekst te zetten):<div class="op-prev" role="button" tabindex="0">' + esc(saved()[it.key]).replace(/\n/g, '<br>') + '</div>'
        : '<b>Zinsbegin</b> (tik om toe te voegen):<div class="op-starts">' + it.starters.map((s, i) => '<button type="button" class="chip" data-s="' + i + '">' + esc(s) + ((it.starters_en || [])[i] ? ' <small class="en-sm">' + esc(it.starters_en[i]) + '</small>' : '') + '</button>').join('') + '</div>';
    }
    function addText(t) {
      const ta = $('.op-text', wrap);
      ta.value = ta.value + (ta.value && !/\s$/.test(ta.value) ? ' ' : '') + t + (/[.,:]$/.test(t) && !/\.\.\.$/.test(t) ? '\n' : ' ');
      ta.focus(); meter();
    }
    function done() {
      if (!live) return;
      const it = S.item(), ta = $('.op-text', wrap), t = ta.value.trim();
      if (!t) { ta.focus(); return; }
      live = false;
      const all = saved(); all[it.key] = t; store.set('games.opdrachten', all);
      const n = wordCount(t), core = it.words.filter(w => !w.extra), hit = core.filter(w => used(w, t)), bonus = it.words.filter(w => w.extra && used(w, t)), ls = linkersIn(t);
      ta.readOnly = true;
      $('.op-btns', wrap).remove(); $('.op-help', wrap).remove();
      wrap.insertAdjacentHTML('beforeend', '<div class="op-review">' +
        '<div class="op-stats"><span class="' + (n >= it.min ? 'ok' : 'no') + '">' + n + ' woorden (doel ' + it.min + ')</span>' +
        '<span class="' + (hit.length >= 3 ? 'ok' : 'no') + '">' + hit.length + ' van ' + core.length + ' woorden gebruikt</span>' +
        (it.words.length > core.length ? '<span class="' + (bonus.length ? 'ok' : '') + '">' + bonus.length + ' bonuswoord' + (bonus.length === 1 ? '' : 'en') + '</span>' : '') +
        '<span class="' + (ls.length >= 3 ? 'ok' : 'no') + '">' + ls.length + ' signaalwoorden</span></div>' +
        '<p class="op-h">Heb je alles gedaan? Vink af:</p><ul class="op-check">' + it.points.map((p, i) => '<li><label><input type="checkbox" data-c="' + i + '"> ' + esc(p) + '</label></li>').join('') + '</ul>' +
        '<details class="op-model" open><summary>Voorbeeldantwoord ' + sayBtn(it.model, 'Luister') + '</summary><div class="op-model-t">' + esc(it.model).replace(/\n/g, '<br>') + '</div>' + enDetails(it.model_en) + '</details>' +
        (it.x ? '<div class="fb-x">' + it.x + '</div>' : '') +
        '<p class="op-h">Vergelijk je tekst met het voorbeeld. Hoe ging het?</p>' +
        '<div class="op-btns"><button type="button" class="btn btn-go" data-act="good">Goed gelukt <span class="kbd">1</span></button>' +
        '<button type="button" class="btn btn-ghost" data-act="again">Nog oefenen <span class="kbd">2</span></button></div></div>');
    }
    function mark(ok) {
      const it = S.item();
      if (!$('.op-review', wrap) || wrap.dataset.marked === S.i + '') return;
      wrap.dataset.marked = S.i + '';
      if (ok) S.right(it); else S.wrong(it, null, true);
      if (S.advance()) setup();
    }
    wrap.addEventListener('click', e => {
      const s = e.target.closest('[data-s]'); if (s) { addText(S.item().starters[+s.dataset.s]); return; }
      if (e.target.closest('.op-prev')) { const ta = $('.op-text', wrap); ta.value = saved()[S.item().key] || ''; ta.focus(); meter(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'start' || a === 'prev') help(a);
      else if (a === 'done') done();
      else if (a === 'good' || a === 'again') mark(a === 'good');
    });
    setup();
    return {
      key(e) {
        if (e.target.tagName === 'TEXTAREA') return;
        if ($('.op-review', wrap) && e.key === '1') mark(true);
        else if ($('.op-review', wrap) && e.key === '2') mark(false);
      },
      stop() {},
    };
  }

  // Every engine with what the rest of the Speelhal needs to know about it:
  // how (the help line under the game), round (questions per round), hard (offers the Zwaar mode, which plays with typ)
  global.SpeelhalEngines = {
    runner: { mount: runner, round: 15, hard: true, how: 'Tik op het goede poortje of druk 1, 2 of 3: je kiest meteen. Toetsenbord: pijltje omhoog/omlaag wisselt van baan, rechts rent meteen door het poortje, links stapt terug voor meer bedenktijd.' },
    bomb: { mount: bomb, round: 12, hard: true, how: 'Kies het goede antwoord voordat de lont op is. Tik, klik of druk 1 tot 5.' },
    boss: { mount: boss, round: 15, hard: false, how: 'Typ het antwoord en druk Enter. Een fout? Dan zie je meteen de goede vorm en waarom.' },
    build: { mount: build, round: 8, hard: true, how: 'Klik de blokjes in de goede volgorde (of druk 1 tot 9). Backspace = terug.' },
    contrast: { mount: contrast, round: 6, hard: true, how: 'Eerst de betekenissen: kies bij elke betekenis het woord. Dan de zinnen: kies voor elke zin het goede woord (tik, of druk 1 tot 3 voor de eerste lege zin) en druk op Check. Daarna zie je de zinnen naast elkaar met het verschil in een tabel.' },
    typ: { mount: typ, round: 10, hard: false, how: 'Zwaar: geen keuzes en geen blokjes. Typ het Nederlands en druk Enter. Hoofdletters en leestekens tellen niet, spelling wel. Vast? Hint geeft je eerst de keuzes of de woorden, daarna de helft van elk woord.' },
    dictee: { mount: dictee, round: 8, hard: false, how: 'Luister naar de zin (Luister, of Langzaam) en typ wat je hoort. Hoofdletters en leestekens tellen niet, spelling wel.' },
    spreek: { mount: spreek, round: 6, hard: false, how: 'Druk op de microfoon en spreek de zin in. Je browser zet je stem om in tekst; daarna zie je welke woorden goed waren. Werkt in Chrome, Edge en Safari.' },
    opdracht: { mount: opdracht, round: 2, hard: false, how: 'Typ je tekst. De woorden lichten op als je ze gebruikt; Hulp geeft je een zinsbegin. Daarna vergelijk je met het voorbeeld en zeg je zelf hoe het ging (Nog oefenen kost geen hartje).' },
    lezen: { mount: lezen, round: 8, hard: false, how: 'Lees de tekst en kies het goede antwoord. Er is geen tijdslimiet: lees rustig.' },
  };
})(window);
