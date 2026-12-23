// Dutchmaxxing Speelhal: sessions, the hub (topic list and Werk hieraan), the router, the Dagmix (#/mix),
// the rules pages (#/regels) and the progress page (#/voortgang).
// Items come from core/games-banks.js, engines from core/games-engines.js, shared pieces from core/games-kit.js.
(function () {
  'use strict';
  const { GAMES, loadAll, esc, itemsFor, allItems } = window.SpeelhalBanks;
  const { Timer, Sound, Misses, Patterns, answerHtml, dayKey, Stats, label, blob, Pause, Feedback, ruleTable } = window.SpeelhalKit;
  const ENGINES = window.SpeelhalEngines;
  const hasHard = g => ENGINES[g.engine].hard;
  const $ = (s, r) => (r || document).querySelector(s);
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

  // ---------- session ----------
  let current = null; // { S, engine }
  let keyHandler = null;

  function Session(game, items, mode) {
    this.game = game; this.items = items; this.mode = mode;
    this.i = 0; this.streak = 0; this.bestStreak = 0;
    this.maxHearts = game.id === 'mix' ? 5 : 3; this.hearts = this.maxHearts; this.correct = 0; this.log = []; this.ended = false;
    this.rid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  Session.prototype.item = function () { return this.items[this.i]; };
  // returns the cheer to float over the game: Goed! or a streak
  // helped: right with a hint (Zwaar), so a saved mistake stays saved until you get it without help
  Session.prototype.right = function (item, helped) {
    this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); this.correct++;
    this.log.push({ item, ok: true });
    const gid = item.gameId || this.game.id;
    if (!helped) { Misses.clear(gid, item.key); Patterns.improve(gid, item); }
    Stats.note(gid, item, true, this.hard, this.rid);
    Sound.good(); hud();
    return this.streak >= 3 ? this.streak + ' op rij!' : 'Goed!';
  };
  // keepHeart: a self-marked "not yet" (word cards) is saved as a mistake but costs no heart
  Session.prototype.wrong = function (item, given, keepHeart) {
    this.streak = 0; if (!keepHeart) this.hearts--;
    const gid = item.gameId || this.game.id;
    const pattern = Patterns.record(GAMES.find(g => g.id === gid) || this.game, item, given);
    this.log.push({ item, ok: false, given, pattern });
    Misses.add(gid, item.key);
    Stats.note(gid, item, false, this.hard, this.rid);
    Sound.bad(); hud();
  };
  // engines schedule their next question with timers; a session that was left (stopCurrent) never moves on,
  // so a late timer cannot draw an old question over a new game
  Session.prototype.advance = function () {
    if (this.stopped) return false;
    this.i++;
    if (this.hearts <= 0 || this.i >= this.items.length) { endGame(); return false; }
    hud();
    // the next item may need another engine (Dagmix, or a contrast set in a mix): swap engines and let the new one set up
    if (engineOf(this, this.items[this.i]) !== engineOf(this, this.items[this.i - 1]) ||
      (this.mixed && this.items[this.i].gameId !== this.items[this.i - 1].gameId) ||
      (this.game.id === 'mix' && this.items[this.i].topicId !== this.items[this.i - 1].topicId)) { mountEngine(this); return false; }
    if (this.mixed) mixTitle(this);
    return true;
  };

  Feedback.final = () => !!(current && current.S && (current.S.hearts <= 0 || current.S.i >= current.S.items.length - 1));
  function hud() {
    if (!current) return;
    const S = current.S;
    // the current streak (3 or more in a row)
    $('#hudScore').textContent = ''; // the bar shows the question number (3/15) and the streak; the score is on the end screen
    const c = $('#hudCombo');
    c.textContent = S.streak >= 3 ? S.streak + ' op rij' : '';
    c.className = 'hud-combo' + (S.streak >= 3 ? ' on' : '');
    $('#hudHearts').setAttribute('aria-label', S.hearts + ' van ' + S.maxHearts + ' levens');
    $('#hudHearts').innerHTML = Array.from({ length: S.maxHearts }, (_, i) => i).map(i => '<span class="heart' + (i < S.hearts ? '' : ' lost') + '"></span>').join('');
    $('#hudProg').textContent = Math.min(S.i + 1, S.items.length) + '/' + S.items.length;
  }

  function engineOf(S, it) {
    if (it.kind === 'set') return 'contrast';
    if (it.kind === 'card') return 'kaart';
    if (S.hard && !it.sentences) return 'typ'; // typing a whole argument is not an exercise
    return S.mixed ? it.engine : S.game.engine;
  }
  let liveEngine = null; // the engine on screen, stopped before another mounts (even if current was replaced)
  function mountEngine(S) {
    if (liveEngine) liveEngine.stop();
    if (current && current.engine && current.engine !== liveEngine) current.engine.stop();
    const it = S.item(), eng = engineOf(S, it);
    const game = S.mixed ? (GAMES.find(g => g.id === it.gameId) || S.game) : S.game;
    const field = $('#field'), prompt = $('#prompt');
    $('.timer') && $('.timer').remove();
    field.innerHTML = ''; field.className = 'field field-' + eng;
    $('#stage').className = 'stage stage-' + eng;
    // a game may explain itself (game.how) when it plays on its own engine; Zwaar keeps the typ explanation
    const how = game.how && game.engine === eng ? game.how : ENGINES[eng].how;
    $('#stageHow').textContent = how;
    if (S.mixed) mixTitle(S);
    // Dagmix: each new part waits for Speel, so you can read what the task is before a timer runs
    if (S.game.id === 'mix') {
      const sameBlock = x => x && engineOf(S, x) === eng && x.gameId === it.gameId && x.topicId === it.topicId;
      let n = 0; for (let j = S.i; sameBlock(S.items[j]); j++) n++;
      const parts = [], seenPart = new Set();
      S.items.forEach(x => { const k = engineOf(S, x) + '|' + x.gameId + '|' + x.topicId; if (!seenPart.has(k)) { seenPart.add(k); parts.push(k); } });
      const sc = topicScore(it.gameId, it.topicId), nMiss = S.items.slice(S.i, S.i + n).filter(x => Misses.list(it.gameId).includes(x.key)).length;
      prompt.innerHTML = '';
      current.engine = liveEngine = { stop() {} };
      field.innerHTML = '<div class="mix-intro"><p class="mi-step">Onderwerp ' + (parts.indexOf(eng + '|' + it.gameId + '|' + it.topicId) + 1) + ' van ' + parts.length + ' &middot; ' + n + (n === 1 ? ' vraag' : ' vragen') + '</p>' +
        '<h2>' + esc(it.topic || game.title) + '</h2><p class="mi-sub">' + esc(game.title) +
        (sc.pct != null ? ' &middot; je score nu: ' + sc.pct + '%' : ' &middot; nog niet geoefend') + (nMiss ? ' &middot; ' + nMiss + ' van je fouten' : '') + '</p>' +
        '<p class="mi-how"><b>Zo speel je:</b> ' + esc(how) + '</p>' +
        '<button type="button" class="btn btn-go mi-play">Speel</button></div>';
      const btn = field.querySelector('.mi-play');
      btn.onclick = () => {
        if (!current || current.S !== S) return;
        field.innerHTML = '';
        current.engine = liveEngine = ENGINES[eng].mount(S, field, prompt, game);
      };
      btn.focus();
      return;
    }
    current.engine = liveEngine = ENGINES[eng].mount(S, field, prompt, game);
  }
  function mixTitle(S) {
    const g = GAMES.find(x => x.id === S.item().gameId);
    // Dagmix: the game of this question; a card: the subtopic of this question
    const sub = S.game.id === 'kaart' || S.game.id === 'mix' ? S.item().topic : g && g.title;
    $('#stageTitle').textContent = S.game.title + (sub ? ': ' + sub : '') + (S.hard ? ' (zwaar)' : '');
  }
  // read-only hook for the dev smoke test (_dev/)
  window.SpeelhalCurrentItem = () => (current ? current.S.item() : null);
  window.SpeelhalCurrentItems = () => (current ? current.S.items : null);

  // ---------- screens ----------
  function show(id) { ['hub', 'stage', 'end', 'rules', 'party'].forEach(s => { $('#' + s).hidden = s !== id; }); window.scrollTo(0, 0); }

  // ---------- hub: topics grouped by what you practise ----------
  // Each row is one skill. Its parts are game topics ('game/topic'); play is the
  // main route; chips play one part. A '+' in a route plays several topics of one game.
  const SKILLS = [
    { group: 'Woorden en werkwoorden', rows: [
      { title: 'Woordenschat', sub: 'Koppel Nederlandse woorden en uitdrukkingen aan hun betekenis', play: 'woordkoppel/woorden+uitdrukkingen', parts: ['woordkoppel/woorden', 'woordkoppel/uitdrukkingen', 'woordtypen/alle', 'werkwoordbaas/alle-werkwoorden'] },
      { title: 'Woorden die op elkaar lijken', sub: 'Twee soorten: één werkwoord met andere voorvoegsels (aankijken, opkijken, nakijken) en woorden met bijna dezelfde betekenis (kennen of weten, liggen of leggen, al of nog). Je leert welk woord bij welke situatie past', play: 'woordfamilies/werkwoorden+verwar', parts: ['woordfamilies/werkwoorden', 'woordfamilies/verwar'] },
      { title: 'Woorden per situatie', sub: 'Kleding (kraag, knoop), uiterlijk (snor, baard), keuken (vaatwasser, afzuigkap), veiligheid, grafieken: om een foto of situatie te beschrijven', play: 'situaties', parts: ['situaties/kleding', 'situaties/uiterlijk', 'situaties/keuken', 'situaties/huis', 'situaties/lichaam-gezondheid', 'situaties/verkeer', 'situaties/werk-kantoor', 'situaties/veiligheid', 'situaties/school-opleiding', 'situaties/winkel-geld', 'situaties/gemeente-overheid', 'situaties/natuur-weer-milieu', 'situaties/vrije-tijd-sport', 'situaties/media-technologie', 'situaties/grafieken-cijfers'] },
      { title: 'Cijfers, grafieken en tabellen', sub: 'Optellen, aftrekken, vermenigvuldigen, delen; stijgen, dalen, verdubbelen, de piek, ruim de helft, uit de tabel blijkt dat ...', play: 'combinaties/grafiek', parts: ['combinaties/rekenen', 'combinaties/grafiek', 'situaties/grafieken-cijfers'] },
      { title: 'Veelgebruikte zinnen', sub: 'Kant-en-klare zinnen voor elke dag: Ik ben het ermee eens, Mijn band is lek, iets onder de knie krijgen', play: 'zinnen/alledaags', parts: ['zinnen/alledaags', 'zinnen/boek', 'zinnen/gesprek', 'zinnen/uitdrukkingen'] },
      { title: 'Spreken', sub: 'Uitspraak van lastige klanken, zelf een goede zin maken en uitspreken, en je mening geven: de browser luistert mee', play: 'spreken/voorlezen', parts: ['spreken/voorlezen', 'spreken/vertalen'] },
      { title: 'Woordcombinaties', sub: 'Een besluit nemen, een rol spelen; be- / ver- / ont-, -ing en -heid', play: 'combinaties', parts: ['combinaties/collocaties', 'combinaties/woordvorming'] },
      { title: 'De of het', sub: 'Het lidwoord bij elk zelfstandig naamwoord', play: 'snelrenner/de-het', parts: ['snelrenner/de-het'] },
      { title: 'Meervoud', sub: 'Typ het meervoud: -en of -s, \'s en -ën, de spelling (vriendinnen, bomen, brieven, huizen), -eren (kinderen) en woorden zonder meervoud (het geld)', play: 'meervoud/regels', parts: ['meervoud/regels', 'meervoud/woordenlijst'] },
      { title: 'Sterke en zwakke werkwoorden', sub: "Stap 1: kies de goede vorm (liep of loopte?). Stap 2: typ de verleden tijd en het deelwoord. Stap 3: typ één vorm", play: 'werkwoordrenner/zwak-sterk', parts: ['werkwoordrenner/zwak-sterk', 'werkwoordbaas/zwak-sterk-rij', 'werkwoordbaas/sterk-zwak'] },
      { title: 'Werkwoordregels toepassen', sub: 'Je ziet een regel en een werkwoord dat erbij past, en typt het imperfectum en het perfectum (koken: kookte, gekookt)', play: 'werkwoordbaas/regel-toepassen', parts: ['werkwoordbaas/regel-toepassen'] },
      { title: 'Werkwoordstijden', sub: 'Presens, imperfectum, perfectum en plusquamperfectum: de vorm, en met Welke tijd? kies je de tijd bij de situatie.', play: 'werkwoordbaas/presens+imperfectum+perfectum+plusquamperfectum', parts: ['werkwoordbaas/presens', 'werkwoordbaas/imperfectum', 'werkwoordbaas/perfectum', 'werkwoordbaas/plusquamperfectum', 'werkwoordrenner/welke-tijd'], diff: 'werkwoordrenner/tijden-verschil' },
      { title: 'Hebben of zijn, had of was', sub: 'Het hulpwerkwoord in het perfectum (heb / ben) en het plusquamperfectum (had / was).', play: 'werkwoordrenner/hebben-zijn', parts: ['werkwoordrenner/hebben-zijn'] },
      { title: 'Dictee', sub: 'Luister en typ: luisteren en spelling tegelijk', play: 'dictee/zinnen', parts: ['dictee/zinnen', 'dictee/boek'] },
      { title: 'Moet, hoeft of mag', sub: 'Modale werkwoorden en te / om te', play: 'modalen/modalen+te', parts: ['modalen/modalen', 'modalen/te'], diff: 'modalen/verschil' },
      { title: 'Zou(den)', sub: 'Een wens, als ik ... had (irrealis), onzekere informatie, een advies, beleefd vragen', play: 'zou', parts: ['zou/wens', 'zou/irrealis', 'zou/onzeker', 'zou/advies', 'modalen/zou'], diff: 'zou/verschil' },
      { title: 'Zich', sub: 'Wederkerende werkwoorden: me, je, zich, ons', play: 'grammatica/zich', parts: ['grammatica/zich'] },
    ] },
    { group: 'Werkwoordfamilies', rows: [
      // one verb, many meanings: the prefixes of gaan, stellen, kijken ...; then plegen and raken with the words they go with
      { title: 'Denken', sub: 'Meedenken, overdenken, nadenken, zich indenken, ruimdenkend, verdenken, herdenken, bedenken, doordenken, omdenken', play: 'combinaties/denken', parts: ['combinaties/denken'] },
      { title: 'Doen', sub: 'Aandoen, opdoen, afdoen, tenietdoen, opendoen, dichtdoen, nadoen, uitdoen, overdoen, verdoen, voordoen, wegdoen, meedoen ...', play: 'combinaties/doen', parts: ['combinaties/doen'] },
      { title: 'Gaan', sub: 'Langsgaan, meegaan, vergaan, doorgaan, teruggaan, weggaan, ontgaan, omgaan, uitgaan, opgaan: één werkwoord, veel betekenissen', play: 'combinaties/gaan', parts: ['combinaties/gaan'] },
      { title: 'Geven', sub: 'Aangeven, zich begeven, meegeven, afgeven, doorgeven, nageven, overgeven, uitgeven, opgeven, vergeven, toegeven, vormgeven, lesgeven ...', play: 'combinaties/geven', parts: ['combinaties/geven'] },
      { title: 'Halen', sub: 'Behalen, weghalen, herhalen, verhalen, inhalen, onderuithalen, afhalen, achterhalen, ophalen, ademhalen, overhalen', play: 'combinaties/halen', parts: ['combinaties/halen'] },
      { title: 'Houden', sub: 'Zich verhouden tot, overhouden, afhouden, bijhouden, ophouden, behouden, aanhouden, achterhouden, inhouden, onthouden', play: 'combinaties/houden', parts: ['combinaties/houden'] },
      { title: 'Kijken', sub: 'Toekijken, opkijken naar, zich verkijken, afkijken, uitkijken naar / voor, nakijken, omkijken, aankijken, wegkijken ...', play: 'combinaties/kijken', parts: ['combinaties/kijken'] },
      { title: 'Laten', sub: 'Verlaten, zich verlaten op, vrijlaten, nalaten, achterlaten, loslaten, overlaten, zich uitlaten over, voorlaten, toelaten, zich inlaten met', play: 'combinaties/laten', parts: ['combinaties/laten'] },
      { title: 'Leiden', sub: 'Leiden tot, herleiden, rondleiden, inleiding, aanleiding, omleiden, misleiden, afleiden, verleiden, begeleiden, opleiden', play: 'combinaties/leiden', parts: ['combinaties/leiden'] },
      { title: 'Lichten', sub: 'Uitlichten, inlichten, verlichten, belichten, oplichten, onderbelicht, voorlichten, toelichten', play: 'combinaties/lichten', parts: ['combinaties/lichten'] },
      { title: 'Lopen', sub: 'Rondlopen, overlopen, meelopen, doorlopen, verlopen, oplopen, achterlopen, omlopen, uitlopen, ontlopen', play: 'combinaties/lopen', parts: ['combinaties/lopen'] },
      { title: 'Maken', sub: 'Namaken, overmaken, aanmaken, zich vermaken, meemaken, afmaken, doormaken, opmaken, klaarmaken, losmaken, uitmaken ...', play: 'combinaties/maken', parts: ['combinaties/maken'] },
      { title: 'Slaan', sub: 'Beslaan, aanslaan, verslaan, doorslaan, toeslaan, omslaan, opslaan, afslaan, inslaan, overslaan', play: 'combinaties/slaan', parts: ['combinaties/slaan'] },
      { title: 'Staan', sub: 'Openstaan, vaststaan, bestaan uit, doorstaan, afstaan, instaan voor, uitstaan, blootstaan aan, verstaan, opstaan', play: 'combinaties/staan', parts: ['combinaties/staan'] },
      { title: 'Stellen', sub: 'Blootstellen, vooropstellen, uitstellen, vaststellen, voorstellen, teleurstellen, veronderstellen ...: één werkwoord, veel betekenissen', play: 'combinaties/stellen', parts: ['combinaties/stellen'] },
      { title: 'Vallen', sub: 'Vervallen, aanvallen, omvallen, afvallen, bevallen, opvallen, overvallen, invallen, uitvallen, meevallen / tegenvallen', play: 'combinaties/vallen', parts: ['combinaties/vallen'] },
      { title: 'Vangen', sub: 'Opvangen, ondervangen, afvangen, vervangen, ontvangen', play: 'combinaties/vangen', parts: ['combinaties/vangen'] },
      { title: 'Werken', sub: 'Bijwerken, doorwerken, inwerken, afwerken, netwerken, overwerken, zich overwerken, uitwerken, meewerken, tegenwerken, verwerken, bewerken, samenwerken ...', play: 'combinaties/werken', parts: ['combinaties/werken'] },
      { title: 'Zetten', sub: 'Terugzetten, doorzetten, zich verzetten, een afspraak verzetten, ontzettend, inzetten, bezet, aanzetten, uitzetten, opzetten, voortzetten, neerzetten ...', play: 'combinaties/zetten', parts: ['combinaties/zetten'] },
      { title: 'Plegen', sub: 'Een misdaad, een aanslag, fraude, overspel, een telefoontje plegen: wat pleeg je, en wat niet?', play: 'combinaties/plegen', parts: ['combinaties/plegen'] },
      { title: 'Raken', sub: 'Gewond, verliefd, gewend, verslaafd, onder de indruk raken: in een toestand komen, met het voorzetsel', play: 'combinaties/raken', parts: ['combinaties/raken'] },
    ] },
    { group: 'Kleine woorden', rows: [
      { title: 'Conjuncties', sub: 'Dus, want, toen, nadat, zodra, doordat, zodat, mits, tenzij, hoewel, naarmate ...', play: 'conjuncties/tijd+reden+voorwaarde', parts: ['conjuncties/tijd', 'conjuncties/reden', 'conjuncties/voorwaarde'], diff: 'conjuncties/verschil' },
      { title: 'Omdat en daarom', sub: 'Omdat / daarom, doordat / daardoor, voordat / daarvoor, nadat / daarna: woord en woordvolgorde', play: 'zinnenbouwer/voegwoorden', parts: ['zinnenbouwer/voegwoorden', 'conjuncties/reden'] },
      { title: 'Signaalwoorden', sub: 'Bovendien, echter, daardoor: in de zin en voor het schrijfexamen', play: 'schrijven/verbinders+in-de-zin', parts: ['schrijven/verbinders', 'schrijven/in-de-zin'] },
      { title: 'Lezen', sub: 'Korte teksten met examenvragen: hoofdgedachte, verwijswoorden, signaalwoorden', play: 'lezen/teksten', parts: ['lezen/teksten'] },
      { title: 'Voorzetsels', sub: 'Welk voorzetsel hoort bij welk werkwoord, los en in een zin', play: 'voorzetselrenner/werkwoorden+uitdrukkingen', parts: ['voorzetselrenner/werkwoorden', 'voorzetselrenner/uitdrukkingen', 'voorzetsels/valkuilen', 'voorzetsels/alle'], diff: 'voorzetselrenner/verschil' },
      { title: 'Er', sub: 'Er, erop / eraan, er twee, en wanneer hem / het / ze of op hem', play: 'er', parts: ['er/er-of-niet', 'er/er-vz', 'er/verwijzen', 'er/er-getal'] },
      { title: 'Daar + voorzetsel', sub: 'Daarin, daarop, daarvan, daarmee, daaraan, daarbij, daarheen; daar ben ik het mee eens; daarna, daardoor, daarom', play: 'er/daar-vz', parts: ['er/daar-vz'] },
      { title: 'Betrekkelijke voornaamwoorden', sub: 'Die, dat, wat, waar, wie: de man die, het huis dat, alles wat, met wie, waarmee', play: 'grammatica/die-dat', parts: ['grammatica/die-dat'], diff: 'grammatica/verschil' },
      { title: 'Vergelijken', sub: 'Stap 1: kies de vorm, dan of als. Stap 2: typ de vorm zelf (een groter huis, een duurdere fiets, het beste wat)', play: 'grammatica/vergelijken+vormbaas/vergelijken', parts: ['grammatica/vergelijken', 'vormbaas/vergelijken'], diff: 'grammatica/vergelijken-verschil' },
      { title: 'Zijn, haar, hun, hen', sub: 'Bezit (zijn / haar / hun) en hun / hen / ze', play: 'grammatica/zijn-haar+hun-hen', parts: ['grammatica/zijn-haar', 'grammatica/hun-hen'], diff: 'grammatica/verschil' },
      { title: 'Niet / geen, mooi / mooie', sub: 'Snelle keuzes tussen twee kleine woorden', play: 'snelrenner/niet-geen+adjectief', parts: ['snelrenner/niet-geen', 'snelrenner/adjectief'], diff: 'snelrenner/verschil' },
    ] },
    { group: 'Zinnen bouwen', rows: [
      { title: 'Woordvolgorde', sub: 'Inversie, bijzinnen en scheidbare werkwoorden: zet de woorden op hun plek', play: 'zinnenbouwer/woordvolgorde+scheidbaar', parts: ['zinnenbouwer/woordvolgorde', 'zinnenbouwer/scheidbaar'] },
      { title: 'Scheidbaar + zich + voorzetsel', sub: 'Ik bereid me voor op ..., Ik heb me aangemeld voor ...', play: 'zinnenbouwer/scheidbaar-zich', parts: ['zinnenbouwer/scheidbaar-zich', 'grammatica/scheidbaar-zich'] },
      { title: 'Werkwoorden achteraan', sub: 'B2: dat hij het had kunnen weten, omdat ik het niet heb kunnen vinden', play: 'zinnenbouwer/bijzin-werkwoorden', parts: ['zinnenbouwer/bijzin-werkwoorden'] },
      { title: 'Het, er en niet in de zin', sub: 'Waar staan het, er, niet en het voorzetsel?', play: 'zinnenbouwer/het-er+er-splitsen', parts: ['zinnenbouwer/het-er', 'zinnenbouwer/er-splitsen'] },
      { title: 'Passief', sub: 'In alle tijden, met kan / moet / zou kunnen, worden of zijn, en door', play: 'passief', parts: ['passief/tijden', 'passief/modaal', 'passief/worden-zijn', 'passief/door', 'grammatica/passief'] },
      { title: 'Indirecte rede', sub: 'Hij zegt dat hij moe is; ze vroeg of ik kwam', play: 'grammatica/indirect', parts: ['grammatica/indirect'] },
      { title: 'Zinnen combineren', sub: 'Maak van twee zinnen één zin met hoewel, doordat, zodat ... en typ hem', play: 'combineren/combineren', parts: ['combineren/combineren'] },
      { title: 'Een betoog opbouwen', sub: 'Ten eerste, ten tweede, ten slotte; bovendien, aan de andere kant, kortom; en een standpunt verdedigen', play: 'betoog/opbouw', parts: ['betoog/opbouw', 'zinnenbouwer/betoog', 'zinnenbouwer/betoog-structuur', 'spreken/betoog', 'spreken/mening'], diff: 'betoog/verschil' },
      { title: 'Formeel schrijven', sub: 'Formele woorden en vaste zinnen voor brieven en e-mails', play: 'schrijven/formeel+brief', parts: ['schrijven/formeel', 'schrijven/brief', 'woordkoppel/brief'] },
    ] },
    { group: 'Op Niveau', rows: [
      // one card per chapter of the book: its words, idioms and verbs with a preposition, and the grammar of the chapter (H6 to come)
      { title: 'H1 Positief', sub: 'Karakter en positief denken; omdat / daarom, structuurwoorden, een wens met zou', play: 'opniveau/h1-woorden', parts: ['opniveau/h1-woorden', 'woordtypen/h1', 'werkwoordbaas/h1-werkwoorden', 'opniveau/h1-uitdrukkingen', 'opniveau/h1-voorzetsels', 'conjuncties/reden', 'zinnenbouwer/voegwoorden', 'schrijven/verbinders', 'zou/wens'] },
      { title: 'H2 Sociaal', sub: 'Online, fietsetiquette, sociaal gedrag; passief met modaal, er, zou', play: 'opniveau/h2-woorden', parts: ['opniveau/h2-woorden', 'woordtypen/h2', 'werkwoordbaas/h2-werkwoorden', 'opniveau/h2-uitdrukkingen', 'opniveau/h2-voorzetsels', 'zou/onzeker', 'passief/modaal', 'er/er-of-niet', 'er/er-vz'] },
      { title: 'H3 Progressief', sub: 'Er in alle vormen, passief, waar + voorzetsel, argumenteren', play: 'opniveau/h3-woorden', parts: ['opniveau/h3-woorden', 'woordtypen/h3', 'werkwoordbaas/h3-werkwoorden', 'opniveau/h3-uitdrukkingen', 'opniveau/h3-voorzetsels', 'werkwoordbaas/h3-onregelmatig', 'vervoegen/h3-zinnen', 'er/er-vz', 'er/verwijzen', 'zinnenbouwer/het-er', 'zinnenbouwer/er-splitsen', 'passief/tijden', 'betoog/opbouw'] },
      { title: 'H4 Internationaal', sub: 'Imperfectum, perfectum, plusquamperfectum, zou (irrealis), grafieken beschrijven', play: 'opniveau/h4-woorden', parts: ['opniveau/h4-woorden', 'woordtypen/h4', 'werkwoordbaas/h4-werkwoorden', 'opniveau/h4-uitdrukkingen', 'opniveau/h4-voorzetsels', 'werkwoordbaas/h4-onregelmatig', 'vervoegen/h4-zinnen', 'werkwoordbaas/imperfectum', 'werkwoordbaas/perfectum', 'werkwoordbaas/plusquamperfectum', 'werkwoordrenner/welke-tijd', 'zou/irrealis', 'situaties/grafieken-cijfers', 'combinaties/grafiek'] },
      // review of H3 and H4 for the Party & taal lesson: vocabulary, verb + preposition and irregular verbs, mixed
      { title: 'Party & taal: herhaling H3 en H4', sub: 'Herhalingsopdracht: de woorden en uitdrukkingen van H3 en H4, werkwoorden met een vast voorzetsel en de onregelmatige werkwoorden (typ: koos, heeft gekozen). Daarna typ je zinnen af (vul in en vervoeg, met hint) en je eindigt met een examenopdracht: schrijven of spreken, getypt. Toets geeft 20 vragen zonder game over.', play: 'opniveau/h3-woorden', parts: ['opniveau/h3-woorden', 'opniveau/h4-woorden', 'opniveau/h3-uitdrukkingen', 'opniveau/h4-uitdrukkingen', 'opniveau/h3-voorzetsels', 'opniveau/h4-voorzetsels', 'werkwoordbaas/h3-onregelmatig', 'werkwoordbaas/h4-onregelmatig', 'vervoegen/h3-zinnen', 'vervoegen/h4-zinnen', 'woordtypen/h3', 'woordtypen/h4', 'werkwoordbaas/h3-werkwoorden', 'werkwoordbaas/h4-werkwoorden', 'examenopdracht/h3-h4'] },
      { title: 'H5 Creatief', sub: 'Als ik jou was, die / dat / waar, zou bij onzekere informatie', play: 'opniveau/h5-woorden', parts: ['opniveau/h5-woorden', 'woordtypen/h5', 'werkwoordbaas/h5-werkwoorden', 'opniveau/h5-uitdrukkingen', 'zou/irrealis', 'zou/onzeker', 'grammatica/die-dat'] },
    ] },
  ];
  const partOf = ref => { const [gid, tid] = ref.split('/'); const g = GAMES.find(x => x.id === gid); return { g, t: g && g.topics.find(x => x.id === tid) }; };
  // one score for several topics: all their recent answers together
  // CEFR level of each card, so you can see what to do first on the way to B2
  const CEFR = {
    'H1 Positief': 'B2', 'H2 Sociaal': 'B2', 'H3 Progressief': 'B2', 'H4 Internationaal': 'B2', 'Party & taal: herhaling H3 en H4': 'B2', 'H5 Creatief': 'B2',
    'Woordenschat': 'B2', 'Woorden die op elkaar lijken': 'B1', 'Woorden per situatie': 'B1', 'Cijfers, grafieken en tabellen': 'B1', 'Veelgebruikte zinnen': 'B1', 'Spreken': 'B1',
    'Woordcombinaties': 'B2', 'Plegen': 'B2', 'Raken': 'B2', 'Gaan': 'B1', 'Stellen': 'B2', 'Kijken': 'B1', 'Leiden': 'B2', 'Lichten': 'B2',
    'Geven': 'B1', 'Staan': 'B1', 'Vallen': 'B1', 'Denken': 'B1', 'Vangen': 'B2', 'Maken': 'B1', 'Slaan': 'B1', 'Doen': 'B1', 'Zetten': 'B1', 'Halen': 'B1', 'Werken': 'B1', 'Lopen': 'B1', 'Houden': 'B1', 'Laten': 'B1',
    'De of het': 'A2', 'Meervoud': 'A2', 'Sterke en zwakke werkwoorden': 'B1', 'Werkwoordregels toepassen': 'B1', 'Werkwoordstijden': 'B1', 'Hebben of zijn, had of was': 'A2', 'Dictee': 'B1',
    'Moet, hoeft of mag': 'B1', 'Zou(den)': 'B2', 'Zich': 'B1',
    'Conjuncties': 'B1', 'Omdat en daarom': 'B1', 'Signaalwoorden': 'B2', 'Lezen': 'B2', 'Voorzetsels': 'B1', 'Er': 'B2', 'Daar + voorzetsel': 'B2',
    'Betrekkelijke voornaamwoorden': 'B1', 'Vergelijken': 'B1', 'Zijn, haar, hun, hen': 'A2', 'Niet / geen, mooi / mooie': 'A2',
    'Woordvolgorde': 'A2', 'Scheidbaar + zich + voorzetsel': 'B2', 'Werkwoorden achteraan': 'B2', 'Het, er en niet in de zin': 'B2', 'Passief': 'B1',
    'Indirecte rede': 'B1', 'Zinnen combineren': 'B1', 'Een betoog opbouwen': 'B2', 'Formeel schrijven': 'B2',
  };
  const cefrOf = title => CEFR[title] || 'B1';
  const cefrBadge = title => '<span class="sk-cefr cefr-' + cefrOf(title).toLowerCase() + '" title="Niveau ' + cefrOf(title) + '">' + cefrOf(title) + '</span>';
  // your score per level: every topic you have answered, over all cards of that level (a topic in two cards counts once)
  function cefrSummaryHtml() {
    const lv = { A2: [], B1: [], B2: [] }, seen = new Set();
    ALL_ROWS().forEach(row => row.parts.forEach(ref => {
      if (seen.has(ref)) return; seen.add(ref);
      const x = Stats.get(...ref.split('/'));
      lv[cefrOf(row.title)].push(x ? Stats.level(x).pct : null);
    }));
    return '<div class="hub-cefr">' + Object.entries(lv).map(([k, xs]) => {
      const done = xs.filter(x => x != null), pct = done.length ? Math.round(done.reduce((a, b) => a + b, 0) / done.length) : null;
      const cls = pct == null ? 'none' : pct >= 90 ? 'good' : pct >= 70 ? 'mid' : 'low';
      return '<div class="hc-lv"><span class="sk-cefr cefr-' + k.toLowerCase() + '">' + k + '</span><b class="sk-pct ' + (pct == null ? 'none' : 'pg-' + cls) + '">' + (pct == null ? 'nieuw' : pct + '%') + '</b>' +
        '<span class="hc-n" title="' + done.length + ' van de ' + xs.length + ' onderwerpen van dit niveau geoefend">' + done.length + ' / ' + xs.length + ' geoefend</span></div>';
    }).join('') + '</div>';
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
  // across games a mixed round like the Dagmix (#/kaart/<slug>[/zwaar]). A chip plays one subtopic.
  const slugOf = t => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const ALL_ROWS = () => SKILLS.flatMap(gr => gr.rows);
  const rowGames = row => [...new Set(row.parts.map(r => r.split('/')[0]))];
  function cardHref(row, hard) {
    const gs = rowGames(row);
    if (gs.length === 1) return playHref(gs[0], row.parts.map(r => r.split('/')[1]).join('+'), hard);
    return '#/kaart/' + slugOf(row.title) + (hard ? '/zwaar' : '');
  }
  const cardHasHard = row => rowGames(row).every(id => { const g = GAMES.find(x => x.id === id); return g && hasHard(g); });
  // Toets: a test over a card (all its topics) or a whole group ("Toets: alles uit <group>", all its cards): questions spread evenly, it always runs
  // to the end (no hearts), and the end screen gives the score per topic. #/toets/kaart/<slug>, #/toets/groep/<slug>
  const TEST_N = { kaart: 20, groep: 30 };
  function testOf(kind, slug) {
    if (kind === 'groep') { const gr = SKILLS.find(g => slugOf(g.group) === slug); return gr && { title: gr.group, rows: gr.rows }; }
    const row = ALL_ROWS().find(r => slugOf(r.title) === slug); return row && { title: row.title, rows: [row] };
  }
  const testHref = (kind, title) => '#/toets/' + kind + '/' + slugOf(title);
  function testBest(kind, title) { const t = store.get('games.tests', {})[kind + '|' + slugOf(title)]; return t && t.n ? t.pct : null; }
  async function startCard(slug, hard, testKind) {
    const test = testKind ? testOf(testKind, slug) : null;
    const row = test ? { title: test.title, parts: [...new Set(test.rows.flatMap(r => r.parts))] } : ALL_ROWS().find(r => slugOf(r.title) === slug);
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
      return shuffle(itemsFor(g, data, t.id)).map(it => Object.assign(it, { gameId: g.id, engine: it.kind === 'set' ? 'contrast' : it.kind === 'card' ? 'kaart' : g.engine }));
    };
    const takeTurns = (lists, n) => {
      const res = [];
      for (let i = 0; res.length < n && lists.some(l => i < l.length); i++) shuffle(lists).forEach(l => { if (l[i] && res.length < n) res.push(l[i]); });
      return res;
    };
    // a group test spreads over the cards first (a card with 15 topics does not take over), then over each card's topics
    const N = test ? TEST_N[testKind] : 15;
    const lists = (test && testKind === 'groep' ? test.rows.map(r => takeTurns(r.parts.map(partList).filter(l => l.length), 99)) : row.parts.map(partList)).filter(l => l.length);
    const out = takeTurns(lists, N);
    if (!out.length) { alert('Hier staan nog geen oefeningen in.'); location.hash = '#/'; return; }
    // the same kind of game together, so the screen does not change after every question
    const order = [...new Set(out.map(it => it.engine))].filter(e => e !== 'opdracht');
    let items = order.flatMap(e => out.filter(it => it.engine === e));
    // an exam task (Examenopdracht) is the finale: one, at the end
    const finale = out.find(it => it.engine === 'opdracht');
    if (finale) items.push(finale);
    if (hard) items = items.map(it => it.zwaar || it.pair ? Object.assign({}, it.zwaar || it.pair, { topic: it.topic, topicId: it.topicId, gameId: it.gameId, engine: it.engine }) : it);
    const S = new Session({ id: 'kaart', title: (test ? (testKind === 'groep' ? 'Toets: alles uit ' : 'Toets: ') : '') + row.title, engine: 'mix', topics: [], slug, testKind }, items, 'kaart');
    S.mixed = true; S.hard = hard;
    if (test) { S.maxHearts = 0; S.hearts = Infinity; } // a test always runs to the end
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
  function skillRowHtml(row) {
    const [gid] = row.play.split('/'), g = GAMES.find(x => x.id === gid);
    const l = skillLevel(row.parts);
    const chips = row.parts.length > 1 ? '<div class="chips">' + row.parts.map(ref => {
      const { g: pg, t } = partOf(ref); if (!t) return '';
      const pl = Stats.level(Stats.get(pg.id, t.id));
      return '<a class="chip sk-chip' + (pl.pct != null ? ' pg-' + pl.cls : '') + '" href="#/spel/' + ref + '">' + esc(t.label) + (pl.pct != null ? ' <b>' + pl.pct + '%</b>' : '') + '</a>';
    }).join('') + '</div>' : '';
    const ruleRef = row.parts[0], many = row.parts.length > 1;
    // the card: title, score, Speel (alles) and Zwaar; below it the subcards (one chip per topic, each with its score);
    // tap the title for the description
    return '<li class="sk-row"><details><summary>' +
      '<span class="sk-head"><span class="sk-caret" aria-hidden="true"></span><h3>' + esc(row.title) + '</h3>' + cefrBadge(row.title) + scoreBadge(l, true) + zwaarBadge(skillLevel(row.parts, true)) + '</span>' +
      '<span class="sk-btns"><a class="btn btn-small" href="' + cardHref(row) + '"' + (many ? ' title="Alle onderdelen door elkaar"' : '') + '>' + (many ? 'Speel alles' : 'Speel') + '</a>' +
      (cardHasHard(row) ? '<a class="btn btn-small btn-ghost btn-hard" href="' + cardHref(row, true) + '" title="Bonus: geen keuzes of blokjes, je typt het Nederlands zelf">Zwaar</a>' : '') +
      (row.diff ? '<a class="btn btn-small btn-ghost" href="#/spel/' + row.diff + '" title="Zinnen naast elkaar: wat is het verschil?">Verschil</a>' : '') +
      (many ? testBtn('kaart', row.title, 'Toets') : '') +
      '<a class="btn btn-small btn-ghost" href="#/regels/' + ruleRef + '">Regel</a></span></summary>' +
      '<div class="sk-more"><p>' + esc(row.sub) + '</p></div></details>' + (chips ? '<div class="sk-subs"><span class="sk-subs-h">Of apart:</span>' + chips + '</div>' : '') + '</li>';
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
  // does entry e pass the chosen chips? dims: which rows to check (Dagmix ignores the score row)
  function passesSel(e, sel, dims) {
    const has = new Set(sel);
    const row = (ids, v) => !ids.some(id => has.has(id)) || has.has(v);
    return (!dims.includes('lv') || row(LEVELS, e.lv)) && (!dims.includes('band') || row(BANDS.map(b => b.id), e.band));
  }
  // score over the last answers; with fewer than 5 answers still a %, marked as early
  // the normal score; a topic played only in Zwaar is listed by its Zwaar score
  function topicScore(gid, tid) {
    const x = Stats.get(gid, tid) || Stats.get(gid, tid, true);
    const h = Stats.recent(x);
    if (!h) return { pct: null, n: 0, cls: 'none' };
    const pct = Math.round([...h].filter(c => c === '1').length / h.length * 100);
    return { pct, n: h.length, cls: pct >= 90 ? 'good' : pct >= 70 ? 'mid' : 'low' };
  }
  function focusEntries() {
    const seen = new Set(), out = [];
    SKILLS.forEach(gr => gr.rows.forEach(r => r.parts.forEach(ref => {
      if (seen.has(ref)) return; seen.add(ref);
      const { g, t } = partOf(ref); if (!t) return;
      const sc = topicScore(g.id, t.id);
      out.push({ ref, g, t, group: gr.group, row: r.title, lv: cefrOf(r.title), sc, band: BANDS.find(b => b.test(sc.pct)).id });
    })));
    return out;
  }
  // the topics that pass the level, score and group filters, weakest first (f.desc: strongest first); not played yet always last
  function focusList(all, f) {
    const dir = f.desc ? -1 : 1;
    return all.filter(e => passesSel(e, f.sel, ['lv', 'band']))
      .sort((a, b) => (a.sc.pct == null) - (b.sc.pct == null) || dir * ((a.sc.pct || 0) - (b.sc.pct || 0)) || b.sc.n - a.sc.n);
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
      (list.length ? '<div class="hf-tools hf-tools-top"><label class="hf-all"><input type="checkbox" data-selall="1"> Alles selecteren (' + list.length + ')</label>' +
        '<button type="button" class="btn btn-small btn-ghost" data-ffsort="1" title="Sorteer op score">' + (f.desc ? 'Hoogste % eerst &darr;' : 'Laagste % eerst &uarr;') + '</button>' +
        '<span class="hf-sp"></span><button type="button" class="btn btn-small btn-ghost" data-reset="sel">Reset geselecteerde</button><button type="button" class="btn btn-small btn-ghost" data-reset="all">Reset alles</button></div>' : '') +
      (!list.length ? '<p class="hc-note">Niets te zien met deze filters.</p>' : focusGroupsHtml(list)) +
      (withMiss.length ? '<div class="hf-miss"><span class="hf-ml">Bewaarde fouten oefenen:</span> ' + withMiss.map(g =>
        '<span class="hf-mg"><a class="chip" href="#/spel/' + g.id + '/fouten">' + esc(g.title) + ' (' + misses[g.id].length + ')</a>' +
        (hasHard(g) ? '<a class="chip chip-hard" href="#/spel/' + g.id + '/fouten/zwaar" title="Dezelfde fouten, maar typ het Nederlands zelf">zwaar</a>' : '') + '</span>').join('') + '</div>' : '') +
      '</div></section>';
  }
  // one topic line (its group and card are the headings above it)
  function focusItemHtml(e) {
    const sub = e.sc.n && e.sc.n < 5 ? 'pas ' + e.sc.n + ' antwoord' + (e.sc.n === 1 ? '' : 'en') : '';
    return '<li><label class="hf-sel"><input type="checkbox" data-sel="' + esc(e.ref) + '" aria-label="Selecteer ' + esc(e.t.label) + '"></label>' +
      (e.sc.pct == null ? '<span class="sk-pct none">nieuw</span>' : '<span class="sk-pct pg-' + e.sc.cls + '" title="' + e.sc.n + ' antwoorden">' + e.sc.pct + '%</span>') +
      zwaarBadge(Stats.level(Stats.get(e.g.id, e.t.id, true))) +
      '<span class="hf-lab"><b>' + esc(e.t.label) + '</b>' + (sub ? '<span class="hc-game">' + sub + '</span>' : '') + '</span>' +
      '<a class="btn btn-small" href="#/spel/' + e.ref + '">Speel</a><a class="btn btn-small btn-ghost" href="#/regels/' + e.ref + '">Regel</a></li>';
  }
  // Per groep: a foldable section per group, inside it the topics under their card (De / het, Woorden per situatie ...).
  // Cards go A2, B1, B2; within a level they keep the sort order of their first topic (weakest first); folded groups are remembered.
  function focusGroupsHtml(list) {
    const closed = new Set(store.get('games.focusClosed', []));
    return SKILLS.map(gr => {
      const es = list.filter(e => e.group === gr.group);
      if (!es.length) return '';
      // cards from easy to hard (A2, B1, B2); within a level the weakest card first
      const rows = [...new Set(es.map(e => e.row))].map((r, i) => [r, i]).sort((x, y) => cefrOf(x[0]).localeCompare(cefrOf(y[0])) || x[1] - y[1]).map(x => x[0]);
      return '<details class="hf-grp" data-grp="' + esc(gr.group) + '"' + (closed.has(gr.group) ? '' : ' open') + '><summary><span class="sk-caret" aria-hidden="true"></span><b>' + esc(gr.group) + '</b>' +
        '<span class="hf-gn">' + es.length + ' onderwerp' + (es.length === 1 ? '' : 'en') + '</span></summary>' +
        '<div class="hf-gtest">' + testBtn('groep', gr.group, 'Toets: alles uit ' + gr.group) + '</div>' +
        rows.map(title => {
          const row = gr.rows.find(r => r.title === title), many = row && row.parts.length > 1;
          return '<div class="hf-card"><div class="hf-card-h"><h4>' + esc(title) + '</h4>' + cefrBadge(title) +
            (many ? '<a class="btn btn-small btn-ghost" href="' + cardHref(row) + '" title="Alle onderdelen van ' + esc(title) + ' door elkaar">Speel alles</a>' + testBtn('kaart', title, 'Toets') : '') + '</div>' +
            '<ul class="hf-weak">' + es.filter(e => e.row === title).map(focusItemHtml).join('') + '</ul></div>';
        }).join('') +
        '</details>';
    }).join('');
  }
  document.addEventListener('toggle', e => {
    const d = e.target;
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
    if (c.dataset.ff != null) { const id = c.dataset.ff; f.sel = f.sel.includes(id) ? f.sel.filter(x => x !== id) : [...f.sel, id]; store.set('games.focusSel', f); renderHub(); return; }
    if (c.dataset.ffclear) { f.sel = []; store.set('games.focusSel', f); renderHub(); return; }
    if (c.dataset.ffsort) { f.desc = !f.desc; store.set('games.focusSel', f); renderHub(); return; }
    // Alles selecteren covers every topic that passes the filters, also the ones folded away under Toon alle
    const selAll = $('[data-selall]') && $('[data-selall]').checked;
    const refs = c.dataset.reset === 'all' ? focusEntries().map(x => x.ref)
      : selAll ? focusList(focusEntries(), f).map(x => x.ref) : [...document.querySelectorAll('[data-sel]:checked')].map(x => x.dataset.sel);
    if (!refs.length) { alert('Vink eerst een of meer onderwerpen aan.'); return; }
    if (!confirm(c.dataset.reset === 'all' ? 'De score van alle onderwerpen wissen? Ze beginnen dan opnieuw (je bewaarde fouten blijven).' : refs.length + ' onderwerp(en) opnieuw laten beginnen? De score wordt gewist (je bewaarde fouten blijven).')) return;
    const st = store.get('games.stats', {});
    refs.forEach(r => { delete st[r.replace('/', '|')]; delete st[r.replace('/', '|') + '|zwaar']; });
    store.set('games.stats', st);
    renderHub();
  });
  // Hub: a slim Dagmix bar, a search box, tabs (Werk hieraan + the SKILLS groups) and one panel.
  // games.hubTab remembers the tab; typing in the search box shows matching cards from every group.
  const TABS = [{ id: 'werk', label: 'Werk hieraan' }, ...SKILLS.map(gr => ({ id: gr.group, label: gr.group })), { id: 'samen', label: 'Samen spelen' }];
  function renderHub() {
    stopCurrent();
    const tab = currentTab();
    $('#hubGroups').innerHTML = hubTodayHtml() + cefrSummaryHtml() +
      '<div class="hub-find"><input id="hubSearch" type="search" autocomplete="off" maxlength="40" placeholder="Zoek een onderwerp: zou, er, kleding, passief ..." aria-label="Zoek een onderwerp"></div>' +
      '<nav class="hub-tabs" role="tablist">' + TABS.map(t => '<button type="button" role="tab" class="hub-tab' + (t.id === tab ? ' on' : '') + '" aria-selected="' + (t.id === tab) + '" data-tab="' + esc(t.id) + '">' + esc(t.label) + '</button>').join('') + '</nav>' +
      '<div id="hubPanel"></div>';
    renderPanel();
    show('hub');
    pruneMisses().then(changed => { if (changed && !$('#hub').hidden) renderHub(); });
  }

  // saved mistakes whose question no longer exists (removed or reworded) are dropped,
  // so the Fouten button never counts questions it cannot show
  let prunedOnce = false;
  async function pruneMisses() {
    if (prunedOnce) return false;
    let data;
    try { data = await loadAll(); } catch (e) { return false; }
    prunedOnce = true;
    const all = Misses.all(); let changed = false;
    GAMES.forEach(g => {
      if (!all[g.id] || !all[g.id].length) return;
      const keys = new Set(allItems(g, data).map(it => it.key));
      const kept = all[g.id].filter(k => keys.has(k));
      if (kept.length !== all[g.id].length) { all[g.id] = kept; changed = true; }
    });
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
  function stopCurrent() {
    if (window.SpeelhalParty) window.SpeelhalParty.stop();
    closeRuleSheet();
    if (current && current.S) current.S.stopped = true;
    if (current && current.engine) current.engine.stop();
    if (liveEngine) { liveEngine.stop(); liveEngine = null; }
    current = null;
    const fb = $('#feedback'); fb.hidden = true; fb.innerHTML = ''; Feedback.go = null;
  }

  async function startGame(id, mode, hard) {
    const game = GAMES.find(g => g.id === id);
    if (!game) { location.hash = '#/'; return; }
    hard = !!hard && hasHard(game);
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
    // Zwaar on a word question: type the Dutch for the English (the pair it was made from)
    // De / het: its own Zwaar question (it.zwaar: a whole phrase to type)
    if (hard) items = items.map(it => it.zwaar || it.pair ? Object.assign({}, it.zwaar || it.pair, { topic: it.topic, topicId: it.topicId, gameId: it.gameId }) : it);
    const pool = items;
    const n = topic && topic.round ? topic.round : ENGINES[hard ? 'typ' : game.engine].round;
    if (!topic && items.some(it => it.kind === 'set')) {
      // a mix keeps the contrast sets together at the end (at most 3), so the screen does not flip back and forth
      const sets = items.filter(it => it.kind === 'set').slice(0, 3);
      items = [...items.filter(it => it.kind !== 'set').slice(0, n - sets.length), ...sets];
    } else items = items.slice(0, n);
    // word cards after the questions, so the screen does not switch back and forth; within each, words of one type
    // together (it.order: nouns, verbs, adjectives, phrases)
    const byOrder = list => list.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    items = [...byOrder(items.filter(it => it.kind !== 'card')), ...byOrder(items.filter(it => it.kind === 'card'))];
    const S = new Session(game, items, mode);
    S.hard = hard;
    // for Zwaar: other words with the same meaning also count
    S.pool = hard ? allItems(game, data).map(it => it.zwaar || it.pair || it) : pool;
    $('#stageTitle').textContent = game.title + (mode === 'fouten' ? ': fouten' : topic && game.topics.length > 1 ? ': ' + topic.label : multi ? (multi.length > 2 ? ': ' + multi.length + ' onderwerpen door elkaar' : ': ' + multi.map(t => t.label).join(' + ')) : '') + (hard ? ' (zwaar)' : '');
    show('stage');
    current = { S };
    hud();
    mountEngine(S);
  }

  // Dagmix: your 3 weakest topics (lowest score in Werk hieraan, within its level and group filters), 5 questions each,
  // your saved mistakes of that topic first. Not enough played topics: topics you have not played yet fill up.
  const MIX_GAME = { id: 'mix', title: 'Dagmix', engine: 'mix', topics: [] };
  const MIX_TOPICS = 3, MIX_PER = 5;
  function mixPicks() {
    const sel = focusSel().sel;
    const ok = focusEntries().filter(e => passesSel(e, sel, ['lv']) && e.g.engine !== 'spreek');
    const weak = ok.filter(e => e.sc.pct != null && e.sc.pct < 100).sort((a, b) => a.sc.pct - b.sc.pct || b.sc.n - a.sc.n);
    return weak.concat(ok.filter(e => e.sc.pct == null)).slice(0, MIX_TOPICS);
  }
  async function startMix() {
    stopCurrent();
    let data;
    const nav = navSeq;
    try { data = await loadAll(); } catch (e) { showDataError(e); return; }
    if (nav !== navSeq) return;
    const items = mixPicks().flatMap(e => {
      const missed = new Set(Misses.list(e.g.id));
      const seen = new Set();
      const list = shuffle(itemsFor(e.g, data, e.t.id)).filter(it => !seen.has(it.key) && seen.add(it.key));
      return list.filter(it => missed.has(it.key)).concat(list.filter(it => !missed.has(it.key))).slice(0, MIX_PER)
        .map(it => Object.assign(it, { gameId: e.g.id, engine: it.kind === 'set' ? 'contrast' : it.kind === 'card' ? 'kaart' : e.g.engine }));
    });
    if (!items.length) { location.hash = '#/'; return; }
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
    const stars = !total ? 0 : S.hearts <= 0 ? (pct >= 0.5 ? 1 : 0) : pct >= 0.9 ? 3 : pct >= 0.7 ? 2 : 1;
    const isMix = S.game.id === 'mix', isCard = S.game.id === 'kaart';
    if (isMix && S.hearts > 0 && total) { const m = store.get('games.mixDays', {}); m[dayKey(new Date())] = 1; store.set('games.mixDays', m); }
    if (stars >= 2) Sound.win();
    const missed = S.log.filter(l => !l.ok), testKind = isCard && S.game.testKind;
    if (testKind && total) { const t = store.get('games.tests', {}); t[testKind + '|' + S.game.slug] = { pct: Math.round(pct * 100), n: total, at: Date.now() }; store.set('games.tests', t); }
    $('#endBox').innerHTML =
      '<div class="end-head">' + blob(S.hearts > 0 ? 'yellow' : 'blue', S.hearts > 0 ? 'happy' : 'sad') +
      '<div><h2>' + (!total ? 'Gestopt' : S.hearts <= 0 ? 'Game over' : stars === 3 ? 'Perfect!' : 'Goed gedaan!') + '</h2>' +
      '<div class="stars">' + [0, 1, 2].map(i => '<span class="star' + (i < stars ? ' on' : '') + '"></span>').join('') + '</div></div></div>' +
      '<div class="end-stats"><div><b>' + (total ? Math.round(pct * 100) + '%' : '&ndash;') + '</b><span>' + (total ? 'goed' : 'geen antwoorden, telt niet mee') + '</span></div>' +
      '<div><b>' + S.correct + ' van ' + total + '</b><span>vragen goed</span></div><div><b>' + S.bestStreak + '</b><span>langste reeks</span></div></div>' +
      (testKind ? testTableHtml(S) : '') +
      (missed.length ? '<h3>Fouten van deze ronde</h3><ul class="end-miss">' + missed.map(l => {
        const it = l.item;
        return '<li><div class="m-top"><span class="m-tag">' + esc(l.pattern) + '</span>' + (isMix ? ruleLink(it.gameId, it.topic) : '') + '</div>' +
          '<div class="m-row"><span class="m-lab">Goed</span><span class="m-ans">' + answerHtml(it) + '</span></div>' +
          '<div class="m-row"><span class="m-lab">Jij</span><span class="m-given">' + (l.given ? '<s>' + esc(l.given) + '</s>' : '(niets)') + '</span></div>' +
          (it.x ? '<details class="m-why"><summary>Waarom?</summary><div class="m-x">' + it.x + '</div></details>' : '') + '</li>';
      }).join('') + '</ul>' : '') +
      (isMix || isCard ? '' : commonHtml(S.game.id, new Set(missed.map(l => l.pattern)))) +
      '<div class="end-btns"><button class="btn" id="againBtn">' + (isMix ? 'Nog een mix' : 'Nog een keer') + '</button>' +
      (isCard && !testKind && cardHasHard(ALL_ROWS().find(r => slugOf(r.title) === S.game.slug) || { parts: [] }) ? '<a class="btn btn-ghost' + (S.hard ? '' : ' btn-hard') + '" href="#/kaart/' + S.game.slug + (S.hard ? '' : '/zwaar') + '">' + (S.hard ? 'Normaal spelen' : 'Probeer zwaar') + '</a>' : '') +
      (!isMix && !isCard && hasHard(S.game) ? '<a class="btn btn-ghost' + (S.hard ? '' : ' btn-hard') + '" href="' + playHref(S.game.id, S.mode === 'normal' ? null : S.mode, !S.hard) + '">' + (S.hard ? 'Normaal spelen' : 'Probeer zwaar') + '</a>' : '') +
      (!isMix && !isCard && Misses.list(S.game.id).length ? '<a class="btn btn-ghost" href="' + playHref(S.game.id, 'fouten', S.hard) + '">Oefen mijn fouten' + (S.hard ? ' (zwaar)' : '') + '</a>' : '') +
      (isMix || isCard ? '<a class="btn btn-ghost" href="#/voortgang">Voortgang</a>' : '<a class="btn btn-ghost" href="#/regels/' + S.game.id + '">Regels van dit spel</a>') +
      '<a class="btn btn-ghost" href="#/">Naar de speelhal</a></div>';
    $('#againBtn').onclick = () => (isMix ? startMix() : isCard ? startCard(S.game.slug, S.hard, testKind) : startGame(S.game.id, S.mode, S.hard));
    current = null;
    show('end');
  }

  // Toets result per topic, weakest first, with a button to practise it
  function testTableHtml(S) {
    const by = {};
    S.log.forEach(l => { const k = (l.item.gameId || S.game.id) + '/' + l.item.topicId; (by[k] = by[k] || { label: l.item.topic, r: 0, n: 0 }); by[k].n++; if (l.ok) by[k].r++; });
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
      '<li><div class="c-head"><span class="c-n">' + p.n + 'x</span><b>' + esc(lab) + '</b>' + (thisRound.has(lab) ? '<span class="c-now">ook deze ronde</span>' : '') + ruleLink(gameId, p.topic) + '</div>' +
      '<div class="c-ex">' + p.ex.map(e => '<div class="m-row"><span class="m-ans">' + e.ans + '</span>' + (e.given ? '<span class="m-given">jij: <s>' + esc(e.given) + '</s></span>' : '') + '</div>').join('') + '</div>' +
      (p.x ? '<details class="m-why"><summary>Waarom?</summary><div class="m-x">' + p.x + '</div></details>' : '') + '</li>'
    ).join('') + '</ul>';
  }
  // hub: Dagmix, streak and the last weeks
  function currentTab() { const t = store.get('games.hubTab', 'werk'); return TABS.some(x => x.id === t) ? t : 'werk'; }
  const norm = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function renderPanel() {
    const q = norm(($('#hubSearch') || {}).value || '').trim(), panel = $('#hubPanel');
    $('#hubGroups').classList.toggle('searching', !!q);
    if (q) {
      const hits = SKILLS.flatMap(gr => gr.rows.filter(r => norm([r.title, r.sub, ...r.parts.map(ref => (partOf(ref).t || {}).label || '')].join(' ')).includes(q)));
      panel.innerHTML = hits.length ? '<ul class="sk-list">' + hits.map(skillRowHtml).join('') + '</ul>' : '<p class="hc-note">Niets gevonden voor "' + esc(q) + '".</p>';
      return;
    }
    const tab = currentTab();
    if (tab === 'werk') { panel.innerHTML = hubFocusHtml() + hubCommonHtml(); return; }
    if (tab === 'samen') { panel.innerHTML = window.SpeelhalParty.panelHtml(); return; }
    const gr = SKILLS.find(g => g.group === tab);
    // easiest first: A2, then B1, then B2 (the order within a level stays as written)
    const byLevel = gr.rows.map((r, i) => [r, i]).sort((x, y) => cefrOf(x[0].title).localeCompare(cefrOf(y[0].title)) || x[1] - y[1]).map(x => x[0]);
    panel.innerHTML = groupTestHtml(gr) + '<ul class="sk-list">' + byLevel.map(skillRowHtml).join('') + '</ul>';
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    store.set('games.hubTab', t.dataset.tab);
    const s = $('#hubSearch'); if (s) s.value = '';
    document.querySelectorAll('.hub-tab').forEach(b => { const on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    renderPanel();
  });
  document.addEventListener('input', e => { if (e.target.id === 'hubSearch') renderPanel(); });
  function hubTodayHtml() {
    const streak = Stats.streak(), mixed = store.get('games.mixDays', {})[dayKey(new Date())];
    return '<section class="hub-today slim"><div class="ht-text"><b>Dagmix</b> ' +
      (mixed ? 'vandaag gedaan. ' : '') + 'Je ' + MIX_TOPICS + ' zwakste onderwerpen, ' + MIX_PER + ' vragen elk: ' + mixPicks().map(e => esc(e.t.label)).join('; ') + '.' +
      ' <span class="ht-streak-s">' + streak + ' ' + (streak === 1 ? 'dag' : 'dagen') + ' op rij</span></div>' +
      '<div class="ht-btns"><a class="btn btn-small btn-go" href="#/mix">Start</a><a class="btn btn-small btn-ghost" href="#/voortgang">Voortgang</a></div></section>';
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
      '<p class="hc-note pg-note">Per onderwerp: je score over je laatste 3 rondes (een ronde zonder antwoorden telt niet). <b>Zit erin</b> = 90% of meer over minstens 10 antwoorden.</p>' +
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

  // one topic's rule: tables, points, trick
  function ruleBodyHtml(r) {
    return (r.tables || []).map(ruleTable).join('') +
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
    const here = game.topics.find(t => t.id === it.topicId && rules[t.id]);
    const others = game.topics.filter(t => t !== here && rules[t.id]);
    sheetFocus = document.activeElement;
    Pause.on = true;
    const sh = $('#ruleSheet');
    sh.innerHTML = '<div class="rs-card"><div class="rs-top"><h2>' + (here ? 'Regel: ' + esc(here.label) : 'Regels: ' + esc(game.title)) + '</h2>' +
      '<button type="button" class="btn btn-small" data-rs-close="1">Terug naar het spel</button></div>' +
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
      (!here && !others.length ? '<p class="hc-note">Voor dit spel is er geen regelkaart.</p>' : '') + '</div>';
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
    $('#rulesBox').innerHTML =
      '<div class="rules-head"><a class="btn btn-small btn-ghost" href="#/">&larr; Speelhal</a><h1>Regels: ' + esc(game.title) + '</h1></div>' +
      (top.length ? '<div class="rules-mine"><h2>Hier ga jij vaak de mist in</h2><ul>' + top.map(([lab, p]) =>
        '<li><span class="c-n">' + p.n + 'x</span> ' + esc(lab) + '</li>').join('') + '</ul>' +
        '<button type="button" class="btn btn-small" data-clear="' + id + '">Wis fouten van dit spel</button></div>' : '') +
      game.topics.map(t => {
        const r = rules[t.id];
        if (!r) return '';
        const l = Stats.level(Stats.get(id, t.id));
        return '<section class="rule-card" id="r-' + t.id + '"><h2>' + esc(t.label) + (l.pct != null ? ' <span class="pg-chip pg-' + l.cls + '">' + l.pct + '% &middot; ' + l.lab + '</span>' : '') + '</h2>' + ruleBodyHtml(r) +
          '<div class="rule-btns"><a class="btn" href="#/spel/' + id + '/' + t.id + '">Speel: ' + esc(t.label) + '</a>' +
          (hasHard(game) ? '<a class="btn btn-ghost btn-hard" href="' + playHref(id, t.id, true) + '">Zwaar</a>' : '') +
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
    if (location.hash === '#/mix') { startMix(); return; }
    const k = /^#\/kaart\/([\w-]+)(?:\/(zwaar))?$/.exec(location.hash);
    if (k) { startCard(k[1], !!k[2]); return; }
    const tt = /^#\/toets\/(kaart|groep)\/([\w-]+)$/.exec(location.hash);
    if (tt) { startCard(tt[2], false, tt[1]); return; }
    if (location.hash === '#/voortgang') { renderProgress(); return; }
    const sp = /^#\/samen\/([\w-]+)$/.exec(location.hash);
    if (sp) { startParty(sp[1]); return; }
    const r = /^#\/regels\/([\w-]+)(?:\/([\w-]+))?$/.exec(location.hash);
    if (r) { renderRules(r[1], r[2]); return; }
    // #/spel/<game>[/<topic>|/fouten][/zwaar]
    const m = /^#\/spel\/([\w-]+)(?:\/([\w+-]+))?(?:\/(zwaar))?$/.exec(location.hash);
    if (!m) { renderHub(); return; }
    const hard = m[3] === 'zwaar' || m[2] === 'zwaar';
    startGame(m[1], m[2] && m[2] !== 'zwaar' ? m[2] : 'normal', hard);
  }


  // ---------- global input ----------
  keyHandler = e => {
    if (!$('#ruleSheet').hidden) { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); closeRuleSheet(); } return; }
    if (e.key === '?' && current && !$('#stage').hidden && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); openRuleSheet(); return; }
    if (Feedback.go && !$('#stage').hidden && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) { e.preventDefault(); Feedback.go(); return; }
    if (e.key === 'Escape' && (!$('#stage').hidden || !$('#party').hidden)) { location.hash = '#/'; return; }
    if (e.target.tagName === 'INPUT') return;
    if (current && current.engine && !Feedback.go) current.engine.key(e);
  };
  document.addEventListener('keydown', keyHandler);

  function soundBtn() { const b = $('#soundBtn'); b.textContent = Sound.on ? 'Geluid aan' : 'Geluid uit'; b.setAttribute('aria-pressed', Sound.on); }
  $('#soundBtn').onclick = () => { Sound.on = !Sound.on; store.set('games.sound', Sound.on); soundBtn(); };
  soundBtn();
  function timerBtn() { const b = $('#timerBtn'); b.textContent = Timer.on ? 'Tijd aan' : 'Tijd uit'; b.setAttribute('aria-pressed', Timer.on); document.body.classList.toggle('no-timer', !Timer.on); }
  $('#timerBtn').onclick = () => { Timer.on = !Timer.on; store.set('games.timer', Timer.on); timerBtn(); };
  timerBtn();
  window.addEventListener('hashchange', route);
  // a link to the page you are already on (Oefen mijn fouten after a fouten round) still starts it
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#/"]');
    if (a && a.getAttribute('href') === location.hash && !e.metaKey && !e.ctrlKey) { e.preventDefault(); route(); }
  });
  route();
})();
