// Dutchmaxxing Speelhal: sessions, the hub (topic list and Werk hieraan), the router, card rounds and tests (#/kaart, #/toets),
// the rules pages (#/regels).
// Items come from core/games-banks.js, engines from core/games-engines.js, shared pieces from core/games-kit.js.
(function () {
  'use strict';
  const { GAMES, QUICK_DRILLS, loadAll, esc, itemsFor, allItems, lemmaOf } = window.SpeelhalBanks;
  const { Sound, Misses, Patterns, answerHtml, dayKey, Stats, blob, Pause, Feedback, ruleTable, Speech } = window.SpeelhalKit;
  const ENGINES = window.SpeelhalEngines;
  const hasHard = g => ENGINES[g.engine].hard && g.topics.some(t => !t.noHard);
  // Zwaar only for sentence topics: a topic of single words or forms has noHard (see NO_HARD in games-banks.js)
  const modeNoHard = (g, mode) => String(mode || '').split('+').some(m => (g.topics.find(t => t.id === m) || {}).noHard);
  const $ = (s, r) => (r || document).querySelector(s);

  // ---------- session ----------
  let current = null; // { S, engine }

  function Session(game, items, mode) {
    this.game = game; this.items = items; this.mode = mode;
    this.i = 0; this.streak = 0; this.bestStreak = 0;
    this.maxHearts = 0; this.hearts = Infinity; this.correct = 0; this.log = []; // no lives: every round runs to the end
    this.rid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.histDone = new Set(); // questions already counted in this round's history (only the first answer counts)
  }
  Session.prototype.item = function () { const it = this.items[this.i]; if (it && !it._en) enPrep(it); return it; };
  // The English of a question stands in one place, the line under it (#qEn, drawn by hud()). A builder that put it inside
  // the question (q-verb-en, q-hint, <i>) gets it taken out there, so it is not shown twice.
  const reEsc = t => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const plainText = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  function enPrep(it) {
    it._en = true;
    if (typeof it.q !== 'string') return;
    // the sentence English of the verb drills (q-verb-en) becomes the item's en
    if (!it.en) { const m = /<span class="q-verb-en">([\s\S]*?)<\/span>/.exec(it.q); if (m) { it.en = plainText(m[1]); it.q = it.q.replace(m[0], ''); } }
    if (!it.en) return;
    const e = reEsc(esc(it.en));
    it.q = it.q.replace(new RegExp('\\s*(?:<br>)?\\s*<(span class="(?:q-verb-en|q-hint|fb-en|q-en)"|i)>\\s*\\(?' + e + '\\)?\\s*</(?:span|i)>', 'g'), '');
  }
  // no English line when the question is the English itself, or when the English holds the answer (warm, warmer)
  function enLineOf(it) {
    if (!it || !it.en || it.kind === 'set' || it.kind === 'opdracht') return '';
    const en = String(it.en).trim(), q = plainText(it.q).toLowerCase();
    if (q.includes(en.toLowerCase().slice(0, 30))) return '';
    const a = String(Array.isArray(it.a) ? it.a[0] : it.a || '').trim();
    if (a && a.length > 2 && new RegExp('(^|[^\\p{L}])' + reEsc(a) + '([^\\p{L}]|$)', 'iu').test(en)) return '';
    return en;
  }
  // Spaced review (games.srs = { 'game|topic|key': { b: box, due: day } }): a question you miss comes back the next day,
  // and every time you then get it right (on or after its day, without a hint) the gap grows: 1, 3, 7, 14, 30, 60 days.
  // After the last gap it is learned and leaves the list. A new mistake starts it over.
  const SRS_GAPS = [1, 3, 7, 14, 30, 60], SRS_ROUND = 20;
  const today = () => { const d = new Date(); return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
  const Review = {
    all() { return store.get('games.srs', {}); },
    id(gid, item) { return gid && item.topicId && item.key && !item.zelf && item.kind !== 'opdracht' ? gid + '|' + item.topicId + '|' + item.key : null; },
    mark(gid, item, ok, helped, hard, given) {
      const id = !hard && this.id(gid, item); if (!id) return;
      const all = this.all(), e = all[id];
      // g: what you answered, d: the day, so the review can show "Vorige keer: ..."
      if (!ok) all[id] = { b: 0, due: today() + SRS_GAPS[0], g: given == null ? '' : String(given).slice(0, 60), d: today() };
      else if (e && !helped && e.due <= today()) {
        if (e.b + 1 >= SRS_GAPS.length) delete all[id]; else all[id] = Object.assign({}, e, { b: e.b + 1, due: today() + SRS_GAPS[e.b + 1] });
      } else return;
      store.set('games.srs', all);
    },
    due(day) { const all = this.all(), t = day == null ? today() : day; return Object.keys(all).filter(k => all[k].due <= t).sort((a, b) => all[a].due - all[b].due); },
    drop(ids) { const all = this.all(); ids.forEach(k => delete all[k]); store.set('games.srs', all); },
    clear() { store.set('games.srs', {}); },
  };
  // word list cards: which words you have had this cycle (games.cover = { slug: { keys: [...], total } })
  const Cover = {
    get(slug) { return store.get('games.cover', {})[slug] || { keys: [], total: 0 }; },
    set(slug, c) { const all = store.get('games.cover', {}); all[slug] = c; store.set('games.cover', all); },
    mark(slug, key) { const c = this.get(slug); if (!c.keys.includes(key)) { c.keys.push(key); this.set(slug, c); } },
  };
  // how well you know each word (games.wordlvl = { key: n }): +1 for a right answer without a hint, back to 0 after a mistake.
  // 0-1: choose (and spell); 2-3: type it, with a hint if you want; 4+: type it, no hint (zit erin)
  const WORD_TYPE = 2, WORD_KNOWN = 4, CARD_ROUND = 20, NEW_N = CARD_ROUND / 2, COVER_ROUND = CARD_ROUND; // every round: 20 questions, 10 new and 10 to repeat
  const WordLvl = {
    all() { return store.get('games.wordlvl', {}); },
    get(k) { return this.all()[k]; },
    mark(k, ok, helped) { const a = this.all(), n = a[k] || 0; a[k] = ok ? (helped ? n : Math.min(n + 1, 9)) : 0; store.set('games.wordlvl', a); },
  };
  // per question, one result per round (games.itemhist = { key: '101' }, the last 3 rounds it came up in, oldest first):
  // only the first answer in a round counts, and a right answer with a hint is not counted. For the card tracker.
  const ItemHist = {
    all() { return store.get('games.itemhist', {}); },
    mark(S, k, ok) {
      if (!k || S.histDone.has(k)) return;
      S.histDone.add(k);
      const a = this.all(); a[k] = ((a[k] || '') + (ok ? '1' : '0')).slice(-3); store.set('games.itemhist', a);
    },
  };
  // new words come in the book's frequency order: vet (top 2000) first, then cursief, then normaal
  const FREQ_LEGEND = '<p class="sk-cover fq-legend">Zoals in het boek: <b class="fq-w fq-vet">vet</b> = top 2000, <i class="fq-w fq-cursief">cursief</i> = 2000 tot 5000, <span class="fq-w fq-normaal">normaal</span> = minder vaak. Nieuwe woorden komen in die volgorde.</p>';
  const FREQ_ORDER = it => ({ vet: 0, cursief: 1, normaal: 2 })[(it.pair || {}).freq] ?? 1;
  const isWordItem = it => !!(it.grad || it.zelfWord || it.kind === 'pair' || (it.kind === 'write' && it.pair));
  // a word you picked right twice comes as a typed question from now on (same question, you type the answer)
  function promoteWord(it) {
    if (!it.grad || !it.pair || it.noPromote || (WordLvl.get(it.key) || 0) < WORD_TYPE) return it;
    const p = { eng: 'typ', promoted: true, noHint: WordLvl.get(it.key) >= WORD_KNOWN };
    // the sentence needs another form than the dictionary one: type both (gebruiken, gebruik), the sentence filled in after
    if (it.both) { const B = window.SpeelhalBanks; Object.assign(p, { kind: 'write', html: true, a: B.bothAnswers(it.both[0], [it.both[1]]), show: it.both.join(', '), hint: B.BOTH_HINT, placeholder: 'basisvorm, vorm in de zin', spell: null }); }
    else if (it.typeHint) p.hint = it.typeHint;
    return Object.assign({}, it, p);
  }
  // returns the cheer to float over the game: Goed! or a streak
  // helped: right with a hint (Zwaar), so a saved mistake stays saved until you get it without help
  Session.prototype.right = function (item, helped) {
    this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); this.correct++;
    if (this.cover) Cover.mark(this.cover, item.key);
    if (item.again) helped = true; // right on the second try in this round: good, but the mistake stays saved
    // right on a repeat: the other repeats of it still waiting in this round are dropped (once right is enough)
    if (item.again && item.key) this.items = this.items.filter((it, k) => k <= this.i || !(it.again && it.key === item.key));
    if (isWordItem(item)) WordLvl.mark(item.key, true, helped);
    if (!helped) ItemHist.mark(this, item.key, true);
    this.log.push({ item, ok: true });
    const gid = item.gameId || this.game.id;
    if (!helped) { Misses.clear(gid, item.key); Patterns.improve(gid, item); }
    Review.mark(gid, item, true, helped, this.hard);
    Stats.note(gid, item, true, this.hard, this.rid);
    Sound.good(); hud();
    return this.streak >= 3 ? this.streak + ' op rij!' : 'Goed!';
  };
  // keepHeart: a self-marked "not yet" (word cards) is saved as a mistake but costs no heart
  // opt.spell: the right choice, then a slip while typing it in full: it comes back in this round, but it is not saved as a mistake
  Session.prototype.wrong = function (item, given, keepHeart, opt) {
    opt = opt || {};
    this.streak = 0; if (!keepHeart) this.hearts--;
    if (this.hearts <= 0 && this.outAt == null) this.outAt = this.count().n; // the question where the lives ran out
    if (this.cover) Cover.mark(this.cover, item.key);
    if (isWordItem(item)) WordLvl.mark(item.key, false);
    ItemHist.mark(this, item.key, false);
    const gid = item.gameId || this.game.id;
    const pattern = Patterns.record(GAMES.find(g => g.id === gid) || this.game, item, given);
    this.log.push({ item, ok: false, given, pattern });
    if (!opt.spell && !keepHeart) Review.mark(gid, item, false, false, this.hard, given);
    if (!item.zelf && !opt.spell) Misses.add(gid, item.key); // Nu zelf items are not in the topic lists, so Oefen mijn fouten could not replay them
    Stats.note(gid, item, false, this.hard, this.rid);
    if (!this.game.testKind) { this.lookAlikeNext(item, given); this.again(item); }
    Sound.bad(); hud();
  };
  // A mistake comes back in the same round: about 3 questions later, and once more near the end (wrong again: once more
  // 3 later, at most 3 times). Right on a repeat: the waiting repeats go (see right). Getting it right soon after a mistake is what makes it stick.
  const NO_RETRY = new Set(['opdracht']); // an exam task you check yourself: once is enough
  // a label above the question (Nog een keer, Let op het verschil, Vorige keer: ...): its own field, so q stays the question
  // (read aloud, escaped by typ) and hud() draws it
  const withTag = (it, tag, cls) => Object.assign({}, it, { tag, tagCls: cls });
  Session.prototype.again = function (item) {
    if (!item.key || NO_RETRY.has(engineOf(this, item))) return;
    this.retries = this.retries || {};
    const n = this.retries[item.key] || 0; if (n >= 3) return;
    this.retries[item.key] = n + 1;
    const base = item.againOf || item, copy = () => Object.assign(withTag(base, 'Nog een keer', 'qa-again'), { again: true, extra: true, againOf: base });
    this.items.splice(Math.min(this.i + 4, this.items.length), 0, copy());
    if (!n) this.items.push(copy());
  };
  // You chose a look-alike (lijkt for blijkt): that word is the next question, so you learn the difference right away
  Session.prototype.lookAlikeNext = function (item, given) {
    if (!given || typeof given !== 'string' || NO_RETRY.has(engineOf(this, item))) return;
    const g = given.toLowerCase().trim(), lg = (lemmaOf && lemmaOf(g)) || g;
    this.lookDone = this.lookDone || new Set(); if (this.lookDone.has(lg)) return;
    const word = it => { const p = it.pair || (it.typed && it.typed.pair) || {}; return String(p.nl || '').toLowerCase().replace(/^(de|het|een|zich) /, '').replace(/\s*\(.*\)\s*$/, '').trim(); };
    const ans = it => String(Array.isArray(it.a) ? it.a[0] : it.a || '').toLowerCase().trim();
    const same = it => it.key !== item.key && it.kind !== 'set' && (word(it) && (word(it) === lg || word(it) === g) || ans(it) === g && word(it) !== word(item))
      && (this.mixed || (it.gameId || this.game.id) === (item.gameId || this.game.id)) && engineOf(this, it) === engineOf(this, item);
    const later = this.items.slice(this.i + 1).find(same);
    const found = later || (this.pool || []).find(same) || (this.scope || []).find(same);
    if (!found) return;
    this.lookDone.add(lg);
    if (later) this.items.splice(this.items.indexOf(later), 1); // not twice
    const nx = withTag(found, 'Let op het verschil', 'qa-look'); // not the word itself: that would give the answer away
    if (!later) nx.extra = true; // brought in from outside the round: not counted
    if (!nx.gameId && item.gameId) nx.gameId = item.gameId;
    if (!nx.topicId && item.topicId) nx.topicId = item.topicId;
    this.items.splice(this.i + 1, 0, nx);
  };
  // repeats (extra: Nog een keer, a look-alike from outside the round) are not counted: n is the real question you are on
  Session.prototype.count = function () {
    const real = this.items.filter(it => !it.extra).length;
    if (this.outAt != null) return { n: this.outAt, real }; // lives gone: you stay at the question where they ran out
    return { n: Math.max(1, Math.min(this.items.slice(0, this.i + 1).filter(it => !it.extra).length, real)), real };
  };
  // engines schedule their next question with timers; a session that was left (stopCurrent) never moves on,
  // so a late timer cannot draw an old question over a new game
  Session.prototype.advance = function () {
    if (this.stopped) return false;
    this.i++;
    // lives gone: no new questions, but the repeats of your mistakes still come before the results
    if (this.hearts <= 0) while (this.i < this.items.length && !this.items[this.i].again) this.i++;
    if (this.i >= this.items.length) { endGame(); return false; }
    hud();
    // the next item may need another engine (a card round, or a contrast set in a mix): swap engines and let the new one set up
    if (engineOf(this, this.items[this.i]) !== engineOf(this, this.items[this.i - 1]) ||
      (this.mixed && this.items[this.i].gameId !== this.items[this.i - 1].gameId)) { mountEngine(this); return false; }
    if (this.mixed) cardTitle(this);
    return true;
  };

  Feedback.final = () => { const S = current && current.S; if (!S) return false; const rest = S.items.slice(S.i + 1); return S.hearts <= 0 ? !rest.some(it => it.again) : !rest.length; };
  function hud() {
    if (!current) return;
    const S = current.S;
    // the current streak (3 or more in a row)
    const c = $('#hudCombo');
    c.textContent = S.streak >= 3 ? S.streak + ' op rij' : '';
    c.className = 'hud-combo' + (S.streak >= 3 ? ' on' : '');
    $('#hudHearts').hidden = !S.maxHearts;
    $('#hudHearts').setAttribute('aria-label', S.maxHearts ? S.hearts + ' van ' + S.maxHearts + ' levens' : '');
    $('#hudHearts').innerHTML = Array.from({ length: S.maxHearts }, (_, i) => i).map(i => '<span class="heart' + (i < S.hearts ? '' : ' lost') + '"></span>').join('');
    const cnt = S.count(); $('#hudProg').textContent = cnt.n + '/' + cnt.real;
    const howLine = $('#stageHow'); if (howLine) howLine.hidden = cnt.n > 1; // the instruction once, on the first question
    const it = S.item() || {}, tag = $('#qTag'), enEl = $('#qEn'), en = enLineOf(it);
    enEl.textContent = en; enEl.dataset.mark = it.enMark || ''; enEl.hidden = true; placeEn();
    tag.hidden = !it.tag; tag.textContent = it.tag || ''; tag.className = 'q-again ' + (it.tagCls || '');
    hudTrack(S);
  }

  // the English goes inside the white question box, as its last line; the engines redraw #prompt per question,
  // so it is put back whenever the box changes (#qEn only holds the text)
  function placeEn() {
    const box = $('#prompt'), en = ($('#qEn') || {}).textContent || ''; if (!box) return;
    const old = box.querySelector(':scope > .q-en-in');
    if (!en) { if (old) old.remove(); return; }
    if (old && old.textContent === en && old === box.lastElementChild) return;
    if (old) old.remove();
    if (box.textContent.replace(/\s+/g, ' ').includes(en.replace(/\s+/g, ' ').trim())) return; // the question shows this English already (Zinnenbouwer, verb rows)
    const p = document.createElement('p'); p.className = 'q-en-in';
    const m = markSpan(en, ($('#qEn').dataset || {}).mark || '');
    if (m) { p.append(en.slice(0, m[0])); const u = document.createElement('u'); u.className = 'q-en-mark'; u.textContent = en.slice(m[0], m[1]); p.append(u, en.slice(m[1])); }
    else p.textContent = en;
    box.appendChild(p);
  }
  // where the English of the word stands in the English sentence: the whole meaning, else one of its choices (vivid / lively),
  // a verb without 'to' and in another form (remember: remembered), else nothing
  function markSpan(en, mark) {
    if (!mark || !en) return null;
    const low = en.toLowerCase();
    const alts = String(mark).replace(/\([^)]*\)/g, ' ').split(/\s*[\/,;]\s*|\s+or\s+/).map(t => t.replace(/^(to|a|an|the)\s+/i, '').replace(/\s*(sth|something|someone|sb|so)\.?$/i, '').trim()).filter(t => t.length > 1);
    for (const a of [String(mark).replace(/^(to|a|an|the)\s+/i, '').trim(), ...alts]) {
      const i = low.indexOf(a.toLowerCase());
      if (a.length > 1 && i >= 0 && !/[a-z]/.test(low[i - 1] || '')) { let j = i + a.length; while (/[a-z]/.test(low[j] || '')) j++; return [i, j]; }
    }
    for (const a of alts) {
      if (/\s/.test(a) || a.length < 4) continue;
      const stem = a.toLowerCase().replace(/(e|y)$/, ''), r = new RegExp('\\b' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[a-z]*', 'i').exec(en);
      if (r) return [r.index, r.index + r[0].length];
    }
    return null;
  }
  new MutationObserver(placeEn).observe(document.getElementById('prompt') || document.body, { childList: true });
  function engineOf(S, it) {
    if (it.kind === 'set') return 'contrast';
    if (S.hard && !it.sentences) return 'typ'; // Zwaar: always type (typing a whole argument is not an exercise)
    if (it.eng) return it.eng; // a word with no look-alikes is typed, inside a choice game
    return S.mixed ? it.engine : S.game.engine;
  }
  let liveEngine = null; // the engine on screen, stopped before another mounts (even if current was replaced)
  function mountEngine(S) {
    if (liveEngine) liveEngine.stop();
    const it = S.item(), eng = engineOf(S, it);
    const game = S.mixed ? (GAMES.find(g => g.id === it.gameId) || S.game) : S.game;
    const field = $('#field'), prompt = $('#prompt');
    field.innerHTML = ''; field.className = 'field field-' + eng;
    $('#stage').className = 'stage stage-' + eng;
    // a game may explain itself (game.how) when it plays on its own engine; Zwaar keeps the typ explanation
    let how = game.how && game.engine === eng ? game.how : ENGINES[eng].how;
    if (eng === 'typ' && !S.hard) how = how.replace(/^Zwaar: geen keuzes en geen blokjes\. /, ''); // 'Zwaar' only when it is
    if (it.prep) how = 'Zoals op het examen: lees de situatie, gebruik de bedenktijd, en spreek als de klok op Spreek nu springt. De browser luistert mee. Daarna zie je wat je zei, een checklist en een voorbeeldantwoord.';
    if (it.zelf) how = it.zelfWord ? 'Nu zelf: dezelfde woorden van deze ronde, nu getypt en zonder keuzes.' : 'Nu zelf: bouw de zin zelf, zoals de opdracht zegt. Typ de hele zin en druk Enter. Vast? Hint geeft eerst de eerste letters.';

    $('#stageHow').textContent = how;
    if (S.mixed) cardTitle(S);
    current.engine = liveEngine = ENGINES[eng].mount(S, field, prompt, game);
  }
  // a card round (the only mixed session): the card and the subtopic of this question
  function cardTitle(S) {
    const sub = S.item().topic;
    stageTitle(S.game.title, sub, S.hard);
  }
  // the game name small on top, the topic under it in full (it wraps, never cut off)
  function stageTitle(game, sub, hard) {
    // the name sits in its own span, so a phone can cut a long one to two lines (the whole name is in the tooltip)
    $('#stageTitle').innerHTML = '<small>' + esc(game) + (hard ? ' (zwaar)' : '') + '</small><span class="hud-name">' + esc(sub || game) + '</span>';
    $('#stageTitle').title = sub || game;
  }

  // ---------- screens ----------
  function show(id) { ['hub', 'stage', 'end', 'rules', 'party', 'story'].forEach(s => { $('#' + s).hidden = s !== id; }); window.scrollTo(0, 0); }

  // ---------- hub: topics grouped by what you practise ----------
  // Each row is one skill. Its parts are game topics ('game/topic'); play is the
  // main route; chips play one part. A '+' in a route plays several topics of one game.
  const SKILLS = [
    // Tabs: Woordenschat (vocabulary), Werkwoorden (forms and tenses, modal verbs, zou, passief), Grammatica
    // (voorzetsels, er, signaalwoorden, conjuncties, hun / hen ..., and word order), Examen (the exam skills),
    // Op Niveau (per chapter: Woorden, Werkwoord + voorzetsel, Grammatica). A card is one thing to practise; its parts are the exercises.
    { group: 'Woordenschat', rows: [
      { title: 'Uitdrukkingen en vaste zinnen', sub: 'Uitdrukkingen en kant-en-klare zinnen voor elke dag en voor je mening: Ik ben het ermee eens, iets onder de knie krijgen, Mijn band is lek', parts: ['woordkoppel/uitdrukkingen', 'zinnen/alledaags', 'zinnen/boek', 'zinnen/gesprek', 'zinnen/uitdrukkingen', 'zinnen/tijd', 'zinnen/formeel'] },
      { title: 'Woorden die op elkaar lijken', sub: 'Eén werkwoord met andere voorvoegsels (aankijken, opkijken, nakijken), woorden met bijna dezelfde betekenis (kennen of weten, liggen of leggen, al of nog), en per werkwoordfamilie (gaan, stellen, vallen, plegen, raken ...). Je leert welk woord bij welke situatie past', parts: ['woordfamilies/werkwoorden', 'woordfamilies/verwar', 'woordfamilies/voorvoegsels', 'combinaties/families'] },
      { title: 'Woorden per situatie', byPart: true, sub: 'Kleding (kraag, knoop), uiterlijk (snor, baard), keuken (vaatwasser, afzuigkap), veiligheid, grafieken: om een foto of situatie te beschrijven', parts: ['situaties/kleding', 'situaties/uiterlijk', 'situaties/keuken', 'situaties/huis', 'situaties/lichaam-gezondheid', 'situaties/verkeer', 'situaties/werk-kantoor', 'situaties/veiligheid', 'situaties/school-opleiding', 'situaties/winkel-geld', 'situaties/gemeente-overheid', 'situaties/natuur-weer-milieu', 'situaties/vrije-tijd-sport', 'situaties/media-technologie', 'situaties/gevoel-karakter', 'situaties/praten-overleggen', 'situaties/dagelijks-leven'] },
      { title: 'Cijfers, grafieken en tabellen', sub: 'Optellen, aftrekken, vermenigvuldigen, delen; stijgen, dalen, verdubbelen, de piek, ruim de helft, uit de tabel blijkt dat ...', parts: ['combinaties/rekenen', 'combinaties/grafiek', 'situaties/grafieken-cijfers', 'vervoegen/h4-grafiek'] },
      { title: 'Het hangt ervan af, ik ben het eens', sub: 'It depends en agree: het hangt ervan af, dat ligt eraan, afhankelijk van; het eens zijn met, het eens worden over, akkoord gaan met, instemmen met, afspreken, overeenkomen. Kiezen, zelf typen en zinnen bouwen', parts: ['zinnen/afhangen-eens', 'zinnenbouwer/afhangen-eens'] },
      { title: 'Vaste uitdrukkingen met het en er', sub: 'Het redden, het opgeven, het menen, het druk hebben, het koud hebben, het op prijs stellen; er goed uitzien, erachter komen, er niets aan kunnen doen. Kiezen, zelf typen en zinnen bouwen', parts: ['zinnen/het-er-uitdr', 'zinnenbouwer/het-er-uitdr'] },
      { title: 'Vaste combinaties met ter', sub: 'Ter = te + der (aan de, naar de, voor de): ter plaatse, ter sprake komen, ter attentie van, ter verduidelijking, ter waarde van, ter beschikking stellen; en terecht, terloops. Formeel, veel in brieven en nieuws. Eerst kiezen, dan zelf typen. Ter of ten? Het-woord of geen zelfstandig naamwoord: ten (ten gevolge, ten noorden, ten eerste, heden ten dage). De-woord op -ing of -heid: ter. Ook de andere oude naamvalsvormen: ten einde raad, uit den boze, heden ten dage', parts: ['zinnen/ter', 'zinnen/ter-ten', 'zinnen/oude-naamval'] },
      { title: 'Woordcombinaties', sub: 'Een besluit nemen, een rol spelen; be- / ver- / ont-, -ing en -heid', parts: ['combinaties/collocaties', 'combinaties/woordvorming'] },
      { title: 'De / het', sub: 'Het lidwoord bij elk zelfstandig naamwoord', parts: ['snelrenner/de-het'] },
      { title: 'Meervoud', sub: 'Typ het meervoud: -en of -s, \'s en -ën, de spelling (vriendinnen, bomen, brieven, huizen), -eren (kinderen) en woorden zonder meervoud (het geld)', parts: ['meervoud/regels'] },
      { title: 'Verkleinwoorden', sub: 'Typ het verkleinwoord: -je, -tje, -pje, -etje, -kje (huisje, autootje, boompje, balletje, koninkje); altijd het', parts: ['meervoud/verkleinwoord'] },
    ] },
    { group: 'Werkwoorden', rows: [
      { title: 'Scheidbare werkwoorden', sub: 'De vormen (kwam aan, is aangekomen, om aan te komen) en dezelfde werkwoorden in echte zinnen door elkaar, zodat je ziet waar het deeltje staat: hoofdzin, vraag, bijzin, met een modaal werkwoord, om ... te', parts: ['snelregels/scheidbaar'] },
      { title: 'Imperfectum of participium?', sub: 'Vul het werkwoord in de goede vorm in: las of gelezen, stegen of gestegen. Staat er is, heeft, wordt of werd bij? Dan het participium. Alleen? Dan het imperfectum.', parts: ['vervoegen/vorm'] },
      { title: 'Is of was, zijn of waren?', sub: 'Wij waren moe. Hij is naar huis gegaan. Hij was al vertrokken toen ik kwam. Een beschrijving of een deelwoord, gebeurde het eerder, en werd (toen, steeds)?', parts: ['vervoegen/is-was', 'werkwoordrenner/is-was-werd'] },
      { title: 'Gebiedende wijs', sub: 'Een opdracht of verzoek: Doe het raam dicht. Kom binnen. Wees voorzichtig. Wacht u hier maar.', parts: ['vervoegen/gebiedende-wijs'] },
      { title: 'Werkwoordvormen maken', sub: "De regels met 75 veelgebruikte werkwoorden: zwak (-te / -de, 't kofschip) of sterk (de klinker verandert) of onregelmatig, heeft of is, en d of dt in het presens. Werkte, heeft gewerkt; liep, is gelopen; hij wordt", parts: ['werkwoordrenner/zwak-sterk', 'werkwoordrenner/dt'] }, // about 100 core verbs: the rules, not every verb
      { title: 'Welke tijd gebruik je?', sub: 'Presens, imperfectum, perfectum of plusquamperfectum: kies de tijd die bij de situatie past, gebruik het plusquamperfectum in een zin (toen ik aankwam, was de trein al vertrokken), en de toekomst met zal, gaan of zou', parts: ['werkwoordrenner/welke-tijd', 'werkwoordrenner/h4-tijden', 'vervoegen/h4-imperfectum', 'werkwoordrenner/toekomst', 'werkwoordrenner/voltooid-toekomend', 'werkwoordbaas/plusquamperfectum'], diff: 'werkwoordrenner/tijden-verschil' },
      { title: 'Moet, hoeft of mag', sub: 'Modale werkwoorden: moeten, hoeven (niet ... te), mogen, kunnen, willen. Je hoeft niet = you do not have to; je mag niet = you are not allowed.', parts: ['modalen/modalen'], diff: 'modalen/verschil' },
      { title: 'Te, om te of geen te?', sub: 'Ik probeer te slapen. Ik heb besloten om een andere baan te zoeken. Ik kan niet slapen. Na welke werkwoorden staat te, om te of niets?', parts: ['modalen/te'] },
      { title: 'Wanneer zou?', sub: 'Wat doet zou met de betekenis? De zin met en zonder zou naast elkaar, en zelf kiezen: een wens, als ik ... had (irrealis), onzekere informatie, een advies, beleefd vragen', parts: ['zou/betekenis', 'zou/alle'], diff: 'zou/verschil' },
      { title: 'Zich (wederkerend)', sub: 'Wederkerende werkwoorden: me, je, zich, ons', parts: ['grammatica/zich'] },
      { title: 'Passief', sub: 'Je krijgt een actieve zin en typt de passieve: in alle tijden, met moet / kan / mag, en met er (Er is een fiets gestolen)', parts: ['passief/worden-zijn', 'passief/er', 'passieftypen/tijden', 'passieftypen/modaal', 'passieftypen/er', 'passieftypen/actief', 'passieftypen/h2-modaal'] },
    ] },
    { group: 'Grammatica', rows: [
      { title: 'Voorzetsels van tijd en plaats', sub: 'Om drie uur, op maandag, in mei, over twee weken; op tafel, in de kast, aan de muur, bij de bakker, naar huis', parts: ['basis/vz-tijd', 'basis/vz-plaats'] },
      { title: 'Vraagwoorden en voornaamwoorden', sub: 'Wie, wat, waar, wanneer, hoe laat, welk of welke; ik / mij / me, hij / hem, zij / haar', parts: ['basis/vraagwoorden', 'basis/voornaamwoorden'] },
      { title: 'Waar staat niet?', sub: 'Typ de zin met niet, en zet de woorden op hun plek. Niet aan het eind, of voor het woord dat je ontkent: niet graag, niet warm, niet thuis, niet komen', parts: ['basis/niet', 'zinnenbouwer/niet-plaats'] },
      { title: 'Voorzetsels', sub: 'Welk voorzetsel hoort bij welk werkwoord: in een hele zin, met het werkwoord onderstreept', parts: ['voorzetselrenner/werkwoorden', 'voorzetselrenner/uitdrukkingen', 'voorzetsels/valkuilen'], diff: 'voorzetselrenner/verschil' },
      { title: 'Er en het voorzetsel', sub: 'Wanneer er, erop / eraan, er twee, hem / het / ze of op hem; daarmee, daarop, daarna; en waar er, het, niet en het voorzetsel in de zin staan', parts: ['er/er-of-niet', 'er/er-vz', 'er/verwijzen', 'er/er-getal', 'er/daar-vz', 'er/er-dat', 'er/om-dat', 'zinnenbouwer/het-er', 'zinnenbouwer/er-splitsen', 'vervoegen/het-er', 'zinnenbouwer/er-positie'] },
      { title: 'Daarom, daardoor, nadat, zodat', sub: 'Alle daar-woorden (daarom of daardoor, daarvoor, daarna, daarnaast, daarentegen, daarmee) en de voegwoorden die erop lijken (doordat, zodat, voordat, nadat, terwijl): welk woord, en welke woordvolgorde erna', parts: ['conjuncties/daar-woorden', 'conjuncties/tijd', 'conjuncties/reden', 'conjuncties/voorwaarde'] },
      { title: 'Signaalwoorden', sub: 'Bovendien, echter, daardoor: in de zin en voor het schrijfexamen', parts: ['schrijven/signaalwoorden'] },
      { title: 'Conjuncties', sub: 'Dus, want, toen, nadat, zodra, doordat, zodat, mits, tenzij, hoewel; omdat of daarom, doordat of daardoor: het woord en de woordvolgorde erna', parts: ['conjuncties/tijd', 'conjuncties/reden', 'conjuncties/voorwaarde', 'zinnenbouwer/voegwoorden', 'vervoegen/h1-formeel', 'zinnenbouwer/conj-h1', 'zinnen/verbinden'], diff: 'conjuncties/verschil' },
      { title: 'Zijn, haar, hun, hen', sub: 'Bezit (zijn / haar / hun) en hun / hen / ze', parts: ['grammatica/zijn-haar', 'grammatica/hun-hen'], diff: 'grammatica/verschil' },
      { title: 'Die, dat, wat, waar(over), met wie', sub: 'Die, dat, wat, waar, wie: de man die, het huis dat, alles wat, met wie, waarmee', parts: ['grammatica/die-dat'], diff: 'grammatica/verschil' },
      { title: 'Niet / geen, mooi / mooie', sub: 'Snelle keuzes tussen twee kleine woorden', parts: ['snelrenner/niet-geen', 'snelrenner/adjectief'], diff: 'snelrenner/verschil' },
      { title: 'Woordvolgorde', sub: 'Inversie, waar niet staat, bijzinnen, scheidbare werkwoorden (ik bereid me voor op ...), alle werkwoorden achteraan (dat hij het had kunnen weten) en twee objecten (ik geef het hem): zet de woorden op hun plek', parts: ['zinnenbouwer/woordvolgorde', 'zinnenbouwer/twee-objecten', 'zinnenbouwer/niet-plaats', 'zinnenbouwer/scheidbaar', 'zinnenbouwer/bijzin-werkwoorden', 'zinnenbouwer/scheidbaar-zich', 'grammatica/scheidbaar-zich'] },
      { title: 'Vergelijken', sub: 'Stap 1: kies de vorm, dan of als. Stap 2: typ de vorm zelf (een groter huis, een duurdere fiets, het beste wat)', parts: ['grammatica/vergelijken', 'snelregels/vergelijken'], diff: 'grammatica/vergelijken-verschil' },
    ] },
    { group: 'Examen', rows: [
      { title: 'Lezen B1', sub: 'Praktische teksten zoals op het B1-examen: een brief van de gemeente, huisregels, een advertentie, een bijsluiter. Vragen zoals op het examen: wat moet u doen, wanneer en hoeveel, voor wie is de tekst, wat is het doel, waar of niet waar, en welke advertentie of cursus past bij wie.', parts: ['lezen/praktisch'] },
      { title: 'Lezen B2', sub: 'Artikelen en meningen zoals op het B2-examen. Vragen zoals op het examen: hoofdgedachte, waar dit naar verwijst, signaalwoorden, de bedoeling van de schrijver, feit of mening, welke samenvatting of titel past, wat een woord betekent en wat voor tekst het is.', parts: ['lezen/teksten'] },
      { title: 'Schrijven B1', sub: 'Schrijfopdrachten zoals op het B1-examen: een formulier invullen, een korte e-mail (afspraak, vraag, klacht) en zinnen afmaken. Getypt, met woorden tellen en een modelantwoord.', parts: ['examenopdracht/schrijven-b1'] },
      { title: 'Schrijven B2', sub: 'Schrijfopdrachten zoals op het B2-examen: zinnen afmaken, een formele e-mail (klacht, verzoek, sollicitatie), reageren op een bericht, een grafiek beschrijven, een samenvatting en een betoog. Getypt, met woorden tellen en een modelantwoord.', parts: ['examenopdracht/schrijven-b2'] },
    ] },
    { group: 'Op Niveau', rows: [
      // three cards per chapter of the book: its words and idioms (choose, then type), its verbs with a preposition, and the exercises of the chapter that are on no other card
      { title: 'H1 Positief: Woorden', cover: true, sub: 'De woordenschat van Op Niveau H1 (karakter, positief denken): de woorden en uitdrukkingen, eerst kiezen en dan typen in de zin (ook de verleden tijd van de werkwoorden)', parts: ['opniveau/h1-woorden', 'opniveau/h1-uitdrukkingen', 'woordtypen/h1'] },
      { title: 'H1 Positief: Werkwoord + voorzetsel', sub: 'De werkwoorden met een vast voorzetsel uit Op Niveau H1: typ het voorzetsel, los en in zinnen', parts: ['opniveau/h1-voorzetsels', 'vervoegen/h1-voorzetsels'] },
      { title: 'H1 Positief: Grammatica', sub: 'Onregelmatige werkwoorden (floot, heeft gefloten), verleden tijd of deelwoord, en een schrijf- en spreekopdracht van het hoofdstuk', parts: ['werkwoordbaas/h1-onregelmatig', 'vervoegen/h1-vorm', 'examenopdracht/h1'] },
      { title: 'H2 Sociaal: Woorden', cover: true, sub: 'De woordenschat van Op Niveau H2 (online, fietsetiquette, sociaal gedrag): de woorden en uitdrukkingen, eerst kiezen en dan typen in de zin (ook de verleden tijd van de werkwoorden)', parts: ['opniveau/h2-woorden', 'opniveau/h2-uitdrukkingen', 'woordtypen/h2'] },
      { title: 'H2 Sociaal: Werkwoord + voorzetsel', sub: 'De werkwoorden met een vast voorzetsel uit Op Niveau H2: typ het voorzetsel', parts: ['opniveau/h2-voorzetsels', 'vervoegen/h2-voorzetsels'] },
      { title: 'H2 Sociaal: Grammatica', sub: 'Vul in en vervoeg, passief met modaal, welk woord past, reageren met het woord, uitdrukkingen, versterkingen (kerngezond), verleden tijd of deelwoord, en een schrijf- en spreekopdracht', parts: ['vervoegen/h2-zinnen', 'passief/modaal', 'zinnen/woordkeuze-h2', 'vervoegen/reageer-h2', 'zinnen/idioom-h2', 'zinnen/versterkingen-h2', 'vervoegen/h2-vorm', 'examenopdracht/h2'] },
      { title: 'H3 Progressief: Woorden', cover: true, sub: 'De woordenschat van Op Niveau H3: de woorden en uitdrukkingen, eerst kiezen en dan typen in de zin (ook de verleden tijd van de werkwoorden)', parts: ['opniveau/h3-woorden', 'opniveau/h3-uitdrukkingen', 'woordtypen/h3'] },
      { title: 'H3 Progressief: Werkwoord + voorzetsel', sub: 'De werkwoorden met een vast voorzetsel uit Op Niveau H3: typ het voorzetsel', parts: ['opniveau/h3-voorzetsels'] },
      { title: 'H3 Progressief: Grammatica', sub: 'Onregelmatige werkwoorden, vul in en vervoeg, reageren met het woord, voorzetsel of niet, vaste paren, welk woord past, argumenteren (betoog), passief in alle tijden, en een schrijf- en spreekopdracht', parts: ['werkwoordbaas/h3-onregelmatig', 'vervoegen/h3-zinnen', 'vervoegen/reageer-h3', 'zinnenbouwer/h3-o6', 'zinnen/vz-of-niet', 'zinnen/vaste-paren', 'zinnen/woordkeuze-h3', 'betoog/meer-argumenten', 'betoog/opbouw', 'passief/tijden', 'examenopdracht/h3-h4'] },
      { title: 'H4 Internationaal: Woorden', cover: true, sub: 'De woordenschat van Op Niveau H4: de woorden en uitdrukkingen, eerst kiezen en dan typen in de zin (ook de verleden tijd van de werkwoorden)', parts: ['opniveau/h4-woorden', 'opniveau/h4-uitdrukkingen', 'woordtypen/h4'] },
      { title: 'H4 Internationaal: Werkwoord + voorzetsel', sub: 'De werkwoorden met een vast voorzetsel uit Op Niveau H4: typ het voorzetsel, los en in een tekst', parts: ['opniveau/h4-voorzetsels', 'vervoegen/h4-voorzetsels'] },
      { title: 'H4 Internationaal: Grammatica', sub: 'Onregelmatige werkwoorden, vul in en vervoeg, verleden tijd of deelwoord, imperfectum of perfectum, welk woord past, samengestelde woorden, en een schrijf- en spreekopdracht', parts: ['werkwoordbaas/h4-onregelmatig', 'vervoegen/h4-zinnen', 'vervoegen/h4-vorm', 'werkwoordbaas/verleden', 'zinnen/woordkeuze-h4', 'zinnen/samengesteld-h4', 'examenopdracht/h3-h4'] },
      { title: 'H5 Creatief: Woorden', cover: true, sub: 'De woordenschat van Op Niveau H5: de woorden en uitdrukkingen, eerst kiezen en dan typen in de zin (ook de verleden tijd van de werkwoorden)', parts: ['opniveau/h5-woorden', 'opniveau/h5-uitdrukkingen', 'woordtypen/h5'] },
      { title: 'H5 Creatief: Werkwoord + voorzetsel', sub: 'De werkwoorden met een vast voorzetsel uit Op Niveau H5: typ het voorzetsel', parts: ['opniveau/h5-voorzetsels'] },
      { title: 'H5 Creatief: Grammatica', sub: 'Betrekkelijk voornaamwoord (die, dat, wat, waarmee, met wie, waar), zou (ook bij onzekere informatie: De minister zou aftreden), en een schrijf- en spreekopdracht', parts: ['grammatica/die-dat', 'zou/alle', 'examenopdracht/h5-h6'] },
      { title: 'H6 Duurzaam: Woorden', cover: true, sub: 'De woordenschat van Op Niveau H6: de woorden en uitdrukkingen, eerst kiezen en dan typen in de zin (ook de verleden tijd van de werkwoorden)', parts: ['opniveau/h6-woorden', 'opniveau/h6-uitdrukkingen', 'woordtypen/h6'] },
      { title: 'H6 Duurzaam: Werkwoord + voorzetsel', sub: 'De werkwoorden met een vast voorzetsel uit Op Niveau H6: typ het voorzetsel', parts: ['opniveau/h6-voorzetsels'] },
      { title: 'H6 Duurzaam: Grammatica', sub: 'Er bij scheidbare werkwoorden (Ik ga daar niet op in), chattaal, en een schrijf- en spreekopdracht', parts: ['zinnenbouwer/er-scheidbaar', 'zinnen/chattaal', 'examenopdracht/h5-h6'] },
      // every word of the book by how common it is (the book marks it bold, italic or normal): what percentage you know
      { title: 'Top 2000', sub: 'De woorden uit Op Niveau die bij de 2000 meest gebruikte woorden horen (vet in het boek). Deze moet je zelf kunnen gebruiken: je typt elk woord in de zin of vanuit het Engels', parts: ['opniveau/freq-vet'] },
      { title: '2000 tot 5000', sub: 'De woorden uit Op Niveau van 2000 tot 5000 (cursief in het boek). Herkennen en gebruiken: je kiest het woord en daarna spel je het', parts: ['opniveau/freq-cursief'] },
      { title: 'Boven 5000', sub: 'De zeldzamere woorden uit Op Niveau (normaal in het boek). Alleen herkennen: je kiest het goede woord, zonder typen', parts: ['opniveau/freq-normaal'] },
    ] },
  ];
  const partOf = ref => { const [gid, tid] = ref.split('/'); const g = GAMES.find(x => x.id === gid); return { g, t: g && g.topics.find(x => x.id === tid) }; };
  // one score for several topics: all their recent answers together
  // CEFR level of each card, so you can see what to do first on the way to B2
  const CEFR = {
    'H1 Positief: Grammatica': 'B2', 'Herhaling H1 Positief': 'B2', 'H2 Sociaal: Grammatica': 'B2', 'H3 Progressief: Grammatica': 'B2', 'H4 Internationaal: Grammatica': 'B2', 'Party & taal: herhaling H3 en H4': 'B2', 'H5 Creatief: Grammatica': 'B2', 'H6 Duurzaam: Grammatica': 'B2', 'Top 2000': 'B1', '2000 tot 5000': 'B2', 'Boven 5000': 'B2', 'Herhaling H5 en H6': 'B2', 'H6 Duurzaam: Woorden': 'B2', 'H6 Duurzaam: Werkwoord + voorzetsel': 'B2',
    'Woorden die op elkaar lijken': 'B1', 'Woorden per situatie': 'B1', 'Cijfers, grafieken en tabellen': 'B1', 
    'Woordcombinaties': 'B2', 'Uitdrukkingen en vaste zinnen': 'B1', 'Schrijven B2': 'B2',
    'De / het': 'A2', 'Meervoud': 'A2', 'Verkleinwoorden': 'A2', 'H1 Positief: Woorden': 'B2', 'Scheidbare werkwoorden': 'B1', 'Is of was, zijn of waren?': 'A2', 'Imperfectum of participium?': 'B1', 'H1 Positief: Werkwoord + voorzetsel': 'B2', 'H2 Sociaal: Werkwoord + voorzetsel': 'B2', 'H3 Progressief: Werkwoord + voorzetsel': 'B2', 'H4 Internationaal: Werkwoord + voorzetsel': 'B2', 'H5 Creatief: Werkwoord + voorzetsel': 'B2', 'H2 Sociaal: Woorden': 'B2', 'H3 Progressief: Woorden': 'B2', 'H4 Internationaal: Woorden': 'B2', 'H5 Creatief: Woorden': 'B2', 'Gebiedende wijs': 'A2', 'Voorzetsels van tijd en plaats': 'A2', 'Vraagwoorden en voornaamwoorden': 'A2', 'Waar staat niet?': 'A2', 'Werkwoordvormen maken': 'B1', 'Welke tijd gebruik je?': 'B1',
    'Moet, hoeft of mag': 'B1', 'Te, om te of geen te?': 'B1', 'Wanneer zou?': 'B2', 'Zich (wederkerend)': 'B1',
    'Conjuncties': 'B1', 'Signaalwoorden': 'B2', 'Lezen B1': 'B1', 'Lezen B2': 'B2', 'Voorzetsels': 'B1', 'Er en het voorzetsel': 'B2',
    'Die, dat, wat, waar(over), met wie': 'B1', 'Vergelijken': 'A2', 'Zijn, haar, hun, hen': 'A2', 'Niet / geen, mooi / mooie': 'A2',
    'Woordvolgorde': 'B1', 'Passief': 'B1',
    'Vaste combinaties met ter': 'B2', 'Vaste uitdrukkingen met het en er': 'B2', 'Het hangt ervan af, ik ben het eens': 'B2', 'Daarom, daardoor, nadat, zodat': 'B1', 
  };
  const cefrOf = title => CEFR[title] || 'B1';
  const cefrBadge = title => '<span class="sk-cefr cefr-' + cefrOf(title).toLowerCase() + '" title="Niveau ' + cefrOf(title) + '">' + cefrOf(title) + '</span>';
  // your score per level: every topic you have answered, over all cards of that level (a topic in two cards counts once)
  function cefrSummaryHtml() {
    // one entry per card: a card is one exercise (its parts mixed in one round)
    const lv = { A2: [], B1: [], B2: [] };
    ALL_ROWS().filter(r => !r.soon).forEach(row => lv[cefrOf(row.title)].push(cardScore(row).pct));
    return '<div class="hub-cefr">' + Object.entries(lv).map(([k, xs]) => {
      const done = xs.filter(x => x != null), pct = done.length ? Math.round(done.reduce((a, b) => a + b, 0) / done.length) : null;
      const cls = pct == null ? 'none' : pct >= 90 ? 'good' : pct >= 70 ? 'mid' : 'low';
      return '<div class="hc-lv"><span class="sk-cefr cefr-' + k.toLowerCase() + '">' + k + '</span><b class="sk-pct ' + (pct == null ? 'none' : 'pg-' + cls) + '">' + (pct == null ? 'nieuw' : pct + '%') + '</b>' +
        '<span class="hc-n" title="' + done.length + ' van de ' + xs.length + ' oefeningen van dit niveau geoefend">' + done.length + ' / ' + xs.length + ' oefeningen</span>' +
        '<span class="hc-n hc-q" data-lv="' + k + '" title="Vragen (woorden, zinnen, opdrachten) van dit niveau die je minstens één keer hebt gehad, van alle vragen van dit niveau. Een vraag in twee oefeningen telt één keer.">vragen tellen ...</span></div>';
    }).join('') + '</div>';
  }
  // Werk hieraan: per exercise how many of its questions you have had, and in total
  const rowScope = new Map();
  async function fillFocusSeen() {
    let data; try { data = await loadAll(); await warmTopics(data); } catch (e) { return; }
    const scope = row => { const k = slugOf(row.title); if (!rowScope.has(k)) { let l = []; try { l = scopeOf(row.parts.map(partOf), data); } catch (e) {} rowScope.set(k, l); } return rowScope.get(k); };
    const rows = ALL_ROWS().filter(r => !r.soon);
    document.querySelectorAll('.hf-seen').forEach(b => {
      const row = rows.find(r => slugOf(r.title) === b.dataset.seen); if (!row) return;
      const c = trackCounts(scope(row));
      if (c.total) b.innerHTML = '<b>' + c.had + '</b>/' + c.total + ' gezien';
      else { const tasks = cardTasks(row, data); if (tasks.length) { const h = ItemHist.all(); b.innerHTML = '<b>' + tasks.filter(t => h[t.key]).length + '</b>/' + tasks.length + ' opdrachten gedaan'; } }
    });
  }
  // per level: how many of all its questions you have had (filled once the lists are loaded)
  let lvScope = null;
  async function fillCefrSeen() {
    const boxes = [...document.querySelectorAll('.hc-q')]; if (!boxes.length) return;
    if (!lvScope) {
      let data; try { data = await loadAll(); await warmTopics(data); } catch (e) { return; }
      if (lvScope) return fillCefrSeen();
      lvScope = { A2: [], B1: [], B2: [] };
      const seen = new Set();
      // one card that fails to build must not hide the counts of the others
      ALL_ROWS().filter(r => !r.soon).forEach(row => { try { scopeOf(row.parts.map(partOf), data).forEach(it => { if (!seen.has(it.key)) { seen.add(it.key); lvScope[cefrOf(row.title)].push(it); } }); } catch (e) {} });
    }
    boxes.forEach(b => { try { const c = trackCounts(lvScope[b.dataset.lv] || []); b.innerHTML = '<b>' + c.had + '</b> / ' + c.total + ' vragen gezien<br><span class="tr-good">steeds goed <b>' + c.good + '</b></span> &middot; <span class="tr-bad">steeds fout <b>' + c.bad.length + '</b></span>';
      b.title = 'Steeds goed / steeds fout: de laatste 2 keer dat je een vraag kreeg allebei goed of allebei fout.'; } catch (e) { b.textContent = ''; } });
  }
  function skillLevel(parts, hard) {
    const xs = parts.map(r => Stats.get(...r.split('/'), hard)).filter(Boolean);
    if (!xs.length) return Stats.level(null);
    return Stats.level({ h: xs.map(x => Stats.recent(x)).join(''), r: 0, w: 0 });
  }
  // the Zwaar score next to the normal one, only once there are enough Zwaar answers
  function zwaarBadge(l) {
    return l.pct == null ? '' : '<span class="sk-pct sk-z pg-' + l.cls + '" title="Zwaar: ' + l.lab + ' (je laatste 3 Zwaar-rondes)">zwaar ' + l.pct + '%</span>';
  }
  function scoreBadge(l, big) {
    return l.pct == null ? '<span class="sk-pct none' + (big ? ' big' : '') + '" title="' + l.lab + '">nieuw</span>'
      : '<span class="sk-pct pg-' + l.cls + (big ? ' big' : '') + '" title="' + l.lab + ' (je laatste 3 rondes)">' + l.pct + '%</span>';
  }
  // ---------- a card and its subcards ----------
  // "Speel alles" plays every subtopic of a card together: within one game the game's own multi-topic round,
  // across games a mixed round (#/kaart/<slug>[/zwaar]). A chip plays one subtopic.
  const slugOf = t => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const ALL_ROWS = () => SKILLS.flatMap(gr => gr.rows);
  const rowGames = row => [...new Set(row.parts.map(r => r.split('/')[0]))];
  function cardHref(row, hard) {
    const gs = rowGames(row);
    // a word list card (cover) plays as a card round, so it can go through the whole list in three rounds
    if (gs.length === 1 && !row.cover) return playHref(gs[0], row.parts.map(r => r.split('/')[1]).join('+'), hard);
    return '#/kaart/' + slugOf(row.title) + (hard ? '/zwaar' : '');
  }
  const cardHasHard = row => row.parts.length > 0 && rowGames(row).every(id => { const g = GAMES.find(x => x.id === id); return g && hasHard(g); }) && !row.parts.some(r => { const [gid, tid] = r.split('/'); const g = GAMES.find(x => x.id === gid); return g && modeNoHard(g, tid); });
  // Toets: a test over a card (all its topics) or a whole group ("Toets: alles uit <group>", all its cards): questions spread evenly, it always runs
  // to the end (no hearts), and the end screen gives the score per topic. #/toets/kaart/<slug>, #/toets/groep/<slug>
  const TEST_N = { kaart: 20, groep: 30 }, TEST_MIN = 5; // a test always has at least TEST_MIN questions
  function testOf(kind, slug) {
    if (kind === 'groep') { const gr = SKILLS.find(g => slugOf(g.group) === slug); return gr && { title: gr.group, rows: gr.rows.filter(r => !r.soon) }; }
    const row = ALL_ROWS().find(r => slugOf(r.title) === slug && !r.soon); return row && { title: row.title, rows: [row] };
  }
  const testHref = (kind, title) => '#/toets/' + kind + '/' + slugOf(title);
  function testBest(kind, title) { const t = store.get('games.tests', {})[kind + '|' + slugOf(title)]; return t && t.n ? t.pct : null; }
  // "Nu zelf" at the end of a round (not in Zwaar, not in Oefen mijn fouten): topics with their own zelf bank give 4
  // typed sentences built from two sentences; otherwise the vocabulary choices of this round come back typed (3)
  function zelfTail(items, refs, data) {
    const seen = new Set();
    const own = refs.flatMap(({ g, t }) => t && t.zelf ? t.zelf(data).map(it => Object.assign(it, { topic: t.label, topicId: t.id, gameId: g.id, engine: 'typ' })) : [])
      .filter(it => !seen.has(it.key) && seen.add(it.key));
    if (own.length) return shuffle(own).slice(0, 4);
    return shuffle(items.filter(it => it.grad && it.typed && !it.zelf)).slice(0, 3).map(it =>
      Object.assign({}, it.typed, { topic: it.topic, topicId: it.topicId, gameId: it.gameId, engine: 'typ', eng: 'typ', zelf: true, zelfWord: true }));
  }
  // the same kind of game together, so the screen does not change after every question; a typed item inside a
  // choice game (eng) counts as its own kind. Exam tasks are left out here (a card adds one as the finale).
  const byEngine = out => { const k = it => it.eng || it.engine; return [...new Set(out.map(k))].filter(e => e !== 'opdracht').flatMap(e => out.filter(it => k(it) === e)); };
  // the finale's words: the words you just practised in this round, so the task uses them (the task's own list if there are none)
  const SKIP_FORM = new Set(['heeft', 'hebben', 'heb', 'hebt', 'had', 'hadden', 'is', 'ben', 'bent', 'zijn', 'was', 'waren', 'de', 'het', 'een', 'zich', 'er']);
  function roundWords(task, items) {
    const txt = t => String(t || '').replace(/<[^>]+>/g, '').replace(/&middot;/g, '·').replace(/&[a-z]+;/g, ' ').trim();
    const seen = new Set(), words = [];
    items.forEach(it => {
      if (words.length >= 6 || it.kind === 'opdracht') return;
      let w = it.src || (it.pair && it.pair.nl) || (/^onon:/.test(it.key || '') ? it.key.slice(5) : '');
      if (!w) { const m = /\(([^()·]+?) · /.exec(txt(it.q)); if (m) w = m[1]; }
      w = txt(w).replace(/^(de|het|een)\s+/i, '').trim();
      if (!w || w.length < 3 || /\.\.\.|…/.test(w) || seen.has(w.toLowerCase())) return;
      seen.add(w.toLowerCase());
      const forms = new Set([w.toLowerCase()]);
      [].concat(it.a || []).concat(it.show || []).forEach(a => String(a).toLowerCase().split(/[,/]|\s*\.\.\.\s*|\s+/).forEach(f => { f = f.trim(); if (f.length >= 3 && !SKIP_FORM.has(f)) forms.add(f); }));
      w.toLowerCase().split(/\s+/).forEach(f => { if (f.length >= 4 && !SKIP_FORM.has(f)) forms.add(f); });
      const re = '(^|[^\\p{L}])(' + [...forms].map(f => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![\\p{L}])';
      words.push({ w, en: (it.pair && it.pair.en) || '', re });
    });
    return words.length >= 3 ? Object.assign({}, task, { words, fromRound: true }) : task;
  }
  // Herhaling van vandaag (#/herhaal): the questions whose day has come, oldest first, at most SRS_ROUND
  async function startReview() {
    stopCurrent();
    let data;
    const nav = navSeq;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    if (nav !== navSeq) return;
    const ids = Review.due(), cache = {}, gone = [], out = [];
    for (const id of ids) {
      if (out.length >= SRS_ROUND) break;
      const [gid, tid, ...rest] = id.split('|'), key = rest.join('|');
      const g = GAMES.find(x => x.id === gid), t = g && g.topics.find(x => x.id === tid);
      if (!t) { gone.push(id); continue; }
      const list = cache[gid + '|' + tid] || (cache[gid + '|' + tid] = itemsFor(g, data, tid));
      const it = list.find(x => x.key === key);
      if (!it || it.kind === 'opdracht') { gone.push(id); continue; }
      const e = Review.all()[id], prev = e && e.g ? 'Vorige keer: ' + e.g : 'Eerder fout';
      out.push(Object.assign(withTag(it, prev, 'qa-again'), { gameId: g.id, topicId: tid, engine: it.kind === 'set' ? 'contrast' : g.engine }));
    }
    if (gone.length) Review.drop(gone);
    if (!out.length) { alert('Voor vandaag staat er niets meer klaar. Morgen komt er weer iets terug.'); location.hash = '#/'; return; }
    const items = byEngine(out);
    if (!items.length) { location.hash = '#/'; return; }
    const S = new Session({ id: 'kaart', title: 'Herhaling van vandaag', engine: null, topics: [], slug: 'herhaling' }, items, 'kaart');
    S.mixed = true; S.pool = items; S.maxHearts = 0; S.hearts = Infinity; // a review always runs to the end
    show('stage');
    current = { S };
    hud();
    mountEngine(S);
  }
  // the review button at the top of the hub: how many questions are due today, and how many tomorrow
  function reviewHtml() {
    const n = Review.due().length, all = Review.all(), total = Object.keys(all).length;
    if (!total) return '';
    const tomorrow = Review.due(today() + 1).length - n;
    return '<section class="hub-review"><div><b>Herhaling van vandaag</b><span>' +
      (n ? n + ' vra' + (n === 1 ? 'ag' : 'gen') + ' die je eerder fout had, op het juiste moment terug' + (n > SRS_ROUND ? ' (' + SRS_ROUND + ' per ronde)' : '') : 'Klaar voor vandaag' + (tomorrow ? '. Morgen: ' + tomorrow : '')) +
      '. Na elk goed antwoord komt een vraag later terug (1, 3, 7, 14, 30, 60 dagen). Dan zit hij erin.</span></div>' +
      (n ? '<a class="btn btn-go" href="#/herhaal">Herhaal (' + Math.min(n, SRS_ROUND) + ')</a>' : '') +
      '<button type="button" class="btn btn-small btn-ghost" data-srsclear="1" title="Haal alle vragen uit de herhaling (bijvoorbeeld als er vragen in staan die je niet fout had)">Leegmaken</button></section>';
  }
  // A card with more than 150 questions is also offered in parts (delen) of at most 100: per subtopic, a big subtopic by
  // its own groups (the rule: zwakke werkwoorden, stellen met een voorvoegsel, met op / aan) or by word type (werkwoorden,
  // bijvoeglijke naamwoorden ...), a group still over 100 alphabetically. Small neighbours are packed together.
  const DEEL_MAX = 100, DEEL_FROM = 150, delenCache = new Map();
  const POS_LAB = { verb: 'Werkwoorden', adj: 'Bijvoeglijke naamwoorden', noun: 'Zelfstandige naamwoorden', adv: 'Bijwoorden en verbindingswoorden', phrase: 'Uitdrukkingen' };
  // a short name for a subtopic: 'H4 Internationaal: woorden' gives 'woorden', 'Signaalwoorden: welk woord ...' gives 'Signaalwoorden'
  const shortLab = (t, gid) => {
    if (gid === 'woordtypen') return 'woorden typen in de zin';
    const l = String(t.label || '').replace(/^Op Niveau /, '').trim(), m = /^(H\d[^:]*):\s*(.+)$/.exec(l);
    return (m ? m[2] : l.split(':')[0]).replace(/\s*\(.*$/, '').trim();
  };
  // the word an item is about, for the a-z split (the key holds it: voc:aanraken, imp:eten)
  const sortText = it => String(it.key || '').replace(/^[^:]*:/, '').replace(/^(de|het|zich|een) /i, '').replace(/^[^a-zà-ÿ]+/i, '').toLowerCase();
  // themes by meaning (data/themes.json: word -> theme id), so a part is about one subject. A chapter (h1 ...) has its own
  // themes (chapters.h4: Migratie en integratie, Grafieken en cijfers ...), so its parts are about that chapter
  let THEMES = null;
  const themeSet = t => { const words = new Map(); Object.entries(t.words || {}).forEach(([w, id]) => words.set(w.toLowerCase(), id)); return { names: t.names || {}, order: Object.keys(t.names || {}), words }; };
  const themesReady = () => THEMES ? Promise.resolve(THEMES) : fetchJSON('data/themes.json').then(t => {
    const set = themeSet(t); set.order = THEME_ORDER; set.chapters = {};
    Object.entries(t.chapters || {}).forEach(([ch, c]) => { set.chapters[ch] = themeSet(c); });
    return (THEMES = set);
  }).catch(() => (THEMES = Object.assign(themeSet({}), { chapters: {} })));
  const bare = w => String(w || '').replace(/<[^>]+>/g, '').replace(/_/g, ' ').replace(/\s*\(.*?\)\s*/g, ' ').replace(/[.,!?;:"']/g, '').trim().toLowerCase();
  function themeOf(it, set) {
    if (!set || !set.words.size) return null;
    const W = set.words, p = it.pair || (it.typed && it.typed.pair) || {};
    const key = String(it.key || '').replace(/^[^:]*:/, '');
    const hint = (/q-hint">\(([^,)<]+)/.exec(it.q || '') || [])[1], bold = (/<b>([^<]+)<\/b>/.exec(it.x || '') || [])[1];
    for (const c of [p.nl, key, hint, bold, it.show, Array.isArray(it.a) ? it.a[0] : it.a]) {
      const w = bare(c); if (!w || w.includes('___')) continue;
      for (const v of [w, w.replace(/^(de|het|een|zich|iets|iemand) /, ''), w.replace(/^zich /, '')]) if (W.has(v)) return W.get(v);
    }
    return null;
  }
  // topics already grouped by meaning keep their own groups (verb families, signal words)
  const RULE_FIRST = new Set(['combinaties', 'schrijven']);
  const THEME_ORDER = ['4', '3', '2', '11', '1', '7', '5', '6', '8', '9', '10', '12'];
  const cutLabs = labs => labs.join(' · ');
  // the theme set that covers nearly every item: the chapter's own first, then the general one
  function themeGroups(items, chapter) {
    for (const set of [THEMES.chapters[chapter], THEMES]) {
      const th = items.map(it => themeOf(it, set));
      if (!set || th.filter(x => x != null).length < items.length * 0.75) continue;
      const m = new Map(); items.forEach((it, i) => { const k = th[i] != null ? (set.names[th[i]] || 'Overige') : 'Overige'; (m.get(k) || m.set(k, []).get(k)).push(it); });
      const rank = lab => { const i = set.order.indexOf(Object.keys(set.names).find(k => set.names[k] === lab)); return i < 0 ? 99 : i; };
      return new Map([...m].sort((a, b) => rank(a[0]) - rank(b[0])));
    }
    return null;
  }
  function deelGroups(items, data, gid, chapter) {
    // first choice: themes by meaning, when nearly every item has one
    const th = !RULE_FIRST.has(gid) && themeGroups(items, chapter);
    if (th) return th;
    const rules = items.map(it => String(it.rule || '').replace(/<[^>]+>/g, '').trim());
    const nRules = new Set(rules).size;
    if (nRules >= 2 && nRules <= items.length / 4) {
      const m = new Map(); items.forEach((it, i) => { const k = rules[i] || 'overige'; (m.get(k) || m.set(k, []).get(k)).push(it); });
      return new Map([...m].sort((a, b) => a[0].localeCompare(b[0], 'nl')));
    }
    // word lists: by word type (from the word itself or from the vocabulary)
    const vpos = new Map(); (data.vocab || []).forEach(v => { if (v.nl && !vpos.has(v.nl.toLowerCase())) vpos.set(v.nl.toLowerCase(), v.tags || []); });
    const posOf = it => {
      const p = it.pair || (it.typed && it.typed.pair) || it;
      if (p.pos && POS_LAB[p.pos]) return p.pos;
      const w = String(p.nl || String(it.key || '').replace(/^\w+:/, '')).toLowerCase(), tags = vpos.get(w) || p.tags || [];
      if (/\s/.test(w.replace(/^(de|het|zich) /, ''))) return 'phrase';
      if (tags.includes('werkwoord')) return 'verb'; if (tags.includes('bijvoeglijk')) return 'adj'; if (tags.includes('zelfstandig') || /^(de|het) /.test(w)) return 'noun';
      if (tags.some(t => /bijwoord|connector|signaalwoord/.test(t))) return 'adv';
      return /en$/.test(w) ? 'verb' : 'adv';
    };
    const m = new Map(); items.forEach(it => { const k = POS_LAB[posOf(it)]; (m.get(k) || m.set(k, []).get(k)).push(it); });
    // one word type that has nearly everything (a verb drill): no split by word type
    return m.size > 1 && Math.max(...[...m.values()].map(l => l.length)) < items.length * 0.9 ? new Map([...m].sort((a, b) => a[0].localeCompare(b[0], 'nl'))) : new Map([['', items]]);
  }
  // delen: [{ lab, grp, items, keys }]; a big subtopic gives its own group of delen, small subtopics are packed together
  function cardDelen(row, data) {
    const slug = slugOf(row.title); if (delenCache.has(slug)) return delenCache.get(slug);
    const seen = new Set(), topics = [];
    let total = 0;
    row.parts.forEach(ref => {
      const { g, t } = partOf(ref); if (!t) return;
      let items = []; try { items = itemsFor(g, data, t.id); } catch (e) {}
      items = items.filter(it => it.kind !== 'opdracht' && !seen.has(it.key) && seen.add(it.key));
      if (items.length) { total += items.length; topics.push({ lab: shortLab(t, g.id), gid: g.id, ref: g.id + '/' + t.id, chapter: (/^(h\d)/.exec(t.id) || [])[1], items }); }
    });
    const delen = [];
    // byPart: every subtopic its own deel (Woorden per situatie: choose kleding, keuken ...), a big one still split
    if (total > DEEL_FROM || (row.byPart && topics.length > 1)) {
      let pack = null;
      const flush = () => { if (pack) { delen.push({ lab: cutLabs(pack.labs), grp: '', ref: pack.ref, items: pack.items }); pack = null; } };
      topics.forEach(tp => {
        if (tp.items.length <= DEEL_MAX) {
          if (pack && (row.byPart || pack.items.length + tp.items.length > DEEL_MAX)) flush();
          pack = pack || { labs: [], items: [], ref: tp.ref }; pack.labs.push(tp.lab); pack.items = pack.items.concat(tp.items);
          return;
        }
        flush();
        const items = tp.items.slice().sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
        const units = [];
        // themes come in their own order (related ones next to each other); rules and word types alphabetically
        [...deelGroups(items, data, tp.gid, tp.chapter)].forEach(([glab, list]) => {
          list = list.slice().sort((a, b) => sortText(a).localeCompare(sortText(b), 'nl'));
          const n = Math.ceil(list.length / DEEL_MAX), size = Math.ceil(list.length / n);
          for (let k = 0; k < n; k++) {
            const part = list.slice(k * size, (k + 1) * size); if (!part.length) continue;
            const nr = n > 1 ? (k + 1) + ' van ' + n : '';
            units.push({ lab: (glab ? glab + (nr ? ' (' + nr + ')' : '') : nr) || tp.lab, items: part });
          }
        });
        // small neighbouring groups of one subtopic go together (Bijwoorden with Uitdrukkingen)
        const packed = [];
        units.forEach(u => { const last = packed[packed.length - 1]; if (last && last.items.length + u.items.length <= DEEL_MAX && (last.items.length < 40 || u.items.length < 40)) { last.labs.push(u.lab); last.items = last.items.concat(u.items); } else packed.push({ labs: [u.lab], items: u.items }); });
        if (packed.length > 1 && packed[packed.length - 1].items.length < 20) { const t = packed.pop(), l = packed[packed.length - 1]; l.labs.push(...t.labs); l.items = l.items.concat(t.items); }
        packed.forEach(u => delen.push({ lab: cutLabs(u.labs), grp: tp.lab, ref: tp.ref, items: u.items }));
      });
      flush();
    }
    delen.forEach(d => { d.keys = new Set(d.items.map(it => it.key)); });
    delen.topics = topics;
    delenCache.set(slug, delen);
    return delen;
  }
  // the exam tasks (opdrachten) of a card, each to play on its own (#/taak/<card>/<key>)
  function cardTasks(row, data) {
    const seen = new Set(), out = [];
    row.parts.forEach(ref => { const { g, t } = partOf(ref); if (!t) return; let l = []; try { l = itemsFor(g, data, t.id); } catch (e) {}
      l.filter(it => it.kind === 'opdracht' && !seen.has(it.key) && seen.add(it.key)).forEach(it => out.push(Object.assign(it, { gameId: g.id, topicId: t.id, engine: g.engine }))); });
    return out;
  }
  function tasksHtml(row, data, slug) {
    const tasks = cardTasks(row, data); if (!tasks.length) return '';
    const hist = ItemHist.all(), done = tasks.filter(it => hist[it.key]).length;
    return '<p class="sk-delen-h"><b>Examenopdrachten</b> (' + done + ' van ' + tasks.length + ' gedaan):</p><ol class="sk-delen-l">' + tasks.map(it =>
      '<li><span class="sk-deel-lab">' + (hist[it.key] ? '<span class="tk-done" title="Gedaan">&#10003;</span> ' : '') + esc(it.title || it.key) + (it.level ? ' <span class="hf-seen">' + esc(it.level) + '</span>' : '') + '</span>' +
      ' <a class="btn btn-small" href="#/taak/' + slug + '/' + encodeURIComponent(it.key) + '">Speel</a></li>').join('') + '</ol>';
  }
  async function startTask(slug, key) {
    const row = ALL_ROWS().find(r => slugOf(r.title) === slug); if (!row) { location.hash = '#/'; return; }
    stopCurrent();
    let data; const nav = navSeq;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    if (nav !== navSeq) return;
    const it = cardTasks(row, data).find(x => x.key === key); if (!it) { location.hash = '#/'; return; }
    const S = new Session({ id: 'kaart', title: row.title, engine: null, topics: [], slug }, [it], 'kaart');
    S.mixed = true; S.maxHearts = 0; S.hearts = Infinity;
    show('stage'); current = { S }; hud(); mountEngine(S);
  }
  async function fillDelen(box) {
    const row = ALL_ROWS().find(r => slugOf(r.title) === box.dataset.delen); if (!row) return;
    let data; try { data = await loadAll(); await themesReady(); } catch (e) { return; }
    const delen = cardDelen(row, data), tasks = tasksHtml(row, data, box.dataset.delen);
    const regel = ref => ref ? '<a class="btn btn-small btn-ghost" href="#/regels/' + ref + '">Regel</a>' : '';
    if (!delen.length) {
      // a small card with several parts: each part on its own line, to play alone
      const tps = delen.topics || [];
      if (tps.length < 2) { box.innerHTML = tasks; return; }
      box.innerHTML = '<p class="sk-delen-h"><b>Onderdelen</b> (speel er één los):</p><ol class="sk-delen-l">' + tps.map(tp => { const c = trackCounts(tp.items);
        return '<li><span class="sk-deel-lab">' + esc(tp.lab) + '</span> <span class="hf-seen"><b>' + c.had + '</b>/' + c.total + ' gezien</span> <a class="btn btn-small" href="#/spel/' + tp.ref + '">Speel</a> ' + regel(tp.ref) + '</li>'; }).join('') + '</ol>' + tasks;
      return;
    }
    const line = (d, i) => { const c = trackCounts(d.items); return '<li><span class="sk-deel-lab"><b>Deel ' + (i + 1) + '</b> ' + esc(d.lab) + '</span> <span class="hf-seen"><b>' + c.had + '</b>/' + c.total + ' gezien</span> <a class="btn btn-small" href="#/kaart/' + box.dataset.delen + '/deel/' + (i + 1) + '">Speel</a> ' + regel(d.ref) + '</li>'; };
    // consecutive delen of one subtopic form a group; a group of more than 3 is folded
    const groups = [];
    delen.forEach((d, i) => { const last = groups[groups.length - 1]; if (last && d.grp && last.grp === d.grp) last.list.push([d, i]); else groups.push({ grp: d.grp, list: [[d, i]] }); });
    box.innerHTML = '<p class="sk-delen-h"><b>Onderdelen</b> (hooguit ' + DEEL_MAX + ' vragen per deel, speel er één los):</p>' + groups.map(gr => {
      const lis = gr.list.map(([d, i]) => line(d, i)).join('');
      if (!gr.grp || gr.list.length === 1) return '<ol class="sk-delen-l">' + (gr.grp && gr.list.length === 1 ? lis.replace('</b> ', '</b> ' + esc(gr.grp) + ': ') : lis) + '</ol>';
      const n = gr.list.reduce((a, [d]) => a + d.items.length, 0);
      const head = '<b>' + esc(gr.grp) + '</b> (' + gr.list.length + ' delen, ' + n + ' vragen)';
      return gr.list.length > 3 ? '<details class="sk-delen-g"><summary>' + head + '</summary><ol class="sk-delen-l">' + lis + '</ol></details>' : '<p class="sk-delen-gh">' + head + '</p><ol class="sk-delen-l">' + lis + '</ol>';
    }).join('') + tasks;
  }
  async function startCard(slug, hard, testKind, deel, fouten) {
    const test = testKind ? testOf(testKind, slug) : null;
    const row = test ? { title: test.title, parts: [...new Set(test.rows.flatMap(r => r.parts))] } : ALL_ROWS().find(r => slugOf(r.title) === slug && !r.soon);
    if (!row) { location.hash = '#/'; return; }
    hard = !test && !!hard && cardHasHard(row);
    stopCurrent();
    let data;
    const nav = navSeq;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    if (nav !== navSeq) return;
    // one shuffled list per subtopic, then take from each in turn so every subtopic gets its share
    const partList = ref => {
      const { g, t } = partOf(ref); if (!t) return [];
      return (t.keepOrder ? itemsFor(g, data, t.id) : shuffle(itemsFor(g, data, t.id))).map(it => Object.assign(it, { gameId: g.id, engine: it.kind === 'set' ? 'contrast' : g.engine }));
    };
    // a group test spreads over the cards first (a card with 15 topics does not take over), then over each card's topics
    const oneTask = l => (l[0] && l[0].engine === 'opdracht' ? l.slice(0, 1) : l); // one exam task, so the round keeps its length
    let lists = (test && testKind === 'groep' ? test.rows.map(r => takeTurns(r.parts.map(partList).map(oneTask).filter(l => l.length), 99)) : row.parts.map(partList).map(oneTask)).filter(l => l.length);
    // one part (deel) of a big card: only its questions
    if (!test && deel) await themesReady();
    const dl = !test && deel ? cardDelen(row, data)[deel - 1] : null;
    if (deel && !dl) { location.hash = '#/'; return; }
    if (dl) lists = lists.map(l => l.filter(it => dl.keys.has(it.key))).filter(l => l.length);
    // fouten: only the questions you have saved as mistakes, from every part of the card
    if (fouten) {
      const miss = {}; const has = it => (miss[it.gameId] || (miss[it.gameId] = new Set(Misses.list(it.gameId)))).has(it.key);
      lists = lists.map(l => l.filter(it => it.engine !== 'opdracht' && has(it))).filter(l => l.length);
      if (!lists.length) { alert('Er staan geen fouten meer klaar voor ' + row.title + '.'); location.hash = '#/'; return; }
    }
    // a word list card: COVER_ROUND words per round, half you have not had yet (most frequent first), half to repeat
    const cover = !test && !fouten && row.cover;
    let out;
    if (cover) {
      const all = lists.flat(), total = all.length, per = Math.min(COVER_ROUND, total);
      const ck = dl ? slug + '/deel/' + deel : slug;
      const have = new Set(Cover.get(ck).keys.filter(k => all.some(it => it.key === k)));
      if (have.size >= total) have.clear(); // the whole list done: a new cycle
      Cover.set(ck, { keys: [...have], total, all: all.map(it => it.key) });
      const lv = WordLvl.all(), fresh = shuffle(all.filter(it => !have.has(it.key))).sort((x, y) => FREQ_ORDER(x) - FREQ_ORDER(y)), old = shuffle(all.filter(it => have.has(it.key))).sort((x, y) => (lv[x.key] || 0) - (lv[y.key] || 0)); // then the weakest words
      const nf = Math.min(fresh.length, Math.max(NEW_N, per - old.length)); // 10 new and 10 to repeat; too few of one: more of the other
      out = fresh.slice(0, nf).concat(old.slice(0, per - nf));
    } else if (fouten) { const seen = new Set(); out = takeTurns(lists, 30).filter(it => !seen.has(it.key) && seen.add(it.key)); }
    else if (test) out = takeTurns(lists, TEST_N[testKind]);
    else {
      // a card round: 10 questions you never had (spread over the card's parts) and 10 you had, the weakest first
      // (wrong last time, then most often wrong); a question you get wrong comes back later in the round as well
      out = newAndRepeat(lists, CARD_ROUND);
    }
    if (!hard && !test) out = out.map(promoteWord);
    if (!out.length) { alert('Hier staan nog geen oefeningen in.'); location.hash = '#/'; return; }
    let items = byEngine(out);
    // an exam task (Examenopdracht) is the finale: one, at the end
    const finale = out.find(it => it.engine === 'opdracht');
    if (finale) items.push(roundWords(finale, items));
    // a test of a card with few questions (Schrijven B2: only exam tasks): top up from everything in the card, more exam
    // tasks included (at the end), until there are TEST_MIN questions or nothing is left
    if (test && items.length < TEST_MIN) {
      const have = new Set(items.map(it => it.key));
      const more = shuffle(row.parts.flatMap(partList).filter(it => !have.has(it.key) && have.add(it.key)));
      const extra = more.slice(0, TEST_MIN - items.length);
      items = byEngine(items.filter(it => it.engine !== 'opdracht').concat(extra.filter(it => it.engine !== 'opdracht')))
        .concat(items.filter(it => it.engine === 'opdracht'), extra.filter(it => it.engine === 'opdracht'));
    }
    if (hard) items = items.map(it => it.typed || it.pair ? Object.assign({}, it.typed || it.pair, { topic: it.topic, topicId: it.topicId, gameId: it.gameId, engine: it.engine }) : it);
    if (!hard && !test && !cover && !fouten) items = items.concat(zelfTail(items, row.parts.map(partOf), data));
    const S = new Session({ id: 'kaart', title: (test ? (testKind === 'groep' ? 'Toets: alles uit ' : 'Toets: ') : fouten ? 'Je fouten: ' : '') + row.title + (dl ? ' · deel ' + deel : ''), engine: null, topics: [], slug, testKind, deel: dl ? deel : null } /* each item names its engine */, items, 'kaart');
    S.mixed = true; S.hard = hard;
    if (!test) S.scope = dl ? dl.items : scopeOf(row.parts.map(partOf), data);
    if (test || cover) { S.maxHearts = 0; S.hearts = Infinity; } // a test (and a word list round) always runs to the end
    if (cover) S.cover = dl ? slug + '/deel/' + deel : slug;
    // Zwaar: other words with the same meaning count too, from every game in this card (as in a single game)
    S.pool = hard ? rowGames(row).flatMap(id => allItems(GAMES.find(g => g.id === id), data).map(it => it.pair || it)) : items;
    show('stage');
    current = { S };
    hud();
    mountEngine(S);
  }
  function testBtn(kind, title, lab) {
    const best = testBest(kind, title);
    return '<a class="btn btn-small btn-ghost btn-test" href="' + testHref(kind, title) + '" title="' + (kind === 'groep' ? TEST_N.groep + ' vragen uit alle kaarten' : TEST_N.kaart + ' vragen uit alle onderdelen') + ', geen game over, score per onderwerp">' +
      lab + (best != null ? ' <b>' + best + '%</b>' : '') + '</a>';
  }
  function groupTestHtml(gr) {
    return '<div class="hub-test"><span><b>Toets: alles uit ' + esc(gr.group) + '</b><br>' + TEST_N.groep + ' vragen uit alle kaarten hieronder door elkaar. Geen game over; aan het eind zie je je score per onderwerp.</span>' + testBtn('groep', gr.group, 'Start de toets') + '</div>';
  }
  // what you do in a card, per kind of game (shown first when you tap the card's name)
  const WHAT = {
    choice: 'Kies het goede antwoord uit een paar mogelijkheden. Moest je letters invullen? Dan typ je het woord daarna helemaal.',
    boss: 'Typ het antwoord zelf, bijvoorbeeld een werkwoordsvorm. Fout? Dan zie je meteen de goede vorm en waarom.',
    build: 'Zet de woordblokjes in de goede volgorde, zodat je een goede zin krijgt.',
    contrast: 'Woorden die op elkaar lijken: eerst kies je bij elke betekenis het woord, dan per zin het goede woord.',
    typ: 'Typ het Nederlands zelf. Vast? Met Hint krijg je eerst de keuzes, daarna de helft van elk woord.',
    opdracht: 'Een opdracht zoals op het examen: je typt een tekst, ziet welke woorden je al gebruikt en vergelijkt daarna met een voorbeeldantwoord.',
    lezen: 'Lees een korte tekst en beantwoord meerkeuzevragen, zoals op het examen.',
  };
  function whatHtml(row) {
    const kinds = [...new Set((row.parts || []).map(p => (GAMES.find(g => g.id === String(p).split('/')[0]) || {}).engine).filter(e => WHAT[e]))];
    return kinds.length ? '<p class="sk-what"><b>Wat je doet:</b> ' + kinds.map(e => WHAT[e]).join(' ') + '</p>' : '';
  }
  function skillRowHtml(row) {
    // a card that is not ready yet: shown grey, without buttons
    if (row.soon) return '<li class="sk-row sk-soon"><details><summary><span class="sk-head"><span class="sk-caret" aria-hidden="true"></span><h3>' + esc(row.title) + '</h3>' + cefrBadge(row.title) +
      '<span class="sk-soon-tag">Nog niet klaar</span></span></summary><div class="sk-more"><p>' + esc(row.sub) + '</p></div></details></li>';
    const l = skillLevel(row.parts);
    const ruleRef = row.parts[0], many = row.parts.length > 1;
    // the card: title, score, Speel (alles) and Zwaar; below it the subcards (one chip per topic, each with its score);
    // tap the title for the description
    return '<li class="sk-row"><details><summary>' +
      '<span class="sk-head"><span class="sk-caret" aria-hidden="true"></span><h3>' + esc(row.title) + '</h3>' + cefrBadge(row.title) + scoreBadge(l, true) + zwaarBadge(skillLevel(row.parts, true)) +
      '<span class="hf-seen" data-seen="' + esc(slugOf(row.title)) + '" title="Vragen van deze oefening die je minstens één keer hebt gehad, van alle vragen van deze oefening"></span></span>' +
      '<span class="sk-btns"><a class="btn btn-small" href="' + cardHref(row) + '"' + (many ? ' title="Alle onderdelen door elkaar"' : '') + '>Speel</a>' +
      (cardHasHard(row) ? '<a class="btn btn-small btn-ghost btn-hard" href="' + cardHref(row, true) + '" title="Bonus: geen keuzes of blokjes, je typt het Nederlands zelf">Zwaar</a>' : '') +
      (row.diff ? '<a class="btn btn-small btn-ghost" href="#/spel/' + row.diff + '" title="Zinnen naast elkaar: wat is het verschil?">Verschil</a>' : '') +
      (many ? testBtn('kaart', row.title, 'Toets') : '') +
      '<a class="btn btn-small btn-ghost" href="#/regels/' + ruleRef + '">Regel</a></span></summary>' +
      '<div class="sk-more">' + whatHtml(row) + '<p>' + esc(row.sub) + '</p>' + coverLine(row) + '<div class="sk-delen" data-delen="' + slugOf(row.title) + '"></div><div class="sk-track" data-track="' + slugOf(row.title) + '"></div></div></details></li>';
  }
  // a word list card: how much of the list you have had this cycle
  function coverLine(row) {
    if (!row.cover) return '';
    const c = Cover.get(slugOf(row.title));
    if (c.all && c.all.length) {
      // per word: nieuw (never answered), bezig (answered, not yet typed right twice), zit erin (typed right without a hint)
      const lv = WordLvl.all(); let nw = 0, busy = 0, known = 0;
      c.all.forEach(k => { const n = lv[k]; if (n == null) nw++; else if (n >= WORD_KNOWN) known++; else busy++; });
      return '<p class="sk-cover sk-wl"><span class="wl-n">Nieuw <b>' + nw + '</b></span><span class="wl-b">Bezig <b>' + busy + '</b></span><span class="wl-k">Zit erin <b>' + known + '</b></span></p>' +
        '<p class="sk-cover">Elke ronde heeft ' + COVER_ROUND + ' woorden: ' + NEW_N + ' die je nog niet had en ' + (COVER_ROUND - NEW_N) + ' om te herhalen (de zwakste eerst). Twee keer goed gekozen? Dan typ je het woord voortaan zelf. Zit erin = vier keer goed, zonder hint.</p>' + FREQ_LEGEND;
    }
    return '<p class="sk-cover">' + (c.total ? 'Gezien: <b>' + Math.min(c.keys.length, c.total) + ' van ' + c.total + '</b> woorden. Elke ronde heeft ' + COVER_ROUND + ' woorden: ' + NEW_N + ' nieuwe en ' + (COVER_ROUND - NEW_N) + ' om te herhalen.' : 'Elke ronde heeft ' + COVER_ROUND + ' woorden: ' + NEW_N + ' nieuwe en ' + (COVER_ROUND - NEW_N) + ' om te herhalen.') + '</p>';
  }
  // "Werk hieraan": every topic with its score, filterable by score band and group, resettable
  // filter: games.focusSel = { sel: [chosen levels and score bands], desc }. Nothing chosen in a row = all of that row;
  // choosing chips narrows the list to them
  const BANDS = [
    { id: 'new', lab: 'Nog niet gespeeld', test: p => p == null },
    { id: 'lt50', lab: '< 50%', test: p => p != null && p < 50 },
    { id: 'ge50', lab: '≥ 50%', test: p => p != null && p >= 50 },
  ];
  const LEVELS = ['A2', 'B1', 'B2'];
  const focusSel = () => store.get('games.focusSel', { sel: [], desc: false });
  // does entry e pass the chosen chips? (level and score band)
  function passesSel(e, sel) {
    const has = new Set(sel);
    const row = (ids, v) => !ids.some(id => has.has(id)) || has.has(v);
    return row(LEVELS, e.lv) && row(BANDS.map(b => b.id), e.band);
  }
  // a card's score: the recent answers of all its parts together (a part played only in Zwaar counts with its Zwaar score)
  function cardScore(row) {
    const h = row.parts.map(r => Stats.recent(Stats.get(...r.split('/')) || Stats.get(...r.split('/'), true))).join('');
    if (!h) return { pct: null, n: 0, cls: 'none' };
    const pct = Math.round([...h].filter(c => c === '1').length / h.length * 100);
    return { pct, n: h.length, cls: pct >= 90 ? 'good' : pct >= 70 ? 'mid' : 'low' };
  }
  // Werk hieraan: one line per card
  function focusEntries() {
    const out = [];
    SKILLS.forEach(gr => gr.rows.filter(r => !r.soon).forEach(r => {
      const sc = cardScore(r);
      out.push({ ref: slugOf(r.title), r, group: gr.group, row: r.title, lv: cefrOf(r.title), sc, band: BANDS.find(b => b.test(sc.pct)).id });
    }));
    return out;
  }
  // the cards that pass the level and score filters: not played yet (nieuw) first, then weakest first (f.desc: strongest first),
  // and without a score (or the same score) by niveau: A2, B1, B2
  function focusList(all, f) {
    const dir = f.desc ? -1 : 1;
    return all.filter(e => passesSel(e, f.sel))
      .sort((a, b) => (b.sc.pct == null) - (a.sc.pct == null) || dir * ((a.sc.pct || 0) - (b.sc.pct || 0)) || a.lv.localeCompare(b.lv) || b.sc.n - a.sc.n);
  }
  function hubFocusHtml() {
    const f = focusSel(), on = new Set(f.sel);
    const all = focusEntries();
    const list = focusList(all, f);
    const misses = Misses.all(), withMiss = GAMES.filter(g => (misses[g.id] || []).length);
    const count = id => all.filter(e => e.band === id || e.lv === id).length;
    const chip = (id, lab) => '<button type="button" class="ff-chip' + (on.has(id) ? ' on' : '') + '" data-ff="' + esc(id) + '" aria-pressed="' + on.has(id) + '">' + esc(lab) + ' <span>' + count(id) + '</span></button>';
    return '<section class="hub-focus"><div class="hf-box">' +
      '<div class="ff-box">' +
      '<div class="ff-row"><span class="hf-ml">Niveau:</span>' + LEVELS.map(lv => chip(lv, lv)).join('') + '</div>' +
      '<div class="ff-row"><span class="hf-ml">Score:</span>' + BANDS.map(b => chip(b.id, b.lab)).join('') +
      (f.sel.length ? '<button type="button" class="btn btn-small btn-ghost ff-clear" data-ffclear="1">Wis filters</button>' : '') + '</div></div>' +
      '<div class="hub-find"><input id="hubSearch" type="search" autocomplete="off" maxlength="40" placeholder="Zoek een onderwerp: zou, er, kleding, passief ..." aria-label="Zoek een onderwerp"></div><div id="hubHits"></div><div class="hf-list">' +
      (list.length ? '<div class="hf-tools hf-tools-top"><label class="hf-all"><input type="checkbox" data-selall="1"> Alles selecteren (' + list.length + ')</label>' +
        '<button type="button" class="btn btn-small btn-ghost" data-ffsort="1" title="Sorteer op score">' + (f.desc ? 'Hoogste % eerst &darr;' : 'Laagste % eerst &uarr;') + '</button>' +
        '<span class="hf-sp"></span><button type="button" class="btn btn-small btn-ghost" data-reset="sel">Reset geselecteerde</button><button type="button" class="btn btn-small btn-ghost" data-reset="all">Reset alles</button></div>' : '') +
      (!list.length ? '<p class="hc-note">Niets te zien met deze filters.</p>' : focusGroupsHtml(list)) +
      '</div></div></section>';
  }
  // one topic line (its group and card are the headings above it)
  function focusItemHtml(e) {
    return '<li><label class="hf-sel"><input type="checkbox" data-sel="' + esc(e.ref) + '" aria-label="Selecteer ' + esc(e.row) + '"></label>' +
      (e.sc.pct == null ? '<span class="sk-pct none">nieuw</span>' : '<span class="sk-pct pg-' + e.sc.cls + '" title="' + e.sc.n + ' antwoorden">' + e.sc.pct + '%</span>') +
      zwaarBadge(skillLevel(e.r.parts, true)) +
      // tap the name for what the exercise is (as on the other tabs)
      '<span class="hf-seen" data-seen="' + esc(slugOf(e.r.title)) + '" title="Vragen van deze oefening die je minstens één keer hebt gehad, van alle vragen van deze oefening"></span>' +
      '<span class="hf-lab"><button type="button" class="hf-name" aria-expanded="false" title="Wat is deze oefening?">' + esc(e.row) + '</button> ' + cefrBadge(e.row) + '</span>' +
      '<a class="btn btn-small" href="' + cardHref(e.r) + '">Speel</a><a class="btn btn-small btn-ghost" href="#/regels/' + e.r.parts[0] + '">Regel</a>' +
      '<div class="hf-desc" hidden>' + whatHtml(e.r) + '<p>' + esc(e.r.sub || '') + '</p><div class="sk-delen" data-delen="' + esc(slugOf(e.r.title)) + '"></div></div></li>';
  }
  // Per groep: a foldable section per group, inside it the topics under their card (De / het, Woorden per situatie ...).
  // Cards go A2, B1, B2; within a level they keep the sort order of their first topic (weakest first); folded groups are remembered.
  function focusGroupsHtml(list) {
    const closed = new Set(store.get('games.focusClosed', []));
    return SKILLS.map(gr => {
      const es = list.filter(e => e.group === gr.group);
      if (!es.length) return '';

      return '<details class="hf-grp" data-grp="' + esc(gr.group) + '"' + (closed.has(gr.group) ? '' : ' open') + '><summary><span class="sk-caret" aria-hidden="true"></span><b>' + esc(gr.group) + '</b>' +
        '<span class="hf-gn">' + es.length + ' oefening' + (es.length === 1 ? '' : 'en') + '</span></summary>' +
        '<div class="hf-gtest">' + testBtn('groep', gr.group, 'Toets: alles uit ' + gr.group) + '</div>' +
        '<ul class="hf-weak">' + es.map(focusItemHtml).join('') + '</ul>' +
        '</details>';
    }).join('');
  }
  // the card tracker, filled when you open a card: how many of its questions you have had, and which ones
  // went wrong (or right) every time in your last rounds (max 3, at least 2)
  const trackLabel = it => {
    const p = it.kind === 'pair' ? it : it.pair;
    return p && p.nl ? '<b>' + esc(p.nl) + '</b> <i>' + esc(p.en || '') + '</i>' : answerHtml(it);
  };
  // how far you are with a set of questions: seen, always right, always wrong (last 2 or 3 rounds with that question)
  function trackCounts(items) {
    const hist = ItemHist.all(), lv = WordLvl.all(), bad = [], goodSet = new Set();
    let had = 0, good = 0;
    items.forEach(it => {
      const h = hist[it.key];
      if (h != null || lv[it.key] != null) had++;
      // the last 2 rounds it came up in: both right = steeds goed, both wrong = steeds fout (an older mistake no longer counts)
      const l2 = h ? h.slice(-2) : '';
      if (l2 === '00') bad.push(it); else if (l2 === '11') { good++; goodSet.add(it.key); }
    });
    return { total: items.length, had, good, bad, goodSet };
  }
  // the questions a game or card covers (each once, no writing tasks)
  // every topic is built once for the counters (seen, steeds goed, your mistakes), not once per card that shows it
  const topicScope = new Map();
  function topicItems(g, t, data) {
    const k = g.id + '/' + t.id;
    if (!topicScope.has(k)) { let l = []; try { l = itemsFor(g, data, t.id); } catch (e) {} topicScope.set(k, l); }
    return topicScope.get(k);
  }
  // build all topics in small steps, so the page stays usable on a phone while the counters fill in
  let warmP = null;
  function warmTopics(data) {
    if (!warmP) warmP = (async () => {
      for (const g of GAMES) for (const t of g.topics) {
        if (topicScope.has(g.id + '/' + t.id)) continue;
        topicItems(g, t, data);
        await new Promise(r => setTimeout(r, 0));
      }
    })();
    return warmP;
  }
  function scopeOf(refs, data) {
    const seen = new Set(), items = [];
    refs.forEach(({ g, t }) => { if (!g || !t) return; topicItems(g, t, data).forEach(it => { if (it.kind === 'opdracht' || seen.has(it.key)) return; seen.add(it.key); items.push(it); }); });
    return items;
  }
  // top right of the game: new, always right, always wrong, out of all the questions of this game or card
  function hudTrack(S) {
    const box = $('#hudTrack'); if (!box) return;
    if (!S.scope || !S.scope.length) { box.hidden = true; return; }
    if (!S.trackStart) S.trackStart = trackCounts(S.scope); // where you stood when the round began, for the end screen
    box.hidden = true; // the counts are on the end screen, the game bar only shows the progress
  }
  async function fillTrack(box) {
    const row = ALL_ROWS().find(r => slugOf(r.title) === box.dataset.track);
    if (!row) return;
    let data;
    try { data = await loadAll(); } catch (e) { return; }
    const seen = new Set(), items = [];
    row.parts.forEach(ref => {
      const { g, t } = partOf(ref); if (!t) return;
      itemsFor(g, data, t.id).forEach(it => { if (it.kind === 'opdracht' || seen.has(it.key)) return; seen.add(it.key); items.push(it); });
    });
    if (!items.length) { box.innerHTML = ''; return; }
    const { had, good, bad } = trackCounts(items);
    box.innerHTML = '<p class="sk-cover sk-wl sk-tr"><span class="tr-s">Gezien <b>' + had + '</b> van <b>' + items.length + '</b></span>' +
      '<span class="tr-bad">Steeds fout <b>' + bad.length + '</b></span><span class="tr-good">Steeds goed <b>' + good + '</b></span></p>' +
      (bad.length ? '<details class="tr-list"><summary>Welke gaan steeds fout?</summary><ul>' + bad.slice(0, 40).map(it => '<li>' + trackLabel(it) + '</li>').join('') + '</ul>' +
        (bad.length > 40 ? '<p class="sk-cover">en nog ' + (bad.length - 40) + ' meer</p>' : '') + '</details>' : '') +
      '<p class="sk-cover tr-note">Steeds fout of steeds goed: in je laatste rondes met die vraag (maximaal 3, minstens 2) elke keer fout of elke keer goed. Alleen je eerste antwoord in een ronde telt, en goed met een hint telt niet mee.</p>';
  }
  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('[data-srsclear]')) { if (confirm('Alle ' + Object.keys(Review.all()).length + ' vragen uit de herhaling halen? Nieuwe fouten komen er vanaf nu weer in.')) { Review.clear(); renderHub(true); } return; }
    const b = e.target.closest && e.target.closest('.hf-name'); if (!b) return;
    const d = b.closest('li').querySelector('.hf-desc'); if (!d) return;
    d.hidden = !d.hidden; b.setAttribute('aria-expanded', String(!d.hidden));
    const dbox = d.querySelector('.sk-delen'); if (!d.hidden && dbox) fillDelen(dbox);
  });
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (d.open && d.parentElement && d.parentElement.matches('.sk-row')) { const box = d.querySelector('.sk-track'); if (box) fillTrack(box); const dbox = d.querySelector('.sk-delen'); if (dbox) fillDelen(dbox); }
    if (!d.matches || !d.matches('.hf-grp')) return;
    const closed = new Set(store.get('games.focusClosed', []));
    if (d.open) closed.delete(d.dataset.grp); else closed.add(d.dataset.grp);
    store.set('games.focusClosed', [...closed]);
  }, true);
  // Alles selecteren ticks every row; unticking one row unticks Alles selecteren
  document.addEventListener('change', e => {
    if (e.target.matches('[data-selall]')) document.querySelectorAll('[data-sel]').forEach(x => { x.checked = e.target.checked; });
    else if (e.target.matches('[data-sel]') && !e.target.checked && $('[data-selall]')) $('[data-selall]').checked = false;
  });
  // filter chips, show all, reset scores
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-ff], [data-ffsort], [data-ffclear], [data-reset]');
    if (!c || $('#hub').hidden) return;
    const f = focusSel();
    // a filter redraws only the panel and keeps your place on the page (it used to jump to the top)
    const keep = () => {
      // only the Werk hieraan list is drawn again; the button you tapped stays where it was on the screen
      const old = $('.hub-focus'), sel = c.dataset.ff != null ? '[data-ff="' + c.dataset.ff + '"]' : c.dataset.ffsort ? '[data-ffsort]' : '[data-ff]';
      const top = c.getBoundingClientRect().top;
      if (!old) { renderPanel(); return; }
      const tmp = document.createElement('div'); tmp.innerHTML = hubFocusHtml();
      old.replaceWith(tmp.firstElementChild); fillFocusSeen();
      const now = $(sel); if (now) window.scrollBy(0, now.getBoundingClientRect().top - top);
    };
    if (c.dataset.ff != null) { const id = c.dataset.ff; f.sel = f.sel.includes(id) ? f.sel.filter(x => x !== id) : [...f.sel, id]; store.set('games.focusSel', f); keep(); return; }
    if (c.dataset.ffclear) { f.sel = []; store.set('games.focusSel', f); keep(); return; }
    if (c.dataset.ffsort) { f.desc = !f.desc; store.set('games.focusSel', f); keep(); return; }
    // Alles selecteren covers every topic that passes the filters, also the ones folded away under Toon alle
    const selAll = $('[data-selall]') && $('[data-selall]').checked;
    const refs = c.dataset.reset === 'all' ? focusEntries().map(x => x.ref)
      : selAll ? focusList(focusEntries(), f).map(x => x.ref) : [...document.querySelectorAll('[data-sel]:checked')].map(x => x.dataset.sel);
    if (!refs.length) { alert('Vink eerst een of meer oefeningen aan.'); return; }
    if (!confirm(c.dataset.reset === 'all' ? 'De score van alle oefeningen wissen? Ze beginnen dan opnieuw (je bewaarde fouten blijven).' : refs.length + ' oefening(en) opnieuw laten beginnen? De score wordt gewist (je bewaarde fouten blijven).')) return;
    // a selected line is a card: clear every part of it
    clearScores(refs.flatMap(slug => (ALL_ROWS().find(r => slugOf(r.title) === slug) || { parts: [] }).parts));
  });
  // Hub: the level summary, a search box, tabs (Werk hieraan + the SKILLS groups) and one panel.
  // games.hubTab remembers the tab; typing in the search box shows matching cards from every group.
  const TABS = [{ id: 'werk', label: 'Werk hieraan' }, ...SKILLS.map(gr => ({ id: gr.group, label: gr.group })), { id: 'verhaal', label: 'Verhaal' }, { id: 'samen', label: 'Samen spelen' }];
  // keep: redraw in place (after a reset, or when old mistakes were cleaned up), without jumping to the top
  function renderHub(keep) {
    const y = window.scrollY;
    stopCurrent();
    $('#hubGroups').innerHTML = reviewHtml() + cefrSummaryHtml() +
      '<div id="hubPanel"></div>';
    renderPanel();
    show('hub');
    if (keep) window.scrollTo(0, y);
    // the counts that need every question built come after the hub has been drawn, so it shows at once
    const nav = navSeq;
    setTimeout(() => { if (nav !== navSeq || $('#hub').hidden) return; fillCefrSeen(); pruneMisses().then(changed => { if (changed && !$('#hub').hidden) renderHub(true); }); }, 50);
  }

  // saved mistakes whose question no longer exists (removed or reworded) are dropped,
  // so the Fouten button never counts questions it cannot show
  let prunedOnce = false;
  async function pruneMisses() {
    if (prunedOnce) return false;
    let data;
    try { data = await loadAll(); await warmTopics(data); } catch (e) { return false; }
    if (prunedOnce) return false;
    prunedOnce = true;
    const all = Misses.all(); let changed = false;
    // once: the mistakes saved before the spaced review existed go into it, due today
    const seed = !store.get('games.srsSeeded'), srs = seed ? Review.all() : null;
    GAMES.forEach(g => {
      if (!all[g.id] || !all[g.id].length) return;
      const items = g.topics.flatMap(t => topicItems(g, t, data)), keys = new Set(items.map(it => it.key));
      if (seed) all[g.id].forEach(k => { const it = items.find(x => x.key === k), id = it && Review.id(g.id, it); if (id && !srs[id]) { srs[id] = { b: 0, due: today() }; changed = true; } });
      const kept = all[g.id].filter(k => keys.has(k));
      if (kept.length !== all[g.id].length) { all[g.id] = kept; changed = true; }
    });
    if (seed) { store.set('games.srs', srs); store.set('games.srsSeeded', 1); }
    if (changed) store.set('games.misses', all);
    return changed;
  }

  // Samen spelen (core/games-party.js): group games outside the session, nothing is scored or saved
  async function startParty(id) {
    stopCurrent();
    let data;
    const nav = navSeq;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    if (nav !== navSeq) return;
    store.set('games.hubTab', 'samen'); // Stop brings you back to the Samen spelen tab
    if (!window.SpeelhalParty.start(id, data, $('#party'))) { location.hash = '#/'; return; }
    show('party');
  }
  // Verhaal (core/games-story.js): the story game, saved per episode; /nieuw starts the episode again
  function startStory(id, fresh) {
    stopCurrent();
    store.set('games.hubTab', 'verhaal');
    if (!window.SpeelhalStory.start(id, $('#story'), fresh)) { location.hash = '#/'; return; }
    if (fresh) history.replaceState(null, '', '#/verhaal/' + id); // a reload continues instead of starting over
    show('story');
  }
  function stopCurrent() {
    if (window.SpeelhalParty) window.SpeelhalParty.stop();
    if (window.SpeelhalStory) window.SpeelhalStory.stop();
    closeRuleSheet();
    if (current && current.S) current.S.stopped = true;
    if (current && current.engine) current.engine.stop();
    if (liveEngine) { liveEngine.stop(); liveEngine = null; }
    current = null;
    clearFeedback();
  }
  function clearFeedback() { const fb = $('#feedback'); fb.hidden = true; fb.innerHTML = ''; Feedback.go = null; }

  // a round: half questions you never had (taken in turn from each list), half you had, the weakest first
  // (wrong last time, then most often wrong); too few of one kind: more of the other
  function takeTurns(lists, n) {
    const res = [];
    for (let i = 0; res.length < n && lists.some(l => i < l.length); i++) shuffle(lists).forEach(l => { if (l[i] && res.length < n) res.push(l[i]); });
    return res;
  }
  function newAndRepeat(lists, n) {
    const hist = ItemHist.all(), lv = WordLvl.all(), seen = it => hist[it.key] != null || lv[it.key] != null;
    const uniqKey = l => { const ks = new Set(); return l.filter(it => !ks.has(it.key) && ks.add(it.key)); };
    const freshLists = lists.map(l => l.filter(it => !seen(it))).filter(l => l.length);
    const weak = it => { const h = hist[it.key] || ''; return (h.endsWith('0') ? 10 : 0) + (h.match(/0/g) || []).length; };
    const old = uniqKey(shuffle(lists.flat().filter(seen))).sort((x, y) => weak(y) - weak(x));
    const freshN = freshLists.reduce((k, l) => k + l.length, 0);
    const nf = Math.min(freshN, Math.max(Math.round(n / 2), n - old.length));
    const fresh = uniqKey(takeTurns(freshLists, nf));
    return fresh.concat(old.filter(it => !fresh.some(f => f.key === it.key)).slice(0, n - fresh.length));
  }
  async function startGame(id, mode, hard) {
    const game = GAMES.find(g => g.id === id);
    if (!game) { location.hash = '#/'; return; }
    hard = !!hard && hasHard(game) && !modeNoHard(game, mode);
    const multi = /\+/.test(mode) ? mode.split('+').map(m => game.topics.find(t => t.id === m)).filter(Boolean) : null;
    const topic = game.topics.find(t => t.id === mode) || null;
    if (mode !== 'normal' && mode !== 'fouten' && !topic && !(multi && multi.length)) { location.hash = '#/spel/' + id; return; }
    stopCurrent();
    let data;
    const nav = navSeq;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    if (nav !== navSeq) return;
    let items;
    if (mode === 'fouten') {
      const keys = new Set(Misses.list(id));
      const seen = new Set();
      items = shuffle(allItems(game, data).filter(it => keys.has(it.key) && !seen.has(it.key) && seen.add(it.key)));
      if (!items.length) {
        const m = Misses.all(); delete m[id]; store.set('games.misses', m);
        alert('Er staan geen fouten meer klaar voor ' + game.title + '. Ze hoorden bij vragen die niet meer bestaan, of je hebt ze al goed gedaan.');
        location.hash = '#/'; return;
      }
    } else if (topic) items = topic.keepOrder ? itemsFor(game, data, topic.id) : shuffle(itemsFor(game, data, topic.id));
    else if (multi) items = itemsFor(Object.assign({}, game, { topics: multi }), data, null);
    else items = itemsFor(game, data, null);
    if (!items.length) { alert('Hier staan nog geen oefeningen in.'); location.hash = '#/'; return; }
    // Zwaar on a word question: type the Dutch for the English (the pair it was made from); topics without Zwaar (de / het) stay out
    if (hard) items = items.filter(it => !modeNoHard(game, it.topicId)).map(it => it.typed || it.pair ? Object.assign({}, it.typed || it.pair, { topic: it.topic, topicId: it.topicId, gameId: it.gameId }) : it);
    else items = items.map(promoteWord);
    const pool = items;
    const n0 = topic && topic.round ? topic.round : !hard && game.round ? game.round : ENGINES[hard ? 'typ' : game.engine].round;
    // short questions (choice, typing): 20 a round, like a card. Big ones (sentence builder, reading, writing) keep their size.
    // Half new, half to repeat (weakest first), taken in turn from each topic; contrast sets (at most 3) at the end of a mix
    const isSet = it => it.kind === 'set';
    const short = it => !['opdracht', 'read'].includes(it.kind) && !['build', 'contrast', 'lezen', 'opdracht'].includes(it.engine || game.engine);
    const plain = items.filter(it => !isSet(it)), sets = topic ? [] : items.filter(isSet).slice(0, 3);
    const mixable = mode !== 'fouten' && !(topic && topic.keepOrder) && plain.length;
    const n = mixable && plain.every(short) ? Math.max(n0, CARD_ROUND) : n0;
    if (mixable) {
      const byTopic = {}; plain.forEach(it => (byTopic[it.topicId || ''] = byTopic[it.topicId || ''] || []).push(it));
      items = newAndRepeat(Object.values(byTopic).map(l => shuffle(l)), n - sets.length).concat(sets);
    } else if (sets.length) items = [...plain.slice(0, n - sets.length), ...sets];
    else items = items.slice(0, n);
    // word cards after the questions, so the screen does not switch back and forth; within each, words of one type
    // together (it.order: nouns, verbs, adjectives, phrases)
    const byOrder = list => list.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    items = byOrder(items);
    if (!hard && mode !== 'fouten') items = items.concat(zelfTail(items, (topic ? [topic] : multi || game.topics).map(t => ({ g: game, t })), data));
    const S = new Session(game, items, mode);
    S.hard = hard;
    if (mode !== 'fouten') S.scope = scopeOf((topic ? [topic] : multi || game.topics).map(t => ({ g: game, t })), data);
    // for Zwaar: other words with the same meaning also count
    S.pool = hard ? allItems(game, data).filter(it => !modeNoHard(game, it.topicId)).map(it => it.typed || it.pair || it) : pool;
    // played from a card (exactly its exercises): the card's name, so the title matches the hub
    const played = (topic ? [topic] : multi || []).map(t => game.id + '/' + t.id).sort().join(' ');
    const card = played && ALL_ROWS().find(r => !r.soon && r.parts.slice().sort().join(' ') === played);
    stageTitle(game.title, mode === 'fouten' ? 'Je fouten' : card ? card.title : topic && game.topics.length > 1 ? topic.label : multi ? (multi.length > 2 ? multi.length + ' onderwerpen door elkaar' : multi.map(t => t.label).join(' + ')) : '', hard);
    show('stage');
    current = { S };
    hud();
    mountEngine(S);
  }

  // the end screen: what this round changed in the whole game or card (new questions, steeds goed, steeds fout)
  function progressHtml(S) {
    if (!S.scope || !S.trackStart || !S.log.length) return '';
    const a = S.trackStart, b = trackCounts(S.scope);
    const d = n => n > 0 ? ' <i class="ep-up">+' + n + '</i>' : n < 0 ? ' <i class="ep-down">' + n + '</i>' : '';
    const learned = S.scope.filter(it => b.goodSet.has(it.key) && !a.goodSet.has(it.key));
    const box = (n, lab, t, cls) => '<div class="' + (cls || '') + '" title="' + t + '"><b>' + n + '</b><span>' + lab + '</span></div>';
    return '<h3>Je voortgang in dit spel</h3><p class="sk-cover">Van alle ' + b.total + ' vragen, na deze ronde. Het kleine getal is wat deze ronde veranderde. ' +
      '<b>Steeds goed</b> en <b>steeds fout</b> tellen over meerdere rondes: een vraag telt pas mee als je hem minstens 2 keer hebt gehad (in 2 rondes), en dan je laatste 2 keer allebei goed of allebei fout. Na je eerste ronde staan ze dus vaak nog op 0.</p>' +
      '<div class="end-stats end-prog">' +
      box((b.had - a.had), 'nieuwe vragen gehad', 'Vragen die je deze ronde voor het eerst kreeg.') +
      box((b.total - b.had), 'nog nieuw', 'Vragen die je nog nooit hebt gehad.') +
      box(b.good + d(b.good - a.good), 'steeds goed <small>laatste 2 keer</small>', 'De laatste 2 keer dat je deze vraag kreeg allebei meteen goed.', 'tr-good') +
      box(b.bad.length + d(b.bad.length - a.bad.length), 'steeds fout <small>laatste 2 keer</small>', 'De laatste 2 keer dat je deze vraag kreeg allebei fout. Die komen vaker terug.', 'tr-bad') + '</div>' +
      (learned.length ? '<details class="tr-list" open><summary>Nu steeds goed (' + learned.length + ')</summary><ul>' + learned.slice(0, 30).map(it => '<li>' + trackLabel(it) + '</li>').join('') + '</ul></details>' : '');
  }
  function endGame() {
    if (!current) return;
    const S = current.S;
    current.engine.stop();
    // the round is over: timers it still had waiting (the next question, a feedback card) must not fire on the end screen
    // or on the hub after it (they used to bring the game back, so ← Speelhal needed a second click)
    S.stopped = true;
    clearFeedback();
    const log = S.log.filter(l => !l.item.extra), total = log.length, pct = total ? log.filter(l => l.ok).length / total : 0; // repeats do not count
    const stars = !total ? 0 : S.hearts <= 0 ? (pct >= 0.5 ? 1 : 0) : pct >= 0.9 ? 3 : pct >= 0.7 ? 2 : 1;
    const isCard = S.game.id === 'kaart';
    if (stars >= 2) Sound.win();
    const missed = log.filter(l => !l.ok), testKind = isCard && S.game.testKind;
    if (testKind && total) { const t = store.get('games.tests', {}); t[testKind + '|' + S.game.slug] = { pct: Math.round(pct * 100), n: total, at: Date.now() }; store.set('games.tests', t); }
    // a card: the same buttons as a game (fouten, regels), one per game the card takes its exercises from
    const cardRow = isCard && !testKind ? ALL_ROWS().find(r => slugOf(r.title) === S.game.slug) : null;
    const cardGames = cardRow ? [...new Set(cardRow.parts.map(p => p.split('/')[0]))].filter(id => GAMES.some(g => g.id === id)) : [];
    const gTitle = id => cardGames.length > 1 ? ' (' + esc((GAMES.find(g => g.id === id) || {}).title || id) + ')' : '';
    const cardBtns = cardGames.filter(id => Misses.list(id).length).map(id => '<a class="btn btn-ghost" href="' + playHref(id, 'fouten', S.hard) + '">Oefen mijn fouten' + gTitle(id) + (S.hard ? ' (zwaar)' : '') + '</a>').join('') +
      cardGames.map(id => '<a class="btn btn-ghost" href="#/regels/' + cardRow.parts.find(p => p.split('/')[0] === id) + '">Regels van dit spel' + gTitle(id) + '</a>').join('');
    $('#endBox').innerHTML =
      '<div class="end-head">' + blob(S.hearts > 0 ? 'yellow' : 'blue', S.hearts > 0 ? 'happy' : 'sad') +
      '<div><h2>' + (!total ? 'Gestopt' : S.hearts <= 0 ? 'Game over' : stars === 3 ? 'Perfect!' : 'Goed gedaan!') + '</h2>' +
      '<div class="stars">' + [0, 1, 2].map(i => '<span class="star' + (i < stars ? ' on' : '') + '"></span>').join('') + '</div>' +
      // the round stopped early: say why, so 8/18 at the top makes sense
      (S.outAt != null && total && S.outAt < S.count().real ? '<p class="end-why">Je levens waren op na vraag ' + S.outAt + ' van de ' + S.count().real + '. De vragen die je niet kreeg, komen in een volgende ronde.</p>' : '') +
      '</div></div>' +
      '<div class="end-stats"><div><b>' + (total ? Math.round(pct * 100) + '%' : '&ndash;') + '</b><span>' + (total ? 'goed' : 'geen antwoorden, telt niet mee') + '</span></div>' +
      '<div><b>' + log.filter(l => l.ok).length + ' van ' + total + '</b><span>vragen goed</span></div><div><b>' + S.bestStreak + '</b><span>langste reeks</span></div></div>' +
      '<div class="end-btns"><button class="btn" id="againBtn" title="Toets 1">Nog een keer <span class="key-hint">(1)</span></button>' +
      (isCard && !testKind && cardHasHard(ALL_ROWS().find(r => slugOf(r.title) === S.game.slug) || { parts: [] }) ? '<a class="btn btn-ghost' + (S.hard ? '' : ' btn-hard') + '" href="#/kaart/' + S.game.slug + (S.hard ? '' : '/zwaar') + '">' + (S.hard ? 'Normaal spelen' : 'Probeer zwaar') + '</a>' : '') +
      (!isCard && hasHard(S.game) && !modeNoHard(S.game, S.mode) ? '<a class="btn btn-ghost' + (S.hard ? '' : ' btn-hard') + '" href="' + playHref(S.game.id, S.mode === 'normal' ? null : S.mode, !S.hard) + '">' + (S.hard ? 'Normaal spelen' : 'Probeer zwaar') + '</a>' : '') +
      (!isCard && Misses.list(S.game.id).length ? '<a class="btn btn-ghost" href="' + playHref(S.game.id, 'fouten', S.hard) + '">Oefen mijn fouten' + (S.hard ? ' (zwaar)' : '') + '</a>' : '') +
      (isCard ? cardBtns : '<a class="btn btn-ghost" href="#/regels/' + S.game.id + '">Regels van dit spel</a>') +
      '<a class="btn btn-ghost" href="#/">Naar de speelhal</a></div>' +
      (testKind ? testTableHtml(S) : '') + progressHtml(S) +
      (missed.length ? '<h3>Fouten van deze ronde</h3><ul class="end-miss">' + missed.map(l => {
        const it = l.item;
        return '<li><div class="m-top"><span class="m-tag">' + esc(l.pattern) + '</span></div>' +
          '<div class="m-row"><span class="m-lab">Goed</span><span class="m-ans">' + answerHtml(it) + '</span></div>' +
          '<div class="m-row"><span class="m-lab">Jij</span><span class="m-given">' + (l.given ? '<span class="nee">' + esc(l.given) + '</span>' : '(niets)') + '</span></div>' +
          (it.x ? '<details class="m-why"><summary>Waarom?</summary><div class="m-x">' + it.x + '</div></details>' : '') + '</li>';
      }).join('') + '</ul>' : '') +
      (isCard ? (cardGames.filter(id => Patterns.top(id, 2, 5).length).map(id => commonHtml(id, new Set(missed.map(l => l.pattern)))).join('') || (cardGames.length ? commonHtml(cardGames[0], new Set()) : '')) : commonHtml(S.game.id, new Set(missed.map(l => l.pattern))));

    $('#againBtn').onclick = () => (S.game.slug === 'herhaling' ? startReview() : isCard ? startCard(S.game.slug, S.hard, testKind, S.game.deel) : startGame(S.game.id, S.mode, S.hard));
    current = null;
    show('end');
  }

  // Toets result per topic, weakest first, with a button to practise it
  function testTableHtml(S) {
    const by = {};
    S.log.filter(l => !l.item.extra).forEach(l => { const k = (l.item.gameId || S.game.id) + '/' + l.item.topicId; (by[k] = by[k] || { label: l.item.topic, r: 0, n: 0 }); by[k].n++; if (l.ok) by[k].r++; });
    const rows = Object.entries(by).map(([ref, x]) => Object.assign({ ref, pct: Math.round(x.r / x.n * 100) }, x)).sort((a, b) => a.pct - b.pct);
    return '<h3>Per onderwerp</h3><table class="rule-table test-table"><thead><tr><th>Onderwerp</th><th>Goed</th><th>%</th><th></th></tr></thead><tbody>' +
      rows.map(x => '<tr><td>' + esc(x.label || x.ref) + '</td><td>' + x.r + ' van ' + x.n + '</td><td><span class="sk-pct pg-' + (x.pct >= 90 ? 'good' : x.pct >= 70 ? 'mid' : 'low') + '">' + x.pct + '%</span></td>' +
        '<td>' + (x.pct < 100 ? '<a class="btn btn-small" href="#/spel/' + x.ref + '">Oefen</a>' : '') + '</td></tr>').join('') + '</tbody></table>';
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
      '<li><div class="c-head"><span class="c-n" title="Zo vaak fout bij deze regel">' + p.n + 'x fout</span><b>' + esc(lab) + '</b>' + (thisRound.has(lab) ? '<span class="c-now">ook deze ronde</span>' : '') + ruleLink(gameId, p.topic) + '</div>' +
      '<div class="c-ex">' + p.ex.map(e => '<div class="m-row"><span class="m-ans">' + e.ans + '</span>' + (e.given ? '<span class="m-given">jij: <span class="nee">' + esc(e.given) + '</span></span>' : '') + '</div>').join('') + '</div>' +
      (p.x ? '<details class="m-why"><summary>Waarom?</summary><div class="m-x">' + p.x + '</div></details>' : '') + '</li>'
    ).join('') + '</ul>';
  }
  // the hub tab to show (games.hubTab), Werk hieraan when it is unknown
  function currentTab() { return 'werk'; } // one view: Werk hieraan has every card
  const norm = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // the search box sits under the filters: typing fills only #hubHits (the box keeps its focus), the list hides meanwhile
  function searchPanel() {
    const q = norm(($('#hubSearch') || {}).value || '').trim(), box = $('#hubHits'); if (!box) return;
    $('#hubGroups').classList.toggle('searching', !!q);
    if (!q) { box.innerHTML = ''; return; }
    const hits = SKILLS.flatMap(gr => gr.rows.filter(r => norm([r.title, r.sub, ...r.parts.map(ref => (partOf(ref).t || {}).label || '')].join(' ')).includes(q)));
    box.innerHTML = hits.length ? '<ul class="sk-list">' + hits.map(skillRowHtml).join('') + '</ul>' : '<p class="hc-note">Niets gevonden voor "' + esc(q) + '".</p>';
    fillFocusSeen();
  }
  // Woord van vandaag: one word with several meanings, a new one every day (same word all day, in order through the list)
  let WVD = null;
  // back = 1: yesterday's word (a button switches between vandaag and gisteren)
  function fillWordOfDay(back) {
    back = back ? 1 : 0;
    const box = $('#wvd'); if (!box) return;
    (WVD ? Promise.resolve(WVD) : fetchJSON('data/woord-van-de-dag.json').then(l => (WVD = l))).then(list => {
      if (!list || !list.length || !document.body.contains(box)) return;
      const now = new Date(), day = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
      const w = list[((day - back - 20816) % list.length + list.length) % list.length]; // 20816 = 29 Dec 2026, the first word
      const rows = (h, r) => '<table class="rule-table wvd-t"><thead><tr>' + h.map(x => '<th>' + x + '</th>').join('') + '</tr></thead><tbody>' +
        r.map(c => '<tr><td>' + esc(c[0]) + '</td><td>' + c[1] + '</td><td>' + esc(c[2]) + '</td></tr>').join('') + '</tbody></table>';
      const open = store.get('games.wvdOpen', !window.matchMedia('(max-width: 640px)').matches); // on a phone it starts folded, so the page is not one long word
      box.innerHTML = '<details' + (open ? ' open' : '') + '><summary><span class="sk-caret" aria-hidden="true"></span><span class="wvd-lab">' + (back ? 'Woord van gisteren' : 'Woord van vandaag') + '</span> <b>' + esc(w.w) + '</b> <span class="wvd-en">' + esc(w.en) + '</span>' +
        (w.kind ? ' <span class="wvd-kind">' + esc(w.kind) + '</span>' : '') + '</summary>' +
        '<p class="wvd-intro">' + esc(w.intro || '') + '</p>' +
        (w.forms && w.forms.length ? rows(['Vorm', 'Nederlands', 'Engels'], w.forms) : '') +
        (w.meanings && w.meanings.length ? '<h4>Betekenissen</h4>' + rows(['Betekenis', 'Voorbeeld', 'Engels'], w.meanings) : '') +
        (w.tip ? '<p class="rule-trick"><span class="trick-lab">Tip</span> ' + esc(w.tip) + '</p>' : '') +
        '<p class="wvd-nav"><button type="button" class="btn btn-small btn-ghost" data-wvd="' + (back ? 0 : 1) + '">' + (back ? 'Terug naar het woord van vandaag' : 'Het woord van gisteren') + '</button></p></details>';
      box.querySelector('details').addEventListener('toggle', e => store.set('games.wvdOpen', e.target.open));
      box.querySelector('[data-wvd]').addEventListener('click', e => { store.set('games.wvdOpen', true); fillWordOfDay(e.currentTarget.dataset.wvd === '1'); });
    }).catch(() => {});
  }
  function renderPanel() {
    const typed = ($('#hubSearch') || {}).value || '', panel = $('#hubPanel');
    const tab = currentTab();
    if (tab === 'werk') {
      panel.innerHTML = '<section id="wvd" class="wvd"></section>' + quickDrillsHtml() + hubFocusHtml() + hubCommonHtml() +
        '<p class="hub-export"><button type="button" class="btn btn-small btn-ghost" data-export="1">Alle vragen en antwoorden downloaden (JSON)</button></p>'; fillWordOfDay(); setTimeout(fillFocusSeen, 30);
      if (typed) { $('#hubSearch').value = typed; searchPanel(); } else $('#hubGroups').classList.remove('searching');
      return;
    }
    if (tab === 'samen') { panel.innerHTML = window.SpeelhalParty.panelHtml(); return; }
    if (tab === 'verhaal') { panel.innerHTML = window.SpeelhalStory.panelHtml(); return; }
    const gr = SKILLS.find(g => g.group === tab);
    // easiest first: A2, then B1, then B2 (the order within a level stays as written)
    const byLevel = gr.rows.map((r, i) => [r, i]).sort((x, y) => cefrOf(x[0].title).localeCompare(cefrOf(y[0].title)) || x[1] - y[1]).map(x => x[0]);
    panel.innerHTML = groupTestHtml(gr) + '<ul class="sk-list">' + byLevel.map(skillRowHtml).join('') + '</ul>';
    fillFocusSeen();
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    store.set('games.hubTab', t.dataset.tab);
    const s = $('#hubSearch'); if (s) s.value = '';
    document.querySelectorAll('.hub-tab').forEach(b => { const on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    renderPanel();
  });
  document.addEventListener('input', e => { if (e.target.id === 'hubSearch') searchPanel(); });
  // every question of every part as JSON: question, options, the correct answer (and other accepted answers), English, explanation
  async function exportAll(btn) {
    btn.disabled = true; btn.textContent = 'Bezig ...';
    let data; try { data = await loadAll(); } catch (e) { btn.disabled = false; return; }
    const txt = h => { const d = document.createElement('div'); d.innerHTML = String(h == null ? '' : h).replace(/<(br|div|p|li|tr|td|span)\b/gi, ' <$1'); d.querySelectorAll('button, .q-how').forEach(b => b.remove()); return d.textContent.replace(/\s+/g, ' ').replace(/\s+([,.;:?!)])/g, '$1').trim(); };
    const one = it => {
      const a = [].concat(it.a == null ? [] : it.a).map(txt), o = {};
      if (it.kind === 'order') o.vraag = txt(it.q || 'Zet in de goede volgorde'), o.antwoord = txt(it.sentence || it.t || (it.sentences || []).join(' '));
      else if (it.kind === 'pair') o.vraag = txt(it.nl), o.antwoord = txt(it.en);
      else if (it.kind === 'set') o.zinnen = (it.o || []).map(x => typeof x === 'object' ? x : txt(x)), o.uitleg = txt(it.x);
      else {
        o.vraag = txt(it.q);
        if (it.kind === 'read') o.tekst = it.title;
        if (Array.isArray(it.o) && it.o.length) o.opties = it.o.map(txt);
        o.antwoord = txt(it.show || a[0] || '');
        if (a.length > 1) o.ook_goed = [...new Set(a.slice(1))].filter(x => x !== o.antwoord);
      }
      if (it.en) o.engels = txt(it.en);
      if (it.x && !o.uitleg) o.uitleg = txt(it.x);
      return o;
    };
    const out = { gemaakt: new Date().toISOString().slice(0, 10), spellen: GAMES.map(g => {
      let all = []; try { all = allItems(g, data); } catch (e) {}
      return { spel: g.title, onderdelen: g.topics.map(t => ({ onderdeel: t.label, vragen: all.filter(it => it.topicId === t.id).map(one) })) };
    }) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'speelhal-vragen.json'; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    btn.disabled = false; btn.textContent = 'Alle vragen en antwoorden downloaden (JSON)';
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-export]'); if (b) exportAll(b); });
  // Quick drills: vervoegen, at the top of Werk hieraan: one rule of the recipe per button, 10 quick questions
  function quickDrillsHtml() {
    const any = QUICK_DRILLS.some(q => Stats.get(q.game, q.id));
    return '<section class="hub-quick"><h2>Quick drills</h2>' + (any ? '<button type="button" class="btn btn-small btn-ghost hq-reset-all" data-qreset="all">Alle scores resetten</button>' : '') +
      '<p>Korte reflexen, geen zinnen: één regel per drill, snel achter elkaar. Bovenaan zie je de regel als hij helpt.</p><div class="hq-list">' +
      QUICK_DRILLS.map(q => {
        const l = Stats.level(Stats.get(q.game, q.id));
        return '<div class="hq-item' + (l.pct != null ? ' has-reset' : '') + '"><a class="hq-card" href="#/spel/' + q.game + '/' + q.id + '"><b>' + esc(q.short) + (l.pct != null ? ' <span class="hq-pct">' + l.pct + '%</span>' : '') + '</b><span>' + esc(q.ex) + '</span></a>' +
          (l.pct != null ? '<button type="button" class="hq-reset" data-qreset="' + q.game + '/' + q.id + '" title="Score resetten" aria-label="Score van ' + esc(q.short) + ' resetten">Reset</button>' : '') + '</div>';
      }).join('') +
      '</div></section>';
  }
  // Reset on a Quick drill card (or all of them): the score starts again, saved mistakes stay
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-qreset]');
    if (!c) return;
    const refs = c.dataset.qreset === 'all' ? QUICK_DRILLS.map(q => q.game + '/' + q.id) : [c.dataset.qreset];
    const name = c.dataset.qreset === 'all' ? 'alle Quick drills' : (QUICK_DRILLS.find(q => q.game + '/' + q.id === c.dataset.qreset) || {}).short;
    if (!confirm('De score van ' + name + ' wissen? Je begint dan opnieuw (je bewaarde fouten blijven).')) return;
    clearScores(refs);
  });
  // the scores of these topics ('game/topic') start again, normal and Zwaar
  function clearScores(refs) {
    const st = store.get('games.stats', {});
    refs.forEach(r => { const k = r.replace('/', '|'); delete st[k]; delete st[k + '|zwaar']; });
    store.set('games.stats', st);
    renderHub(true);
  }


  // overview across all games (hub)
  // Je veelgemaakte fouten: only the exercises that hold saved mistakes, each with its own Oefen (filled by fillMistakeCards)
  function hubCommonHtml() {
    if (!Object.values(Misses.all()).some(l => l && l.length)) return '';
    setTimeout(fillMistakeCards, 40);
    return '<section class="hub-common"><div class="hc-top"><h2 class="hub-h">Je veelgemaakte fouten</h2><button type="button" class="btn btn-small btn-ghost" data-clear="" title="Alle bewaarde fouten van alle oefeningen wissen">Wis alles</button></div><div id="hcCards" class="hc-cards"></div></section>';
  }

  // where your saved mistakes are: every card (per tab) with questions you got wrong and have not yet got right again
  async function fillMistakeCards() {
    const box = $('#hcCards'); if (!box) return;
    let data; try { data = await loadAll(); await warmTopics(data); } catch (e) { return; }
    if (!document.body.contains(box)) return;
    const miss = {}; const missOf = id => miss[id] || (miss[id] = new Set(Misses.list(id)));
    const groups = SKILLS.map(gr => ({ group: gr.group, rows: gr.rows.filter(r => !r.soon).map(r => {
      const keys = new Set();
      r.parts.forEach(ref => { const { g, t } = partOf(ref); if (!t || !missOf(g.id).size) return; topicItems(g, t, data).forEach(it => { if (it.kind !== 'opdracht' && missOf(g.id).has(it.key)) keys.add(it.key); }); });
      return { r, n: keys.size };
    }).filter(x => x.n) })).filter(g => g.rows.length);
    if (!groups.length) { const sec = box.closest('section'); if (sec) sec.remove(); return; } // no mistakes left: no empty heading
    box.innerHTML = '<p class="hc-note">Elke oefening met vragen die je fout had en nog niet goed hebt gedaan. Oefen speelt alleen die vragen.</p>' +
      // one fold-out per section (Werkwoorden, Op Niveau ...), with its number of mistakes on the closed line
      groups.map(g => { const tot = g.rows.reduce((x, y) => x + y.n, 0);
        return '<details class="hc-gd"><summary><span class="sk-caret" aria-hidden="true"></span><b>' + esc(g.group) + '</b><span class="hc-gn">' + tot + ' ' + (tot === 1 ? 'fout' : 'fouten') + ' in ' + g.rows.length + ' ' + (g.rows.length === 1 ? 'oefening' : 'oefeningen') + '</span></summary><ul>' + g.rows.map(({ r, n }) =>
        '<li><span class="c-n">' + n + ' ' + (n === 1 ? 'fout' : 'fouten') + '</span><span class="hc-lab"><b>' + esc(r.title) + '</b></span><a class="btn btn-small" href="#/kaart/' + slugOf(r.title) + '/fouten">Oefen</a></li>').join('') + '</ul></details>'; }).join('');
  }

  // a memory tip shared by several topics shows in the first card that has it, not again in the next ones
  let mnemSeen = new Set();
  const noMnem = r => { if (!r || !r.mnem) return r; if (!mnemSeen.has(r.mnem)) { mnemSeen.add(r.mnem); return r; } return Object.assign({}, r, { mnem: '' }); };
  // one topic's rule: tables, points, trick
  function ruleBodyHtml(r) {
    // r.first: a short basic rule shown above everything else
    // r.mnem: one idea to remember the whole topic by (Onthoud het zo), above everything
    return (r.mnem ? '<div class="rule-trick rule-mnem"><span class="trick-lab">Onthoud het zo</span> ' + r.mnem + '</div>' : '') +
      (r.first ? '<div class="rule-first">' + r.first + '</div>' : '') + (r.tables || []).map(ruleTable).join('') +
      ((r.points || []).length ? '<ul>' + r.points.map(p => '<li>' + p + '</li>').join('') + '</ul>' : '') +
      (r.trick ? '<div class="rule-trick"><span class="trick-lab">Trucje</span> ' + r.trick +
        (r.ex ? '<div class="trick-ex"><span class="trick-ex-h">Bijvoorbeeld:</span> ' + r.ex + '</div>' : '') + '</div>' : '');
  }

  // the tables of a topic's rule that are about this question: a word-set table by its title, else the tables
  // whose first column holds the answer. null when that is all of them or none (then the sheet shows everything)
  function questionTables(r, it) {
    const tables = (r && r.tables) || [];
    if (tables.length < 2 || !it) return null;
    const plain = x => String(x || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
    const title = plain(it.title);
    let hit = title ? tables.filter(tb => plain(tb.t).startsWith(title)) : [];
    if (!hit.length) {
      const ans = [].concat(it.a || [], it.nl || [], it.show || []).map(plain).filter(a => a && a.length > 1);
      const has = (cell, a) => new RegExp('(^|[^a-zà-ÿ])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-zà-ÿ])').test(plain(cell));
      hit = tables.filter(tb => (tb.r || []).some(row => ans.some(a => has(row[0], a))));
    }
    return hit.length && hit.length < tables.length ? hit : null;
  }
  // Rule sheet during a game: the rule of the current question's topic, the game's other rules folded below.
  // The game waits (Pause.on) until you close it.
  let sheetFocus = null;
  async function openRuleSheet() {
    if (!current || !current.S || !current.S.item()) return;
    const S = current.S, it = S.item();
    const game = GAMES.find(g => g.id === (it.gameId || S.game.id)) || S.game;
    const rules = (await loadAll()).rules[game.id] || {};
    // a mixed topic (Wanneer zou?) has a rule per part: the item says which part it is from
    const units = game.topics.flatMap(t => t.parts || [t]).filter((u, i, all) => all.findIndex(x => x.id === u.id) === i);
    const here = units.find(t => t.id === (it.ruleId && rules[it.ruleId] ? it.ruleId : it.topicId) && rules[t.id]);
    const others = units.filter(t => t !== here && rules[t.id]);
    sheetFocus = document.activeElement;
    Pause.on = true;
    const sh = $('#ruleSheet');
    sh.innerHTML = '<div class="rs-card"><div class="rs-top"><h2>' + (here ? 'Regel: ' + esc(here.label) : 'Regels: ' + esc(game.title)) + '</h2>' +
      '<button type="button" class="btn btn-small" data-rs-close="1">Terug naar het spel</button></div>' +
      (!here && rules['*'] ? ruleBodyHtml(rules['*']) : '') +
      (here ? (() => {
        // only the tables about this question, the rest of the topic folded away
        const r = rules[here.id], hit = questionTables(r, it);
        if (!hit) return ruleBodyHtml(r);
        const rest = r.tables.filter(tb => !hit.includes(tb));
        return ruleBodyHtml(Object.assign({}, r, { tables: hit })) +
          '<details class="rs-more"><summary>Alle tabellen van ' + esc(here.label) + ' (' + rest.length + ' meer)</summary>' + rest.map(ruleTable).join('') + '</details>';
      })() : '') +
      (others.length ? (here ? '<h3 class="rs-more-h">Andere regels van ' + esc(game.title) + '</h3>' : '') + others.map(t =>
        '<details class="rs-more"' + (here || others.length > 1 ? '' : ' open') + '><summary>' + esc(t.label) + '</summary>' + ruleBodyHtml(rules[t.id]) + '</details>').join('') : '') +
      (!here && !others.length && !rules['*'] ? '<p class="hc-note">Voor dit spel is er geen regelkaart.</p>' : '') + '</div>';
    sh.hidden = false;
    sh.querySelector('[data-rs-close]').focus();
  }
  function closeRuleSheet() {
    const sh = $('#ruleSheet');
    if (sh.hidden) return;
    sh.hidden = true; sh.innerHTML = ''; Pause.on = false;
    // back to the answer box when there is one (the Regel click itself took the focus)
    const box = $('#stage').querySelector('input[type=text]:not([disabled]), textarea:not([disabled])');
    if (box) box.focus(); else if (sheetFocus && document.contains(sheetFocus) && sheetFocus.id !== 'hudRule') sheetFocus.focus();
  }
  document.addEventListener('click', e => {
    if (e.target.closest('#hudRule')) { openRuleSheet(); return; }
    if (e.target.closest('[data-rs-close]') || e.target.id === 'ruleSheet') closeRuleSheet();
  });

  // Rules page: #/regels/<game>[/<topic>]
  async function renderRules(id, topicId) {
    stopCurrent();
    const game = GAMES.find(g => g.id === id);
    if (!game) { location.hash = '#/'; return; }
    let data;
    const nav = navSeq;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    if (nav !== navSeq) return;
    const rules = data.rules[id] || {};
    const top = Patterns.top(id, 2, 4);
    mnemSeen = new Set();
    $('#rulesBox').innerHTML =
      '<div class="rules-head"><a class="btn btn-small btn-ghost" href="#/">&larr; Speelhal</a><h1>Regels: ' + esc(game.title) + '</h1></div>' +
      (top.length ? '<div class="rules-mine"><h2>Hier ga jij vaak de mist in</h2><ul>' + top.map(([lab, p]) =>
        '<li><span class="c-n" title="Zo vaak fout bij deze regel">' + p.n + 'x fout</span> ' + esc(lab) + '</li>').join('') + '</ul>' +
        '<button type="button" class="btn btn-small" data-clear="' + id + '">Wis fouten van dit spel</button></div>' : '') +
      // '*' = how the whole game works, for topics without a rule card of their own
      (rules['*'] ? '<section class="rule-card" id="r-all"><h2>Zo werkt het</h2>' + ruleBodyHtml(rules['*']) + '</section>' : '') +
      game.topics.filter(t => !t.quick).map(t => {
        // a mixed topic: one card with the rule of each part
        const r = rules[t.id] || (t.parts && t.parts.some(p => rules[p.id]) ? { mixed: true } : null);
        if (!r) return '';
        const l = Stats.level(Stats.get(id, t.id));
        return '<section class="rule-card" id="r-' + t.id + '"><h2>' + esc(t.label) + (l.pct != null ? ' <span class="pg-chip pg-' + l.cls + '">' + l.pct + '% &middot; ' + l.lab + '</span>' : '') + '</h2>' +
          (r.mixed ? t.parts.filter(p => rules[p.id]).map(p => '<h3 class="rule-part" id="r-' + p.id + '">' + esc(p.label) + '</h3>' + ruleBodyHtml(noMnem(rules[p.id]))).join('') : ruleBodyHtml(noMnem(r))) +
          '<div class="rule-btns"><a class="btn" href="#/spel/' + id + '/' + t.id + '">Speel: ' + esc(t.label) + '</a>' +
          (hasHard(game) && !t.noHard ? '<a class="btn btn-ghost btn-hard" href="' + playHref(id, t.id, true) + '">Zwaar</a>' : '') +
          (r.more || []).map(m => '<a class="btn btn-ghost" href="' + esc(m.href) + '">' + esc(m.label) + '</a>').join('') + '</div></section>';
      }).join('');
    show('rules');
    if (topicId) { const sec = document.getElementById('r-' + topicId) || document.getElementById('r-all'); if (sec) { sec.classList.add('flash'); sec.scrollIntoView({ block: 'start' }); } }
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

  function playHref(id, mode, hard) { return '#/spel/' + id + (mode ? '/' + mode : '') + (hard ? '/zwaar' : ''); }

  // top-left back link: hub goes back to Dutchmaxxing, everything else back to the hub
  function backLink() {
    const b = $('.sh-back'); if (!b) return;
    const inHub = !location.hash || location.hash === '#' || location.hash === '#/';
    b.href = inHub ? './' : '#/';
    b.classList.toggle('to-hub', !inHub);
    b.setAttribute('aria-label', inHub ? 'Terug naar Dutchmaxxing' : 'Terug naar de Speelhal');
    b.innerHTML = '&larr;<span> ' + (inHub ? 'Dutchmaxxing' : 'Speelhal') + '</span>';
  }
  let navSeq = 0; // bumped on every route; a page that was still loading checks it before it shows itself
  function route() {
    navSeq++;
    backLink();
    const tk = /^#\/taak\/([\w-]+)\/(.+)$/.exec(location.hash);
    if (tk) { startTask(tk[1], decodeURIComponent(tk[2])); return; }
    const k = /^#\/kaart\/([\w-]+)(?:\/deel\/(\d+))?(?:\/(zwaar))?$/.exec(location.hash);
    if (k) { startCard(k[1], !!k[3], null, k[2] ? +k[2] : null); return; }
    // #/kaart/<slug>/fouten: only the saved mistakes of this card
    const kf = /^#\/kaart\/([\w-]+)\/fouten$/.exec(location.hash);
    if (kf) { startCard(kf[1], false, null, null, true); return; }
    const tt = /^#\/toets\/(kaart|groep)\/([\w-]+)$/.exec(location.hash);
    if (tt) { startCard(tt[2], false, tt[1]); return; }
    if (location.hash === '#/voortgang') { location.replace('#/'); return; } // the progress page is gone
    if (location.hash === '#/herhaal') { startReview(); return; }
    const sp = /^#\/samen\/([\w-]+)$/.exec(location.hash);
    if (sp) { startParty(sp[1]); return; }
    const vh = /^#\/verhaal\/([\w-]+)(?:\/(nieuw))?$/.exec(location.hash);
    if (vh) { startStory(vh[1], !!vh[2]); return; }
    const r = /^#\/regels\/([\w-]+)(?:\/([\w-]+))?$/.exec(location.hash);
    if (r) { renderRules(r[1], r[2]); return; }
    // #/spel/<game>[/<topic>|/fouten][/zwaar]
    const m = /^#\/spel\/([\w-]+)(?:\/([\w+-]+))?(?:\/(zwaar))?$/.exec(location.hash);
    if (!m) { renderHub(); return; }
    const hard = m[3] === 'zwaar' || m[2] === 'zwaar';
    startGame(m[1], m[2] && m[2] !== 'zwaar' ? m[2] : 'normal', hard);
  }

  // ---------- global input ----------
  document.addEventListener('keydown', e => {
    // the end screen: 1 = Nog een keer
    if (e.key === '1' && !e.repeat && !$('#end').hidden && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && $('#againBtn')) { e.preventDefault(); $('#againBtn').click(); return; }
    if (!$('#ruleSheet').hidden) { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); closeRuleSheet(); } return; }
    if (e.key === '?' && current && !$('#stage').hidden && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); openRuleSheet(); return; }
    if (Feedback.go && !$('#stage').hidden && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && !(e.target.closest && e.target.closest('[data-say]'))) { e.preventDefault(); Feedback.go(); return; }
    if (e.key === 'Escape' && !e.isComposing && e.target.tagName !== 'TEXTAREA' && (!$('#stage').hidden || !$('#party').hidden || !$('#story').hidden)) { location.hash = '#/'; return; }
    if (e.target.tagName === 'INPUT') return;
    // a number picks an option; it may open a text field (Typ het nu helemaal), so the number must not land in it
    if (current && current.engine && !Feedback.go) { if (/^[0-9]$/.test(e.key)) e.preventDefault(); current.engine.key(e); }
  });

  function soundBtn() { const b = $('#soundBtn'); b.textContent = Sound.on ? 'Geluid aan' : 'Geluid uit'; b.setAttribute('aria-pressed', Sound.on); }
  $('#soundBtn').onclick = () => { Sound.on = !Sound.on; store.set('games.sound', Sound.on); soundBtn(); };
  soundBtn();
  window.addEventListener('hashchange', route);
  // a link to the page you are already on (Oefen mijn fouten after a fouten round) still starts it
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#/"]');
    if (a && a.getAttribute('href') === location.hash && !e.metaKey && !e.ctrlKey) { e.preventDefault(); route(); }
  });
  route();
})();
