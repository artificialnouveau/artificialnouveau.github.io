// Dutchmaxxing Speelhal: Samen spelen. Group games on one phone or laptop, no scores saved:
// 30 seconden (explain words to your team), Werkwoordbom (pass the phone, say the verb forms),
// Zinnenmaker (one sentence in the past tense with three cards).
// Words come from the Op Niveau chapters you pick (vocabulary.json tags op-niveau-h<n>...);
// irregular verbs from the Op Niveau lists in games-banks.js (H3, H4), otherwise strong verbs from verbs.json.
(function (global) {
  'use strict';
  const { esc, ONREG_OP_NIVEAU } = global.SpeelhalBanks;
  const { Sound } = global.SpeelhalKit;
  const $ = (s, r) => (r || document).querySelector(s);
  const shuffleA = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickN = (a, n) => shuffleA(a).slice(0, n);
  const PREPS = ['op', 'aan', 'van', 'met', 'voor', 'over', 'in', 'naar', 'om', 'bij', 'tegen', 'uit', 'tot', 'onder'];
  const CHAPTERS = [[1, 'Positief'], [2, 'Sociaal'], [3, 'Progressief'], [4, 'Internationaal'], [5, 'Creatief'], [0, 'Alle woorden uit je woordenlijst']];

  const GAMES = [
    { id: 'dertig', title: '30 seconden', who: '2 teams', sub: 'Eén speler legt 5 woorden uit in het Nederlands, zonder het woord zelf te zeggen en zonder Engels. Het team raadt. 5 rondes per team.' },
    { id: 'bom', title: 'Werkwoordbom', who: 'In een kring', sub: 'Zeg het imperfectum en het perfectum (kiezen: koos, heeft gekozen) en geef de telefoon door. Wie hem heeft als de bom ontploft, maakt een zin met dat werkwoord.' },
    { id: 'zinnen', title: 'Zinnenmaker', who: 'Om de beurt', sub: 'Drie kaarten: een werkwoord met voorzetsel, een onregelmatig werkwoord en een woord uit het hoofdstuk. Maak er in 60 seconden één zin of kort verhaal van in de verleden tijd.' },
  ];

  // chapters for the group games, remembered
  const chosen = () => { const c = store.get('games.partyCh', [3, 4]); return Array.isArray(c) && c.length ? c : [3, 4]; };
  const inCh = (v, chs) => chs.includes(0) || (v.tags || []).some(t => chs.some(n => t === 'op-niveau-h' + n || t.startsWith('op-niveau-h' + n + '-')));
  const isPrepTag = t => /^op-niveau-h\d-prep(osities)?$/.test(t);
  function pools(d) {
    const chs = chosen();
    const seen = new Set();
    const mine = d.vocab.filter(v => v.nl && inCh(v, chs) && !seen.has(v.nl) && seen.add(v.nl));
    const words = mine.filter(v => !(v.tags || []).some(isPrepTag) && v.nl.length < 32 && !/\.\.\.|\//.test(v.nl));
    let preps = mine.filter(v => (v.tags || []).some(isPrepTag) && PREPS.includes(v.nl.replace(/[()]/g, '').trim().split(/\s+/).pop()));
    // Alles: also every verb + preposition from the preposition list
    if (chs.includes(0)) preps = preps.concat((d.preps || []).map(p => ({ nl: p.phrase, en: p.en, example: p.example })));
    let verbs = (chs.includes(0) ? Object.values(ONREG_OP_NIVEAU).flat() : chs.flatMap(n => ONREG_OP_NIVEAU[n] || [])).map(([inf, s, p, aux, pp, en, ex]) => ({ inf, s, p, aux, pp, en, ex }));
    if (!verbs.length || chs.includes(0)) verbs = verbs.concat( d.verbs.filter(v => v.level === 'B1' && v.imp_s && !/(de|te)$/.test(v.imp_s) && v.pp && v.pp !== '-')
      .map(v => ({ inf: v.inf, s: v.imp_s, p: v.imp_p, aux: v.aux, pp: v.pp, en: v.en, ex: '' })));
    return { words, preps, verbs, chs };
  }

  // the hub tab: chapter switches and the three games
  function panelHtml() {
    const chs = chosen();
    return '<div class="hub-test pt-intro"><span><b>Samen spelen</b><br>Spelletjes voor een groep, op één telefoon of laptop. Kies de hoofdstukken van Op Niveau; de woorden, voorzetsels en onregelmatige werkwoorden komen daaruit. Scores worden niet bewaard.</span></div>' +
      '<div class="pt-ch"><b>Hoofdstukken:</b> ' + CHAPTERS.map(([n, name]) =>
        '<button type="button" class="chip pt-chip" data-pch="' + n + '" aria-pressed="' + chs.includes(n) + '" title="' + esc(name) + '">' + (n ? 'H' + n : 'Alles') + '</button>').join('') +
      '<span class="pt-ch-note">Alles = je hele woordenlijst, niet alleen Op Niveau. Onregelmatige werkwoorden: de lijsten van H3 en H4, plus (bij Alles of zonder H3/H4) veelgebruikte sterke werkwoorden.</span></div>' +
      '<ul class="sk-list pt-list">' + GAMES.map(g => '<li class="pt-row"><div class="pt-txt"><h3>' + esc(g.title) + ' <span class="pt-who">' + esc(g.who) + '</span></h3><p>' + esc(g.sub) + '</p></div>' +
        '<a class="btn btn-go" href="#/samen/' + g.id + '">Speel</a></li>').join('') + '</ul>';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-pch]'); if (!b) return;
    const n = +b.dataset.pch, c = chosen().slice(), i = c.indexOf(n);
    if (i >= 0) { if (c.length === 1) return; c.splice(i, 1); } else c.push(n);
    store.set('games.partyCh', c.sort());
    b.setAttribute('aria-pressed', i < 0);
  });

  // ---------- timers (stopped when you leave) ----------
  let timers = [];
  function stop() { timers.forEach(t => clearInterval(t)); timers = []; }
  function countdown(sec, elT, onEnd) {
    let left = sec;
    const draw = () => { elT.textContent = left; elT.classList.toggle('low', left <= 5); };
    draw();
    const t = setInterval(() => {
      left--; draw();
      if (left > 0 && left <= 5) Sound.tone([660], 0.06, 'square', 0.04);
      if (left <= 0) { clearInterval(t); Sound.tone([330, 220], 0.25, 'sawtooth', 0.06); onEnd(); }
    }, 1000);
    timers.push(t);
    return () => clearInterval(t);
  }
  const head = title => '<div class="pt-head"><a class="btn btn-small btn-ghost" href="#/">Stop</a><h2>' + esc(title) + '</h2></div>';
  const verbRow = v => esc(v.s) + ' / ' + esc(v.p) + ' &middot; ' + esc(v.aux) + ' ' + esc(v.pp);

  // ---------- 30 seconden ----------
  function dertig(root, P) {
    const T = { score: [0, 0], turn: 0, round: 1, rounds: 5, used: new Set() };
    const teams = () => '<div class="pt-teams">' + [0, 1].map(i => '<div class="pt-team' + (T.turn === i ? ' on' : '') + '">Team ' + (i + 1) + '<b>' + T.score[i] + '</b></div>').join('') + '</div>';
    function ready() {
      if (T.round > T.rounds) {
        const w = T.score[0] === T.score[1] ? 'Gelijkspel!' : 'Team ' + (T.score[0] > T.score[1] ? 1 : 2) + ' wint!';
        root.innerHTML = head('30 seconden') + teams() + '<div class="pt-card pt-center"><p class="pt-big">' + w + '</p>' +
          '<div class="pt-btns"><a class="btn btn-go" href="#/samen/dertig">Nog een keer</a><a class="btn btn-ghost" href="#/">Speelhal</a></div></div>';
        return;
      }
      root.innerHTML = head('30 seconden') + '<p class="pt-sub">Ronde ' + T.round + ' van ' + T.rounds + '</p>' + teams() +
        '<div class="pt-card"><p><b>Team ' + (T.turn + 1) + '</b>: één speler pakt de telefoon. Leg de woorden uit in het Nederlands. Niet het woord zelf zeggen (ook geen deel ervan), geen Engels. Tik een woord aan als je team het raadt.</p>' +
        '<div class="pt-btns"><button type="button" class="btn btn-go" data-pt="go">Start de 30 seconden</button></div></div>';
      $('[data-pt="go"]', root).onclick = play;
    }
    function play() {
      let pool = P.words.filter(v => !T.used.has(v.nl));
      if (pool.length < 5) { T.used.clear(); pool = P.words; }
      const words = pickN(pool, 5);
      words.forEach(w => T.used.add(w.nl));
      let hits = 0;
      root.innerHTML = head('Team ' + (T.turn + 1)) + '<div class="pt-timer" aria-live="off">30</div>' +
        '<ul class="pt-words">' + words.map((w, i) => '<li><button type="button" class="btn pt-word" data-w="' + i + '" aria-pressed="false">' + esc(w.nl) + '</button></li>').join('') + '</ul>' +
        '<div class="pt-btns"><button type="button" class="btn btn-ghost btn-small" data-pt="klaar">Klaar: stop de tijd</button></div>';
      root.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
        const on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', on); hits += on ? 1 : -1;
        if (on) Sound.tone([523, 784], 0.07, 'square', 0.05);
      });
      const done = () => {
        T.score[T.turn] += hits;
        const who = T.turn;
        if (T.turn === 1) T.round++;
        T.turn = 1 - T.turn;
        root.innerHTML = head('Tijd!') + teams() + '<div class="pt-card"><p><b>Team ' + (who + 1) + '</b>: ' + hits + ' punt' + (hits === 1 ? '' : 'en') + '.</p>' +
          '<table class="pt-table"><thead><tr><th>Woord</th><th>Betekenis</th><th>Voorbeeld</th></tr></thead><tbody>' +
          words.map(w => '<tr><td><b>' + esc(w.nl) + '</b></td><td>' + esc(w.en || '') + '</td><td><i>' + esc(w.example || '') + '</i></td></tr>').join('') + '</tbody></table>' +
          '<div class="pt-btns"><button type="button" class="btn btn-go" data-pt="next">Volgend team</button></div></div>';
        $('[data-pt="next"]', root).onclick = ready;
      };
      const halt = countdown(30, $('.pt-timer', root), done);
      $('[data-pt="klaar"]', root).onclick = () => { halt(); done(); };
    }
    ready();
  }

  // ---------- Werkwoordbom ----------
  function bom(root, P) {
    function ready() {
      root.innerHTML = head('Werkwoordbom') + '<div class="pt-card"><ol class="pt-rules">' +
        '<li>Ga in een kring zitten. De bom tikt een geheime tijd, tussen 20 en 50 seconden.</li>' +
        '<li>Je ziet een werkwoord. Zeg hardop het <b>imperfectum</b> en het <b>perfectum</b>: <i>kiezen: koos, heeft gekozen</i>.</li>' +
        '<li>Twijfel je of de groep? Tik <b>Check</b>. Goed? Tik <b>Doorgeven</b> en geef de telefoon aan de volgende.</li>' +
        '<li>Wie de telefoon heeft als de bom ontploft, maakt een zin in de verleden tijd met dat werkwoord.</li></ol>' +
        '<div class="pt-btns"><button type="button" class="btn btn-go" data-pt="go">Start de bom</button></div></div>';
      $('[data-pt="go"]', root).onclick = play;
    }
    function play() {
      const verbs = shuffleA(P.verbs);
      let i = 0;
      const cur = () => verbs[i % verbs.length];
      const draw = () => {
        const v = cur();
        root.innerHTML = head('Werkwoordbom') + '<div class="pt-card pt-center pt-bomb"><span class="pt-tick">tik ... tik ...</span>' +
          '<div class="pt-inf">' + esc(v.inf) + '</div><div class="pt-en">' + esc(v.en || '') + '</div>' +
          '<div class="pt-check" hidden>' + verbRow(v) + '</div>' +
          '<div class="pt-btns"><button type="button" class="btn" data-pt="check">Check</button><button type="button" class="btn btn-go" data-pt="pass">Doorgeven</button></div></div>';
        $('[data-pt="check"]', root).onclick = () => { $('.pt-check', root).hidden = false; };
        $('[data-pt="pass"]', root).onclick = () => { i++; draw(); };
      };
      draw();
      const total = 20 + (Math.random() * 31 | 0);
      let ticks = 0;
      const t = setInterval(() => {
        ticks++;
        const left = total - ticks;
        Sound.tone([left < 6 ? 1100 : 800], 0.04, 'square', 0.03);
        if (left > 0) return;
        clearInterval(t);
        Sound.tone([180, 120, 70], 0.3, 'sawtooth', 0.08);
        const v = cur();
        root.innerHTML = head('Werkwoordbom') + '<div class="pt-card pt-center pt-boom"><p class="pt-big">BOEM!</p>' +
          '<p>Wie heeft de telefoon? Maak een zin in de verleden tijd met <b>' + esc(v.inf) + '</b>.</p><p>' + verbRow(v) + '</p>' + (v.ex ? '<p><i>' + esc(v.ex) + '</i></p>' : '') +
          '<div class="pt-btns"><button type="button" class="btn btn-go" data-pt="again">Nog een keer</button><a class="btn btn-ghost" href="#/">Speelhal</a></div></div>';
        $('[data-pt="again"]', root).onclick = play;
      }, 1000);
      timers.push(t);
    }
    ready();
  }

  // ---------- Zinnenmaker ----------
  function zinnen(root, P) {
    function draw() {
      stop();
      const a = P.preps.length ? pickN(P.preps, 1)[0] : null, b = pickN(P.verbs, 1)[0], c = pickN(P.words, 1)[0];
      root.innerHTML = head('Zinnenmaker') +
        '<p class="pt-sub">Maak één zin (of 2 à 3 zinnen) in de <b>verleden tijd</b> met alle kaarten. De groep beslist of het klopt. Gelukt binnen de tijd: 1 punt. Een bijzin erin: 1 punt extra.</p>' +
        '<div class="pt-draw">' +
        (a ? '<div class="pt-card pt-dc pt-red"><span class="pt-tag">Werkwoord + voorzetsel</span><b>' + esc(a.nl) + '</b><span>' + esc(a.en || '') + '</span></div>' : '') +
        '<div class="pt-card pt-dc pt-yellow"><span class="pt-tag">Onregelmatig werkwoord</span><b>' + esc(b.inf) + '</b><span>' + esc(b.en || '') + '</span></div>' +
        '<div class="pt-card pt-dc pt-blue"><span class="pt-tag">Woord</span><b>' + esc(c.nl) + '</b><span>' + esc(c.en || '') + '</span></div></div>' +
        '<div class="pt-timer">60</div>' +
        '<div class="pt-btns"><button type="button" class="btn" data-pt="help">Toon voorbeelden</button><button type="button" class="btn btn-go" data-pt="new">Nieuwe kaarten</button></div>' +
        '<div class="pt-card pt-ex" hidden>' + (a && a.example ? '<p><i>' + esc(a.example) + '</i></p>' : '') + (b.ex ? '<p><i>' + esc(b.ex) + '</i></p>' : '') +
        (c.example ? '<p><i>' + esc(c.example) + '</i></p>' : '') + '<p>' + esc(b.inf) + ': ' + verbRow(b) + '</p></div>';
      countdown(60, $('.pt-timer', root), () => {});
      $('[data-pt="help"]', root).onclick = () => { $('.pt-ex', root).hidden = false; };
      $('[data-pt="new"]', root).onclick = draw;
    }
    draw();
  }

  const RUN = { dertig, bom, zinnen };
  function start(id, data, root) {
    stop();
    const P = pools(data);
    if (!RUN[id]) return false;
    if (!P.words.length || !P.verbs.length) {
      root.innerHTML = head('Samen spelen') + '<div class="pt-card"><p>Voor deze hoofdstukken staan er nog geen woorden in de lijst. Kies andere hoofdstukken onder Samen spelen.</p></div>';
      return true;
    }
    RUN[id](root, P);
    return true;
  }

  global.SpeelhalParty = { GAMES, panelHtml, start, stop };
})(window);
