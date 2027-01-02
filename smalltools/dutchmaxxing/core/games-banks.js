// Dutchmaxxing Speelhal: item banks. Turns the site's data (verbs.json,
// preposition-verbs.json, vocabulary.json, grammar-games.json) into game items.
//
// Item shapes (all engines share them):
//   choice: { kind:'choice', key, q (html with ___), o:[options], a, x, en }
//   typed:  { kind:'typed',  key, q (html), a:[accepted answers], show, x }
//   order:  { kind:'order',  key, t:[tokens, first one given], alt:[[...]], en, x }
//
//   pair:   { kind:'pair',   key, nl, en, enShort, example }
//
//   write:  { kind:'write',  key, q (html, often with a ___ gap), a:[accepted], show, hint, x }  (typ engine)
//   also: set (contrast), card (kaart), dict (dictee), speak (spreek), read (lezen), opdracht (exam task)
//
// GAMES lists every game: id, engine (choice | boss | build | typ | contrast | lezen | opdracht; round overrides the engine round),
// group and sub (notes for whoever edits this file; the hub cards live in games-engine.js), and topics[].build(data) -> items.
(function (global) {
  'use strict';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const uniq = arr => [...new Set(arr)];

  // ---------- data loading ----------
  let _data = null;
  function loadAll() {
    if (_data) return _data;
    _data = Promise.all([
      loadData(['VERBS', 'PREPOSITION_VERBS']),
      getVocab(),
      fetchJSON('data/grammar-games.json'),
      fetchJSON('data/game-rules.json'),
      fetchJSON('data/phrases.json'),
      fetchJSON('data/verb-tenses.json').catch(() => ({})),
    ]).then(([[verbs, preps], vocab, gram, rules, phrases, tenses]) => {
      Object.entries(tenses || {}).forEach(([k, v]) => { TENSES[k.toLowerCase()] = v; });
      // a few vocabulary examples and notes hold <br>, bold and italic tags (for the word list page):
      // here they become plain text, one sentence per line, one sentence per line (css white-space: pre-line shows them)
      const plain = t => String(t).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/[ \t]*\n[ \t]*/g, '\n').trim();
      // diff stays HTML: it is a list (Het verschil: beginnen aan / beginnen met) shown under the answer
      const TXT = ['example', 'example_en', 'note', 'en'];
      vocab = vocab.map(v => TXT.some(k => /<[a-z/]/i.test(v[k] || '')) ? Object.assign({}, v, Object.fromEntries(TXT.filter(k => v[k]).map(k => [k, plain(v[k])]))) : v);
      // English for the verb hints: verbs.json first, then the vocabulary list
      vocab.forEach(v => { const m = /^(?:zich )?([a-zë]+en|[a-z]+n)$/.exec(v.nl || ''); if (m && v.en && !VERB_EN[m[1]]) VERB_EN[m[1]] = v.en.split(' / ')[0]; });
      verbs.forEach(v => { if (v.en) VERB_EN[v.inf] = v.en; VERB_BY_INF[v.inf] = v; });
      // Dutch word -> English, for the word table under a word choice (gloss)
      vocab.forEach(v => { const k = glossKey(v.nl); if (k && v.en && !GLOSS[k]) GLOSS[k] = String(v.en).split(' / ')[0]; });
      verbs.forEach(v => { if (v.en && !GLOSS[v.inf]) GLOSS[v.inf] = v.en; });
      // words that are in no list (signaalwoorden, conjunctions, verb forms): data/grammar-games.json gloss_extra
      Object.entries(gram.gloss_extra || {}).forEach(([k, e]) => { if (!GLOSS[k]) GLOSS[k] = e; });
      preps.forEach(p => { if (p.phrase && p.en) { PREP_EN[p.phrase] = p.en; PREP_EN[p.phrase.replace(/^zich /, '')] = PREP_EN[p.phrase.replace(/^zich /, '')] || p.en; } }); // verb + preposition -> English
      Object.assign(COMBOS, gram.prep_combos || {}); Object.assign(PAST, gram.past_forms || {}); // base -> the other prepositions that really go with it: { over: { en, same } }
      Object.assign(VERB_ZIN, gram.verb_zin || {});
      Object.assign(VERB_ZIN_EN, gram.verb_en || {});
      buildVerbLex(verbs, vocab, gram);
      return { verbs, preps, vocab, gram, rules, phrases };
    });
    _data.catch(() => { _data = null; });
    return _data;
  }

  // ---------- helpers ----------
  // verb hint: (lenen, perfectum) with the English below it, so you know what the verb means
  const VERB_EN = { beantwoorden: 'to answer', landen: 'to land', horen: 'to hear', zenden: 'to send, to broadcast', wedden: 'to bet', bereiden: 'to prepare (food)' };
  function vHint(inf, extra) {
    const en = VERB_EN[inf], sent = takeEn();
    return '<span class="q-hint">(' + esc(inf) + (extra || '') + ')</span>' +
      (sent ? '<span class="q-verb-en">' + esc(sent) + (en ? ' <span class="q-verb-gl">(' + esc(en) + ')</span>' : '') + '</span>' : en ? '<span class="q-verb-en">' + esc(en) + '</span>' : '');
  }
  const PREPS = ['op', 'aan', 'van', 'met', 'voor', 'over', 'in', 'naar', 'om', 'bij', 'tegen', 'uit', 'tot', 'onder'];
  const CONFUSE = {
    aan: ['op', 'naar', 'over'], op: ['aan', 'naar', 'voor'], naar: ['voor', 'op', 'aan'], voor: ['naar', 'om', 'op'],
    over: ['van', 'om', 'aan'], van: ['over', 'uit', 'aan'], met: ['aan', 'bij', 'van'], in: ['aan', 'op', 'over'],
    om: ['over', 'voor', 'naar'], bij: ['aan', 'met', 'in'], tegen: ['op', 'aan', 'voor'], uit: ['van', 'in', 'over'],
    tot: ['naar', 'aan', 'voor'], onder: ['aan', 'van', 'door'],
  };
  // word + two prepositions that are both standard Dutch (bang voor / bang van): the other one is never a wrong option
  const ALSO_OK = [[/\bdromen\b/, ['over', 'van']], [/\bhelpen\b/, ['met', 'bij']], [/\bleveren\b/, ['aan', 'naar']], [/\bwijzen\b/, ['naar', 'op']],
    [/schakel(en|t)? over|overschakel/, ['op', 'naar']], [/afkomstig/, ['uit', 'van']], [/zorgen maken/, ['over', 'om']], [/\berger/, ['aan', 'over']],
    [/\bbang\b/, ['voor', 'van']], [/\bstemmen\b/, ['op', 'voor']], [/\bschrijven\b/, ['aan', 'naar']],
    [/\bbezorgd\b/, ['over', 'om']], [/\bsolliciteer|\bsolliciteren\b/, ['naar', 'op']], [/\bovermaken|\bmaak.* over\b/, ['naar', 'op']]];
  const alsoOk = (phrase, a) => { const m = ALSO_OK.find(([re, ps]) => re.test(phrase || '') && ps.includes(a)); return m ? m[1].filter(x => x !== a) : []; };
  function prepOptions(a, phrase) {
    const also = alsoOk(phrase, a);
    const pool = uniq([...(CONFUSE[a] || []), ...shuffle(PREPS)]).filter(p => p !== a && !also.includes(p));
    // two classic confusions + one random, so the set is not always the same
    const conf = shuffle((CONFUSE[a] || []).filter(p => !also.includes(p))).slice(0, 2);
    const rest = pool.filter(p => !conf.includes(p));
    return shuffle([a, ...conf, rest[0]]);
  }
  // Blank out one standalone occurrence of word w in sentence s. Returns null
  // when w is missing or occurs more than once (ambiguous).
  function blankWord(s, w) {
    const re = new RegExp('(^|[\\s(])(' + w + ')(?=[\\s.,!?;:)]|$)', 'gi');
    const m = s.match(re);
    if (!m || m.length !== 1) return null;
    return s.replace(re, (all, pre) => pre + '___');
  }
  // the prepositions marked as just as good for this phrase (bang zijn voor / van), from data/grammar-games.json prep_combos
  function sameOk(phrase, prep) { const c = COMBOS[phrase.replace(new RegExp('\\s' + prep + '$'), '')] || {}; return Object.keys(c).filter(k => c[k].same); }
  function prepItem(phrase, prep, example, en, exampleEn, key, diff) {
    // an example of several lines (with bold): the one line with the preposition, plain, and the English of that line
    if (example && /<|\n/.test(example)) {
      const exLines = String(example).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').split('\n').map(x => x.trim()).filter(Boolean);
      const l = exLines.find(x => prepSentence({ phrase, prep, example: x }) || blankWord(x, prep)) || exLines[0] || '';
      if (exLines.length > 1) exampleEn = enShown(l, example, exampleEn);
      example = l; exampleEn = String(exampleEn || '').replace(/<[^>]+>/g, '');
    }
    // the sentence with the verb (or word) underlined, when the preposition is in it once; else the old way
    const und = example ? prepSentence({ phrase, prep, example }) : null;
    let q = und ? null : example ? blankWord(example, prep) : null;
    const inEx = !!(und || q); // the example sentence is on screen (else only the phrase, with its English as the hint)
    let hint = '';
    if (und) hint = ' <span class="q-hint">' + esc(en) + '</span>';
    else if (q) {
      hint = '<span class="q-hint">' + esc(phrase.replace(new RegExp('\\s' + prep + '$'), ' ...')) + ' = ' + esc(en) + '</span>';
    } else {
      q = blankWord(phrase, prep) || (phrase + ' ___');
      hint = '<span class="q-hint">' + esc(en) + '</span>';
    }
    return {
      // typed, not chosen: you write the preposition yourself (the options stay for the Snelrenner-style rounds and the gloss)
      kind: 'choice', eng: 'typ', key: 'vz:' + key, q: (und || esc(q)) + hint, o: prepOptions(prep, phrase), a: prep, alsoOk: [...new Set([...alsoOk(phrase, prep), ...sameOk(phrase, prep)])].filter(x => x !== prep),
      prepBase: phrase.replace(new RegExp('\\s' + prep + '$'), ''), prepEn: en,
      x: '<b>' + esc(phrase) + '</b> = ' + esc(en) + (example ? '<br>' + esc(example) : '') + (diff || ''), en: inEx ? exampleEn || '' : '',
    };
  }

  // de/het: why this article. A rule only when it holds for this word; a compound follows its last part
  // (het huis, so het ziekenhuis); otherwise say plainly that there is no rule and the article is learned with the word.
  function deHetHint(n, art, known) {
    if (/je$/.test(n)) return 'Verkleinwoord (-je): altijd <b>het</b>, ook als het grote woord de is (de tafel, het tafeltje).';
    if (/isme$/.test(n)) return 'Woorden op -isme zijn altijd <b>het</b> (het toerisme).';
    if (/heid$/.test(n)) return 'Woorden op -heid zijn altijd <b>de</b> (de gezondheid).';
    if (/ing$/.test(n) && art === 'de') return 'Woorden op -ing zijn <b>de</b> (de vergadering, de woning).';
    if (/([ct]ie|sie|teit)$/.test(n) && art === 'de') return 'Woorden op -tie, -sie en -teit zijn <b>de</b> (de informatie, de kwaliteit).';
    if (known) {
      for (let i = 3; i <= n.length - 3; i++) {
        const tail = n.slice(i), k = known.get(tail);
        if (k && k.art === art) return 'Samengesteld woord: het laatste deel bepaalt het lidwoord. ' + art + ' ' + esc(tail) + ', dus ' + art + ' ' + esc(n) + '.';
      }
    }
    if (art === 'het') {
      if (/(ment|um|ium)$/.test(n)) return 'Woorden op -ment en -um zijn meestal <b>het</b> (het document, het museum).';
      if (/aat$/.test(n)) return 'Woorden op -aat zijn meestal <b>het</b> (het resultaat, het apparaat).';
      if (/sel$/.test(n)) return 'Woorden op -sel zijn meestal <b>het</b> (het voedsel, het raadsel).';
      if (/^(ge|be|ver|ont)[^aeiou]/.test(n) && (n.match(/ij|[aeiouy]+/g) || []).length > 1) return 'Zelfstandige naamwoorden die beginnen met ge-, be-, ver- of ont- zijn vaak <b>het</b> (het gesprek, het bezoek, het verhaal, het ontbijt).';
      if (/en$/.test(n) && VERB_BY_INF[n]) return 'Een werkwoord als zelfstandig naamwoord is altijd <b>het</b> (het eten, het leven). ' + esc(n) + ' is ook een werkwoord.';
      return 'Hier helpt geen regel: <b>het ' + esc(n) + '</b> moet je gewoon onthouden. Leer het lidwoord altijd mee, als &eacute;&eacute;n geheel. Bij twijfel is <i>de</i> de beste gok, maar dit woord is een uitzondering.';
    }
    const pm = /(aar|eur|ist|lier)$/.exec(n);
    if (pm && (n.match(/ij|[aeiouy]+/g) || []).length > 1) return 'Woorden op -' + pm[1].replace('lier', 'ier') + ' zijn vaak personen, en personen zijn <b>de</b> (de leraar, de chauffeur, de toerist, de scholier).';
    if (/(iek|ade|ude|ure|ine|theek|te|de)$/.test(n)) return 'Woorden op -iek, -ade, -ure, -ine, -theek, -te en -de zijn meestal <b>de</b> (de muziek, de lengte, de liefde).';
    return 'Geen speciale regel: de meeste woorden zijn <b>de</b> (ongeveer 2 op 3), dus de is de beste gok als je het niet weet.';
  }

  // ---------- full sentences for the verb drills ----------
  // Every verb has a complement (grammar-games.json verb_zin: { inf: { c, s?, skip? } }), so a drill shows a whole
  // sentence: Ik ___ een kop koffie. / Gisteren ___ ik om acht uur op het station ___. / Ik ___ een kop koffie ___.
  // s = a fixed subject (de prijs stijgt), {zich} = the reflexive pronoun. Verbs without one keep the short form.
  const VERB_ZIN = {};
  const TENSES = {}; // a verb in three versions of one sentence: nu, verleden tijd, voltooide tijd (data/verb-tenses.json, [[verb]] = the gap)
  const SAY = { 'zij (she)': 'mijn zus', 'ze (they)': 'mijn ouders' };
  const REFL = { ik: 'me', jij: 'je', u: 'zich', wij: 'ons', jullie: 'je' };
  const PQ_START = ['Toen ik belde', 'Voordat de les begon', 'Toen we aankwamen', 'Toen de film begon'];
  // the English of each sentence (grammar-games.json verb_en: { inf: { v, s3, past, pp, c, s? } }); verbZin collects it,
  // vHint (or takeEn) shows it under the question, so the whole sentence has its translation
  const VERB_ZIN_EN = {};
  let EN_BUF = [];
  const takeEn = () => { const t = EN_BUF.join(' '); EN_BUF = []; return t; };
  const EN_SUBJ = { ik: ['I', 'myself'], jij: ['you', 'yourself'], u: ['you', 'yourself'], hij: ['he', 'himself'], 'mijn zus': ['my sister', 'herself', 1],
    'het kind': ['the child', 'itself', 1], wij: ['we', 'ourselves'], jullie: ['you', 'yourselves'], 'de kinderen': ['the children', 'themselves'], 'mijn ouders': ['my parents', 'themselves'] };
  const EN_START = { 'Toen ik belde': 'When I called', 'Voordat de les begon': 'Before the lesson started', 'Toen we aankwamen': 'When we arrived', 'Toen de film begon': 'When the film started' };
  function verbEn(inf, frame, S, fixed, start) {
    const e = VERB_ZIN_EN[wordHead(inf)]; if (!e) return '';
    const [subj, self, third] = fixed ? [e.s || S, 'itself', 1] : EN_SUBJ[S] || [S, 'themselves'];
    const he = third || subj === 'he', c = (e.c || '').replace(/\{self\}/g, self), tail = c ? ' ' + c : '';
    const t = {
      pres: subj + ' ' + (he ? e.s3 : e.v === 'be' ? (subj === 'I' ? 'am' : 'are') : e.v) + tail,
      inv: 'Tomorrow ' + subj + ' will ' + e.v + tail,
      imp: (e.y || 'Yesterday') + ' ' + subj + ' ' + (e.past === 'was' && !he && subj !== 'I' ? 'were' : e.past) + tail,
      perf: subj + ' ' + (he ? 'has' : 'have') + ' ' + e.pp + tail,
      pq: (EN_START[start] || 'Before that') + ', ' + subj + ' had already ' + e.pp + tail,
    }[{ pp: 'perf', aux: 'perf', pqaux: 'pq' }[frame] || frame];
    return t ? t.charAt(0).toUpperCase() + t.slice(1) + '.' : '';
  }
  const zinOf = inf => { const z = VERB_ZIN[wordHead(inf)]; return z && !z.skip && z.c ? z : null; };
  // the subject to use: a fixed one (de prijs) counts as hij
  const zinSub = (inf, sub) => { const z = zinOf(inf); return z && z.s ? Object.assign({}, sub, { s: z.s, k: 'hij', p: 's', fixed: true }) : sub; };
  const capFirst = t => t.replace(/^(<b>)?(\p{Ll})/u, (m, b, c) => (b || '') + c.toUpperCase());
  // frame: pres (S ___ c), inv (Morgen ___ S c), imp (Gisteren ___ S c), perf (S ___ c ___), pq (Toen ..., ___ S al c ___),
  // pp (S aux c ___), aux (S ___ c pp), pqaux (Toen ..., ___ S al c pp). o.part: the separable particle as a last gap
  function verbZin(inf, frame, sub, o) {
    const z = zinOf(inf); if (!z) return null;
    o = o || {};
    const S = SAY[sub.s] || sub.s, c = esc(z.c.replace(/\{zich\}/g, REFL[S] || 'zich'));
    const start = o.start || pick(PQ_START);
    const en = verbEn(inf, frame, S, sub.fixed, start); if (en) EN_BUF.push(en);
    const subj = '<b>' + esc(S) + '</b>', part = o.part ? ' ___' : '';
    const t = {
      pres: subj + ' ___ ' + c + part,
      inv: 'Morgen ___ ' + subj + ' ' + c + part,
      imp: (z.y || 'Gisteren') + ' ___ ' + subj + ' ' + c + part, // y: a state takes another time word (Vroeger woonde ik ...)
      perf: subj + ' ___ ' + c + ' ___',
      pq: start + ', ___ ' + subj + ' al ' + c + ' ___',
      pp: subj + ' ' + esc(o.aux || '') + ' ' + c + ' ___',
      aux: subj + ' ___ ' + c + ' ' + esc(o.pp || ''),
      pqaux: start + ', ___ ' + subj + ' al ' + c + ' ' + esc(o.pp || ''),
    }[frame];
    return capFirst(t) + '.';
  }
  // heeft or is: a verb that takes both gets the one its sentence needs (naar Barcelona: is)
  function auxPick(v) {
    const both = /heeft/.test(v.aux) && /is/.test(v.aux), z = zinOf(v.inf);
    if (!both) return /^is/.test(v.aux) ? 'is' : 'heeft';
    return z && /\b(naar|huis|terug|weg|binnen|buiten|over de|door de|in dienst|van de|in het water)\b/.test(z.c) ? 'is' : 'heeft';
  }
  // two whole sentences for a row drill: Gisteren ___ hij de deur. Hij ___ de deur ___. (perf: the aux is asked too)
  function rowZin(v, sub, perf) {
    const z = zinOf(v.inf); if (!z) return null;
    sub = zinSub(v.inf, sub);
    const ik = sub.k === 'ik' && !sub.fixed, a = auxPick(v);
    return verbZin(v.inf, 'imp', sub, { part: /\s/.test(v.imp_s) }) + ' ' +
      (perf ? verbZin(v.inf, 'perf', sub) : verbZin(v.inf, 'pp', sub, { aux: ik ? (a === 'is' ? 'ben' : 'heb') : a }));
  }
  // a verb form split over two gaps: 'kwam aan' -> kwam ... aan; the answers accept both
  const splitForm = f => { const w = String(f).split(' '); return w.length > 1 ? w[0] + ' ... ' + w.slice(1).join(' ') : f; };
  const withSplit = list => uniq(list.flatMap(f => [f, splitForm(f)]));

  // present tense
  const SUBJ = [
    { s: 'ik', k: 'ik' }, { s: 'jij', k: 'jij' }, { s: 'u', k: 'u' }, { s: 'hij', k: 'hij' }, { s: 'zij (she)', k: 'hij' },
    { s: 'het kind', k: 'hij' }, { s: 'wij', k: 'wij' }, { s: 'jullie', k: 'wij' }, { s: 'de kinderen', k: 'wij' },
  ];
  function presentForms(inf, gram) {
    const irr = gram.presens.irregular[inf];
    if (irr) return irr;
    const stem = gram.presens.regular[inf];
    const t = stem.endsWith('t') ? stem : stem + 't';
    return { ik: stem, jij: t, jij_inv: stem, u: t, hij: t, wij: inf };
  }
  const safePres = (inf, gram) => { try { return presentForms(inf, gram) || {}; } catch (e) { return {}; } };
  const arr = v => Array.isArray(v) ? v : [v];
  // how the stem is made, when it is more than "infinitive minus -en": v/z become f/s, a double consonant
  // becomes single, a vowel is doubled to keep its sound
  function stemHow(inf, stem) {
    const base = inf.replace(/e?n$/, '');
    if (base === stem) return '';
    const steps = [];
    if (/v$/.test(base) && /f$/.test(stem)) steps.push('v wordt f (een Nederlands woord eindigt nooit op v)');
    if (/z$/.test(base) && /s$/.test(stem)) steps.push('z wordt s (een Nederlands woord eindigt nooit op z)');
    if (/([bcdfgklmnprst])\1$/.test(base) && stem.length < base.length) steps.push('dubbele medeklinker wordt enkel (zeggen &rarr; zeg)');
    if (stem.replace(/[fs]$/, '').length > base.replace(/[vz]$/, '').length) steps.push('de klinker wordt dubbel, zodat hij lang blijft klinken (lopen &rarr; loop)');
    return steps.length ? 'Let op de stam: ' + esc(inf) + ' &rarr; <b>' + esc(stem) + '</b>: ' + steps.join(', en ') + '. ' : '';
  }
  function dtExplain(inf, key, form, gram) {
    const stem = gram.presens.regular[inf];
    if (!stem) {
      const irr = gram.presens.irregular[inf] || {}, f = k => esc(arr(irr[k] || '').join(' / '));
      return '<b>' + esc(inf) + '</b> is onregelmatig. Leer de rij: ik ' + f('ik') + ', jij ' + f('jij') + ' (' + f('jij_inv') + ' jij?), hij ' + f('hij') + ', wij ' + f('wij') + '.';
    }
    const how = stemHow(inf, stem);
    if (how && key !== 'wij') return how + dtExplainBase(inf, key, form, stem);
    return dtExplainBase(inf, key, form, stem);
  }
  function dtExplainBase(inf, key, form, stem) {
    if (key === 'jij_inv' && stem.endsWith('t')) return 'Jij/je na het werkwoord: alleen de stam. De t hoort hier bij de stam (' + esc(stem) + ' jij).';
    if (key === 'jij_inv') return 'Jij/je <b>na</b> het werkwoord: alleen de stam, geen t (' + esc(stem) + ' jij).';
    if (key === 'ik') return 'Ik = de stam (' + esc(stem) + ').';
    if (key === 'wij') return 'Meervoud = de infinitief (' + esc(inf) + ').';
    if (stem.endsWith('t')) return 'Stam eindigt al op t (' + esc(stem) + '): geen extra t.';
    if (stem.endsWith('d')) return '<ul class="x-list"><li>Stam: <b>' + esc(stem) + '</b>, die eindigt op d.</li><li>Jij / u / hij = stam + t: ' + esc(stem) + ' + t = <b>' + esc(stem) + 't</b>. De d blijft staan, de t komt erbij (net als ' + (stem === 'word' ? 'hij vind<b>t</b>, hij houd<b>t</b>' : stem === 'vind' ? 'hij word<b>t</b>, hij houd<b>t</b>' : 'hij word<b>t</b>, hij vind<b>t</b>') + ').</li><li>Ik = alleen de stam: ik ' + esc(stem) + '.</li></ul>';
    return 'Jij/u/hij = stam + t: ' + esc(stem) + ' + t = <b>' + esc(form) + '</b>.';
  }
  // Short pattern names used for "Je vaakst gemaakte fouten".
  function dtRule(inf, key, gram) {
    const stem = gram.presens.regular[inf];
    if (!stem) return 'Onregelmatig presens (ben, heb, kan, mag...)';
    if (key === 'jij_inv') return 'Jij/je na het werkwoord: geen t';
    if (key === 'ik') return 'Ik = alleen de stam';
    if (key === 'wij') return 'Meervoud = de infinitief';
    if (stem.endsWith('t')) return 'Stam op t: geen extra t';
    if (stem.endsWith('d')) return 'Stam op d + t (wordt, vindt)';
    return 'Jij/u/hij = stam + t';
  }
  const norm = s => String(s || '').toLowerCase().trim().replace(/\s+/g, ' ');
  // the core verbs (grammar-games.json verb_core): about 100 common verbs that show every rule, for the verb form card
  const coreVerbs = d => { const c = new Set(d.gram.verb_core); return d.verbs.filter(v => c.has(v.inf)); };
  // a fixed quarter of the core verbs (k = 0..3), so each part of a drill has its own 20 verbs and a round stays about the rule
  const quarter = (d, k) => coreVerbs(d).filter((v, i) => i % 4 === k);
  const coreGram = d => {
    const c = new Set(d.gram.verb_core);
    const keep = o => Object.fromEntries(Object.entries(o).filter(([k]) => c.has(k)));
    return Object.assign({}, d.gram, { presens: Object.assign({}, d.gram.presens, { regular: keep(d.gram.presens.regular), irregular: keep(d.gram.presens.irregular) }) });
  };
  function presensItems(gram) {
    const verbs = [...Object.keys(gram.presens.regular), ...Object.keys(gram.presens.irregular)];
    const out = [];
    verbs.forEach(inf => {
      const f = presentForms(inf, gram);
      // one normal + one inverted per verb, random subjects
      const sub = zinSub(inf, pick(SUBJ));
      const ans = arr(f[sub.k]);
      out.push({
        kind: 'typed', key: 'pr:' + inf, q: (verbZin(inf, 'pres', sub) || '<b>' + esc(sub.s) + '</b> ___') + ' ' + vHint(inf, ''),
        a: ans, show: ans[0], x: dtExplain(inf, sub.k, ans[0], gram), rule: dtRule(inf, sub.k, gram),
      });
      const inv = zinSub(inf, pick([{ s: 'jij', k: 'jij_inv' }, { s: 'jij', k: 'jij_inv' }, { s: 'hij', k: 'hij' }, { s: 'u', k: 'u' }, { s: 'jullie', k: 'wij' }]));
      const ians = arr(f[inv.k]);
      out.push({
        kind: 'typed', key: 'pri:' + inf, q: (verbZin(inf, 'inv', inv) || 'Morgen ___ <b>' + esc(inv.s) + '</b> ...') + ' ' + vHint(inf, ', inversie'),
        a: ians, show: ians[0], x: dtExplain(inf, inv.k, ians[0], gram), rule: dtRule(inf, inv.k, gram),
      });
    });
    return out;
  }
  // why -de / -te and -d / -t for this verb: its stem, the last letter, and the v / z exception (leven, reizen)
  function kofWhy(v) {
    const st = v.imp_s.replace(/(de|te)$/, ''), last = /ch$/.test(st) ? 'ch' : st.slice(-1), hard = /te$/.test(v.imp_s);
    const vz = !hard && /[fs]$/.test(st) && /[vz]en$/.test(v.inf);
    const li = ['Stam: <b>' + esc(st) + '</b>, laatste letter <b>' + esc(last) + '</b>.',
      vz ? 'De ' + last + ' komt van de ' + (last === 'f' ? 'v' : 'z') + ' in ' + esc(v.inf) + ". Kijk naar de infinitief: v en z zitten niet in 't kofschip, dus <b>-de</b> / <b>-d</b>."
        : hard ? esc(last) + " zit in 't kofschip (t, k, f, s, ch, p): <b>-te</b>, deelwoord op <b>-t</b>."
        : esc(last) + " zit niet in 't kofschip (t, k, f, s, ch, p): <b>-de</b>, deelwoord op <b>-d</b>."];
    if (/[dt]$/.test(st)) li.push('De stam eindigt al op ' + st.slice(-1) + ': in het deelwoord komt er niets bij (' + esc(v.pp) + ').');
    li.push(esc(v.inf) + ': ' + esc(v.imp_s) + ', ' + esc(v.pp) + '.');
    return '<ul class="x-list">' + li.map(t => '<li>' + t + '</li>').join('') + '</ul>';
  }
  function dtItems(gram, verbs) {
    const out = [];
    // present: verbs whose stem ends in d or t
    Object.entries(gram.presens.regular).forEach(([inf, stem]) => {
      if (!/[dt]$/.test(stem)) return;
      const cases = [{ s: 'hij', k: 'hij' }, { s: 'jij', k: 'jij' }, { s: 'jij', k: 'jij_inv', inv: true }, { s: 'ik', k: 'ik' }];
      const c = zinSub(inf, pick(cases));
      const f = presentForms(inf, gram)[c.k];
      // only real forms of this verb (ik antwoord, hij antwoordt, wij antwoorden, hij antwoordde): the person decides
      const pf = presentForms(inf, gram), vb = VERB_BY_INF[inf];
      const opts = uniq([pf.ik, pf.hij, pf.jij, inf, vb && vb.imp_s].flat().filter(x => typeof x === 'string' && x && !/\s/.test(x)));
      const three = shuffle([f, ...shuffle(opts.filter(o => o !== f)).slice(0, 2)]);
      out.push({
        kind: 'choice', key: 'dt:' + inf,
        q: (verbZin(inf, c.inv && !c.fixed ? 'inv' : 'pres', c) || (c.inv ? 'Morgen ___ <b>jij</b> ...' : '<b>' + c.s + '</b> ___')) + ' ' + vHint(inf, ''),
        o: three, a: f, x: dtExplain(inf, c.k, f, gram), rule: dtRule(inf, c.k, gram),
      });
    });
    // a few past participles of regular verbs ('t kofschip); the past tense itself is in zwak-sterk
    verbs.filter(v => v.pattern === 'regular' && /[dt]$/.test(v.pp) && !/\s/.test(v.imp_s)).slice(0, 10).forEach(v => {
      // you type the participle ('t kofschip: gewerkt or gewerkd?); Hint shows only real forms of the verb
      const pres = safePres(v.inf, gram).hij;
      const realPP = uniq([v.pp, v.imp_s, typeof pres === 'string' ? pres : null].filter(Boolean));
      out.push({
        kind: 'choice', eng: 'typ', key: 'dtpp:' + v.inf, q: (verbZin(v.inf, 'pp', zinSub(v.inf, { s: 'hij', k: 'hij' }), { aux: auxPick(v) }) || (auxPick(v) === 'is' ? 'hij is ___' : 'hij heeft ___')) + ' ' + vHint(v.inf, ''),
        o: shuffle(realPP), a: v.pp, rule: "'t Kofschip: deelwoord op -d of -t",
        x: kofWhy(v),
      });
    });
    return out;
  }

  const PAST_SUBJ = [{ s: 'ik', p: 's' }, { s: 'jij', p: 's' }, { s: 'hij', p: 's' }, { s: 'zij (she)', p: 's' }, { s: 'wij', p: 'p' }, { s: 'jullie', p: 'p' }, { s: 'ze (they)', p: 'p' }];
  // a verb made of a prefix and another verb in the list (verslaan = ver + slaan, aankomen = aan + komen)
  const VERB_BY_INF = {};
  const GLOSS = {};
  const glossKey = w => String(w || '').toLowerCase().replace(/^(de|het|een|zich|iets|iemand)\s+/, '').replace(/\s*\(.*\)\s*$/, '').trim();
  const INSEP = ['ver', 'be', 'ont', 'her', 'ge', 'er'];
  const SEP = ['terug', 'tegen', 'samen', 'binnen', 'buiten', 'voor', 'door', 'over', 'onder', 'mee', 'aan', 'toe', 'weg', 'neer', 'vast', 'los', 'bij', 'af', 'op', 'uit', 'in', 'na', 'om'];
  function baseVerb(v) {
    for (const pre of [...SEP, ...INSEP].sort((a, b) => b.length - a.length)) {
      const b = VERB_BY_INF[v.inf.slice(pre.length)];
      if (v.inf.startsWith(pre) && b && b !== v && b.pp && b.pp !== '-') return { pre, b, sep: / /.test(v.imp_s) || v.pp.startsWith(pre + 'ge') };
    }
    return null;
  }
  // the vowel change of a strong verb, from its own forms: houden, hield, gehouden = ou -> ie -> ou
  function vowelChange(v, pre) {
    // a separable particle that is not in SEP (thuiskomen: kwam thuis, deelnemen: nam deel) is cut off too
    if (!pre && / /.test(v.imp_s)) pre = String(v.imp_s).split(' ').pop();
    const core = w => { w = String(w).split(' ')[0]; if (pre && w.startsWith(pre)) w = w.slice(pre.length); return w.replace(/^ge(?=[^aeiou]|$)/, ''); };
    const vow = w => (core(w).match(/ij|[aeiouy]+/) || [''])[0];
    const a = vow(v.inf), b = vow(v.imp_s), c = vow(v.pp);
    return a && b && (a !== b || b !== c) ? a + ' &rarr; ' + b + ' &rarr; ' + c : '';
  }
  // regular or not, and why, from the verb's pattern in verbs.json
  function verbKindText(v) {
    const base = baseVerb(v);
    if (base) {
      const b = base.b;
      return '<b>' + esc(v.inf) + '</b> = ' + esc(base.pre) + '- + <b>' + esc(b.inf) + '</b>: dezelfde rij als ' + esc(b.inf) + ' (' + esc(b.imp_s) + ', ' + esc(b.pp) + ')' +
        (base.sep ? ', met ge- in het midden (' + esc(v.pp) + ') en het deel ' + esc(base.pre) + ' los achteraan in de zin (' + esc(v.imp_s.split(' ')[0]) + ' ... ' + esc(base.pre) + ')'
          : ', maar zonder ge-: ' + esc(base.pre) + '- blijft vast aan het werkwoord (' + esc(v.pp) + ')') + '. ' + verbKindText(b).replace(/^<b>.*?<\/b> = .*?\. /, '');
    }
    // a 'regular' verb with a participle on -en (heten, geheten) is gemengd
    const p = v.pattern === 'regular' && /en$/.test(v.pp) ? 'mixed' : v.pattern || '';
    if (p === 'regular') {
      const imp = String(v.imp_s).split(' ')[0], st = imp.replace(/(de|te)$/, ''), last = /ch$/.test(st) ? 'ch' : st.slice(-1);
      if (/te$/.test(imp)) return 'Regelmatig (zwak): de stam <b>' + esc(st) + '</b> eindigt op ' + esc(last) + ", een letter uit 't kofschip: -te, deelwoord op -t";
      if (/[fs]$/.test(st) && /[vz]en$/.test(v.inf)) return 'Regelmatig (zwak): de stam <b>' + esc(st) + '</b> eindigt op ' + last + ', maar de infinitief heeft een ' + (last === 'f' ? 'v' : 'z') + ' (' + esc(v.inf) + '): -de, deelwoord op -d';
      return 'Regelmatig (zwak): de stam <b>' + esc(st) + '</b> eindigt op ' + esc(last) + ", niet in 't kofschip: -de, deelwoord op -d";
    }
    if (/→/.test(p)) return 'Onregelmatig (sterk): de klinker verandert (' + p.replace(/→/g, ' &rarr; ') + '), geen -de / -te';
    if (/cht$/.test(v.imp_s) && /cht$/.test(v.pp)) return 'Onregelmatig: imperfectum en deelwoord op -cht (brengen, bracht, gebracht; denken, dacht, gedacht)';
    if (p === 'mixed') return 'Gemengd: ' + (/(de|te)$/.test(v.imp_s) ? 'imperfectum regelmatig (-de / -te), deelwoord op -en' : /(d|t)$/.test(v.pp) && !/(cht)$/.test(v.imp_s) ? 'imperfectum sterk (de klinker verandert), deelwoord regelmatig op -d / -t' : 'half regelmatig, half sterk') + '; leer de rij uit je hoofd';
    if (p === 'modal') return 'Modaal werkwoord: onregelmatig, leer de rij uit je hoofd';
    const vc = vowelChange(v);
    return 'Onregelmatig (sterk)' + (vc ? ': de klinker verandert (' + vc + '), geen -de / -te' : '') + (vc ? '' : '. Geen vast patroon: leer de rij uit je hoofd');
  }
  // Zo maak je het: the steps from the infinitive to the past forms. Regular: the stem, 't kofschip, ge- + stam + t / d.
  // Strong: which vowel changes into which (strijken: ij wordt ee), why gestreken has one e, and verbs that go the same way.
  const LONG2 = { aa: 'a', ee: 'e', oo: 'o', uu: 'u' };
  const markVowel = (w, vw) => { const i = w.indexOf(vw); return i < 0 ? esc(w) : esc(w.slice(0, i)) + '<b>' + esc(vw) + '</b>' + esc(w.slice(i + vw.length)); };
  function verbHowHtml(v0) {
    if (!v0 || !v0.inf || !v0.imp_s || !v0.pp || v0.pp === '-') return '';
    const base = baseVerb(v0), v = base ? base.b : v0, pre = base ? base.pre : '';
    const imp = String(v.imp_s).split(' ')[0], impP = String(v.imp_p || '').split(' ')[0], pp = v.pp;
    // a verb's three vowels: strijken, streek, gestreken = ij, ee, e. ge- and a fixed prefix without ge- (verheffen, verheven) are left out
    const geOf = w => /^ge/.test(w.pp) && (!/^ge/.test(w.inf) || /^gege/.test(w.pp));
    const vowels = w => {
      const ge = geOf(w), fx = !ge && (w.inf.match(/^(be|ver|ont|her|er|ge)/) || [])[0] || '';
      const core = f => { f = String(f || '').split(' ')[0]; if (fx && f.startsWith(fx)) f = f.slice(fx.length); return ge ? f.replace(/^ge/, '') : f; };
      const vw = f => (core(f).match(/ij|[aeiouy]+/) || [''])[0];
      return [vw(w.inf), vw(w.imp_s), vw(w.pp), vw(w.imp_p)];
    };
    const geOk = geOf(v);
    const head = base ? '<li><b>' + esc(v0.inf) + '</b> = ' + esc(pre) + '- + <b>' + esc(v.inf) + '</b>: maak de vormen van ' + esc(v.inf) + ' en zet ' + esc(pre) + '- ervoor (' + esc(v0.imp_s) + ', ' + esc(v0.pp) + ').</li>' : '';
    const wrap = (title, lis) => '<div class="x-how"><b>Zo maak je het' + (title ? ': ' + title : '') + '</b><ul class="x-list">' + head + lis.join('') + '</ul></div>';
    // regular (zwak)
    if (/(de|te)$/.test(imp) && /[dt]$/.test(pp)) {
      const st = imp.replace(/(de|te)$/, ''), raw = v.inf.replace(/en$/, ''), last = /ch$/.test(st) ? 'ch' : st.slice(-1), te = /te$/.test(imp);
      const why = /([bcdfgklmnprstvz])\1$/.test(raw) && raw.slice(0, -1) === st ? ' (één ' + esc(st.slice(-1)) + ' aan het eind)'
        : /[vz]$/.test(raw) && /[fs]$/.test(st) ? ' (' + raw.slice(-1) + ' wordt ' + st.slice(-1) + ' aan het eind)'
        : (st.match(/(aa|ee|oo|uu)[^aeiou]+$/) || [])[1] && !raw.includes(st.match(/(aa|ee|oo|uu)[^aeiou]+$/)[1]) ? ' (de klinker blijft lang, dus dubbel: ' + st.match(/(aa|ee|oo|uu)/)[1] + ')' : '';
      const vz = !te && /[vz]$/.test(raw) && /[fs]$/.test(st);
      return wrap('regelmatig', [
        '<li>Stam: ' + esc(v.inf) + ' zonder -en = <b>' + esc(st) + '</b>' + why + '.</li>',
        '<li>Laatste letter <b>' + esc(last) + '</b>: ' + (te ? "in 't kofschip (t, k, f, s, ch, p), dus <b>-te</b> / -ten" : vz ? "de infinitief heeft een " + raw.slice(-1) + ", dus toch <b>-de</b> / -den" : "niet in 't kofschip, dus <b>-de</b> / -den") + ': ' + esc(imp) + (impP ? ' / ' + esc(impP) : '') + '.</li>',
        '<li>Deelwoord: ' + (geOk ? 'ge- + ' : 'geen ge- (begint met ' + esc(v.inf.match(/^(be|ge|her|ont|ver|er)/) ? v.inf.match(/^(be|ge|her|ont|ver|er)/)[1] : '') + '-) ') + esc(st) + ' + <b>' + (te ? 't' : 'd') + '</b> = ' + esc(pp) + '.</li>',
      ]);
    }
    // strong: the vowel changes, no -de / -te, participle on -en
    if (!/(de|te)$/.test(imp) && /en$/.test(pp) && !/cht$/.test(imp)) {
      const [a, b, c, bP] = vowels(v);
      if (!a || !b) return '';
      const sameAB = a === b, cLong = LONG2[b] === c ? b : c;
      const lis = [
        '<li>Imperfectum: ' + (sameAB ? 'de klinker blijft <b>' + esc(a) + '</b>' : '<b>' + esc(a) + '</b> wordt <b>' + esc(b) + '</b>') + ', zonder -de / -te: ' + markVowel(v.inf, a) + ' &rarr; ' + markVowel(imp, b) + (impP ? ' (meervoud ' + markVowel(impP, bP) + ')' : '') + '.</li>',
        '<li>Deelwoord: ' + (geOk ? 'ge- + ' : '') + 'de klinker <b>' + esc(c) + '</b>' + (cLong !== c ? ' (je hoort ' + esc(cLong) + ', maar je schrijft één ' + esc(c) + ')' : '') + ' + -en: ' + markVowel(pp, c) + '.</li>',
      ];
      // spelling: streek but streken, gestreken (a long vowel at the end of a syllable is written with one letter)
      const one = LONG2[b] && (bP === LONG2[b] || c === LONG2[b]);
      if (one) { const w1 = c === LONG2[b] ? pp : impP, L = LONG2[b];
        lis.push('<li>Waarom één ' + L + ' in ' + esc(w1) + '? Je zegt nog steeds ' + b + ', maar de klinker staat nu aan het eind van een lettergreep (' + esc(w1.replace(new RegExp('(' + L + ')(?=[^aeiou]en$)'), '$1-')) + '), en dan schrijf je één ' + L + '. In ' + esc(imp) + ' komt er een medeklinker achter, dus ' + b + '. Net als ' + ({ e: 'been, benen', a: 'jaar, jaren', o: 'boom, bomen', u: 'muur, muren' }[L] || '') + '.</li>'); }
      // other verbs with the same change (no prefix verbs, B1 first)
      const key = a + '|' + b + '|' + c;
      const same = Object.values(VERB_BY_INF).filter(w => w.inf !== v.inf && w.pp && !baseVerb(w) && !/ /.test(w.imp_s) && !/(de|te)$/.test(w.imp_s) && /en$/.test(w.pp) && vowels(w).slice(0, 3).join('|') === key)
        .sort((x, y) => (x.level === 'B1' ? 0 : 1) - (y.level === 'B1' ? 0 : 1)).slice(0, 3);
      if (same.length) lis.push('<li>Zo gaan ook: ' + same.map(w => '<b>' + esc(w.inf) + '</b> (' + esc(w.imp_s) + ', ' + esc(w.pp) + ')').join(', ') + '.</li>');
      return wrap('sterk, ' + esc(a) + ' &rarr; ' + esc(b) + ' &rarr; ' + esc(c), lis);
    }
    return '';
  }
  // the verb as a small labelled table (infinitief, imperfectum, perfectum), the asked form marked with why it is
  // that one, and whether the verb is regular. ask: 'imp' | 'pp' | 'pq'; why: the reason for this question
  function verbLine(v, ask, why) {
    const pq = String(v.aux).split('/').map(a => a === 'is' ? 'was / waren' : 'had / hadden').join(' of ');
    const row = (k, lab, form) => '<tr' + (ask === k ? ' class="x-ask"' : '') + '><th>' + lab + '</th><td>' + form + '</td><td>' + (ask === k ? '&larr; gevraagd' + (why ? ': ' + why : '') : '') + '</td></tr>';
    return '<table class="x-verb"><tr><th>Infinitief</th><td><b>' + esc(v.inf) + '</b></td><td>' + (v.en ? '<i>' + esc(v.en) + '</i>' : '') + '</td></tr>' +
      row('imp', 'Imperfectum', esc(v.imp_s) + ' (ev) / ' + esc(v.imp_p) + ' (mv)') +
      row('pp', 'Perfectum', esc(v.aux) + ' ' + esc(v.pp)) +
      (ask === 'pq' ? row('pq', 'Plusquamperfectum', esc(pq) + ' ' + esc(v.pp)) : '') + '</table>' +
      '<span class="x-kind">' + verbKindText(v) + '</span>' + verbHowHtml(v);
  }
  function imperfectItems(verbs, strongOnly) {
    return verbs.filter(v => v.imp_s && v.imp_s !== '-' && (!strongOnly || v.pattern !== 'regular')).map(v => {
      const sub = zinSub(v.inf, pick(PAST_SUBJ));
      const a = sub.p === 's' ? v.imp_s : v.imp_p, sep = /\s/.test(a);
      // the sentence says mijn zus for zij (she); the short form shows zij (she) itself
      const zin = verbZin(v.inf, 'imp', sub, { part: sep }), who = zin ? SAY[sub.s] || sub.s : sub.s;
      return {
        kind: 'typed', key: 'imp:' + v.inf, q: (zin || 'gisteren &middot; <b>' + esc(sub.s) + '</b> ___') + ' ' + vHint(v.inf, ''),
        a: withSplit([a]), show: zinOf(v.inf) ? splitForm(a) : a, x: verbLine(v, 'imp', 'gisteren = verleden tijd, en <b>' + esc(who) + '</b> is ' + (sub.p === 's' ? 'enkelvoud' : 'meervoud')) +
          (/\s/.test(a) ? '<br>Scheidbaar: het deel achteraan staat aan het eind van de zin (' + esc(a) + ').' : ''),
        rule: /→/.test(v.pattern) ? 'Sterke verleden tijd (' + v.pattern + ')' : 'Onregelmatige verleden tijd',
        diagnose: g => {
          g = norm(g);
          const other = sub.p === 's' ? v.imp_p : v.imp_s;
          if (g === norm(other)) return 'Enkelvoud en meervoud verwisseld (las / lazen)';
          if (g === norm(v.inf)) return 'Infinitief in plaats van verleden tijd';
          if (/\s/.test(a) && g === a.split(' ').reverse().join('')) return 'Scheidbaar: het deel hoort achteraan (stond ... op)';
          if (/(de|te|den|ten)$/.test(g) && !/(de|te|den|ten)$/.test(a)) return 'Sterk werkwoord zwak vervoegd (-de / -te)';
          return null;
        },
      };
    });
  }
  const AUX = { ik: ['heb', 'ben'], jij: ['hebt', 'bent'], hij: ['heeft', 'is'], wij: ['hebben', 'zijn'] };
  function auxFor(v, k) {
    const out = [];
    if (/heeft/.test(v.aux)) out.push(AUX[k][0]);
    if (/is/.test(v.aux)) out.push(AUX[k][1]);
    return out;
  }
  // why a verb takes both hebben and zijn
  const MOVE_VERBS = /^(rijden|vliegen|zwemmen|springen|varen|lopen|reizen|wandelen|fietsen|klimmen|rennen|kruipen|sluipen|treden)$/;
  const bothAux = v => v.inf === 'vergeten' ? 'Allebei goed: <b>ben vergeten</b> is het gewone perfectum; <b>heb vergeten</b> (= niet meer weten) is formeel en zeldzaam.'
    : MOVE_VERBS.test(v.inf) ? 'Allebei goed: met een richting of doel <b>zijn</b> (ik ben naar huis gefietst), alleen de activiteit <b>hebben</b> (ik heb een uur gefietst).'
    : 'Allebei goed: <b>zijn</b> als het om een verandering of het resultaat gaat, <b>hebben</b> voor de handeling zelf.';
  function perfectItems(verbs) {
    return verbs.filter(v => v.pp && v.pp !== '-' && /heeft|is/.test(v.aux)).map(v => {
      const sub = zinSub(v.inf, pick([{ s: 'ik', k: 'ik' }, { s: 'jij', k: 'jij' }, { s: 'hij', k: 'hij' }, { s: 'wij', k: 'wij' }])), k = sub.k;
      const ans = auxFor(v, k).map(a => a + ' ' + v.pp), z = verbZin(v.inf, 'perf', sub);
      return {
        kind: 'typed', key: 'perf:' + v.inf, q: (z || '<b>' + k + '</b> ___') + ' ' + vHint(v.inf, ', perfectum'),
        a: withSplit(ans), show: (z ? ans.map(splitForm) : ans).join(' / '), x: verbLine(v, 'pp', 'perfectum = ' + esc(k) + ' + ' + (auxFor(v, k).join(' / ')) + ' + deelwoord') + (ans.length > 1 ? '<br>' + bothAux(v) : ''),
        rule: 'Perfectum',
        diagnose: g => {
          const parts = norm(g).split(' ');
          const aux = parts[0], rest = parts.slice(1).join(' ');
          const okAux = auxFor(v, k), allAux = Object.values(AUX).flat();
          if (!okAux.includes(aux)) {
            if (AUX[k].includes(aux) && rest === v.pp) return 'Hebben en zijn verwisseld';
            if (allAux.includes(aux)) return 'Hulpwerkwoord verkeerd vervoegd (ik heb, hij heeft)';
          }
          if (rest === norm(v.inf)) return 'Infinitief in plaats van voltooid deelwoord';
          if (rest === norm(v.imp_s) || rest === norm(v.imp_p)) return 'Verleden tijd in plaats van voltooid deelwoord';
          if (rest && rest.slice(0, -1) === v.pp.slice(0, -1) && /[dt]$/.test(rest)) return "'t Kofschip: deelwoord op -d of -t";
          if (rest && rest !== v.pp) return 'Voltooid deelwoord fout';
          return null;
        },
      };
    });
  }
  // plusquamperfectum: had/hadden or was/waren + voltooid deelwoord
  const AUX_PQ = { ik: ['had', 'was'], jij: ['had', 'was'], hij: ['had', 'was'], wij: ['hadden', 'waren'], jullie: ['hadden', 'waren'] };
  const PQ_CONTEXT = ['toen ik belde', 'voordat de les begon', 'toen we aankwamen', 'de avond ervoor', 'nadat het gebeurd was'];
  function auxPq(v, k) {
    const out = [];
    if (/heeft/.test(v.aux)) out.push(AUX_PQ[k][0]);
    if (/is/.test(v.aux)) out.push(AUX_PQ[k][1]);
    return out;
  }
  // Sterk en zwak: regular and irregular verbs mixed, so you test the rule ('t kofschip) and the irregular rows
  function stamItems(verbs) {
    const okv = verbs.filter(v => v.imp_s && v.imp_s !== '-' && v.pp && v.pp !== '-' && !/\s/.test(v.imp_s) && /heeft|is/.test(v.aux));
    const reg = shuffle(okv.filter(v => v.pattern === 'regular' && /(de|te)$/.test(v.imp_s))), irr = shuffle(okv.filter(v => v.pattern !== 'regular'));
    const out = [];
    for (let i = 0; i < Math.max(reg.length, irr.length); i++) [reg[i], irr[i]].forEach(v => {
      if (!v) return;
      const regular = v.pattern === 'regular', pp = Math.random() < 0.5;
      const sub = zinSub(v.inf, pick(PAST_SUBJ)), a = pp ? v.pp : sub.p === 's' ? v.imp_s : v.imp_p;
      const aux = auxPick(v);
      const zs = zinSub(v.inf, { s: 'hij', k: 'hij' });
      out.push({
        kind: 'typed', key: 'stt:' + v.inf,
        q: pp ? (verbZin(v.inf, 'pp', zs, { aux }) || '<b>hij ' + aux + '</b> ___') + ' ' + vHint(v.inf, ', voltooid deelwoord')
          : (verbZin(v.inf, 'imp', sub) || 'gisteren &middot; <b>' + esc(sub.s) + '</b> ___') + ' ' + vHint(v.inf, ''),
        a: [a], show: a,
        x: kindWhy(v),
        rule: regular ? "Zwak: stam + -de / -te ('t kofschip)" : 'Sterk: klinker verandert, leer de rij',
        diagnose: g => {
          g = norm(g);
          if (!pp && g === norm(sub.p === 's' ? v.imp_p : v.imp_s)) return 'Enkelvoud en meervoud verwisseld (werkte / werkten)';
          if (regular && g.slice(0, -2) === norm(a).slice(0, -2) && /(de|te)$/.test(g)) return "'t Kofschip: -de of -te";
          if (regular && pp && /[dt]$/.test(g) && g.slice(0, -1) === norm(a).slice(0, -1)) return "'t Kofschip: deelwoord op -d of -t";
          if (!regular && /(de|te|den|ten|d|t)$/.test(g) && !/(de|te|den|ten)$/.test(a) && !pp) return 'Sterk werkwoord zwak vervoegd (-de / -te)';
          if (regular && !/(de|te|den|ten|d|t)$/.test(g)) return 'Zwak werkwoord sterk vervoegd';
          return null;
        },
      });
    });
    return out;
  }
  // step 1 of the sterk/zwak card: what kind of verb is it? (zwak, sterk or gemengd)
  // a 'regular' verb with a participle on -en (heten, geheten; scheiden, gescheiden) and a -cht verb (denken, dacht, gedacht) count as gemengd
  const verbKind = v => v.pattern === 'regular' ? (/en$/.test(v.pp) ? 'gemengd' : 'zwak') : v.pattern === 'mixed' || (/cht$/.test(v.imp_s) && /cht$/.test(v.pp)) ? 'gemengd' : 'sterk';
  const rowVerbs = verbs => verbs.filter(v => v.imp_s && v.imp_s !== '-' && v.pp && v.pp !== '-' && !/\s/.test(v.imp_s) && /heeft|is/.test(v.aux) && v.pattern !== 'modal' && !/oneself|remember/.test(v.en || '') && !IMPERSONAL.test(v.inf));
  // verbs without an ik-form (het gebeurt, het regent): no 'ik' questions
  const IMPERSONAL = /^(gebeuren|regenen|sneeuwen|vriezen|dooien|onweren|lukken|mislukken|bevallen|ontbreken|schelen)$/;
  // present tense: ik + stem, hij + stem + t; the few verbs whose stem the spelling rule gets wrong
  const PRES_IRR = { zijn: ['ben', 'is'], hebben: ['heb', 'heeft'], komen: ['kom', 'komt'], eten: ['eet', 'eet'], doen: ['doe', 'doet'], zien: ['zie', 'ziet'], voorzien: ['voorzie', 'voorziet'] };
  function presOf(v, st) {
    if (PRES_IRR[v.inf]) return PRES_IRR[v.inf];
    if (/aan$/.test(v.inf)) return [v.inf.slice(0, -2), v.inf.slice(0, -1) + 't'];
    return [st, /t$/.test(st) ? st : st + 't'];
  }
  // why the stem is spelled the way it is: zetten → zet, leven → leef, registreren → registreer
  function stemNote(inf, st) {
    const raw = inf.replace(/en$/, '');
    if (raw === st || /aan$/.test(inf) || PRES_IRR[inf]) return '';
    const notes = [];
    if (/([bcdfgklmnprst])\1$/.test(raw) && raw.slice(0, -1) === st) return 'twee dezelfde letters aan het eind worden er één';
    if (/[vz]$/.test(raw) && /[fs]$/.test(st)) notes.push('aan het eind wordt ' + raw.slice(-1) + ' een ' + (raw.slice(-1) === 'v' ? 'f' : 's'));
    const m = st.match(/([aeou])\1[^aeiou]+$/);
    if (m && !raw.includes(m[1] + m[1])) notes.push('lange klank aan het eind, dus dubbel: <b>' + m[1] + m[1] + '</b>');
    return notes.join('; ');
  }
  // the explanation after a sterk/zwak question: first the stem, then presens, imperfectum and perfectum, in that order
  function kindWhy(v) {
    const k = verbKind(v), weakImp = /(de|te)$/.test(v.imp_s);
    const st = k === 'zwak' && weakImp ? v.imp_s.slice(0, -2) : stemOf(v.inf);
    const pres = presOf(v, st), note = stemNote(v.inf, st);
    const aux = String(v.aux).split('/')[0];
    const head = '<b>' + esc(v.inf) + '</b>' + (v.en ? ' (<i>' + esc(v.en) + '</i>)' : '') + ' is ' + (k === 'zwak' ? '<b>zwak</b> (regelmatig)' : k === 'gemengd' ? '<b>gemengd</b> (half zwak, half sterk)' : '<b>sterk</b> (onregelmatig)') + '.';
    // each step: [step, what you do, the form]
    const rows = [];
    const irrPres = /^(zijn|hebben)$/.test(v.inf);
    const stemTxt = irrPres ? 'onregelmatig: leer uit je hoofd' : v.inf === 'komen' ? 'uitzondering: korte o, dus <b>kom</b> (niet koom)'
      : v.inf === 'eten' ? 'eten min -en; lange klank aan het eind, dus dubbel: <b>ee</b>' : /aan$/.test(v.inf) ? 'kort werkwoord op -aan: de stam heeft één a'
      : PRES_IRR[v.inf] ? 'kort werkwoord: ' + esc(v.inf) + ' min -n' : esc(v.inf) + ' min -en' + (note ? '; ' + note : '');
    rows.push(['1. Stam', stemTxt, '<b>' + esc(pres[0]) + '</b>']);
    rows.push(['2. Presens', irrPres ? 'onregelmatig' : 'ik + stam, hij + stam + t' + (pres[1] === pres[0] ? ' (stam eindigt al op t)' : ''), 'ik <b>' + esc(pres[0]) + '</b>, hij <b>' + esc(pres[1]) + '</b>']);
    const hasGe = /^ge/.test(v.pp) && (!/^ge/.test(v.inf) || /^gege/.test(v.pp)), ppEnd = v.pp.slice(-1);
    const impForm = '<b>' + esc(v.imp_s) + '</b>, wij <b>' + esc(v.imp_p) + '</b>';
    if (weakImp) {
      const last = /ch$/.test(st) ? 'ch' : st.slice(-1), hard = /te$/.test(v.imp_s);
      const vz = !hard && /[fs]$/.test(st) && /[vz]en$/.test(v.inf);
      rows.push(['3. Imperfectum', 'stam + <b>-' + (hard ? 'te' : 'de') + '</b>: ' + (vz ? 'eindigt op ' + last + ', maar ' + esc(v.inf) + ' heeft een ' + (/ven$/.test(v.inf) ? 'v' : 'z') + ', dus -de' : 'laatste letter <b>' + esc(last) + '</b>' + (hard ? " zit in 't kofschip" : " zit niet in 't kofschip")), impForm]);
    } else if (/cht$/.test(v.imp_s) && /cht$/.test(v.pp)) {
      rows.push(['3. Imperfectum', 'andere klinker, en op <b>-cht</b>', impForm]);
    } else {
      rows.push(['3. Imperfectum', 'de klinker verandert' + (/→/.test(v.pattern) ? ' (' + esc(v.pattern) + ')' : '') + ', geen -de / -te', impForm]);
    }
    let how;
    if (/cht$/.test(v.pp)) how = esc(aux) + ' + ' + (hasGe ? 'ge + ' : '') + 'dezelfde -cht-vorm';
    else if (/[dt]$/.test(v.pp) && (k === 'zwak' || k === 'gemengd')) how = esc(aux) + ' + ' + (hasGe ? 'ge + ' : '') + 'stam + ' + ppEnd + (/[dt]$/.test(st) ? ' (stam eindigt al op ' + st.slice(-1) + ': niets erbij)' : ' (zelfde keuze als stap 3)');
    else if (!/n$/.test(v.pp)) how = esc(aux) + ' + onregelmatig deelwoord: leer het uit je hoofd';
    else how = esc(aux) + ' + ' + (hasGe ? 'ge- ... -en' : '... -en') + ' (sterk deelwoord)';
    const pre = !hasGe && v.inf.match(/^(be|ge|her|ont|ver|er|over|onder|mis|vol|door|achter)/);
    if (pre) how += '; geen ge-: begint met ' + pre[1] + '-';
    rows.push(['4. Perfectum', how, 'hij ' + esc(aux) + ' <b>' + esc(v.pp) + '</b>']);
    return head + '<table class="rule-table why-table"><thead><tr><th>Stap</th><th>Wat doe je?</th><th>Vorm</th></tr></thead><tbody>' +
      rows.map(r => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td><td>' + r[2] + '</td></tr>').join('') + '</tbody></table>';
  }
  // the stem of an infinitive: lopen → loop, zetten → zet, leven → leef, reizen → reis
  function stemOf(inf) {
    let st = inf.replace(/en$/, '');
    if (/([bcdfgklmnprst])\1$/.test(st)) return st.slice(0, -1);
    st = st.replace(/v$/, 'f').replace(/z$/, 's');
    const m = st.match(/^(.*[^aeiou])([aeou])([^aeiouj])$/);
    return m && !/[aeiou]$/.test(m[1]) ? m[1] + m[2] + m[2] + m[3] : st;
  }
  // "Nu zelf": the end of a round, typed. Sentence games: two sentences in, one sentence out (with the linking word
  // given). Vocabulary: the words of this round again, typed in their sentence. Added by the engine (zelfTail).
  const ZELF_HINT = 'Nu zelf: maak er één zin van met het woord tussen haakjes.';
  function zelfItems(list, prefix, fx) {
    return writeItems(L(list || []), prefix).map(it => Object.assign(fx ? fx(it) : it, { eng: 'typ', zelf: true, hint: fx ? 'Nu zelf: typ de hele zin.' : ZELF_HINT }));
  }
  // A2 Waar staat niet? The sentence without niet; type it with niet in the right place
  function nietSplit(it) {
    const end = (/[.!?]$/.exec(it.s) || [''])[0], toks = it.s.replace(/[.!?]$/, '').split(' '), at = toks.indexOf('niet');
    const base = toks.filter((_, i) => i !== at);
    return { end, base, at, put: p => base.slice(0, p).concat('niet', base.slice(p)).join(' ') + end };
  }
  // typed: the sentence without niet, type it again with niet in the right place (no options to pick from)
  function nietTyped(list) {
    return L(list).map(it => {
      const { end, base } = nietSplit(it);
      return { kind: 'write', html: true, eng: 'typ', key: 'nia:' + it.s, q: esc(base.join(' ') + end) + '<br>Met <b>niet</b>: <span class="q-gap">___</span> <span class="q-hint">' + esc(it.en) + '</span>',
        a: [it.s], show: it.s, x: it.x, en: it.en, rule: it.rule, hint: 'Typ de hele zin, met niet op de goede plek.' };
    });
  }
  // Passief typen: which helper verb? Copy the tense of the active sentence. A table with this sentence's row marked,
  // and, when the typed helper belongs to another tense, what that sentence would mean instead
  const PAS_ROWS = [
    { t: 'presens', pas: 'wordt / worden', en: 'het gebeurt nu (of altijd)', h: ['wordt', 'worden'], cue: [] },
    { t: 'imperfectum', pas: 'werd / werden', en: 'het gebeurde toen', h: ['werd', 'werden'], cue: [] },
    { t: 'perfectum', pas: 'is / zijn', en: 'het is al gebeurd', h: ['is', 'zijn'], cue: ['heeft', 'hebben'] },
    { t: 'plusquamperfectum', pas: 'was / waren', en: 'het was al eerder gebeurd', h: ['was', 'waren'], cue: ['had', 'hadden'] },
  ];
  function pasSteps(it) {
    const tense = (/Passief (\w+)/.exec(it.rule || '') || [])[1];
    const cur = PAS_ROWS.find(r => r.t === tense);
    const modal = !cur, futurum = tense === 'futurum';
    const rows = [
      ['presens', 'De gemeente <b>bouwt</b> een school.', 'De school <b>wordt</b> gebouwd.<br>De scholen <b>worden</b> gebouwd.', 'is being built', cur === PAS_ROWS[0]],
      ['imperfectum', 'De gemeente <b>bouwde</b> een school.', 'De school <b>werd</b> gebouwd.<br>De scholen <b>werden</b> gebouwd.', 'was built', cur === PAS_ROWS[1]],
      ['perfectum', 'De gemeente <b>heeft</b> een school gebouwd.', 'De school <b>is</b> gebouwd.<br>De scholen <b>zijn</b> gebouwd.', 'has been built', cur === PAS_ROWS[2]],
      ['plusquamperfectum', 'De gemeente <b>had</b> een school gebouwd.', 'De school <b>was</b> gebouwd.<br>De scholen <b>waren</b> gebouwd.', 'had been built', cur === PAS_ROWS[3]],
      ['met moet / kan / mag', 'De gemeente <b>moet</b> een school bouwen.', 'De school <b>moet</b> gebouwd <b>worden</b>.', 'must be built', modal && !futurum],
      ['met zal (futurum)', 'De gemeente <b>zal</b> een school bouwen.', 'De school <b>zal</b> gebouwd <b>worden</b>.', 'will be built', futurum],
    ];
    const table = '<div class="pas-table"><b>Wordt, werd, is of was? Houd de tijd van de actieve zin.</b>' +
      '<table class="rule-table"><thead><tr><th>Tijd</th><th>Actief</th><th>Passief</th><th>Engels</th></tr></thead><tbody>' +
      rows.map(r => '<tr' + (r[4] ? ' class="on"' : '') + '><td>' + r[0] + (r[4] ? ' <span class="ts-here">deze zin</span>' : '') + '</td><td>' + r[1] + '</td><td>' + r[2] + '</td><td><i>' + r[3] + '</i></td></tr>').join('') +
      '</tbody></table><p class="ts-eng">Let op: <b>heeft</b> in de actieve zin wordt <b>is</b>, niet wordt. Nooit <span class="nee">heeft</span> en nooit <span class="nee">geworden</span> in het passief perfectum.</p></div>';
    // the bullet that says the tense rule in words is replaced by the table
    const x = String(it.x || '').replace(/<li>(Presens|Imperfectum|Perfectum|Plusquamperfectum|Futurum|Met een modaal|Met zal)[^]*?<\/li>/g, '');
    const out = Object.assign({}, it, { x: x + table });
    const qWords = String(it.q).toLowerCase().split(/[^\p{L}]+/u), cueOf = r => r.cue.find(c => qWords.includes(c));
    if (cur) out.feedback = given => {
      const words = String(given || '').toLowerCase().split(/[^\p{L}]+/u);
      const got = PAS_ROWS.find(r => r !== cur && r.h.some(h => words.includes(h)) && !cur.h.some(h => words.includes(h)));
      return got ? '<div class="fb-given">Jij schreef <b>' + got.pas.split(' / ')[words.includes(got.h[1]) ? 1 : 0] + '</b>: dat is ' + got.t + ', ' + got.en + '. ' +
        'De actieve zin staat in het <b>' + cur.t + '</b>' + (cueOf(cur) ? ' (er staat <b>' + cueOf(cur) + '</b>)' : '') + ', dus <b>' + cur.pas + '</b>: ' + cur.en + '.' +
        (it.en ? ' <i>' + esc(it.en) + '</i>' : '') + '</div>' : '';
    };
    return out;
  }
  const TIJD_STEPS = [
    ['presens', '<b>Nu, altijd, of iets wat nog duurt</b> (sinds, al drie jaar)? Of later, met een tijdwoord (morgen)? <b>Presens</b>: hij werkt.'],
    ['imperfectum', '<b>Een verhaal of beschrijving in het verleden</b>: wat toen gebeurde, hoe het was, een gewoonte vroeger (toen, vroeger, elke dag, gisteren in een verhaal). <b>Imperfectum</b>: hij werkte.'],
    ['perfectum', '<b>Gebeurd en klaar, en dat telt nu</b>, of je noemt het los zonder verhaal (al, net, ooit, nog nooit, vandaag, dit jaar). <b>Perfectum</b>: hij heeft gewerkt.'],
    ['plusquamperfectum', '<b>Eerder dan een ander moment in het verleden</b>: er staat al een verleden tijd in de zin, en dit gebeurde daarvóór (toen ... al, voordat, nadat, de dag ervoor). <b>Plusquamperfectum</b>: hij had gewerkt.'],
    ['toekomst', '<b>Later</b> dan nu (<b>zal</b>, gaat) of later dan een moment in het verleden (<b>zou</b>).'],
  ];
  // questions that need thinking: plain choice with the chart
  const noRush = it => Object.assign({}, it, { eng: 'choice' });
  function tijdSteps(it) {
    const r = String(it.rule || '').toLowerCase();
    const here = /^plusq/.test(r) ? 'plusquamperfectum' : /^perfectum/.test(r) ? 'perfectum' : /^imperfectum/.test(r) ? 'imperfectum' : /^presens/.test(r) ? 'presens' : /^(zou|zullen)/.test(r) ? 'toekomst' : '';
    return Object.assign({}, it, { x: (it.x || '') + '<div class="tijd-steps"><b>Zo herken je de tijd</b> (stel de vragen van boven naar beneden):<ol>' +
      TIJD_STEPS.map(([k, t]) => '<li' + (k === here ? ' class="on"' : '') + '>' + t + (k === here ? ' <span class="ts-here">deze zin</span>' : '') + '</li>').join('') + '</ol></div>' });
  }
  // Toekomst: the same idea, a checklist of the ways to talk about later, this sentence's way marked; for zou the English test
  const TOEKOMST_STEPS = [
    ['presens', '<b>Presens + een tijdwoord</b> (morgen, volgende week, over twee weken, als / wanneer): de gewoonste manier. Morgen <b>begin</b> ik om tien uur.'],
    ['gaan', '<b>gaan + infinitief</b>: een plan, of iets wat je ziet aankomen. Ik <b>ga</b> volgend jaar Spaans leren.'],
    ['zal', '<b>zal / zullen</b>: een belofte (ik zal je helpen), een aanbod of voorstel (Zal ik ...? Zullen we ...?), een vermoeden (hij zal wel in de file staan) of een formele voorspelling.'],
    ['zou', '<b>zou / zouden</b>: de toekomst <b>gezien vanuit het verleden</b>. De zin vertelt over toen (zei, dacht, beloofde, wist niet), en wat volgt lag toen nog in de toekomst. Vaak ging het daarna niet door.'],
  ];
  function toekomstSteps(it) {
    const r = String(it.rule || '').toLowerCase();
    const here = /^zou/.test(r) ? 'zou' : /^(zullen|zal)/.test(r) ? 'zal' : /^gaan/.test(r) ? 'gaan' : /^presens/.test(r) ? 'presens' : '';
    // zou: the English has would where now it would be will; zal and gaat look forward from now
    const eng = here === 'zou' ? '<p class="ts-eng"><b>Test met het Engels:</b> ' + (it.en ? '<i>' + esc(it.en) + '</i> ' : '') + 'In het Engels staat <b>would</b>, niet <i>will</i>. ' +
      '<b>zal</b> = will en <b>gaat</b> = is going to: allebei kijken ze vooruit vanuit <b>nu</b>. <b>zou</b> = would: vooruit vanuit <b>toen</b>. Staat het hoofdwerkwoord in het verleden (zei, dacht, had gedacht, beloofde), dan is het <b>zou</b>.</p>' : '';
    return Object.assign({}, it, { x: (it.x || '') + eng + '<div class="tijd-steps"><b>Zo kies je de vorm voor later</b>:<ol>' +
      TOEKOMST_STEPS.map(([k, t]) => '<li' + (k === here ? ' class="on"' : '') + '>' + t + (k === here ? ' <span class="ts-here">deze zin</span>' : '') + '</li>').join('') + '</ol></div>' });
  }
  function verbFormItems(verbs, gram) {
    return rowVerbs(verbs).map(v => {
      // a weak verb's real stem comes from its past tense (luisteren → luister, not luisteer)
      const k = verbKind(v), weakImp = /(de|te)$/.test(v.imp_s), pp = Math.random() < 0.5;
      const st = k === 'zwak' && weakImp ? v.imp_s.slice(0, -2) : stemOf(v.inf);
      const hardEnd = k === 'zwak' && weakImp ? /te$/.test(v.imp_s) : /(t|k|f|s|ch|p)$/.test(st) && !/[vz]en$/.test(v.inf);
      const ge = /^ge/.test(v.pp) && (!/^ge/.test(v.inf) || /^gege/.test(v.pp)) ? 'ge' : '';
      const a = pp ? v.pp : v.imp_s;
      // raw = the stem spelled wrong (koken → kok-te instead of kook-te)
      const raw = v.inf.replace(/en$/, ''), end = hardEnd ? 'te' : 'de', other = hardEnd ? 'de' : 'te';
      const wrong = pp
        ? (k === 'zwak' ? [ge + st + (hardEnd ? 'd' : 't'), ge + raw + (hardEnd ? 't' : 'd'), ge + st + 'en']
          : [ge + st + (hardEnd ? 't' : 'd'), ge + st + 'en', ge + raw + 'en', ge + v.inf])
        : (weakImp ? [st + other, raw + end, v.imp_p]
          : [st + end, v.imp_s + end, v.imp_p]);
      const zs = zinSub(v.inf, { s: 'ik', k: 'ik' });
      const isZijn = auxPick(v) === 'is', both = /heeft/.test(v.aux) && /is/.test(v.aux);
      // perfectum or plusquamperfectum: choose the helper verb and the participle together (ben ... gelopen / heb ... gelopen)
      if (pp) {
        const pq = Math.random() < 0.5, f = zs.fixed ? 1 : 0; // fixed subject (het): hij-forms
        const AUXT = pq ? { heeft: ['had', 'had'], is: ['was', 'was'] } : { heeft: ['heb', 'heeft'], is: ['ben', 'is'] };
        const OTHER = pq ? { heeft: ['heb', 'heeft'], is: ['ben', 'is'] } : { heeft: ['had', 'had'], is: ['was', 'was'] };
        const aux = AUXT[isZijn ? 'is' : 'heeft'][f];
        // the wrong helper: hebben for zijn (and back); for a verb that takes both, the helper of the other tense
        const auxWrong = both ? OTHER[isZijn ? 'is' : 'heeft'][f] : AUXT[isZijn ? 'heeft' : 'is'][f];
        // only real forms: the helper verb is the choice (heb or ben, had or was), the participle is always the real one
        const ans = aux + ' ... ' + v.pp, auxThird = (pq ? AUXT : OTHER)[isZijn ? 'heeft' : 'is'][f];
        const o = shuffle(uniq([ans, auxWrong + ' ... ' + v.pp, auxThird + ' ... ' + v.pp]));
        const z = verbZin(v.inf, pq ? 'pq' : 'perf', zs);
        return {
          kind: 'choice', key: 'vf:' + v.inf, wide: true, eng: 'choice', // long options: one per row, no timer
          q: (z || (pq ? 'Toen ik thuiskwam, ___ <b>ik</b> al ___' : '<b>ik</b> ___ ___')) + ' ' + vHint(v.inf, pq ? ', plusquamperfectum' : ', perfectum'),
          o, a: ans,
          x: kindWhy(v) + '<ul class="x-list"><li>' + (pq ? 'Plusquamperfectum: <b>had</b> of <b>was</b>' : 'Perfectum: <b>hebben</b> of <b>zijn</b>') + ' + voltooid deelwoord. ' + esc(v.inf) + ' gaat met <b>' + (isZijn ? 'zijn' : 'hebben') + '</b>' +
            (isZijn ? ': een beweging naar een plek of een verandering.' : '.') + (both ? ' (Dit werkwoord kan allebei: met een richting zijn, anders hebben.)' : '') + '</li></ul>',
          rule: pq ? 'Plusquamperfectum: had / was + deelwoord' : 'Perfectum: heb / ben + deelwoord',
        };
      }
      // you type the past form (liep, not loopte); Hint shows only real forms of the verb (liep, liepen, loopt)
      const pres = gram ? safePres(v.inf, gram).hij : null;
      const o = shuffle(uniq([a, v.imp_p, typeof pres === 'string' ? pres : null].filter(x => x && x !== '-' && !/\s/.test(x))));
      return {
        kind: 'choice', eng: 'typ', key: 'vf:' + v.inf,
        q: (verbZin(v.inf, 'imp', zs) || 'gisteren &middot; <b>ik</b> ___') + ' ' + vHint(v.inf, ', verleden tijd'),
        o, a, x: kindWhy(v),
        rule: k === 'zwak' ? "Zwak: stam + -de / -te ('t kofschip)" : k === 'gemengd' ? 'Gemengd: half zwak, half sterk' : 'Sterk: klinker verandert, leer de rij',
      };
    });
  }
  // step 2: type the whole row yourself: verleden tijd and voltooid deelwoord, with the right helper verb
  function verbRowItems(verbs) {
    return rowVerbs(verbs).map(v => {
      const aux = /^is/.test(v.aux) ? 'ben' : 'heb';
      const ans = [', ', ',', ' ', ' / ', '/', ' - '].map(sep => v.imp_s + sep + v.pp);
      const k = verbKind(v);
      return {
        kind: 'typed', key: 'vr:' + v.inf,
        q: (rowZin(v, { s: 'ik', k: 'ik' }) || 'gisteren &middot; <b>ik</b> ___ &middot; <b>ik ' + aux + '</b> ___') + ' ' + vHint(v.inf, '') + '<span class="q-how"><br><span class="q-hint">typ allebei, met een komma: verleden tijd, deelwoord</span></span>',
        a: ans, show: v.imp_s + ', ' + v.pp,
        x: kindWhy(v), rule: k === 'zwak' ? "Zwak: stam + -de / -te ('t kofschip)" : k === 'gemengd' ? 'Gemengd: half zwak, half sterk' : 'Sterk: klinker verandert, leer de rij',
        diagnose: g => {
          const [imp = '', pp = ''] = norm(g).split(/\s*[,/]\s*|\s+-\s+|\s+/);
          const impOk = imp === norm(v.imp_s), ppOk = pp === norm(v.pp);
          if (impOk && !pp) return 'Alleen de verleden tijd getypt: ook het deelwoord';
          const close = imp.slice(0, 2) === norm(v.inf).slice(0, 2);
          if (k === 'sterk' && close && /(de|te)$/.test(imp)) return 'Sterk werkwoord zwak vervoegd (-de / -te)';
          if (k === 'zwak' && close && imp && !/(de|te)$/.test(imp)) return 'Zwak werkwoord sterk vervoegd';
          if (k === 'zwak' && /(de|te)$/.test(imp) && !impOk && imp.slice(0, -2) === norm(v.imp_s).slice(0, -2)) return "'t Kofschip: -de of -te";
          if (impOk && k === 'zwak' && /[dt]$/.test(pp) && pp.slice(0, -1) === norm(v.pp).slice(0, -1)) return "'t Kofschip: deelwoord op -d of -t";
          if (impOk && !ppOk && !/^ge/.test(pp) && /^ge/.test(norm(v.pp))) return 'Deelwoord zonder ge-';
          if (impOk && !ppOk) return k === 'sterk' ? 'Sterk deelwoord: andere klinker, op -en' : 'Deelwoord fout';
          if (!impOk && ppOk) return k === 'sterk' ? 'Sterke verleden tijd: leer de klinker' : 'Verleden tijd fout';
          return null;
        },
      };
    });
  }
  // Regel toepassen: you see one rule from the sterk / zwak page and a verb it fits, and type imperfectum and perfectum.
  // Each verb gets the first rule it fits; the rules take turns, so a round goes through all of them.
  const RULE_PICKS = [
    { id: 'te', t: 'Zwak', rule: "Zwak: stam + <b>-te</b> als de stam eindigt op t, k, f, s, ch, p ('t kofschip). Deelwoord: ge + stam + <b>t</b>." },
    { id: 'de', t: 'Zwak', rule: "Zwak: stam + <b>-de</b> als de laatste letter <b>niet</b> in 't kofschip zit. Deelwoord: ge + stam + <b>d</b>." },
    { id: 'lang', t: 'Stap 1', rule: 'Stam: lange klank aan het eind, dus de klinker <b>dubbel</b> (koken → kook → kookte).' },
    { id: 'dubbel', t: 'Stap 1', rule: 'Stam: twee dezelfde letters aan het eind worden <b>één</b> (zetten → zet → zette).' },
    { id: 'vz', t: 'Stap 1', rule: 'Stam: v wordt <b>f</b>, z wordt <b>s</b>, maar toch <b>-de</b> (leven → leef → leefde).' },
    { id: 'geenge', t: 'Zwak', rule: 'Geen <b>ge-</b> als het werkwoord begint met be-, ge-, her-, ont-, ver- of er- (betalen → betaald).' },
    { id: 'gem-en', t: 'Gemengd', rule: 'Gemengd: imperfectum <b>zwak</b> (-de / -te), deelwoord op <b>-en</b> (lachen · lachte · gelachen).' },
    { id: 'gem-vr', t: 'Gemengd', rule: 'Gemengd: imperfectum <b>sterk</b>, deelwoord <b>zwak</b> (vragen · vroeg · gevraagd).' },
    { id: 'cht', t: 'Gemengd', rule: 'Alles op <b>-cht</b>: andere klinker, imperfectum en deelwoord op -cht (brengen · bracht · gebracht).' },
  ];
  const STRONG_EX = { 'ij→ee→e': 'schrijven · schreef · geschreven', 'i→o→o': 'drinken · dronk · gedronken', 'ie→oo→o': 'kiezen · koos · gekozen', 'e→a→o': 'spreken · sprak · gesproken', 'e→a→e': 'geven · gaf · gegeven', 'a→oe→a': 'dragen · droeg · gedragen' };
  // the rule line never uses the asked verb as its example (kiezen · koos · gekozen when you are asked kiezen): then another verb of the same pattern
  const EX_ALT = { 'schrijven · schreef · geschreven': 'blijven · bleef · gebleven', 'drinken · dronk · gedronken': 'zingen · zong · gezongen', 'kiezen · koos · gekozen': 'vliegen · vloog · gevlogen',
    'spreken · sprak · gesproken': 'breken · brak · gebroken', 'geven · gaf · gegeven': 'lezen · las · gelezen', 'dragen · droeg · gedragen': 'slaan · sloeg · geslagen',
    'koken → kook → kookte': 'maken → maak → maakte', 'zetten → zet → zette': 'stoppen → stop → stopte', 'leven → leef → leefde': 'reizen → reis → reisde', 'betalen → betaald': 'vertellen → verteld',
    'lachen · lachte · gelachen': 'bakken · bakte · gebakken', 'vragen · vroeg · gevraagd': 'jagen · joeg · gejaagd', 'brengen · bracht · gebracht': 'denken · dacht · gedacht' };
  function ruleOf(v) {
    const r = ruleOf1(v);
    if (!r || !new RegExp('(^|[^\\p{L}])' + v.inf + '([^\\p{L}]|$)', 'u').test(r.rule)) return r;
    let rule = r.rule;
    Object.entries(EX_ALT).forEach(([ex, alt]) => { if (rule.includes(ex) && ex.split(/ [·→] /)[0] === v.inf) rule = rule.replace(ex, alt); });
    return Object.assign({}, r, { rule });
  }
  function ruleOf1(v) {
    const k = verbKind(v), weakImp = /(de|te)$/.test(v.imp_s);
    if (k === 'sterk') return STRONG_EX[v.pattern] ? { id: 'sterk:' + v.pattern, t: 'Sterk', rule: 'Sterk: <b>' + esc(v.pattern) + '</b> (' + STRONG_EX[v.pattern] + '). Geen -de / -te, deelwoord op -en.' } : null;
    if (k === 'gemengd') {
      if (/cht$/.test(v.imp_s) && /cht$/.test(v.pp)) return RULE_PICKS.find(r => r.id === 'cht');
      if (weakImp && /en$/.test(v.pp)) return RULE_PICKS.find(r => r.id === 'gem-en');
      if (!weakImp && /[dt]$/.test(v.pp)) return RULE_PICKS.find(r => r.id === 'gem-vr');
      return null;
    }
    if (!weakImp) return null;
    const st = v.imp_s.slice(0, -2), raw = v.inf.replace(/en$/, ''), hasGe = /^ge/.test(v.pp) && !/^ge/.test(v.inf);
    const id = !hasGe && /^(be|ge|her|ont|ver|er)/.test(v.inf) ? 'geenge'
      : /[vz]$/.test(raw) && /[fs]$/.test(st) ? 'vz'
      : /([bcdfgklmnprst])\1$/.test(raw) && raw.slice(0, -1) === st ? 'dubbel'
      : (st.match(/([aeou])\1[^aeiou]+$/) || [])[1] && !raw.includes(st.match(/([aeou])\1[^aeiou]+$/)[1].repeat(2)) ? 'lang'
      : /te$/.test(v.imp_s) ? 'te' : 'de';
    return RULE_PICKS.find(r => r.id === id);
  }
  // Quick drills: no sentences, just the rules. Per verb: type imperfectum, perfectum and plusquamperfectum
  // (werkte, heeft gewerkt, had gewerkt), with the rule of the verb above it when it helps.
  // feedback per row for the multi-box drills: each form goed or fout, with the right form
  // rows: [label, [accepted forms], form to show]
  function rowsFeedback(rows, g) {
    const parts = norm(g || '').split(/\s*[,;/]\s*/);
    return '<ul class="x-list qd-check">' + rows.map(([lab, ok, show], i) => {
      const good = ok.some(x => norm(x) === (parts[i] || ''));
      return '<li class="' + (good ? 'ok' : 'no') + '">' + lab + ': ' + (good ? '<b>' + esc(show) + '</b> goed' : (parts[i] ? '<span class="nee">' + esc(parts[i]) + '</span> ' : '') + '<b>' + esc(show) + '</b>') + '</li>';
    }).join('') + '</ul>';
  }
  const DRILL_SUBJ = [{ s: 'ik', p: 's', h: 'heb', z: 'ben' }, { s: 'jij', p: 's', h: 'hebt', z: 'bent' }, { s: 'hij', p: 's', h: 'heeft', z: 'is' }, { s: 'mijn zus', p: 's', h: 'heeft', z: 'is' },
    { s: 'u', p: 's', h: 'heeft', z: 'is' }, { s: 'wij', p: 'p', h: 'hebben', z: 'zijn' }, { s: 'jullie', p: 'p', h: 'hebben', z: 'zijn' }, { s: 'de buren', p: 'p', h: 'hebben', z: 'zijn' }];
  function quickDrillItems(verbs) {
    const list = shuffle(rowVerbs(verbs).filter(v => ruleOf(v)));
    return list.flatMap(v => {
      const r = ruleOf(v), auxes = String(v.aux).split('/');
      // a different person each time (not always hij): the helper verbs change with it
      const su = pick(DRILL_SUBJ), pl = su.p === 'p', imp = pl ? v.imp_p : v.imp_s;
      const perfA = a => a === 'is' ? su.z : su.h;
      const pqOf = a => a === 'is' ? (pl ? 'waren' : 'was') : (pl ? 'hadden' : 'had');
      const noSub = g => norm(g || '').replace(new RegExp('(^|[,;/])\\s*' + norm(su.s) + '\\s+', 'g'), '$1');
      const head = '<b class="qd-inf">' + esc(v.inf) + '</b>' + (v.en ? ' <span class="q-hint">' + esc(v.en) + '</span>' : '');
      const ans = [];
      auxes.forEach(a => [', ', ',', ' / ', '/', '; ', ';', ' '].forEach(sep => {
        ans.push([imp, perfA(a) + ' ' + v.pp, pqOf(a) + ' ' + v.pp].join(sep));
        ans.push([su.s + ' ' + imp, su.s + ' ' + perfA(a) + ' ' + v.pp, su.s + ' ' + pqOf(a) + ' ' + v.pp].join(sep));
      }));
      const ruleTxt = r ? r.rule : '';
      return [{
        kind: 'typed', rowInputs: true, key: 'qdf:' + v.inf,
        q: (ruleTxt && !['te', 'de'].includes(r.id) ? '<span class="q-rule">' + ruleTxt + '</span><br>' : '') + head +
          '<span class="qd-rows"><span class="qd-row"><span class="qd-t">imperfectum</span><span class="qd-f">' + esc(su.s) + ' ___</span></span><span class="qd-row"><span class="qd-t">perfectum</span><span class="qd-f">' + esc(su.s) + ' ___</span></span><span class="qd-row"><span class="qd-t">plusquamperfectum</span><span class="qd-f">' + esc(su.s) + ' ___</span></span></span>' +
          '<span class="q-how"><span class="q-hint">typ elke vorm in zijn eigen vak; Enter gaat naar het volgende vak (bv. ' + esc(su.s) + ' ' + (pl ? 'werkten, ' : 'werkte, ') + su.h + ' gewerkt, ' + (pl ? 'hadden' : 'had') + ' gewerkt)</span></span>',
        a: ans, show: imp + ', ' + perfA(auxes[0]) + ' ' + v.pp + ', ' + pqOf(auxes[0]) + ' ' + v.pp,
        x: verbLine(v, 'pq', 'had / was + deelwoord') + (ruleTxt ? '<br><span class="q-rule">' + ruleTxt + '</span>' : ''),
        rule: ruleTxt.replace(/<[^>]+>/g, ''),
        // per form: goed or fout, so you see which of the three went wrong
        feedback: g => {
          const parts = noSub(g).split(/\s*[,;/]\s*/);
          const rows = [['imperfectum', [imp], imp], ['perfectum', auxes.map(a => perfA(a) + ' ' + v.pp), perfA(auxes[0]) + ' ' + v.pp], ['plusquamperfectum', auxes.map(a => pqOf(a) + ' ' + v.pp), pqOf(auxes[0]) + ' ' + v.pp]];
          const stem = String(v.imp_s).replace(/(de|te)$/, '');
          const tip = !pl && parts[0] !== norm(v.imp_s) && /(dde|tte)$/.test(v.imp_s) && parts[0] === norm(stem)
            ? '<li>De stam <b>' + esc(stem) + '</b> eindigt al op ' + stem.slice(-1) + ', maar <b>-' + v.imp_s.slice(-2) + '</b> komt er toch achter: ' + esc(stem) + ' + ' + v.imp_s.slice(-2) + ' = <b>' + esc(v.imp_s) + '</b>. Twee keer ' + stem.slice(-1) + ' is hier goed (zo hoor je dat het verleden tijd is).</li>' : '';
          // a real form of another verb (gestoken is steken, not stinken): say whose form it is
          const other = typed => {
            const w = String(typed || '').split(' ').pop();
            const o = w && Object.values(VERB_BY_INF).find(x => x.inf !== v.inf && (norm(x.pp) === w || norm(x.imp_s) === w || norm(x.imp_p) === w));
            return o ? ' <span class="x-note">(' + esc(w) + ' hoort bij <b>' + esc(o.inf) + '</b>' + (o.en ? ', ' + esc(o.en) : '') + ')</span>' : '';
          };
          return '<ul class="x-list qd-check">' + rows.map(([lab, ok, show], i) => {
            const good = ok.some(x => norm(x) === (parts[i] || ''));
            return '<li class="' + (good ? 'ok' : 'no') + '">' + lab + ': ' + (good ? '<b>' + esc(show) + '</b> goed' : (parts[i] ? '<span class="nee">' + esc(parts[i]) + '</span> ' : '') + '<b>' + esc(show) + '</b>' + other(parts[i])) + '</li>';
          }).join('') + tip + '</ul>';
        },
        diagnose: g => {
          const parts = noSub(g).split(/\s*[,;/]\s*/);
          const bad = [];
          if (parts[0] !== norm(imp)) bad.push('imperfectum: ' + imp);
          if (!parts[1] || !auxes.some(a => parts[1] === norm(perfA(a) + ' ' + v.pp))) bad.push('perfectum: ' + perfA(auxes[0]) + ' ' + v.pp);
          if (!parts[2] || !auxes.some(a => parts[2] === norm(pqOf(a) + ' ' + v.pp))) bad.push('plusquamperfectum: ' + pqOf(auxes[0]) + ' ' + v.pp);
          return parts.length < 3 ? 'Typ alle drie, met komma\'s: imperfectum, perfectum, plusquamperfectum' : bad.length ? 'Fout: ' + bad.join('; ') : '';
        },
      }];
    });
  }
  // every rule in turn, so the round is not all one kind of verb
  function ruleApplyItems(verbs) {
    const by = {};
    rowVerbs(verbs).forEach(v => { const r = ruleOf(v); if (r) (by[r.id] = by[r.id] || []).push({ v, r }); });
    const lists = shuffle(Object.values(by).map(l => shuffle(l)));
    const out = [];
    for (let i = 0; lists.some(l => l[i]); i++) lists.forEach(l => { if (l[i]) out.push(l[i]); });
    return out.map(({ v, r }) => {
      const auxes = String(v.aux).split('/');
      const forms = [v.pp].concat(auxes.map(a => a + ' ' + v.pp));
      const ans = [];
      forms.forEach(f => [', ', ',', ' / ', '/', ' '].forEach(sep => ans.push(v.imp_s + sep + f)));
      return {
        kind: 'typed', key: 'rg:' + v.inf, title: r.t,
        q: '<span class="q-rule">' + r.rule + '</span><br>' + ((rz => rz ? rz + ' ' + vHint(v.inf, '') : null)(rowZin(v, { s: 'hij', k: 'hij' })) || '<b>' + esc(v.inf) + '</b>' + (VERB_EN[v.inf] ? ' <span class="q-hint">' + esc(VERB_EN[v.inf]) + '</span>' : '')) +
          '<span class="q-how"><br><span class="q-hint">typ: imperfectum, perfectum (bv. werkte, gewerkt)</span></span>',
        a: ans, show: zinOf(v.inf) ? v.imp_s + ', ' + v.pp : v.imp_s + ', ' + auxes[0] + ' ' + v.pp,
        x: kindWhy(v), rule: r.t === 'Sterk' ? 'Sterk: klinker verandert, leer de rij' : r.t === 'Gemengd' ? 'Gemengd: half zwak, half sterk' : "Zwak: stam + -de / -te ('t kofschip)",
        diagnose: g => {
          const [imp = '', pp = ''] = norm(g).replace(/\b(heeft|is|hebben|zijn)\s+/g, '').split(/\s*[,/]\s*|\s+/);
          const impOk = imp === norm(v.imp_s), ppOk = pp === norm(v.pp);
          if (impOk && !pp) return 'Alleen het imperfectum getypt: ook het perfectum';
          if (impOk && !ppOk) return 'Perfectum fout';
          if (!impOk && ppOk) return 'Imperfectum fout';
          return null;
        },
      };
    });
  }
  // the rule is short (had / was + deelwoord): a fixed set of common verbs, half with zijn, is enough to learn it
  const PQ_VERBS = ['gaan', 'komen', 'worden', 'blijven', 'verhuizen', 'vliegen', 'eten', 'schrijven', 'kopen', 'zien', 'doen', 'lezen', 'maken'];
  function plusquamItems(verbs) {
    return verbs.filter(v => PQ_VERBS.includes(v.inf) && v.pp && v.pp !== '-' && /heeft|is/.test(v.aux)).map(v => {
      const sub = zinSub(v.inf, (k0 => ({ s: k0, k: k0 }))(pick(Object.keys(AUX_PQ)))), k = sub.k;
      const both = /heeft/.test(v.aux) && /is/.test(v.aux), one = both && zinOf(v.inf) ? (auxPick(v) === 'is' ? [AUX_PQ[k][1]] : [AUX_PQ[k][0]]) : null;
      const ans = (one || auxPq(v, k)).map(a => a + ' ' + v.pp);
      return {
        kind: 'typed', key: 'pq:' + v.inf,
        q: (verbZin(v.inf, 'pq', sub) || esc(pick(PQ_CONTEXT)) + ' &middot; <b>' + k + '</b> ___') + ' ' + vHint(v.inf, ', plusquamperfectum'),
        a: withSplit(ans), show: (zinOf(v.inf) ? ans.map(splitForm) : ans).join(' / '),
        x: verbLine(v, 'pq', 'nog eerder dan een ander moment in het verleden') + '<br>Plusquamperfectum = <b>had / hadden</b> of <b>was / waren</b> + deelwoord. Was / waren als het werkwoord in het perfectum <b>zijn</b> krijgt (gaan, komen, worden).' + (ans.length > 1 ? '<br>' + bothAux(v).replace(/\bben\b/g, 'was').replace(/\bheb\b/g, 'had').replace('het gewone perfectum', 'het gewone plusquamperfectum') : ''),
        rule: 'Plusquamperfectum',
        diagnose: g => {
          const parts = norm(g).split(' ');
          const aux = parts[0], rest = parts.slice(1).join(' ');
          const okAux = one || auxPq(v, k);
          if (!okAux.includes(aux)) {
            if (Object.values(AUX).flat().includes(aux)) return 'Perfectum in plaats van plusquamperfectum (heeft/is wordt had/was)';
            if (AUX_PQ[k].includes(aux) && rest === v.pp) return 'Had en was verwisseld';
            if (Object.values(AUX_PQ).flat().includes(aux)) return 'Had/hadden of was/waren: enkelvoud en meervoud verwisseld';
          }
          if (rest === norm(v.inf)) return 'Infinitief in plaats van voltooid deelwoord';
          if (rest === norm(v.imp_s) || rest === norm(v.imp_p)) return 'Verleden tijd in plaats van voltooid deelwoord';
          if (rest && rest !== v.pp) return 'Voltooid deelwoord fout';
          return null;
        },
      };
    });
  }
  // zijn-verbs and hebben-verbs taken in turn (both shuffled), then the rest: a round is half zijn, half hebben
  function alternate(strict) {
    const zijn = shuffle(strict.filter(v => v.aux === 'is')), heb = shuffle(strict.filter(v => v.aux === 'heeft'));
    const out = [];
    for (let i = 0; i < Math.max(zijn.length, heb.length); i++) { if (zijn[i]) out.push(zijn[i]); if (heb[i]) out.push(heb[i]); }
    return out;
  }
  function hadWasItems(verbs) {
    const strict = verbs.filter(v => (v.aux === 'heeft' || v.aux === 'is') && v.pp && v.pp !== '-');
    return alternate(strict).map(v => {
      const sub = zinSub(v.inf, (k0 => ({ s: k0, k: k0 }))(pick(Object.keys(AUX_PQ)))), k = sub.k;
      const [h, z] = AUX_PQ[k];
      const a = v.aux === 'is' ? z : h;
      return {
        kind: 'choice', key: 'hw:' + v.inf, q: (verbZin(v.inf, 'pqaux', sub, { pp: v.pp }) || '<b>' + k + '</b> ___ al ' + esc(v.pp)) + ' ' + vHint(v.inf, ', plusquamperfectum: had / was'),
        o: [h, z], a, rule: v.aux === 'is' ? 'Was vergeten (beweging, verandering)' : 'Was gekozen waar had hoort',
        x: (v.aux === 'is'
          ? 'Was/waren: zelfde keuze als zijn in het perfectum (gaan, komen, worden, blijven...). '
          : 'Had/hadden: zelfde keuze als hebben in het perfectum. ') + verbLine(v, 'pq'),
      };
    });
  }
  function hebbenZijnItems(verbs) {
    const strict = verbs.filter(v => (v.aux === 'heeft' || v.aux === 'is') && v.pp && v.pp !== '-');
    return alternate(strict).map(v => {
      const sub = zinSub(v.inf, (k0 => ({ s: k0, k: k0 }))(pick(['ik', 'jij', 'hij', 'wij']))), k = sub.k;
      const [h, z] = AUX[k];
      const a = v.aux === 'is' ? z : h;
      return {
        kind: 'choice', key: 'hz:' + v.inf, q: (verbZin(v.inf, 'aux', sub, { pp: v.pp }) || '<b>' + k + '</b> ___ ' + esc(v.pp)) + ' ' + vHint(v.inf, ', perfectum: heb / ben'),
        o: [h, z], a, rule: v.aux === 'is' ? 'Zijn vergeten (beweging, verandering)' : 'Zijn gekozen waar hebben hoort',
        x: v.aux === 'is'
          ? 'Zijn: verandering van plaats of toestand (gaan, komen, worden, blijven, sterven...). ' + verbLine(v, 'pp')
          : 'Hebben: de meeste werkwoorden. ' + verbLine(v, 'pp'),
      };
    });
  }

  // drop a question that is already in the list (two banks merged into one topic)
  const uniqQ = items => { const seen = new Set(); return items.filter(it => !seen.has(it.q) && seen.add(it.q)); };
  // Vergelijken, typed: the base word is given (groot), you type the form the sentence needs (grotere, groter, grootste)
  const VGL_BASE = { groot: 'groot', lang: 'lang', oudste: 'oud', slimste: 'slim', mooiste: 'mooi', lekkerder: 'lekker', duurder: 'duur', drukker: 'druk', beter: 'goed', beste: 'goed', betere: 'goed', liever: 'graag', liefst: 'graag', meeste: 'veel', minder: 'weinig', harder: 'hard' };
  function vglTypedItems(list) {
    return list.filter(it => it.q && !/^(dan|als|of)$/.test(it.a)).map(it => {
      const hinted = /\(([a-z]+)\)\s*$/.exec(it.q), base = hinted ? hinted[1] : VGL_BASE[it.a];
      if (!base) return null;
      const q = hinted ? it.q.replace(/\s*\([a-z]+\)\s*$/, '') : it.q;
      return { kind: 'typed', key: 'vglt:' + it.q, q: esc(q) + ' <span class="q-hint">(' + esc(base) + ')</span>', a: it.a === 'liefst' ? ['liefst', 'liefste'] : [it.a], show: it.a,
        x: it.x || '', en: it.en || '', rule: it.rule || null };
    }).filter(Boolean);
  }
  // possessives: what each option means here (never zijn = to be)
  const POSS_EN = { zijn: 'his, its (bij een man, een mannelijk de-woord of een het-woord)', haar: 'her, its (bij een vrouw of een vrouwelijk de-woord: -ing, -heid, -tie, -teit)', hun: 'their (bij meer mensen)' };
  // personal pronouns: each option with its English and what it does, plus the he/him/his test for you
  const PRON = {
    ik: 'ik = I. Ik doe zelf iets: <i>Ik woon hier.</i>',
    mij: 'mij = me. Iemand doet iets met mij, of na een voorzetsel: <i>Bel mij. Met mij.</i>',
    me: 'me = me, de korte vorm van mij: <i>Bel me.</i>',
    mijn: 'mijn = my, altijd met een woord erachter: <i>mijn fiets</i>.',
    jij: 'jij = you, als jij zelf iets doet: <i>Jij vraagt iets.</i>',
    jou: 'jou = you, als iemand iets met jou doet, of na een voorzetsel: <i>Ik vraag jou iets. Met jou.</i>',
    je: 'je = you, de korte vorm van jij en van jou: <i>Ik zie je straks.</i>',
    jouw: 'jouw = your, altijd met een woord erachter: <i>jouw jas</i>.',
    hij: 'hij = he. Hij doet zelf iets: <i>Hij werkt.</i>',
    hem: 'hem = him. Iemand doet iets met hem, of na een voorzetsel: <i>Ik zie hem. Voor hem.</i>',
    zijn: 'zijn = his, altijd met een woord erachter: <i>zijn auto</i>.',
    zij: 'zij = she of they. Zij doet of doen zelf iets: <i>Zij werkt.</i>',
    ze: 'ze = de korte vorm van zij (she, they) en van haar of hen (her, them): <i>Ik haal ze op.</i>',
    haar: 'haar = her: <i>Ik bel haar.</i> Ook bezit: <i>haar jas</i> (her coat).',
    hun: 'hun = their: <i>hun huis</i>. Ook them bij geven, vragen, zeggen: <i>Ik geef hun het boek.</i>',
    wij: 'wij = we. Wij doen zelf iets: <i>Wij gaan.</i>',
    we: 'we = we, de korte vorm van wij.',
    ons: 'ons = us: <i>bij ons</i>. Ook our bij een het-woord: <i>ons huis</i>.',
    onze: 'onze = our, bij een de-woord of meervoud: <i>onze kinderen</i>.',
    jullie: 'jullie = you, voor meer personen. Het blijft altijd jullie.',
    u: 'u = you, beleefd. Het blijft altijd u.',
    uw: 'uw = your, beleefd: <i>uw paspoort</i>.',
  };
  function pronounX(it) {
    const opts = [it.a].concat(it.o.filter(o => o !== it.a));
    const lines = opts.map((o, i) => { const l = PRON[o.toLowerCase()]; return l ? '<li>' + (i ? '' : '<b>') + l.replace(/^(\S+) =/, (m, w) => (i ? '<span class="nee">' + w + '</span>' : w) + ' =') + (i ? '' : '</b>') + '</li>' : ''; }).join('');
    const you = opts.some(o => /^(jij|je)$/i.test(o)) && opts.some(o => /^(jou|jouw)$/i.test(o));
    const test = you ? '<li>Bij you hoor je het verschil niet. Test met he, him, his: <b>he</b> past = jij, <b>him</b> past = jou, <b>his</b> past = jouw. <i>He asks</i> = jij vraagt. <i>I ask him</i> = ik vraag jou. <i>His coat</i> = jouw jas.</li>' : '';
    const first = (it.x.match(/<li>([\s\S]*?)<\/li>/) || [])[1] || '';
    const keep = /Let op/.test(first) ? first.slice(first.indexOf('Let op')) : /^(Het )?(is het )?(voorwerp|onderwerp|na een voorzetsel)/i.test(first) ? '' : first;
    it.x = '<ul class="x-list">' + (keep ? '<li>' + keep + '</li>' : '') + lines + test + '</ul>';
    return it;
  }
  // fixed buttons (er / -): an answer at the start of the sentence (Er wordt ...) still matches its button (er)
  function chooseItems(list, prefix, fixedOpts) {
    return list.map((it, i) => ({
      kind: 'choice', key: prefix + ':' + (it.q || i), q: it.q, o: shuffle(fixedOpts || it.o), a: fixedOpts && !fixedOpts.includes(it.a) && fixedOpts.find(o => o.toLowerCase() === String(it.a).toLowerCase()) || it.a, x: it.x || '', en: it.en || '', rule: it.rule || null,
      ...(it.gloss ? { gloss: it.gloss } : {}), // a word table written for this question (the general one would mislead)
    }));
  }
  // sentences: each block is a whole sentence (put the sentences of an argument in order)
  function orderItems(list, prefix, sentences) {
    return list.map(it => ({ kind: 'order', key: prefix + ':' + it.t.join(' '), t: it.t, alt: it.alt || [], en: it.en || '', x: it.x || '', rule: it.rule || null, sentences: !!sentences }));
  }

  // de / het: about 100 common words, each with the rule it shows (-isme, -heid, ge- ...), so you learn the rules
  function nounItems(gram) {
    const known = new Map(gram.de_het_core.map(e => [e.n, { art: e.a }]));
    return gram.de_het_core.map(e => ({
      kind: 'choice', key: 'dh:' + e.n, q: '___ ' + esc(e.n), en: e.en,
      o: ['de', 'het'], a: e.a, x: '<b>' + e.a + ' ' + esc(e.n) + '</b>. ' + deHetHint(e.n, e.a, known), rule: 'De / het: ' + e.r,
    }));
  }
  // NL <-> EN pairs (wordQuestions turns them into sentence or English -> Dutch questions)
  const isIdiom = v => v.tags.some(t => /idioom|uitdrukking/.test(t)) || v.pos === 'idiom';
  // a word that is in the list twice (flexibel in H1 and H2, beslaan with two meanings) gets a key per entry
  // (counted over the whole list, so the key does not depend on the chapter filter)
  const _keys = new WeakMap();
  const seenKey = vocab => {
    if (!_keys.has(vocab)) { const n = new Map(), m = new Map(); vocab.forEach(v => { const c = n.get(v.nl) || 0; n.set(v.nl, c + 1); m.set(v, c ? v.nl + '#' + (c + 1) : v.nl); }); _keys.set(vocab, m); }
    const m = _keys.get(vocab); return v => m.get(v) || v.nl;
  };
  function pairItems(vocab, filter) {
    const seen = new Set(), keyOf = seenKey(vocab);
    return vocab.filter(filter).filter(v => v.en && !seen.has(v.nl + '|' + v.example) && seen.add(v.nl + '|' + v.example)).map(v => {
      const enPlain = v.en.replace(/\s*\([^)]*\)/g, '').trim() || v.en;
      let enShort = enPlain.split(' / ').slice(0, 2).join(' / ');
      if (enShort.length > 42) enShort = enPlain.split(' / ')[0];
      return {
        kind: 'pair', key: 'voc:' + keyOf(v), nl: v.nl, en: v.en, enShort, example: v.example || '', exampleEn: v.example_en || '', pos: posOf(v.tags), tags: v.tags, note: v.note || '',
        freq: v.freq || '', receptief: v.tags.includes('receptief'),
        q: '<b>' + esc(v.nl) + '</b> = ' + esc(v.en), x: (v.note ? esc(v.note) : '') + (v.example ? '<br><i>' + esc(v.example) + '</i>' : ''),
        rule: 'Woord: ' + v.nl,
      };
    });
  }

  // hand-written NL <-> EN pairs (formal letter phrases, idioms)
  function bankPairs(list, prefix) {
    return list.map(p => ({
      kind: 'pair', key: prefix + ':' + p.nl, nl: p.nl, en: p.en, enShort: p.en, example: p.example || '', exampleEn: p.example_en || '',
      q: '<b>' + esc(p.nl) + '</b> = ' + esc(p.en), x: p.example ? '<i>' + esc(p.example) + '</i>' : '',
      rule: 'Woord: ' + p.nl,
    }));
  }

  // Woorden per situatie: concrete words for describing a picture or understanding an exam text (data: thema_<id>)
  // Op Niveau chapters
  const OP_NIVEAU = [[1, 'Positief'], [2, 'Sociaal'], [3, 'Progressief'], [4, 'Internationaal'], [5, 'Creatief'], [6, 'Duurzaam']];
  // Op Niveau irregular verbs per chapter: the lists Onregelmatige werkwoorden (H3 p.133, H4) plus the irregular
  // verbs inside the chapter's preposition list. [infinitief, imperfectum ev, mv, hulpwerkwoord, deelwoord, English, voorbeeld]
  const ONREG_OP_NIVEAU = {
    1: [
      ['fluiten', 'floot', 'floten', 'heeft', 'gefloten', 'to whistle', 'De scheidsrechter floot voor een penalty.'],
      ['ondernemen', 'ondernam', 'ondernamen', 'heeft', 'ondernomen', 'to undertake', 'We ondernamen een lange fietstocht langs de kust.'],
      ['ontbijten', 'ontbeet', 'ontbeten', 'heeft', 'ontbeten', 'to have breakfast', 'Op vakantie ontbeten we elke ochtend op het terras.'],
      ['ontbreken', 'ontbrak', 'ontbraken', 'heeft', 'ontbroken', 'to be missing', 'Er ontbrak een bladzijde in het boek.'],
      ['strijken', 'streek', 'streken', 'heeft', 'gestreken', 'to iron', 'Zij streek haar blouse voor het sollicitatiegesprek.'],
      ['verheffen', 'verhief', 'verhieven', 'heeft', 'verheven', 'to raise (your voice)', 'De docent verhief zijn stem toen het te druk werd.'],
      ['vermijden', 'vermeed', 'vermeden', 'heeft', 'vermeden', 'to avoid', 'Hij vermeed elk oogcontact.'],
      ['verwerven', 'verwierf', 'verwierven', 'heeft', 'verworven', 'to acquire', 'Zij verwierf veel ervaring in het buitenland.'],
      ['waarnemen', 'nam waar', 'namen waar', 'heeft', 'waargenomen', 'to perceive / to observe', 'Klimatologen namen een stijging van de temperatuur waar.'],
      ['wegen', 'woog', 'wogen', 'heeft', 'gewogen', 'to weigh', 'De verpleegkundige woog de baby.'],
    ],
    3: [
      ['verstaan', 'verstond', 'verstonden', 'heeft', 'verstaan', 'to understand (hear)', 'Sorry, ik kon je niet verstaan.'],
      ['bewegen', 'bewoog', 'bewogen', 'heeft', 'bewogen', 'to move', 'Hij bewoog zich langzaam door de kamer.'],
      ['bewijzen', 'bewees', 'bewezen', 'heeft', 'bewezen', 'to prove', 'Kun je bewijzen dat je gelijk hebt?'],
      ['blazen', 'blies', 'bliezen', 'heeft', 'geblazen', 'to blow', 'De wind blies hard.'],
      ['knijpen', 'kneep', 'knepen', 'heeft', 'geknepen', 'to pinch / squeeze', 'Ze kneep even in zijn arm.'],
      ['spijten', 'speet', 'speten', 'heeft', 'gespeten', 'to regret (het spijt me)', 'Het speet hem dat hij te laat was.'],
      ['verwerpen', 'verwierp', 'verwierpen', 'heeft', 'verworpen', 'to reject', 'De Tweede Kamer verwierp het voorstel.'],
      ['wrijven', 'wreef', 'wreven', 'heeft', 'gewreven', 'to rub', 'Hij wreef in zijn ogen van vermoeidheid.'],
      ['zwerven', 'zwierf', 'zwierven', 'heeft', 'gezworven', 'to wander / roam', 'Hij zwierf jarenlang door Europa.'],
      ['begraven', 'begroef', 'begroeven', 'heeft', 'begraven', 'to bury', 'Ze hebben de hond in de tuin begraven.'],
      ['vouwen', 'vouwde', 'vouwden', 'heeft', 'gevouwen', 'to fold (gemengd: deelwoord op -en)', 'Ze vouwde de brief dubbel.'],
      ['ontkomen (aan)', 'ontkwam', 'ontkwamen', 'is', 'ontkomen', 'to escape / avoid', 'Je ontkomt niet aan de afwas.'],
      ['uitgaan (van)', 'ging uit', 'gingen uit', 'is', 'uitgegaan', 'to assume', 'Ze ging ervan uit dat hij zou helpen.'],
      ['toekomen (aan)', 'kwam toe', 'kwamen toe', 'is', 'toegekomen', 'to get round to', 'Ik kom niet toe aan het opruimen.'],
      ['zich onderscheiden (van)', 'onderscheidde', 'onderscheidden', 'heeft', 'onderscheiden', 'to differ from (gemengd)', 'Dit product onderscheidt zich van de rest.'],
    ],
    4: [
      ['gelden (voor)', 'gold', 'golden', 'heeft', 'gegolden', 'to apply / be valid', 'Vroeger gold er een andere norm.'],
      ['gieten', 'goot', 'goten', 'heeft', 'gegoten', 'to pour', 'Het goot van de regen toen we aankwamen.'],
      ['krimpen', 'kromp', 'krompen', 'is', 'gekrompen', 'to shrink', 'De trui is gekrompen in de was.'],
      ['meten', 'mat', 'maten', 'heeft', 'gemeten', 'to measure', 'De dokter mat mijn bloeddruk.'],
      ['sluipen', 'sloop', 'slopen', 'heeft/is', 'geslopen', 'to sneak', 'De kat sloop geruisloos door de tuin.'],
      ['spuiten', 'spoot', 'spoten', 'heeft', 'gespoten', 'to spray', 'De brandweer spoot water op het vuur.'],
      ['opspuiten', 'spoot op', 'spoten op', 'heeft', 'opgespoten', 'to reclaim land with sand', 'Er werd een eiland van zand opgespoten.'],
      ['kiezen (voor)', 'koos', 'kozen', 'heeft', 'gekozen', 'to choose', 'Ze koos voor een carrière in de zorg.'],
      ['lijden (onder)', 'leed', 'leden', 'heeft', 'geleden', 'to suffer', 'Het bedrijf leed onder de slechte economie.'],
      ['stijgen', 'steeg', 'stegen', 'is', 'gestegen', 'to rise', 'Het aantal studenten is gestegen.'],
      ['toenemen', 'nam toe', 'namen toe', 'is', 'toegenomen', 'to increase', 'Het aantal nam sterk toe.'],
      ['afnemen', 'nam af', 'namen af', 'is', 'afgenomen', 'to decrease', 'Het aantal is licht afgenomen.'],
      ['gelijk blijven', 'bleef gelijk', 'bleven gelijk', 'is', 'gelijk gebleven', 'to stay the same', 'De prijs is gelijk gebleven.'],
      ['blijken (uit)', 'bleek', 'bleken', 'is', 'gebleken', 'to turn out / appear', 'Uit de grafiek bleek dat het aantal steeg.'],
      ['waarnemen', 'nam waar', 'namen waar', 'heeft', 'waargenomen', 'to observe / perceive', 'De politie nam verdacht gedrag waar.'],
      ['opvangen', 'ving op', 'vingen op', 'heeft', 'opgevangen', 'to catch / take in / overhear', 'Tijdens de pauze ving ik een gesprek op.'],
      ['doornemen', 'nam door', 'namen door', 'heeft', 'doorgenomen', 'to go through / go over', 'Gisteravond namen we de tactiek door.'],
      ['onderbreken', 'onderbrak', 'onderbraken', 'heeft', 'onderbroken', 'to interrupt', 'Hij onderbrak de spreker.'],
      ['overschrijden', 'overschreed', 'overschreden', 'heeft', 'overschreden', 'to exceed / cross', 'Ze overschreden de grens.'],
      ['terugschuiven', 'schoof terug', 'schoven terug', 'heeft/is', 'teruggeschoven', 'to push back', 'Hij schoof zijn stoel terug.'],
      ['toegeven (aan)', 'gaf toe', 'gaven toe', 'heeft', 'toegegeven', 'to admit / give in', 'Ik gaf toe dat ik fout zat.'],
      ['omgaan (met)', 'ging om', 'gingen om', 'is', 'omgegaan', 'to deal with', 'Hoe ging je om met de stress?'],
      ['omspringen (met)', 'sprong om', 'sprongen om', 'heeft', 'omgesprongen', 'to handle', 'Hij sprong zorgvuldig om met zijn spullen.'],
      ['in aanraking komen (met)', 'kwam in aanraking', 'kwamen in aanraking', 'is', 'in aanraking gekomen', 'to come into contact with', 'Op mijn werk kwam ik in aanraking met andere talen.'],
      // opdracht 46
      ['bedragen', 'bedroeg', 'bedroegen', 'heeft', 'bedragen', 'to amount to', 'De kosten bedroegen 525 euro.'],
      ['onderhouden', 'onderhield', 'onderhielden', 'heeft', 'onderhouden', 'to maintain', 'Hij onderhield de tuin zelf.'],
      ['opwinden', 'wond op', 'wonden op', 'heeft', 'opgewonden', 'to excite / to wind up', 'De kinderen waren erg opgewonden.'],
      ['verzoeken', 'verzocht', 'verzochten', 'heeft', 'verzocht', 'to request', 'Ik verzocht hem om zachter te praten.'],
    ],
  };
  // ---------- the whole vocabulary list as typing practice ----------
  // Which Op Niveau chapters a word belongs to (tags op-niveau-h<n> and op-niveau-h<n>-...)
  const chaptersOf = v => [...new Set((v.tags || []).map(t => (/^op-niveau-h(\d)(?:-|$)/.exec(t) || [])[1]).filter(Boolean).map(Number))];
  const isPrepTag = t => /^op-niveau-h\d-prep(osities)?$/.test(t);
  const inChapter = n => v => n === 0 ? true : chaptersOf(v).includes(n);
  // dictionary form without article, zich or a bracketed preposition: 'de stof' -> stof, 'toegeven (aan)' -> toegeven
  const wordHead = nl => String(nl || '').replace(/\s*\([^)]*\)/g, '').replace(/^(de|het|een|zich)\s+/i, '').trim();
  // present-tense stem for a regular verb (only used to find the word in its example sentence, never as an answer)
  function stemGuess(inf) {
    let b = inf.replace(/en$/, ''); if (b === inf) return null;
    const pre = (/^(be|ge|her|ont|ver|er)(?=[^aeiou])/.exec(b) || [''])[0], core = b.slice(pre.length);
    if (/([bcdfgklmnprst])\1$/.test(core)) b = b.slice(0, -1);
    else if (/[^aeiou][aeou][^aeiouwj]$/.test(core) && !/^.*[aeiou].*[^aeiou]e[lrn]$/.test(core)) b = b.replace(/([aeou])([^aeiou])$/, '$1$1$2');
    return b.replace(/v$/, 'f').replace(/z$/, 's');
  }
  let _verbMap = null, _verbSrc = null;
  function verbMap(verbs) {
    if (_verbMap && _verbSrc === verbs) return _verbMap;
    _verbSrc = verbs; _verbMap = new Map();
    (verbs || []).forEach(v => { if (v.pp && v.pp !== '-') _verbMap.set(v.inf, { inf: v.inf, s: v.imp_s, p: v.imp_p, aux: v.aux, pp: v.pp, en: v.en }); });
    Object.values(ONREG_OP_NIVEAU).flat().forEach(([inf, s, p, aux, pp, en]) => _verbMap.set(wordHead(inf), { inf: wordHead(inf), s, p, aux, pp, en }));
    return _verbMap;
  }
  // every form a word can take in a sentence, most specific first
  function formsOf(v, verbs) {
    const head = wordHead(v.nl), out = [head];
    if (/\s/.test(head)) return out;
    const tags = v.tags || [];
    if (tags.includes('werkwoord')) {
      const f = verbMap(verbs).get(head);
      if (f) out.push(f.pp, f.s, f.p);
      const st = stemGuess(head);
      if (st && !tags.includes('scheidbaar')) out.push(st + (/t$/.test(st) ? '' : 't'), st);
    } else if (tags.includes('zelfstandig')) out.push(head + 'en', head + 's');
    else if (tags.includes('bijvoeglijk')) out.push(head + 'e');
    return [...new Set(out.filter(x => x && !/\s/.test(x) || x === head))];
  }
  // ---- finding a word in its example sentence (Woorden typen) ----
  // Candidates only: the answer is always the text of the sentence, so guessing too many forms is harmless.
  const PARTICLES = ['aan', 'achter', 'af', 'bij', 'binnen', 'buiten', 'deel', 'dicht', 'door', 'in', 'kapot', 'langs', 'los', 'mee', 'mis', 'na', 'neer', 'om', 'onder', 'op', 'open', 'over', 'plaats', 'rond', 'samen', 'schoon', 'stil', 'tegen', 'terug', 'teleur', 'thuis', 'toe', 'uit', 'vast', 'voor', 'voorbij', 'vrij', 'weg'];
  // inseparable prefixes and the -eren verbs take no ge- / keep the stem
  const noGe = b => /^(be|ge|her|ont|ver|er)(?=[^aeiou])/.test(b);
  // forms of an adjective or noun: -e / -en / -s with the spelling changes (slimme, betrouwbare, creatieve, huizen)
  function eForms(w) {
    const out = [w + 'e', w + 'en', w + 'n', w + 's', w + "'s", w + 'er', w + 'ere', w + 'st', w + 'ste'];
    let b = w;
    if (/[^aeiou][aeiou][bdfgklmnprst]$/.test(w) && !/(el|em|en|er|ig|lijk|isch)$/.test(w)) b = w + w.slice(-1);
    else if (/([aeou])\1[^aeiou]$/.test(w)) b = w.replace(/([aeou])\1([^aeiou])$/, '$1$2');
    b = b.replace(/f$/, 'v').replace(/([aeiouy]|[aeiou]{2}|[lnr])s$/, '$1z');
    if (b !== w) out.push(b + 'e', b + 'en', b + 'er', b + 'ere');
    if (/ie[fv]$/.test(w)) out.push(w.replace(/f$/, 'v') + 'e');
    if (/ee[lr]$/.test(w)) out.push(w + 'e');
    if (/e$/.test(w)) out.push(w + 'n', w + 's', w + 'r');
    return out;
  }
  // last resort: one word of the entry in another form in its example (bestaat for bestaan uit, critici for criticus,
  // overweeg for overwegen, Geef for geven om). The whole expression if it stands there as is (Al met al). Returns the gapped sentence.
  const LOOSE_STOP = new Set(['de', 'het', 'een', 'zich', 'iets', 'iemand', 'er', 'te', 'niet', 'geen', 'je', 'we', 'wij', 'ik', 'al', 'en', 'of', 'dat', 'ergens'].concat(PREPS));
  // geven: geef, geeft (the vowel doubled, v becomes f), also for a verb stemGuess reads as ge- + stem
  const longStem = w => { if (!/[^aeiou][aeou][^aeiou]en$/.test(w)) return []; const b = w.slice(0, -2).replace(/([aeou])([^aeiou])$/, '$1$1$2').replace(/v$/, 'f').replace(/z$/, 's'); return [b, b + 't']; };
  function looseGap(p, verbs) {
    const exs = String(p.example || '').replace(/<(?!br\b)[^>]+>/gi, '').split(/<br\s*\/?>|\n|(?<=[.!?])\s+(?=[A-Z])/).map(t => t.trim()).filter(Boolean);
    const ens = String(p.exampleEn || '').replace(/<(?!br\b)[^>]+>/gi, '').split(/<br\s*\/?>|\n|(?<=[.!?])\s+(?=[A-Z])/).map(t => t.trim()).filter(Boolean);
    const heads = String(p.nl || '').replace(/\s*\([^)]*\)/g, '').replace(/\.{3}|…/g, '').split(/\s*\/\s*/).map(h => h.trim()).filter(Boolean);
    const cut = (ex, at, len) => esc(ex.slice(0, at)) + '___' + esc(ex.slice(at + len));
    for (let i = 0; i < exs.length; i++) {
      const ex = exs[i], en = exs.length === ens.length ? ens[i] : (p.exampleEn || '');
      for (const h of heads) { // the expression as is
        if (!/\s/.test(h)) continue;
        const m = new RegExp('(^|[^\\p{L}])(' + reEsc(h) + ')(?![\\p{L}])', 'iu').exec(ex);
        if (m) return { q: cut(ex, m.index + m[1].length, m[2].length), surface: m[2], base: h, en };
      }
      const toks = [...ex.matchAll(/\p{L}+(?:'\p{L}+)?/gu)];
      const words = [...new Set(heads.flatMap(h => h.split(/\s+/)).filter(w => w.length >= 3 && !LOOSE_STOP.has(w.toLowerCase())))].sort((a, b) => b.length - a.length);
      for (const w of words) {
        const lw = w.toLowerCase(), forms = new Set([lw, ...eForms(lw), ...(/en$/.test(lw) ? verbForms(lw, verbs) : []), ...PARTICLES.filter(pt => /n$/.test(lw) && lw.startsWith(pt) && lw.length - pt.length >= 4).flatMap(pt => verbForms(lw.slice(pt.length), verbs)), ...longStem(lw)].map(f => String(f || '').toLowerCase()).filter(Boolean));
        const pre = t => { let k = 0; while (k < t.length && k < lw.length && t[k] === lw[k]) k++; return k; };
        const hit = toks.filter(t => { const lt = t[0].toLowerCase(); return forms.has(lt) || (lw.length >= 6 && pre(lt) >= Math.max(5, lw.length - 3)); });
        if (hit.length === 1) return { q: cut(ex, hit[0].index, hit[0][0].length), surface: hit[0][0], base: w, en };
      }
    }
    return null;
  }
  // forms of a verb: verbs.json first, then the regular forms ('t kofschip)
  function verbForms(inf, verbs) {
    const out = [], f = verbMap(verbs).get(inf);
    if (f) out.push(f.pp, f.s, f.p);
    const st = stemGuess(inf);
    if (st) {
      const tt = /[tkfschp]$/.test(st) && !/[^aeiou]?[aeiou]{1,2}[vz]$/.test(inf.slice(0, -2)) ? 'te' : 'de';
      const fin = /[td]$/.test(st) ? '' : (/[tkfschp]$/.test(st) ? 't' : 'd');
      out.push(st + (/t$/.test(st) ? '' : 't'), st, inf, st + tt, st + tt + 'n', st + 'te', st + 'de', st + 'ten', st + 'den',
        (noGe(inf) ? '' : 'ge') + st + (fin || ''), (noGe(inf) ? '' : 'ge') + st + 't', (noGe(inf) ? '' : 'ge') + st + 'd');
    }
    return out;
  }
  const FUNC = new Set(['zijn', 'hebben', 'worden', 'raken', 'komen', 'maken', 'gaan', 'doen', 'geven', 'krijgen', 'nemen', 'houden', 'staan', 'zitten', 'liggen', 'brengen', 'iets', 'iemand', 'zich', 'het', 'de', 'een', 'er', 'te', 'ter', 'ten', 'van', 'op', 'aan', 'met', 'voor', 'over', 'in', 'naar', 'om', 'bij', 'tegen', 'uit', 'tot', 'onder', 'door', 'niet', 'geen', 'je', 'jezelf', 'zichzelf', 'zo', 'dat', 'als', 'en', 'of', 'is', 'om']);
  // [{ f: the text to find, after: a particle that must follow later in the sentence, br: what the brackets show }]
  function typeForms(v, verbs) {
    const tags = v.tags || [], en = String(v.en || '').split(' / ').slice(0, 2).join(' / ');
    const heads = String(v.nl || '').replace(/\s*\([^)]*\)/g, '').split(/\s*\/\s*/).map(h => h.replace(/^(de|het|een|zich)\s+/i, '').trim()).filter(Boolean);
    const out = [];
    heads.forEach(head => {
      const words = head.split(/\s+/);
      // werkwoord + vast voorzetsel (omgaan met): the verb is the word to find
      while (words.length > 1 && PREPS.concat(['er']).includes(words[words.length - 1])) words.pop();
      if (words.length === 1) {
        const w = words[0], vb = tags.includes('werkwoord') || /^[a-zë]+en$/.test(w) && !tags.includes('zelfstandig') && !tags.includes('bijvoeglijk');
        out.push({ f: w, br: en });
        if (vb) {
          // the separable part: a known particle, or the one verbs.json shows (waarnemen: nam waar)
          const own = verbMap(verbs).get(w), split = own && /\s/.test(own.s || '') ? own.s.split(/\s+/).pop() : null;
          const pt = PARTICLES.filter(p => w.startsWith(p) && w.length - p.length >= 4 && /en$/.test(w)).sort((a, b) => b.length - a.length)[0] || (split && w.startsWith(split) ? split : null);
          if (pt) {
            const base = w.slice(pt.length), bf = verbMap(verbs).get(base);
            out.push({ f: pt + (bf ? bf.pp : (noGe(base) ? '' : 'ge') + (stemGuess(base) || '') + 'd'), br: w + ' · ' + en });
            if (bf) out.push({ f: pt + bf.pp, br: w + ' · ' + en });
            verbForms(base, verbs).forEach(x => out.push({ f: x, after: pt, br: w + ' · ' + en }));
          } else verbForms(w, verbs).forEach(x => out.push({ f: x, br: w + ' · ' + en }));
        } else eForms(w).forEach(x => out.push({ f: x, br: w + ' · ' + en }));
        return;
      }
      // a fixed expression (verbaasd zijn over, er is sprake van): find its key word, the brackets show the expression with a gap
      const key = words.filter(x => !FUNC.has(x.toLowerCase()) && x.length >= 4).sort((a, b) => b.length - a.length)[0];
      if (!key) return;
      const shown = head.replace(new RegExp('(^|\\s)' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\s|$)'), '$1___') + ' · ' + en;
      [key].concat(eForms(key), /en$/.test(key) ? verbForms(key, verbs) : []).forEach(x => out.push({ f: x, br: shown, multi: true }));
    });
    const seen = new Set();
    return out.filter(o => o.f && o.f.length >= 2 && !/\s/.test(o.f) && !seen.has(o.f + '|' + (o.after || '')) && seen.add(o.f + '|' + (o.after || '')));
  }
  const reWord = w => new RegExp('(^|[^\\p{L}])(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![\\p{L}])', 'giu');
  // Woorden typen: the example sentence of a word with the word blanked. A verb shows its infinitive in brackets and you type
  // the form the sentence needs (bewoog); a word in its dictionary form shows the English, so you recall the Dutch.
  // The answer is always the text of the example itself.
  // more accepted spellings of a typed word (both are standard Dutch)
  const TYPE_ALSO = { houd: ['hou'], hou: ['houd'], daaraan: ['eraan'], hetzelfde: ['dezelfde'], intussen: ['ondertussen', 'inmiddels'], ondertussen: ['intussen', 'inmiddels'],
    wanneer: ['als'], doordat: ['omdat'], blijkbaar: ['kennelijk'], kennelijk: ['blijkbaar'], desalniettemin: ['niettemin', 'desondanks', 'toch'], niettemin: ['desalniettemin', 'desondanks'],
    desondanks: ['desalniettemin', 'niettemin'], trouwens: ['overigens'], overigens: ['trouwens'] };
  // both forms typed, the dictionary form first: bestaan, bestaat (the comma may also be a slash or a space)
  const BOTH_HINT = 'Typ de basisvorm en de vorm in de zin, met een komma (bv. bestaan, bestaat).';
  // the same words apart from small ones (iemand een gunst doen / een gunst doen, middel om ... te bereiken / een middel om te bereiken)
  const SMALL_W = new Set(['een', 'de', 'het', 'iemand', 'iets', 'zich', 'je', 'mijn', 'zijn', 'haar', 'hun', 'ons', 'onze', 'er', 'ergens', '...']);
  const sameWords = (x, y) => { const ws = t => new Set(String(t).toLowerCase().split(/\s+/).filter(w => w && !SMALL_W.has(w))); const A = ws(x), B = ws(y); return A.size === B.size && [...A].every(w => B.has(w)); };
  const bothAnswers = (base, forms) => forms.map(f => base + ', ' + f); // the comma counts as a space too
  // meaning: the bracket gives the English, never the word (Top 2000: you find the word and its form yourself)
  function wordTypeItems(vocab, verbs, filter, prefix, meaning) {
    const seen = new Set(), keyOf = seenKey(vocab);
    return vocab.filter(filter).map(v => {
      if (v.tags.includes('receptief')) return null; // receptief words are only recognised, never typed
      if (!v.example || !v.nl || seen.has(v.nl + '|' + v.example) || /\.\.\./.test(v.nl) || /<|___/.test(v.example)) return null;
      const ex = v.example;
      for (const c of typeForms(v, verbs)) {
        const ms = [...ex.matchAll(reWord(c.f))];
        if (ms.length !== 1) continue;
        const m = ms[0], at = m.index + m[1].length, got = m[2].replace(/[,.;:!?]+$/, ''); // a comma after the word stays in the sentence
        if (c.after && !reWord(c.after).test(ex.slice(at + got.length))) continue;
        seen.add(v.nl + '|' + v.example);
        // a word that fits just as well is also right: Intussen / Ondertussen, houd / hou, Wanneer / Als
        const cap = /^\p{Lu}/u.test(got), fit = t => cap ? t.charAt(0).toUpperCase() + t.slice(1) : t, low = got.toLowerCase();
        const also = (TYPE_ALSO[low] || []).map(fit);
        const enShort = String(v.en || '').split(' / ').slice(0, 2).join(' / ');
        const same = !c.multi && got.toLowerCase() === wordHead(v.nl).toLowerCase();
        // the hint never gives the answer away: a bracket with the form itself (floot, gefloten) is left out
        const hide = t => String(t).replace(/\s*\(([^()]*)\)/g, (m, inner) => reWord(got).test(inner) ? '' : m).trim();
        const br = hide(same || meaning ? enShort : c.br);
        // Top 2000: base, form. A verb with its preposition counts as the verb (wennen aan: wennen, beginnen met: beginnen, begint)
        const hw = wordHead(v.nl).split(/\s+/), base = hw.length > 1 && hw.slice(1).every(w => PREPS.includes(w)) ? hw[0] : hw.join(' ');
        const both = meaning && !same && !hw.some(w => w.toLowerCase() === got.toLowerCase()); // afhankelijk in afhankelijk zijn van: one form
        const vf = (v.tags || []).includes('werkwoord') && verbMap(verbs).get(wordHead(v.nl));
        return {
          kind: 'write', html: true, key: prefix + ':' + keyOf(v), src: v.nl,
          q: esc(ex.slice(0, at)) + '<span class="q-gap">___</span>' + esc(ex.slice(at + got.length)) + ' <span class="q-br">(' + esc(br) + ')</span>',
          fill: both ? got : undefined, a: both ? bothAnswers(base, [got, ...also]) : [got, ...also], show: both ? base + ', ' + (/^\p{Lu}/u.test(base) ? got : got.charAt(0).toLowerCase() + got.slice(1)) : got,
          // the note as short points, like the word questions: no chapter tag or word type, the verb forms once
          x: '<ul class="x-list x-word"><li><b>' + esc(v.nl) + '</b> = ' + esc(v.en || '') + '</li>' + (vf ? '<li>' + esc(vf.inf) + ': ' + esc(vf.s) + ' / ' + esc(vf.p) + ' &middot; ' + esc(vf.aux) + ' ' + esc(vf.pp) + '</li>' : '') +
            noteBullets(v.note).filter(t => !(vf && (t.includes(vf.pp) || /^(Regelmatig|Onregelmatig|Vormen)\b/i.test(t)))).slice(0, 4).map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>',
          en: v.example_en || '', rule: same || c.multi ? 'Woord: ' + v.nl : 'Vorm in de zin: ' + wordHead(v.nl),
          hint: both ? BOTH_HINT : meaning && !same ? 'Welk Nederlands woord hoort op de lege plek? De betekenis staat tussen haakjes.' : same ? 'Welk Nederlands woord hoort op de lege plek? De betekenis staat tussen haakjes.' : c.multi ? 'Welk woord van de uitdrukking hoort op de lege plek? De uitdrukking staat tussen haakjes.'
            : c.after ? 'Typ de vorm van het werkwoord; het losse deel (' + c.after + ') staat al in de zin.' : 'Typ de vorm die de zin nodig heeft (het woord staat tussen haakjes).',
          placeholder: both ? 'basisvorm, vorm in de zin' : 'Typ je antwoord...',
        };
      }
      return null;
    }).filter(Boolean);
  }
  // Werkwoorden typen per chapter: every verb of the chapter with known forms (verbs.json and the Op Niveau lists)
  function chapterVerbRows(vocab, verbs, n) {
    const seen = new Set(), out = [];
    vocab.filter(v => (v.tags || []).includes('werkwoord') && inChapter(n)(v)).forEach(v => {
      const f = verbMap(verbs).get(wordHead(v.nl));
      if (!f || seen.has(f.inf)) return;
      seen.add(f.inf);
      out.push([v.nl.replace(/^zich\s+/, 'zich '), f.s, f.p, f.aux, f.pp, f.en || v.en, v.example || '']);
    });
    return out;
  }
  // type the row: imperfectum and perfectum with its helper verb (koos, heeft gekozen). The sentence is the plain verb's
  // (uitgaan: went out), so the hint gives the plain verb's meaning, not the row's (uitgaan van = to assume)
  function onregOpNiveauItems(ch, rows, what) {
    return (rows || ONREG_OP_NIVEAU[ch] || []).map(([inf, s, p, aux, pp, en, ex]) => {
      const auxes = aux.split('/');
      const ans = [];
      auxes.forEach(a => [', ', ',', ' / ', '/', ' '].forEach(sep => ans.push(s + sep + a + ' ' + pp)));
      return {
        kind: 'typed', key: 'onon:' + inf, title: (ch ? 'H' + ch + ' ' : '') + (what || 'onregelmatig'),
        q: (zinOf(inf) ? rowZin({ inf: wordHead(inf), imp_s: s, pp, aux }, { s: 'hij', k: 'hij' }, true) + ' <span class="q-hint">(' + esc(wordHead(inf)) + ' &middot; ' + esc((VERB_BY_INF[wordHead(inf)] || {}).en || en) + ')</span>' + ((t => t ? '<span class="q-verb-en">' + esc(t) + '</span>' : '')(takeEn()))
          : '<b>' + esc(inf) + '</b> <span class="q-hint">' + esc(en) + '</span>') +
          '<span class="q-how"><br><span class="q-hint">verleden tijd: typ het imperfectum en het perfectum met heeft of is (bv. koos, heeft gekozen)</span></span>',
        a: ans.concat(auxes.map(a => splitForm(s) + ', ' + a + ' ' + pp)), show: zinOf(inf) ? splitForm(s) + ', ' + auxes[0] + ' ... ' + pp : s + ', ' + auxes[0] + ' ' + pp,
        x: '<b>' + esc(inf) + '</b>' + (en ? ' = ' + esc(en) : '') + '<br>' + esc(s) + ' / ' + esc(p) + ' &middot; ' + esc(aux) + ' ' + esc(pp) +
          ((h => h || '<br><span class="x-kind">' + (/(de|te)$/.test(s) && /en$/.test(pp) ? 'Gemengd: imperfectum regelmatig, deelwoord op -en' : /(de|te)$/.test(s) ? 'Regelmatig (zwak): -te / -de' : 'Onregelmatig: leer de rij uit je hoofd') + '</span>')(verbHowHtml({ inf: wordHead(inf), imp_s: s, imp_p: p, pp, aux }))) +
          (ex ? '<br><i>' + esc(ex) + '</i>' : ''),
        rule: 'Onregelmatig: leer de rij',
        diagnose: g => {
          const n = norm(g).replace(/[,/]/g, ' ').replace(/\s+/g, ' ');
          const impOk = n.startsWith(norm(s) + ' '), ppOk = n.endsWith(' ' + norm(pp));
          if (impOk && !ppOk) return 'Perfectum fout';
          const auxOk = auxes.some(a => n.endsWith(a + ' ' + norm(pp)));
          if (!impOk && ppOk) return auxOk ? 'Imperfectum fout' : 'Imperfectum en hulpwerkwoord fout';
          if (impOk && ppOk) return 'Hulpwerkwoord: heeft of is?';
          return null;
        },
      };
    });
  }
  // the same rows inside Woorden typen: one typed answer, imperfectum and perfectum (koos, heeft gekozen)
  function verbRowWriteItems(rows) {
    return onregOpNiveauItems(0, rows, 'verleden tijd').map(it => Object.assign(it, {
      q: it.q.replace(/<span class="q-how">.*?<\/span><\/span>/, ''), // the hint under the box says it already
      kind: 'write', html: true, hint: 'Verleden tijd: typ het imperfectum en het perfectum met heeft of is, bijvoorbeeld: koos, heeft gekozen.',
      placeholder: 'bv. koos, heeft gekozen', rule: 'Verleden tijd: imperfectum en perfectum',
    }));
  }
  // One topic made of several parts, mixed in one round, so you learn when to use which. Every item keeps its
  // part (ruleId) so the rule sheet opens the rule of that part; use = a label shown above the explanation.
  function mixedTopic(id, label, parts, extra) {
    return Object.assign({
      id, label, parts: parts.map(p => ({ id: p.id, label: p.label })),
      build: d => parts.flatMap(p => p.build(d).map(it => Object.assign(it, {
        ruleId: p.id, x: (p.use ? '<span class="x-part">' + p.use + '</span> ' : '') + (it.x || ''),
      }))),
    }, extra || {});
  }
  const THEMES = [
    ['kleding', 'Kleding'],
    ['uiterlijk', 'Uiterlijk'],
    ['keuken', 'Keuken'],
    ['huis', 'Huis en wonen'],
    ['lichaam-gezondheid', 'Lichaam en gezondheid'],
    ['verkeer', 'Verkeer en vervoer'],
    ['werk-kantoor', 'Werk en kantoor'],
    ['veiligheid', 'Veiligheid'],
    ['school-opleiding', 'School en opleiding'],
    ['winkel-geld', 'Winkel en geld'],
    ['gemeente-overheid', 'Gemeente en overheid'],
    ['natuur-weer-milieu', 'Natuur, weer en milieu'],
    ['vrije-tijd-sport', 'Vrije tijd en sport'],
    ['media-technologie', 'Media en technologie'],
    ['grafieken-cijfers', 'Grafieken en cijfers'],
    ['gevoel-karakter', 'Gevoel en karakter'],
    ['praten-overleggen', 'Praten, overleggen en schrijven'],
    ['dagelijks-leven', 'Dagelijks leven en verandering'],
  ];
  // the vocabulary words outside the Op Niveau chapters join a situation by their tag (the werkwoordfamilies go to Woorden die op elkaar lijken)
  const VOC_THEME = [['eten', 'keuken'], ['gezondheid', 'lichaam-gezondheid'], ['lichaam', 'lichaam-gezondheid'], ['reizen', 'verkeer'], ['werk', 'werk-kantoor'],
    ['misdaad', 'veiligheid'], ['geld', 'winkel-geld'], ['politiek', 'gemeente-overheid'], ['geschiedenis', 'gemeente-overheid'], ['natuur', 'natuur-weer-milieu'],
    ['dieren', 'natuur-weer-milieu'], ['duurzaamheid', 'natuur-weer-milieu'], ['landbouw', 'natuur-weer-milieu'], ['cultuur', 'vrije-tijd-sport'], ['spel', 'vrije-tijd-sport'],
    ['gevoel', 'gevoel-karakter'], ['karakter', 'gevoel-karakter'], ['mensen', 'gevoel-karakter'], ['communicatie', 'praten-overleggen'], ['taal', 'praten-overleggen'],
    ['schrijftaal', 'praten-overleggen'], ['formeel', 'praten-overleggen']];
  // inflected forms and one-off words from a novel's word list, not dictionary entries
  const NOT_LEMMA = new Set(['draden', 'slagbomen', 'opengestaan', 'bijgesteld', 'dierbare', 'schaaltjes', 'spuitflesjes', 'rooftochten', 'leeggeroofd', 'aankwamen',
    'ongerepte', 'vasthielden', 'vraagtekens', 'guaraniers', 'gevoerd', 'aangelegd', 'wolven', 'bepaalde', 'weggelegd', 'omsloeg', 'beroofd', 'zandnesten', 'kriebels',
    'getogen', 'straalmotoren', 'klerezooi', 'muggenpoel', 'schietbaan', 'vernietigingskamp', 'schaakbord', 'kruisje', 'nestelen', 'vetmesten']);
  const isFamily = v => (v.tags || []).some(t => /-familie$/.test(t));
  const outsideBook = v => !chaptersOf(v).length && !(v.tags || []).includes('op-niveau') && !NOT_LEMMA.has(v.nl) && !isIdiom(v);
  function vocThemeOf(v) {
    if (!outsideBook(v) || isFamily(v)) return null;
    const hit = VOC_THEME.find(([t]) => (v.tags || []).includes(t));
    return hit ? hit[1] : 'dagelijks-leven';
  }
  // Words are practised by using them, not by matching: a pair becomes
  //   1. its own example sentence with a gap, when the sentence has the word as it is listed (De ___ van mijn overhemd), or
  //   2. the English, pick the Dutch.
  // The two wrong options come from the same list and the same kind of word (noun, phrase, other), so they look alike.
  // The pair stays on the question (it.pair): Zwaar types the Dutch for the English with it.
  // word type, so that options and rounds keep verbs with verbs, nouns with nouns, adjectives with adjectives:
  // the vocabulary tag when there is one, else de/het = noun, -en = verb, the rest adjective or adverb
  const POS_TAGS = [['zelfstandig', 'noun'], ['werkwoord', 'verb'], ['bijvoeglijk', 'adj'], ['bijwoord', 'adj']];
  function posOf(tags) { const t = POS_TAGS.find(([tag]) => (tags || []).includes(tag)); return t ? t[1] : null; }
  const isMultiword = nl => !/^(de|het) /i.test(nl) && / /.test(nl.replace(/^zich /, ''));
  const wordKind = p => isMultiword(p.nl) ? 'phrase' : /^(de|het) /i.test(p.nl) ? 'noun' : p.pos || (/en$/.test(p.nl) ? 'verb' : 'adj');
  const KIND_ORDER = ['noun', 'verb', 'adj', 'phrase'];
  const bareWord = nl => nl.replace(/^(de|het|een) /i, '').replace(/\s*\([^)]*\)/g, '').trim();
  // a verb with its past forms, as Op Niveau writes them: uitvinden (vond uit, uitgevonden). From the verb list,
  // or a separable verb built on a verb from the list (uit + vinden). Nothing when we do not know them for sure
  const PREP_EN = {};
  const PAST = {}; // the past forms of the vocabulary verbs that are not in the verb list (data/grammar-games.json past_forms)
  function withPast(nl) {
    { const z = /^zich (\S+en)$/.exec(nl); if (z) { const w = withPast(z[1]); return w === z[1] ? nl : 'zich ' + w; } } // zich haasten (haastte, gehaast)
    if (/\(/.test(nl) || /\s/.test(nl) || !/en$/.test(nl)) return nl;
    if (PAST[nl]) return nl + ' (' + PAST[nl] + ')';
    const v = VERB_BY_INF[nl];
    if (v && v.imp_s && v.pp) return nl + ' (' + v.imp_s + ', ' + v.pp + ')';
    const prt = [...SEP, 'rond'].filter(x => !['voor', 'door', 'over', 'onder', 'om', 'tegen', 'in'].includes(x)).find(x => nl.startsWith(x) && VERB_BY_INF[nl.slice(x.length)]), b = prt && VERB_BY_INF[nl.slice(prt.length)];
    if (b && b.imp_s && b.pp) return nl + ' (' + b.imp_s + ' ' + prt + ', ' + prt + b.pp + ')';
    // an inseparable prefix on a verb from the list (be + slaan: besloeg, beslagen; ver + leiden: verleidde, verleid)
    const ins = [...INSEP, 'mis'].filter(x => x !== 'ge').find(x => nl.startsWith(x) && VERB_BY_INF[nl.slice(x.length)]), c = ins && VERB_BY_INF[nl.slice(ins.length)];
    if (c && c.imp_s && c.pp && /^ge/.test(c.pp)) return nl + ' (' + ins + c.imp_s + ', ' + ins + c.pp.replace(/^ge/, '') + ')';
    return nl;
  }
  const reEsc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function gapped(example, word) {
    const m = new RegExp('(^|[^\\p{L}])(' + reEsc(word) + ')(?![\\p{L}])', 'iu').exec(example || '');
    return m ? { q: esc(example.slice(0, m.index + m[1].length)) + '___' + esc(example.slice(m.index + m[0].length)), surface: m[2] } : null;
  }
  // How alike two entries are. Words: a shared stem at the end (aan-kijken / op-kijken) or a shared start (ver-dienen / ver-delen).
  // Phrases: shared content words (op de hoogte zijn / op de hoogte houden). 0 = not alike.
  const STOP = new Set('de het een iets iemand zich zijn je ik je het is in op aan van met voor te en of er dat die daar dan wat'.split(' '));
  // the content words of a phrase; niet / geen only count when asked (they make agree / disagree different, not alike)
  const content = (t, neg) => bareWord(t).toLowerCase().split(/[^\p{L}]+/u).filter(w => (neg && /^(niet|geen)$/.test(w)) || (w.length > 2 && !STOP.has(w) && !/^(niet|geen)$/.test(w)));
  function looksAlike(a, b) {
    if (isMultiword(a)) { const bw = new Set(content(b)); return content(a).filter(w => bw.has(w)).length * 4; }
    a = bareWord(a).toLowerCase(); b = bareWord(b).toLowerCase();
    let suf = 0, pre = 0;
    while (suf < a.length && suf < b.length && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
    while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
    return (suf >= 5 ? suf * 2 : 0) + (pre >= 4 ? pre : 0);
  }
  // use: { nl: { use: how it goes in a sentence, lit: the literal meaning } } (html), grammar-games.json phrase_use
  // the meaning words of an English gloss: two look-alikes that share one probably mean the same, so both would be right
  const EN_STOP = new Set('something someone somebody about with that this from have into your their them they what when there make take'.split(' '));
  const meaningWords = en => new Set(String(en || '').toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3 && !EN_STOP.has(w)));
  // the vocabulary note as bullet points: one per sentence or per ';' part, without the chapter label (Op Niveau H1, H4.)
  const noteSource = n => { let t = String(n || '').replace(/^\s*Op Niveau\s*H\d+(?:\s*(?:en|&)\s*H?\d+)?\s*(?:\([^()]*?(?:,?\s*r\.\s*\d+)?(?:\)|\.)\s*)?\.?\s*/i, '');
    if ((t.match(/\)/g) || []).length > (t.match(/\(/g) || []).length) t = t.replace(/\)\s*$/, ''); // the tag's bracket closed at the end
    return t.trim(); };
  // no word-type labels (Adverb, Bijwoord, Conjunction): the meaning and the use say more. A label with more after it keeps the rest
  // (Bijwoord, formeel: Formeel. Bijvoeglijk: decisive: decisive). Onderschikkend says the word order: werkwoord naar het einde
  const POS = '(?:adverb(?: of time)?|noun|verb|adjective|conjunction|preposition|pronoun|bijwoord(?:elijk)?|bijvoeglijk(?: naamwoord)?|voegwoord|zelfstandig naamwoord)';
  const POS_ONLY = new RegExp('^' + POS + '(?:\\s*(?:en|/|,)\\s*' + POS + ')*(?:\\s*\\((?:onderschikkend|nevenschikkend)\\))?$', 'i');
  const POS_LEAD = new RegExp('^' + POS + '(?:\\s*(?:en|/)\\s*' + POS + ')*\\s*[,:]\\s*(?=\\S)', 'i');
  const noteBullets = n => {
    const out = noteSource(n).split(/(?<=\.)\s+(?=[A-Z(])|;\s+/).map(t => t.trim().replace(/\.$/, '')).filter(Boolean);
    const sub = out.some(t => /^conjunction \(onderschikkend\)$/i.test(t)) && !out.some(t => /einde|end\b/i.test(t));
    const res = out.filter(t => !POS_ONLY.test(t)).map(t => { const r = t.replace(POS_LEAD, ''); return r === t ? t : r.charAt(0).toUpperCase() + r.slice(1); });
    return sub ? ['Werkwoord naar het einde', ...res] : res;
  };
  // the example sentence with the word (every part of it: nam ... waar) hidden, as a clue when the word is asked from the English
  // an example of several lines: the question shows only the line with the hidden word (the other lines would give it away)
  function hiddenIn(p, verbs) {
    const lines = String(p.example || '').split('\n');
    // a phrase: each of its words found in the sentence (also conjugated, split or as ervan), so the sentence is Dutch with gaps
    if (/\s|\//.test(String(p.nl || '').replace(/\([^)]*\)/g, '').replace(/^(de|het|zich) /i, '').trim())) {
      for (const l of lines) { const h = phraseGap(p.nl, l, verbs); if (h) return lines.length < 2 ? giveAwayCut(h) : h; }
      return null;
    }
    // one word: also split (stelt ... tentoon) or another form (grove, gehalveerd)
    if (lines.length < 2) return giveAwayCut(wholePhrase(p, hiddenIn1(p, verbs) || hiddenFuzzy(p, verbs)) || phraseGap(p.nl, lines[0], verbs));
    for (const l of lines) { const q = Object.assign({}, p, { example: l }), h = wholePhrase(q, hiddenIn1(q, verbs) || hiddenFuzzy(q, verbs)) || phraseGap(p.nl, l, verbs); if (h) return h; }
    return null;
  }
  // the phrase as you could find it in a sentence: with a slash, each choice (in de war raken / zijn: in de war zijn too)
  function phraseVariants(nl) {
    let base = String(nl || '').replace(/\([^)]*\)/g, ' ');
    if (/^\s*[\p{L}-]+\s*,\s*[\p{L}-]+\s*$/u.test(base)) base = base.replace(',', ' / '); // niettemin, desalniettemin: two choices
    base = base.replace(/\.\.\.|…|[!?.,:;]/g, ' ').replace(/\s+/g, ' ').trim();
    const segs = base.split(/\s*\/\s*/).map(x => x.split(' ').filter(Boolean)).filter(x => x.length);
    if (segs.length < 2) return segs;
    const out = [], first = segs[0], last = segs[segs.length - 1];
    for (let k = 1; k <= Math.min(3, first.length); k++) {
      const head = first.slice(0, first.length - k), tail = last.slice(k);
      out.push([...first, ...tail]);
      segs.slice(1).forEach(sg => out.push([...head, ...sg.slice(0, k), ...tail]));
    }
    if (first.length <= 2) segs.forEach(sg => out.push(sg)); // weleens / wel eens: each whole choice as well (not mee alone from dat viel me op / mee)
    return out;
  }
  // words that stand for any person or thing, and articles: hidden when they stand next to the phrase, else not needed
  const PG_OPT = new Set(['de', 'het', 'een', 'iets', 'iemand', 'ergens', 'zich', 'je', 'jezelf', 'zichzelf', 'ze', 'er', 'mijn', 'me', 'jouw', 'a', 'b']);
  const noAcc = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function phraseGap(nl, ex, verbs) {
    if (!ex || /<|___|\s\/\s/.test(ex)) return null;
    const toks = [...ex.matchAll(/[\p{L}'’]+/gu)].map(m => ({ w: m[0], lw: noAcc(m[0].toLowerCase()), at: m.index }));
    const lex = typeof VLEX !== 'undefined' && VLEX.ready ? VLEX : null;
    const infsOf = x => { const out = new Set(); if (lex) { const f = lex.fin.get(x); if (f) f.infs.forEach(v => out.add(v)); const pi = lex.ppInf.get(x); if (pi) out.add(pi); } return out; };
    const formCache = new Map();
    const formsOf = inf => formCache.get(inf) || formCache.set(inf, new Set([inf, ...verbForms(inf, verbs || [])].filter(Boolean).map(f => String(f).toLowerCase()))).get(inf);
    // x is a form of the verb inf (also as an adjective: aangeleerde), or x and w are forms of one verb (is / zijn / was)
    const verbHit = (inf, x) => { if (x === inf) return true; const y = x.replace(/e$/, '');
      if (infsOf(x).has(inf) || infsOf(y).has(inf)) return true; if (/n$/.test(inf) && (formsOf(inf).has(x) || formsOf(inf).has(y))) return true;
      const a = infsOf(inf); if (a.size) { const b = infsOf(x); for (const v of a) if (b.has(v)) return true; } return false; };
    const adjHit = (w, x) => [w + 'e', w + w.slice(-1) + 'e', w.replace(/([aeiou])\1([^aeiou])$/, '$1$2') + 'e', w.replace(/f$/, 'v') + 'e', w.replace(/s$/, 'z') + 'e'].includes(x);
    for (const words0 of phraseVariants(nl)) {
      const words = words0.map(w => noAcc(w.toLowerCase()));
      const used = new Set(); let ok = true;
      const take = i => used.add(i);
      const isV = w => /n$/.test(w) && lex && lex.inf.has(w);
      // the words that are not verbs first; then each word the hit nearest to what is already found (Ga iets doen wat geen beroep doet op)
      const req = words.filter((w, k) => !PG_OPT.has(w) && !(w === 'zijn' && k + 1 < words.length && !isV(words[k + 1]) && words.length > 2 && k === 0)).sort((a, b) => !toks.some(t => t.lw === a) - !toks.some(t => t.lw === b) || isV(a) - isV(b)); // words that stand in the sentence as they are first
      if (!req.length) continue;
      const near = f => { const hits = toks.map((t, k) => !used.has(k) && f(t, k) ? k : -1).filter(k => k >= 0); if (!hits.length) return -1; if (!used.size) return hits[0];
        const dist = k => Math.min(...[...used].map(u => Math.abs(u - k))); return hits.sort((a, b) => dist(a) - dist(b))[0]; };
      for (const w of req) {
        let i = near(t => t.lw === w); if (i >= 0) { take(i); continue; }
        i = near(t => (/n$/.test(w) || lex && lex.fin.has(w)) && verbHit(w, t.lw) || adjHit(w, t.lw));
        if (i >= 0) { take(i); continue; }
        if (w === 'mee') { i = near(t => t.lw === 'met'); if (i >= 0) { take(i); continue; } }
        if (PREPS.includes(w)) { i = near(t => /^(er|daar|waar|hier)/.test(t.lw) && t.lw.replace(/^(er|daar|waar|hier)/, '') === (w === 'met' ? 'mee' : w)); if (i >= 0) { take(i); continue; } }
        // erover, ervan: er ... over
        const ep = /^(er|daar)(\p{L}+)$/u.exec(w);
        if (ep && PREPS.includes(ep[2])) { i = near(t => t.lw === ep[2]); if (i >= 0) { take(i); const q = near(t => t.lw === ep[1]); if (q >= 0) take(q); continue; } }
        if (/n$/.test(w)) {
          // a split verb, any first part: stelt ... tentoon, op te slaan, veiliggesteld, ingediend, onderbroken
          let done = false;
          for (let cut = 2; cut <= w.length - 4 && !done; cut++) {
            const pre = w.slice(0, cut), rest = w.slice(cut);
            if (!/[aeiou][^aeiou]*n$/.test(rest) || rest.length < 4) continue;
            i = near(t => t.lw.startsWith(pre) && t.lw.length > pre.length && (verbHit(rest, t.lw.slice(pre.length)) || verbHit(rest, t.lw.slice(pre.length).replace(/^ge/, '')) || verbHit(rest, 'ge' + t.lw.slice(pre.length))));
            if (i >= 0) { take(i); done = true; break; }
            i = near(t => verbHit(rest, t.lw));
            const q = i >= 0 ? toks.findIndex((t, k) => !used.has(k) && k !== i && t.lw === pre) : -1;
            if (i >= 0 && q >= 0) { take(i); take(q); done = true; }
          }
          if (done) continue;
          // last try: the same start (4 letters or more), also with ge- or a double vowel (beoog, gehalveerd)
          const nd = x => x.replace(/([aeiou])\1/g, '$1'), stem = nd(w.slice(0, Math.max(4, w.length - 3)));
          i = near(t => t.lw.length >= 4 && (nd(t.lw).startsWith(stem) || nd(t.lw.replace(/^ge/, '')).startsWith(stem))); if (i >= 0) { take(i); continue; }
        }
        ok = false; break;
      }
      if (!ok) continue;
      // articles and stand-ins of the phrase right next to a hidden word are part of it (de, er, zich)
      words.filter(w => PG_OPT.has(w) && !/^[ab]$/.test(w)).forEach(w => {
        const i = toks.findIndex((t, k) => !used.has(k) && t.lw === w && [...used].some(u => Math.abs(u - k) <= 1));
        if (i >= 0) used.add(i);
      });
      let out = '', at = 0;
      [...used].sort((a, b) => a - b).forEach(k => { const t = toks[k]; out += esc(ex.slice(at, t.at)) + hideSpan(t.w); at = t.at + t.w.length; });
      return out + esc(ex.slice(at));
    }
    return null;
  }
  // A phrase is picked as a whole, so the sentence may not show any of its words next to the gaps (Het ___ dat: het and dat
  // twice). Each word of the phrase must be hidden; a leftover next to a gap is hidden too, else no gap sentence.
  // Words in brackets are optional, and iets / iemand / zich / je stand for other words.
  const STAND_IN = new Set(['iets', 'iemand', 'zich', 'ergens', 'jezelf', 'zichzelf']);
  function wholePhrase(p, h) {
    const raw = String(p.nl || '').replace(/\([^)]*\)/g, ' ').trim();
    if (!h || !/\s/.test(raw.replace(/^(de|het) (?=\S+$)/i, ''))) return h; // one word (also de kat): nothing to check
    const need = raw.replace(/\.\.\.|…|[!?.,]|\+[^)]*/g, ' ').toLowerCase().split(/\s+/).filter(w => /\p{L}/u.test(w) && !STAND_IN.has(w));
    const parts = h.split(/(<span class="q-hide"[^>]*><\/span>)/);
    const seq = [];
    parts.forEach((pt, pi) => {
      if (/^<span class="q-hide"/.test(pt)) { seq.push({ hide: true, w: (/data-w="([^"]*)"/.exec(pt) || [])[1] || '', pi }); return; }
      for (const m of pt.matchAll(/&[#\w]+;|[\p{L}'’-]+/gu)) if (!/^&/.test(m[0])) seq.push({ hide: false, w: m[0], pi, at: m.index });
    });
    const lex = typeof VLEX !== 'undefined' && VLEX.ready ? VLEX : null;
    const sat = (req, x) => { x = x.toLowerCase(); if (x === req) return true; if (lex) { const f = lex.fin.get(x); if (f && f.infs.has(req) || lex.ppInf.get(x) === req) return true; }
      return /en$/.test(req) && x.length >= 3 && (x.slice(0, 3) === req.slice(0, 3) || req.endsWith(x.replace(/(t|de|te|den|ten)$/, '')) && x.length >= 4); };
    const used = new Set();
    for (const req of need) {
      const hit = seq.findIndex((t, k) => t.hide && !used.has(k) && sat(req, t.w));
      if (hit >= 0) { used.add(hit); continue; }
      // visible next to a gap (within 3 words): hide it as well
      // (also a verb form: drukken / drukten); the closest one to a gap, so a second de elsewhere stays
      const gaps = seq.map((t, k) => t.hide ? k : -1).filter(k => k >= 0);
      let near = -1, best = 4;
      seq.forEach((t, k) => { if (t.hide || !sat(req, t.w)) return; const dist = Math.min(...gaps.map(g => Math.abs(g - k))); if (dist < best) { best = dist; near = k; } });
      if (near < 0) return null;
      seq[near].hide = true; seq[near].fresh = true; used.add(near);
    }
    if (!seq.some(t => t.fresh)) return h;
    // rebuild: the visible text with the newly hidden words turned into gaps
    const fresh = new Map();
    seq.filter(t => t.fresh).forEach(t => { (fresh.get(t.pi) || fresh.set(t.pi, []).get(t.pi)).push(t); });
    return parts.map((pt, pi) => {
      const f = fresh.get(pi); if (!f) return pt;
      let out = '', i = 0;
      f.sort((a, b) => a.at - b.at).forEach(t => { out += pt.slice(i, t.at) + hideSpan(t.w); i = t.at + t.w.length; });
      return out + pt.slice(i);
    }).join('');
  }
  // two sentences on one line where the other one holds the hidden word too (Heb je ___ geslapen? Ik haalde een voldoende.): keep only the sentence with the gap
  function giveAwayCut(h) {
    if (!h) return h;
    const hid = [...h.matchAll(/data-w="([^"]*)"/g)].map(m => m[1].toLowerCase()).filter(w => w.length >= 3);
    const rest = h.replace(/<span class="q-hide"[^>]*><\/span>/g, ' ').replace(/<[^>]+>/g, ' ').toLowerCase();
    if (!hid.some(w => new RegExp('(^|[^\\p{L}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^\\p{L}]|$)', 'u').test(rest))) return h;
    const parts = h.split(/(?<=[.!?])\s+(?=[A-Z\u00C0-\u017F<])/);
    return parts.find(x => x.includes('q-hide')) || h;
  }
  // last try: find each main word of the phrase in the sentence, also conjugated or split (iets voordoen: deed ... voor),
  // and hide them all; only when every main word is found (else the question shows the English sentence)
  const SKIP_W = new Set(['iets', 'iemand', 'zich', 'ergens', 'de', 'het', 'een', 'er', 'je', 'jezelf', 'zichzelf', 'elkaar']);
  function hiddenFuzzy(p, verbs) {
    const ex = p.example;
    if (!ex || /<|___/.test(ex)) return null;
    const words = bareWord(p.nl).replace(/[()]|\.\.\.|…|[!?.,]/g, ' ').split(/[\s/]+/).filter(w => w.length >= 3 && !SKIP_W.has(w.toLowerCase()) && !PREPS.includes(w.toLowerCase()));
    if (!words.length) return null;
    const toks = [...ex.matchAll(/\p{L}+/gu)].map(m => ({ w: m[0], lw: m[0].toLowerCase(), at: m.index, used: false }));
    for (const w of words) {
      const lw = w.toLowerCase();
      const pt = /en$/.test(lw) ? PARTICLES.filter(x => lw.startsWith(x) && lw.length - x.length >= 4).sort((a, b) => b.length - a.length)[0] : null;
      const base = pt ? lw.slice(pt.length) : lw;
      const forms = new Set([lw, base].concat(/en$/.test(base) ? verbForms(base, verbs || []) : []).map(f => String(f).toLowerCase()));
      if (pt) [...forms].forEach(f => forms.add(pt + f));
      const stem = lw.slice(0, Math.max(4, lw.length - 3));
      const t = toks.find(t => !t.used && (forms.has(t.lw) || t.lw.startsWith(stem)));
      if (!t) return null;
      t.used = true;
      if (pt && !t.lw.startsWith(pt)) { const q = toks.find(x => !x.used && x.at > t.at && x.lw === pt); if (q) q.used = true; }
    }
    let out = '', i = 0;
    toks.filter(t => t.used).forEach(t => { out += esc(ex.slice(i, t.at)) + hideSpan(t.w); i = t.at + t.w.length; });
    return out + esc(ex.slice(i));
  }
  function hiddenIn1(p, verbs) {
    const ex = p.example;
    if (!ex || /<|___|\s\/\s/.test(ex)) return null;
    for (const c of typeForms(p, verbs || [])) {
      const ms = [...ex.matchAll(reWord(c.f))];
      if (ms.length !== 1) continue;
      const m = ms[0], at = m.index + m[1].length;
      let rest = ex.slice(at + m[2].length);
      if (c.after) {
        const am = [...rest.matchAll(reWord(c.after))];
        if (am.length !== 1) continue;
        const b = am[0].index + am[0][1].length;
        rest = rest.slice(0, b) + '\u0001' + rest.slice(b + am[0][2].length);
      }
      if (c.multi) break; // a phrase: hide all its words, below
      const words = [m[2]].concat(c.after ? [c.after] : []);
      let k = 0;
      return esc(ex.slice(0, at) + '\u0001' + rest).replace(/\u0001/g, () => hideSpan(words[k++]));
    }
    // a phrase (zich iets voor de geest halen): each of its own words, in the order they come in the sentence
    const own = bareWord(p.nl).replace(/\.\.\.|…|[!?.,]/g, ' ').trim().split(/\s+/).filter(w => w && !/^(zich|iets|iemand|een)$/i.test(w));
    if (own.length < 2) return null;
    let out = '', rest = ex, hid = 0;
    for (const w of own) {
      const m = reWord(w).exec(rest);
      if (!m) continue;
      const at = m.index + m[1].length;
      out += esc(rest.slice(0, at)) + hideSpan(m[2]); rest = rest.slice(at + m[2].length); hid++;
    }
    return hid === own.length ? out + esc(rest) : null; // every word of the phrase, or the sentence would show half of it
  }
  // a hidden word: a blank line in the question; the answer card shows the word in it (data-w, see games.css)
  const hideSpan = w => '<span class="q-hide" data-w="' + esc(w) + '" aria-label="leeg"></span>';
  // Op Niveau marks each word: vet = among the 2000 most frequent words, cursief = 2000 to 5000, normaal = rarer
  const FREQ = { vet: 'top 2000', cursief: '2000 tot 5000', normaal: 'boven 5000' };
  const freqWord = p => '<b class="fq-w fq-' + (p.freq || 'none') + '">' + esc(p.nl) + '</b>';
  const freqTag = p => p.receptief ? ' <span class="fq-tag fq-rec">receptief: alleen herkennen</span>' : p.freq ? ' <span class="fq-tag fq-' + p.freq + '">' + FREQ[p.freq] + '</span>' : '';
  // Het verschil: the look-alike words of a question side by side, each with how you use it and an example (NL, then the English).
  // A hand-written set (woord_verschil in grammar-games.json: pattern + examples) wins; else each word's first example sentence.
  const ENT = { eacute: 'é', euml: 'ë', iuml: 'ï', ouml: 'ö', egrave: 'è', ecirc: 'ê', aacute: 'á', amp: '&', middot: '·', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', nbsp: ' ' };
  const plainText = t => String(t || '').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&(\w+);/g, (m, n) => ENT[n] || m).trim();
  const splitEx = t => plainText(t).split(/\n|\s+\/\s+/).map(x => x.trim()).filter(Boolean);
  function vsHtml(words, vsSets) {
    const v = vsRows(words, vsSets);
    if (!v) return '';
    return '<div class="x-use x-vs"><span class="x-use-h">Het verschil:</span>' + v.rows.map(r => '<div class="vs-row"><b>' + esc(r.w) + '</b> ' + esc(r.pat || '') +
      r.ex.map(e => '<br>' + esc(e[0]) + (e[1] ? ' <i>(' + esc(e[1]) + ')</i>' : '')).join('') + '</div>').join('') + (v.note ? '<div class="vs-row vs-note">' + esc(v.note) + '</div>' : '') + '</div>';
  }
  // the rows of Het verschil: { rows: [{ w, m, pat, ex: [[nl, en]] }], note } or null (fewer than two words)
  function vsRows(words, vsSets) {
    const low = t => String(t || '').toLowerCase();
    const hits = (x, nl) => (x.m || [x.w]).some(m => low(m) === low(nl));
    const sets = vsSets || [], p = words[0];
    // the answer is in a hand-written set: that set. Else each word on screen, with its hand-written line when it has one
    const set = sets.find(st => st.words.some(x => hits(x, p.nl)));
    const handRow = w => { for (const st of sets) { const x = st.words.find(y => hits(y, w.nl)); if (x) return x; } return null; };
    const rows = set ? set.words.map(x => ({ w: x.w, m: x.m, pat: x.pat, ex: x.ex || [] })) : words.map(w => {
      const h = handRow(w); if (h) return { w: h.w, m: h.m, pat: h.pat, ex: h.ex || [] };
      const nl = splitEx(w.example), en = splitEx(w.exampleEn);
      return nl.length ? { w: w.nl, pat: '= ' + (w.enShort || w.en), ex: [[nl[0], nl.length === en.length ? en[0] : '']] } : null;
    }).filter(Boolean);
    return rows.length < 2 ? null : { rows, note: set && set.note || '' };
  }
  // How close another entry is as a wrong option: look-alike first, then the same shape and size, so the options
  // look like real competitors (anders kom je niet vooruit vs daar kom je ver mee, not vs op zich). Only entries from the list.
  const FUNC_W = new Set(['je', 'jij', 'ik', 'het', 'er', 'niet', 'geen', 'zich', 'iets', 'iemand', 'wel', 'maar', 'dan', 'dat', 'zo', 'nog', 'al', 'op', 'aan', 'in', 'uit', 'van', 'met', 'voor', 'over', 'te']);
  const phraseShape = t => {
    const w = bareWord(t).toLowerCase().split(/\s+/), lex = typeof VLEX !== 'undefined' && VLEX.ready ? VLEX : null;
    // a verb expression: an infinitive at the end, or before a last preposition (de voorkeur geven aan)
    const last = w[w.length - 1], verbAt = lex && (lex.inf.has(last) || PREPS.includes(last) && w.length >= 2 && lex.inf.has(w[w.length - 2]));
    if (verbAt && !w.some(x => /^(ik|je|jij|hij|ze|we|u)$/.test(x))) return 'inf';
    if (/^(de|het|een)$/.test(w[0])) return 'np';
    if (w.some(x => /^(ik|je|jij|hij|zij|ze|we|wij|u|het|dat|dit)$/.test(x)) && lex && w.some(x => { const f = lex.fin.get(x); return f && [...f.kinds].some(k => k !== 'en'); })) return 'clause';
    if (PREPS.includes(w[0])) return 'pp';
    return 'other';
  };
  const chapterTag = o => (o.tags || []).find(t => /^op-niveau-h\d+$/.test(t)) || '';
  // Linking words by what they do: the hardest wrong options do the same job (vandaar dat: daardoor, dus, zodat), never
  // hoe ... hoe. Its class says the word order after it: sub = bijzin (verb at the end), adv = inversie, co = normal order.
  const CONN = {};
  [['reden', 'sub', 'omdat doordat aangezien daar nu'], ['reden', 'co', 'want'], ['reden', 'adv', 'immers namelijk'], ['reden', 'prep', 'vanwege dankzij door wegens'],
   ['gevolg', 'adv', 'daarom daardoor dus zodoende derhalve vandaar dientengevolge'], ['gevolg', 'sub', 'zodat waardoor vandaar-dat'],
   ['tegenstelling', 'co', 'maar'], ['tegenstelling', 'adv', 'echter toch desondanks desalniettemin daarentegen niettemin integendeel nochtans'],
   ['tegenstelling', 'sub', 'hoewel alhoewel ofschoon terwijl'], ['tegenstelling', 'prep', 'ondanks'],
   ['tijd', 'sub', 'zodra nadat voordat totdat toen sinds sinds-dat wanneer zolang terwijl'], ['tijd', 'prep', 'tot voor na tijdens'], ['tijd', 'adv', 'daarna vervolgens ondertussen intussen eerst toen daarvoor inmiddels uiteindelijk'],
   ['voorwaarde', 'sub', 'als indien tenzij mits zolang ingeval stel-dat'], ['voorwaarde', 'adv', 'anders'],
   ['toevoeging', 'adv', 'bovendien daarnaast verder ook eveneens tevens evenmin'], ['toevoeging', 'pair', 'niet-alleen zowel'],
   ['keuze', 'pair', 'ofwel noch hetzij'], ['vergelijking', 'sub', 'naarmate zoals alsof'], ['vergelijking', 'pair', 'hoe'],
   ['uitleg', 'adv', 'bijvoorbeeld namelijk oftewel met-andere-woorden dat-wil-zeggen'], ['samenvatting', 'adv', 'kortom concluderend samenvattend al-met-al tot-slot ten-slotte'],
   ['terzijde', 'adv', 'overigens trouwens']].forEach(([g, c, ws]) => ws.split(' ').forEach(w => { const k = w.replace(/-/g, ' '); if (!CONN[k]) CONN[k] = { g, c }; }));
  const CONN_NEAR = { reden: 'gevolg', gevolg: 'reden', tegenstelling: 'voorwaarde', voorwaarde: 'tijd', tijd: 'voorwaarde', toevoeging: 'uitleg', uitleg: 'samenvatting', samenvatting: 'gevolg', keuze: 'toevoeging', vergelijking: 'tijd' };
  const connOf = nl => { const t = bareWord(nl).toLowerCase().replace(/\.\.\.|…|[(),]/g, ' ').split(/\s*\/\s*/)[0].replace(/\s+/g, ' ').trim();
    const w = t.split(/[ ,]+/);
    // hoe ... hoe, zowel ... als, vandaar dat: the first word; a different word after it (wel eens, anders gezegd) is not this linking word
    return CONN[t] || CONN[w.slice(0, 3).join(' ')] || CONN[w.slice(0, 2).join(' ')] || (w.length === 1 || w[1] === w[0] || /^(dat|als|maar)$/.test(w[1]) || CONN[w[1]] ? CONN[w[0]] : null) || null; };
  // tags that say what a word is about (gevoel, geld, verkeer), not its chapter or word type; a verb family (stellen-familie) counts most
  const TOPIC_SKIP = /^(op-niveau.*|werkwoord|bijvoeglijk|zelfstandig|formeel|informeel|scheidbaar|uitdrukking|dagelijks|voorzetsel|connector|signaalwoord|bijwoord|de-woord|het-woord|onregelmatig|receptief|idioom|schrijftaal|beeldspraak|wakker-in-paraguay|B1|B2|C1)$/;
  const topicTags = o => (o.tags || []).filter(t => !TOPIC_SKIP.test(t));
  const vsMates = (vsSets, nl) => { const l = String(nl).toLowerCase(), st = (vsSets || []).find(x => x.words.some(y => (y.m || [y.w]).some(m => m.toLowerCase() === l)));
    return st ? new Set(st.words.flatMap(y => (y.m || [y.w]).map(m => m.toLowerCase()))) : null; };
  // the wider bank the wrong options may also come from (real words only): linking words, verb families and the Het verschil sets
  let OPT_BANK = null;
  const optNorm = nl => bareWord(nl).toLowerCase().replace(/\.\.\.|…/g, '').replace(/\s+/g, ' ').trim(); // vandaar dat... = vandaar dat
  function optBank(d) {
    if (OPT_BANK || !d || !d.vocab) return OPT_BANK || [];
    const mates = new Set(((d.gram || {}).woord_verschil || []).flatMap(st => st.words.flatMap(y => (y.m || [y.w]).map(m => m.toLowerCase()))));
    OPT_BANK = [...pairItems(d.vocab, v => v.en && (connOf(v.nl) || mates.has(v.nl.toLowerCase()) || (v.tags || []).some(t => /-familie$/.test(t)))),
      ...bankPairs(L(d.phrases).filter(x => x.cat === 'connectors'), 'phc')];
    return OPT_BANK;
  }
  // twins: a word and its look-alike with the other word order, the easiest to mix up (daarna / nadat, daarvoor / voordat)
  const TWIN_PAIRS = [['daarna', 'nadat'], ['daarvoor', 'voordat'], ['daardoor', 'doordat'], ['daarom', 'omdat'],
    ['nadat', 'na'], ['voordat', 'voor'], ['doordat', 'door'], ['totdat', 'tot'], ['ondertussen', 'terwijl'], ['intussen', 'terwijl'],
    ['desondanks', 'hoewel'], ['ondanks', 'hoewel'], ['zodat', 'daardoor'], ['waardoor', 'doordat'], ['toen', 'dan'], ['toen', 'wanneer'], ['dus', 'want']];
  // words that can replace each other in a sentence: never one of them as the wrong option for another
  const SYN_GROUPS = [['desondanks', 'desalniettemin', 'niettemin', 'toch', 'echter', 'nochtans', 'evengoed'], ['bovendien', 'daarnaast', 'ook', 'verder', 'tevens', 'eveneens'],
    ['trouwens', 'overigens'], ['echter', 'daarentegen'], ['tot slot', 'concluderend', 'kortom', 'samenvattend', 'al met al', 'ten slotte'], ['gesteld dat', 'aangenomen dat', 'stel dat', 'verondersteld dat'],
    ['intussen', 'ondertussen', 'inmiddels'], ['blijkbaar', 'kennelijk', 'klaarblijkelijk'], ['lekker', 'zalig', 'heerlijk'], ['dus', 'daarom', 'derhalve', 'dientengevolge'],
    ['omdat', 'doordat', 'aangezien'], ['indien', 'mits', 'als', 'wanneer', 'ingeval'], ['elkaar', 'mekaar'], ['antwoord', 'weerwoord'], ['kinderopvang', 'opvang']];
  const SYN = {};
  SYN_GROUPS.forEach(g => g.forEach(w => { SYN[w] = new Set([...(SYN[w] || []), ...g]); }));
  const synOf = (a, b) => { const x = bareWord(a).toLowerCase().replace(/[,.!?]/g, '').trim(), y = bareWord(b).toLowerCase().replace(/[,.!?]/g, '').trim(); return !!(SYN[x] && SYN[x].has(y)); };
  const TWINS = {};
  TWIN_PAIRS.forEach(([a, b]) => { (TWINS[a] = TWINS[a] || []).push(b); (TWINS[b] = TWINS[b] || []).push(a); });
  function closeness(p, o, kind, mates) {
    let sc = looksAlike(p.nl, o.nl) * 2;
    const ch = chapterTag(p); if (ch && ch === chapterTag(o)) sc += 2;
    // close in meaning beats close in form: the same Het verschil set, the same job as a linking word, the same verb family or topic
    if (mates && mates.has(bareWord(o.nl).toLowerCase())) sc += 15;
    const cp = connOf(p.nl), co = connOf(o.nl);
    if (cp && co) sc += cp.g === co.g ? 20 : CONN_NEAR[cp.g] === co.g || CONN_NEAR[co.g] === cp.g ? 8 : 0;
    else if (cp) sc -= 20; // a linking word with a word that is not one: too easy
    const tp = topicTags(p), to = new Set(topicTags(o));
    tp.forEach(t => { if (to.has(t)) sc += /-familie$/.test(t) ? 10 : 2; });
    if (cp && co) return sc; // a linking word: its shape (one word or more) does not matter
    if (kind === 'phrase') {
      // a question among statements (or the other way round) gives itself away: Weet je wat ik bedoel? for Ik sta er anders tegenover
      if (/\?\s*$/.test(p.nl) !== /\?\s*$/.test(o.nl)) sc -= 30;
      const a = bareWord(p.nl).toLowerCase().split(/\s+/), b = bareWord(o.nl).toLowerCase().split(/\s+/);
      if (phraseShape(p.nl) === phraseShape(o.nl)) sc += 6;
      sc -= 2 * Math.abs(a.length - b.length);
      const B = new Set(b); sc += 2 * a.filter(x => FUNC_W.has(x) && B.has(x)).length;
      const idi = x => (x.tags || []).some(t => /idioom|uitdrukking/.test(t)); if (idi(p) === idi(o)) sc += 1;
    } else {
      if (p.pos && p.pos === o.pos) sc += 3;
      if (kind === 'noun' && /^(de|het) /i.test(p.nl) && p.nl.split(' ')[0].toLowerCase() === o.nl.split(' ')[0].toLowerCase()) sc += 1;
      sc -= Math.abs(bareWord(p.nl).length - bareWord(o.nl).length) / 3;
    }
    return sc;
  }
  // a word that is the same in English (warm, tolerant, de norm) is no question; one spelled almost the same (creatief,
  // optimistisch) is typed straight away, so the spelling is the test and there is no choice that gives it away
  function cognate(p) {
    const nl = bareWord(String(p.nl || '')).toLowerCase();
    const ens = String(p.en || '').replace(/\([^)]*\)/g, ' ').toLowerCase().split(/[\/,;]/).map(e => e.trim().replace(/^(to|a|an|the)\s+/, '').trim()).filter(Boolean);
    if (ens.includes(nl)) return 'same';
    if (nl.length < 5 || /\s/.test(nl)) return null;
    const close = (a, b) => { // share of letters in the same order (longest common subsequence)
      const m = Array(b.length + 1).fill(0);
      for (const ch of a) { let prev = 0; for (let j = 1; j <= b.length; j++) { const t = m[j]; m[j] = ch === b[j - 1] ? prev + 1 : Math.max(m[j], m[j - 1]); prev = t; } }
      return 2 * m[b.length] / (a.length + b.length);
    };
    return ens.some(e => close(nl, e) >= 0.85) ? 'near' : null;
  }
  const TENSE_H = ['Nu (present)', 'Verleden tijd (past)', 'Voltooide tijd (perfect)'];
  function wordQuestions(pairs, use, verbs, vsSets) {
    const cog = new Map(pairs.map(p => [p, cognate(p)]));
    // the word in another form in its sentence (creatieve for creatief, bestaat ... uit): typed like Woorden typen, base and form
    const typedInSentence = (p, kind) => { if (!p.example) return null; let it;
      try { it = wordTypeItems([{ nl: p.nl, en: p.en, example: p.example, example_en: p.exampleEn, tags: p.tags || [], note: p.note }], verbs || [], () => true, 'wq', true)[0]; } catch (e) { it = null; }
      if (it) return Object.assign(it, { eng: 'typ', key: p.key, pair: p, rule: p.rule, order: KIND_ORDER.indexOf(kind) });
      const lg = looseGap(p, verbs); if (!lg) return null;
      const same = lg.surface.toLowerCase() === lg.base.toLowerCase(), form = /^\p{Lu}/u.test(lg.base) ? lg.surface : lg.surface.charAt(0).toLowerCase() + lg.surface.slice(1);
      return { kind: 'write', html: true, eng: 'typ', key: p.key, pair: p, rule: p.rule, order: KIND_ORDER.indexOf(kind), src: p.nl,
        q: lg.q.replace('___', '<span class="q-gap">___</span>') + ' <span class="q-br">(' + esc(String(p.enShort || p.en).split(' / ').slice(0, 2).join(' / ')) + ')</span>',
        fill: same ? undefined : lg.surface, a: same ? [lg.surface] : bothAnswers(lg.base, [form]), show: same ? lg.surface : lg.base + ', ' + form,
        en: lg.en, hint: same ? 'Welk Nederlands woord hoort op de lege plek? De betekenis staat tussen haakjes.' : BOTH_HINT,
        placeholder: same ? 'Typ je antwoord...' : 'basisvorm, vorm in de zin',
        x: '<ul class="x-list x-word"><li><b>' + esc(p.nl) + '</b> = ' + esc(p.en || '') + '</li>' + noteBullets(p.note).slice(0, 4).map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' };
    };
    return pairs.filter(p => cog.get(p) !== 'same').map(p => {
      const u = use && use[p.nl];
      if (u) { p.use = typeof u === 'string' ? u : u.use; p.lit = u.lit; }
      const kind = wordKind(p), w = bareWord(p.nl);
      // a linking word may get linking words of any shape (vandaar dat ...: daardoor); the wider bank adds real words of the same
      // job, set or family that this list lacks
      const conn = connOf(p.nl), mates = vsMates(vsSets, p.nl) || vsMates(vsSets, w);
      const fam = topicTags(p).filter(t => /-familie$/.test(t));
      const extra = (OPT_BANK || []).filter(o => conn ? connOf(o.nl) : mates && mates.has(bareWord(o.nl).toLowerCase()) || fam.some(t => (o.tags || []).includes(t)));
      const seenNl = new Set();
      const alike = [...pairs, ...extra].filter(o => o !== p && (wordKind(o) === kind || conn && connOf(o.nl)) && bareWord(o.nl).toLowerCase() !== w.toLowerCase()
        && !seenNl.has(optNorm(o.nl)) && seenNl.add(optNorm(o.nl)) && optNorm(o.nl) !== optNorm(p.nl));
      // the wrong options are look-alikes (a few of the most similar, in random order) when there are two; else words of the same kind
      const mine = meaningWords(p.en);
      // Same meaning (daarom and vandaar dat are both that's why) is never a wrong option, unless the Dutch sentence is on screen
      // and the word order after it differs: Ik had haast, ___ ik niet heb gebeld fits vandaar dat, not daarom (daarom heb ik)
      const gs = kind !== 'phrase' && gapped(String(p.example || '').split(/\n|(?<=[.!?])\s+(?=[A-Z])/)[0], w), inGap = gs && gs.surface.toLowerCase() === w.toLowerCase();
      const nlShown = inGap || conn && !!hiddenIn(p, verbs);
      const SHORT_EN = /\b(why|so|but|yet|if|thus|hence|therefore|also|too|after|before|until|while|unless|then|subsequently)\b/g;
      const SAME_EN = { why: 'therefore', thus: 'therefore', hence: 'therefore', subsequently: 'then' }; // that's why = hence = therefore
      const shortOf = en => new Set((String(en || '').toLowerCase().replace(/'s\b/g, ' is').match(SHORT_EN) || []).map(x => SAME_EN[x] || x));
      const myShort = shortOf(p.en);
      const sameMeaning = o => [...meaningWords(o.en)].some(x => mine.has(x)) || conn && connOf(o.nl) && [...shortOf(o.en)].some(x => myShort.has(x));
      // reden and gevolg words are near synonyms among themselves (dus, daardoor, daarom): one of the same group only with another word order
      const nearSyn = o => { const c = conn && connOf(o.nl); return c && c.g === conn.g && /^(reden|gevolg)$/.test(c.g); };
      const okMeaning = o => { if (!sameMeaning(o) && !nearSyn(o)) return true; const c = conn && connOf(o.nl); return !!(nlShown && c && c.c !== conn.c && conn.c !== 'pair' && c.c !== 'pair'); };
      // a phrase inside another (dat valt mee / daar valt het mee) is the same expression, not a look-alike
      const neg = t => content(t, true).some(w => /^(niet|geen)$/.test(w));
      const within = (a, b) => { if (neg(a) !== neg(b)) return false; const B = new Set(content(b, true)); const A = content(a, true); return A.length > 0 && A.every(w => B.has(w)); };
      // every candidate ranked by closeness; the wrong options come from the closest few (in random order, so it varies)
      const scored = shuffle(alike).filter(o => okMeaning(o) && !(kind === 'phrase' && (within(p.nl, o.nl) || within(o.nl, p.nl))))
        .map(o => ({ o, s: closeness(p, o, kind, mates) })).sort((x, y) => y.s - x.s);
      const bar = scored.length > 1 ? scored[1].s - 2 : -Infinity; // only options about as close as the second best
      const others = shuffle(scored.filter(x => x.s >= bar).slice(0, 4).map(x => x.o));
      const firstSentence = ex => { const parts = String(ex || '').replace(/<(?!br\b)[^>]+>/gi, '').split(/<br\s*\/?>|\n|\s+\/\s+|(?<=[.!?])\s+(?=[A-Z])/); return parts.find(x => gapped(x, w)) || parts[0]; }; // one sentence, so a second one cannot give the word away
      // A word is a calm choice in normal play (grad: no timer) and typed in Zwaar (it.typed: in its example sentence, or from the English)
      // the explanation in parts: what it means, then the note one point per line (forms, related words), then how you use it
      const x = '<ul class="x-list x-word"><li>' + freqWord(p) + ' = ' + esc(p.en) + freqTag(p) + '</li>' + (p.use ? '' : noteBullets(p.note).map(t => '<li>' + esc(t) + '</li>').join('')) + '</ul>' + useHtml(p);
      const g = kind !== 'phrase' && gapped(firstSentence(p.example), w);
      // asked from the English, the example sentence (and its English) goes under the answer, so you see the word in use
      const flat = t => String(t || '').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').trim();
      const exLine = p.example ? '<div class="x-use x-ex"><span class="x-use-h">In een zin:</span> ' + esc(flat(p.example)) + (p.exampleEn ? '<br><i>' + esc(flat(p.exampleEn)) + '</i>' : '') + '</div>' : '';
      const typed = g ? {
        kind: 'write', html: true, eng: 'typ', key: p.key, pair: p, rule: p.rule, order: KIND_ORDER.indexOf(kind),
        q: g.q.replace('___', '<span class="q-gap">___</span>') + ' <span class="q-br">(' + esc(p.enShort || p.en) + ')</span>',
        a: [g.surface], show: g.surface, x: x + ((vsSets || []).some(st => st.words.some(z => (z.m || [z.w]).some(m => m.toLowerCase() === p.nl.toLowerCase()))) ? vsHtml([p], vsSets) : ''), en: enShown(g.q, p.example, p.exampleEn),
        hint: 'Welk Nederlands woord hoort op de lege plek? De betekenis staat tussen haakjes.', placeholder: 'Typ je antwoord...',
      } : typedInSentence(p, kind) || Object.assign({}, p, { eng: 'typ', pair: p, x: x + exLine, order: KIND_ORDER.indexOf(kind) });
      if (cog.get(p) === 'near') return typed; // almost the same as the English: type it, spelling is the test
      // the wrong options: look-alikes first (the hardest), else other words of the same kind from the same list
      let pool = others;
      // its twin (daarna for nadat, voordat for daarvoor) is always one of the wrong options
      const twin = (TWINS[w.toLowerCase()] || []).map(t => alike.find(o => bareWord(o.nl).toLowerCase() === t && okMeaning(o))).find(Boolean); // the first twin listed first (daarna: nadat)
      if (twin) pool = [twin, ...pool.filter(o => o !== twin)];
      if (pool.length < 2) pool = shuffle(alike).filter(o => okMeaning(o) && !(kind === 'phrase' && (within(p.nl, o.nl) || within(o.nl, p.nl))));
      // in the sentence when the word stands there as it is (de gesp); a verb in another form (draagt) is asked from the English
      const inSentence = g && g.surface.toLowerCase() === w.toLowerCase();
      pool = pool.filter(o => !synOf(p.nl, o.nl)); // a word that fits just as well is no wrong option
      // two wrong options that mean the same (desondanks, desalniettemin): one is enough
      pool = pool.filter((o, k) => !pool.slice(0, k).some(q => { const A = meaningWords(q.en); return [...meaningWords(o.en)].some(x => A.has(x)); }));
      const pick2 = f => uniq(pool.map(f)).filter(t => t.toLowerCase() !== f(p).toLowerCase()).slice(0, 2);
      const wrong = inSentence ? pick2(o => bareWord(o.nl)) : pick2(o => o.nl);
      if (wrong.length < 2) return typed; // nothing to choose from: typing it is
      let q, a, o, ctx = null;
      if (inSentence) {
        const cap = /^\p{Lu}/u.test(g.surface), fit = t => cap ? t.charAt(0).toUpperCase() + t.slice(1) : t;
        a = g.surface; o = [a, ...wrong.map(fit)];
        q = g.q; // the English sentence under it underlines the word (enMark)
      } else {
        // a verb: every option with its past forms (vond uit, uitgevonden), so you learn those too
        const vf = kind === 'verb' || /^zich \S+en$/.test(p.nl) ? withPast : t => t; // zich haasten counts as a verb here
        a = vf(p.nl); o = [a, ...wrong.map(vf)];
        ctx = hiddenIn(p, verbs);
        // the Dutch sentence with the word hidden is the question (also for a verb: you pick the verb, the answer card shows
        // the form in the sentence), the English sentence underlines the word. No sentence: the English asks for the Dutch
        q = ctx ? ctx : '<span class="q-en">' + esc(p.enShort || p.en) + '</span> in het Nederlands: ___' +
          (ctx ? '<div class="q-ctx"><span class="q-ctx-h">In een zin:</span> ' + ctx + '</div>' : p.exampleEn ? '<div class="q-ctx"><span class="q-ctx-h">In een zin:</span> <i>' + esc(flat(p.exampleEn)) + '</i></div>' : '');
        // a verb with its three sentences: the same sentence nu, in de verleden tijd and in de voltooide tijd, each form a gap,
        // so you see bewaar, bewaarde and bewaard in use (the answer card fills in all three)
        const tn = vf === withPast && TENSES[p.nl.toLowerCase()];
        if (tn) {
          q = '<div class="q-tenses">' + tn.map(([nl, en], k) => '<div class="q-t"><span class="q-t-h">' + TENSE_H[k] + '</span><span class="q-t-nl">' +
            esc(nl).replace(/\]\] \[\[/g, ' ').replace(/\[\[(.+?)\]\]/g, (m, w) => hideSpan(w)) + '</span><i>' + esc(en) + '</i></div>').join('') + '</div>';
          ctx = 'tenses';
        }
      }
      // every option with its English (the table under the answer), from the words these options came from
      const enOf = t => { const l = t.replace(/\s*\([^)]*\)$/, '').toLowerCase(), m = [p, ...pool].find(z => z.nl.toLowerCase() === l || bareWord(z.nl).toLowerCase() === l); return m ? m.enShort || m.en : ''; };
      const gloss0 = o.map(t => [t, enOf(t) || GLOSS[glossKey(t)] || '']), gloss = gloss0.every(g => g[1]) ? gloss0 : undefined;
      // spell: the options show with letters missing; after the right pick you type the word in full (up to four words)
      // receptief: a word you only need to recognise, so no spelling step and it never turns into a typed question
      const target = inSentence ? a : bareWord(a), spell = !p.receptief && /\p{L}{4}/u.test(target) && target.split(/\s+/).length <= 4 ? target : null;
      // the look-alikes on screen (the wrong options that are words from this list), or the hand-written set this word is in
      const shown = [p, ...wrong.map(t => pool.find(z => z.nl.toLowerCase() === t.toLowerCase() || bareWord(z.nl).toLowerCase() === t.toLowerCase())).filter(Boolean)];
      // the answer table gets an example per option (from Het verschil, else the word's own first example), so Het verschil
      // would only say it again: then the table is all, and a hand-written note of the set stays under it
      const vr = vsRows(shown, vsSets);
      const exOf = t => {
        const l = bareWord(t.replace(/\s*\([^)]*\)$/, '')).toLowerCase(), r = vr && vr.rows.find(r => (r.m || [r.w]).some(m => bareWord(m).toLowerCase() === l) || bareWord(r.w).toLowerCase() === l);
        if (r && r.ex[0]) return r.ex[0];
        const m = [p, ...pool].find(z => z.nl.toLowerCase() === l || bareWord(z.nl).toLowerCase() === l), nl = m ? splitEx(m.example) : [], en = m ? splitEx(m.exampleEn) : [];
        return nl.length ? [nl[0], nl.length === en.length ? en[0] : ''] : null;
      };
      const exs = gloss ? o.map(exOf) : [];
      let vs;
      if (gloss && exs.every(Boolean)) { exs.forEach((e, k) => gloss[k].push(e)); vs = vr && vr.note ? '<div class="x-use x-vs"><div class="vs-row vs-note">' + esc(vr.note) + '</div></div>' : ''; }
      else vs = vsHtml(shown, vsSets);
      // typed later (after two right picks): the word as in the dictionary AND the form the sentence needs, with a comma
      // (je gezonde verstand gebruiken, gebruik je gezonde verstand). The three-tense verbs: only the infinitive
      const hidW = String(ctx && ctx !== 'tenses' ? q : '').match(/data-w="[^"]*"/g) || [];
      const form = hidW.map(m => m.slice(8, -1).replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')).join(' ');
      const base = bareWord(a);
      const form1 = /^\p{Lu}/u.test(base) ? form : form.charAt(0).toLowerCase() + form.slice(1); // Gebruik at the start of the sentence: gebruik
      const compound = !/\s/.test(form1) && form1.length > base.length + 3 && form1.toLowerCase().startsWith(base.toLowerCase()); // kolen in kolencentrales: no second form
      const both = form && !compound && !sameWords(form1, base) ? [base, form1] : null;
      return {
        both, typeHint: ctx === 'tenses' ? 'Typ het werkwoord in de basisvorm (de infinitief).' : '',
        kind: 'choice', grad: true, typed, spell, noPromote: p.receptief, key: p.key, q, o: shuffle(o), a, pair: p, rule: p.rule, order: KIND_ORDER.indexOf(kind),
        // the sentence is in the question (with the word hidden): the answer card fills it in and gives the English, no second copy
        x: (inSentence || ctx ? x : x + exLine) + vs, en: ctx === 'tenses' ? '' : inSentence || ctx ? enShown(inSentence ? g.q : ctx, p.example, p.exampleEn, inSentence ? '' : p.nl) : '', gloss,
        enMark: ctx !== 'tenses' && (inSentence || ctx) ? p.enShort || p.en : '', // underlined in the English sentence: the word you look for
      };
    });
  }
  // the English of only the sentence on screen: the example has two sentences and the question shows one
  // phrase: the word or phrase hidden in the sentence (its sentence is on screen too, as gaps)
  function enShown(shownHtml, nl, en, phrase) {
    en = String(en || ''); const split = t => String(t || '').split(/\n+|<br\s*\/?>|(?<=[.!?])\s+(?=[\p{Lu}"'(])/u).map(x => x.trim()).filter(Boolean);
    // line by line when the lines match (one English line may hold two sentences), else sentence by sentence
    const lines = t => String(t || '').split(/\n+|<br\s*\/?>/).map(x => x.trim()).filter(Boolean);
    nl = String(nl || '').replace(/<(?!br\b)[^>]+>/gi, ''); // bold and italic tags are no words
    let N = lines(nl), E = lines(en);
    if (phrase && N.length < 2) return en.replace(/<[^>]+>/g, ''); // a phrase hidden in a one-line example: the whole line is on screen
    if (N.length < 2 || N.length !== E.length) { N = split(nl); E = split(en); }
    if (N.length < 2 || N.length !== E.length) return en;
    const shown = String(shownHtml || '').replace(/<[^>]+>/g, ' ').toLowerCase(), ws = t => t.toLowerCase().match(/\p{L}+/gu) || [];
    const sw = new Set(ws(shown)); // whole words, not parts (te is not in nemen)
    const score = N.map(t => { const w = ws(t); return w.filter(x => sw.has(x)).length / (w.length || 1); });
    const pw = ws(String(phrase || '').replace(/\([^)]*\)/g, ' ')).filter(x => x.length > 2 && !/^(zich|het|een|der)$/.test(x));
    const hasPhrase = t => { const w = new Set(ws(t)); return pw.length > 0 && pw.filter(x => w.has(x)).length / pw.length >= 0.5; };
    const keep = E.filter((x, i) => score[i] > 0.5 || hasPhrase(N[i]));
    return keep.length ? keep.join(' ').replace(/<[^>]+>/g, '') : en;
  }
  const words = build => d => { optBank(d); return wordQuestions(build(d), d.gram.phrase_use, d.verbs, d.gram.woord_verschil); };
  // the memory hook: Letterlijk (the literal picture) or Onthoud het zo (word parts, a false friend, a link to English)
  const useHtml = p => (p.lit ? '<div class="x-use x-lit"><span class="x-use-h">' + (/^\s*Letterlijk:/i.test(p.lit) ? 'Letterlijk:' : 'Onthoud het zo:') + '</span> ' + p.lit.replace(/^\s*Letterlijk:\s*/i, '') + '</div>' : '') +
    (p.use ? '<div class="x-use"><span class="x-use-h">Zo gebruik je het:</span> ' + p.use + '</div>' : '');

  // B2 skills: typed sentences, dictation, speaking and reading
  const L = x => x || [];
  // Vervoegen: a sentence with a gap and the phrase in brackets (ik · ontkomen aan · imperfectum); type the conjugated part.
  // Played with the typ engine, so Hint (first letters, then half of each word) and the missing-words feedback come with it.
  function vervoegItems(list, prefix) {
    return L(list).map(it => ({
      kind: 'write', html: true, key: prefix + ':' + it.q + '|' + it.br,
      q: esc(it.q).replace('___', '<span class="q-gap">___</span>') + ' <span class="q-br">(' + esc(it.br) + ')</span>',
      a: it.a, show: it.show || it.a[0], x: it.x || '', en: it.en || '', rule: it.rule || null,
      hint: 'Typ wat er op de lege plek hoort, in de goede vorm en volgorde. Vast? Druk op Hint.', placeholder: 'Typ je antwoord...',
    }));
  }
  // Examenopdracht: a free B2 writing or speaking task, typed, with live help (engine opdracht)
  // each task also asks for 3 random words from the whole vocabulary list (new ones every round)
  // ---------- word order colours: persoonsvorm and the verbs at the end ----------
  // verbRoles(tokens) -> roles[] ('pv' | 'end' | ''), for the feedback answer. Built to be sure rather than complete:
  // when a clause is unclear (no persoonsvorm found) nothing in it is coloured.
  const VLEX = { fin: new Map(), inf: new Set(), pp: new Set(), ppInf: new Map(), sep: new Set(), ready: false };
  const VM_PART = ['op', 'af', 'aan', 'uit', 'in', 'mee', 'weg', 'terug', 'door', 'over', 'om', 'voor', 'na', 'toe', 'bij', 'neer', 'samen', 'vast', 'los', 'open', 'dicht', 'tegen', 'achter', 'langs', 'rond', 'mis', 'thuis', 'kapot', 'schoon', 'klaar', 'tevreden', 'teleur', 'stil', 'binnen', 'buiten', 'vrij', 'goed', 'fout', 'hard', 'kwijt', 'bekend', 'plaats', 'deel', 'les'];
  const VM_DET = new Set(['de', 'het', 'een', 'dit', 'deze', 'mijn', 'jouw', 'zijn', 'haar', 'onze', 'ons', 'hun', 'uw', 'elk', 'elke', 'ieder', 'iedere', 'geen', 'alle', 'enkele', 'sommige', 'welke', 'welk', "zo'n", 'veel', 'weinig', 'meer', 'minder', 'jullie']);
  const VM_SUBJ = new Set(['ik', 'jij', 'je', 'hij', 'zij', 'ze', 'wij', 'we', 'jullie', 'u', 'het', 'er', 'men', 'iemand', 'niemand', 'iedereen', 'dit', 'dat', 'die', 'alles', 'niets']);
  const VM_SUB = new Set(['zolang', 'omdat', 'doordat', 'zodat', 'terwijl', 'hoewel', 'als', 'wanneer', 'toen', 'nadat', 'voordat', 'totdat', 'zodra', 'sinds', 'tenzij', 'mits', 'indien', 'alsof', 'opdat', 'aangezien', 'of', 'dat', 'die', 'wat', 'waar', 'waarom', 'wie', 'hoe', 'zoals', 'ofschoon', 'naarmate', 'waardoor', 'waarmee', 'waarover', 'waarvan', 'waarop', 'waaraan', 'waarin', 'waarnaar', 'waarbij', 'waarvoor', 'waaruit']);
  function vmAdd(form, inf, kind) {
    if (!form || /\s/.test(form)) return;
    const f = form.toLowerCase(), e = VLEX.fin.get(f) || VLEX.fin.set(f, { infs: new Set(), kinds: new Set() }).get(f);
    e.infs.add(inf); e.kinds.add(kind);
  }
  function vmVerb(inf, s, p, pp, pres) {
    if (!inf || /\s/.test(inf) || !/en$|n$/.test(inf)) return;
    VLEX.inf.add(inf); vmAdd(inf, inf, 'en');
    if (pres) Object.entries(pres).forEach(([k, f]) => [].concat(f).forEach(x => vmAdd(x, inf, k === 'ik' || k === 'jij_inv' ? 'stem' : k === 'wij' ? 'en' : 't')));
    else { const st = stemGuess(inf); if (st) { vmAdd(st, inf, 'stem'); vmAdd(/t$/.test(st) ? st : st + 't', inf, 't'); } }
    [s, p].forEach(x => x && x !== '-' && vmAdd(x, inf, 'past'));
    // no past form given: the regular one ('t kofschip on the letter before -en: horen → hoorde, werken → werkte)
    if ((!s || s === '-') && /[^aeiou]en$/.test(inf)) {
      const ik = pres && [].concat(pres.ik || [])[0], st = ik || stemGuess(inf);
      if (st && /^[a-z]+$/.test(st)) {
        const end = /[tkfsp]en$|chen$/.test(inf) ? 'te' : 'de';
        vmAdd(st + end, inf, 'past'); vmAdd(st + end + 'n', inf, 'past');
      }
    }
    if (pp && pp !== '-') { VLEX.pp.add(pp.toLowerCase()); VLEX.ppInf.set(pp.toLowerCase(), inf); }
  }
  function buildVerbLex(verbs, vocab, gram) {
    if (VLEX.ready) return;
    const pres = inf => (gram.presens.irregular || {})[inf] || ((gram.presens.regular || {})[inf] ? presentForms(inf, gram) : null);
    verbMap(verbs).forEach(f => vmVerb(f.inf, f.s, f.p, f.pp, pres(f.inf)));
    Object.keys(gram.presens.regular || {}).forEach(inf => { if (!VLEX.inf.has(inf)) vmVerb(inf, null, null, null, pres(inf)); });
    Object.keys(gram.presens.irregular || {}).forEach(inf => vmVerb(inf, null, null, null, pres(inf)));
    // the modals and helpers, complete (some are not in any list)
    Object.entries({ zullen: ['zal', 'zult', 'zou', 'zouden'], kunnen: ['kan', 'kun', 'kunt', 'kon', 'konden'], mogen: ['mag', 'mocht', 'mochten'], moeten: ['moet', 'moest', 'moesten'],
      willen: ['wil', 'wilt', 'wilde', 'wilden', 'wou'], hoeven: ['hoef', 'hoeft', 'hoefde', 'hoefden'], laten: ['laat', 'liet', 'lieten'], gaan: ['gaat', 'ging', 'gingen'],
      komen: ['kom', 'komt', 'kwam', 'kwamen'], worden: ['word', 'wordt', 'werd', 'werden'], hebben: ['heb', 'hebt', 'heeft', 'had', 'hadden'], zijn: ['ben', 'bent', 'is', 'was', 'waren'], blijven: ['blijf', 'blijft', 'bleef', 'bleven'] })
      .forEach(([inf, fs]) => { VLEX.inf.add(inf); vmAdd(inf, inf, 'en'); fs.forEach(f => vmAdd(f, inf, /^(kan|kun|mag|moet|wil|zal|heb|ben|word|kom|blijf|hoef)$/.test(f) ? 'stemmod' : /n$/.test(f) && f !== 'kun' ? 'past' : 't')); });
    vmAdd('hou', 'houden', 'stem'); vmAdd('zie', 'zien', 'stem'); vmAdd('ga', 'gaan', 'stem'); vmAdd('sta', 'staan', 'stem'); vmAdd('doe', 'doen', 'stem');
    // the vocabulary verbs; separable ones also as base verb + particle (belt ... op) and in one word (opbelt)
    vocab.filter(v => (v.tags || []).includes('werkwoord')).forEach(v => {
      const inf = wordHead(v.nl).replace(/^zich\s+/, '');
      if (/\s/.test(inf) || !/en$/.test(inf)) return;
      const part = (v.tags || []).includes('scheidbaar') && VM_PART.filter(p => inf.startsWith(p) && inf.length > p.length + 3).sort((a, b) => b.length - a.length)[0];
      if (part) {
        const base = inf.slice(part.length), f = verbMap(verbs).get(base);
        if (!VLEX.inf.has(base)) vmVerb(base, f && f.s, f && f.p, f && f.pp, pres(base));
        VLEX.sep.add(part + '|' + base); VLEX.inf.add(inf); vmAdd(inf, inf, 'en');
        const st = stemGuess(base);
        if (st) vmAdd(part + (/t$/.test(st) ? st : st + 't'), inf, 't');
        if (f) { [f.s, f.p].forEach(x => x && vmAdd(part + x, inf, 'past')); if (f.pp) VLEX.pp.add(part + f.pp); }
        else if (st) VLEX.pp.add(part + 'ge' + st + (/[td]$/.test(st) ? '' : /[tkfschp]$/.test(st) ? 't' : 'd'));
      } else if (!VLEX.inf.has(inf)) {
        const f = verbMap(verbs).get(inf);
        vmVerb(inf, f && f.s, f && f.p, f && f.pp, pres(inf));
        if (!f) { const st = stemGuess(inf); if (st) VLEX.pp.add((noGe(inf) ? '' : 'ge') + st + (/[td]$/.test(st) ? '' : /[tkfschp]$/.test(st) ? 't' : 'd')); }
      }
    });
    VLEX.ready = true;
  }
  // a sentence that starts with a bijzin gets its comma before the main clause: Als het regent, neem ik de bus.
  // blocks: the word blocks of an order item. The boundary: the first persoonsvorm after the bijzin's own verb,
  // followed by a subject (inversion). Returns the index of the block that gets the comma, or -1.
  function subCommaAt(blocks) {
    if (!VLEX.ready || blocks.length < 4 || blocks.some(b => /,/.test(b))) return -1;
    const low = blocks.map(b => b.toLowerCase());
    if (!VM_SUB.has(low[0].split(' ')[0]) || /^(wat|wie|hoe|waar|waarom|of|dat|die|zoals)$/.test(low[0])) return -1;
    const lastWord = b => b.split(' ').pop(), firstWord = b => b.split(' ')[0];
    let verbSeen = false;
    for (let j = 1; j < low.length - 1; j++) {
      const x = low[j];
      if ((verbSeen || j >= 2 && /^(ik|je|jij|we|wij|ze|zij|u|hij|men)$/.test(low[j + 1])) && !/\s/.test(x) && VLEX.fin.has(x) && !VM_PART.includes(x) && (VM_SUBJ.has(firstWord(low[j + 1])) || VM_DET.has(firstWord(low[j + 1])))) return j - 1;
      if (VLEX.fin.has(lastWord(x)) || VLEX.inf.has(lastWord(x)) || VLEX.pp.has(lastWord(x))) verbSeen = true;
    }
    return -1;
  }
  // the task's own words only (no random bonus words): a card's finale gets the words of the round instead (roundWords)
  function opdrachtItems(list, prefix, d) {
    return L(list).map(it => Object.assign({ kind: 'opdracht', key: prefix + ':' + it.title, rule: it.type === 'spreken' ? 'Spreken (getypt)' : 'Schrijven' }, it, { min: Math.min(it.min || 40, 40) }));
  }
  // Meervoud typen: de vriendin -> vriendinnen. Hand-written bank (every rule) plus the plurals given in vocabulary notes.
  // '-' = geen meervoud. Apostrophes count here (auto's, not autos).
  // why -en and not -s for this word: -s only after an unstressed -el / -em / -en / -er / -je, after -e and after a vowel
  const S_RULE = '<b>-s</b> krijg je vooral na een onbeklemtoonde <b>-el, -em, -en, -er, -je</b> (tafels, meisjes), na <b>-e</b> (tantes), na een klinker (auto\'s) en bij veel leenwoorden (restaurants). Anders <b>-en</b>.';
  function plurWhyEn(head) {
    const syl = (head.match(/ij|[aeiouyëéè]+/g) || []).length;
    if (syl <= 1) return '<b>' + esc(head) + '</b> is één lettergreep, met de klemtoon. Geen onbeklemtoonde -el, -em, -en, -er of -je, dus <b>-en</b>.';
    if (/ing$/.test(head)) return 'Woorden op <b>-ing</b> krijgen altijd <b>-en</b> (vergaderingen, leerlingen).';
    if (/schap$/.test(head)) return 'Woorden op <b>-schap</b> krijgen altijd <b>-en</b> (eigenschappen).';
    // the stressed last syllable, split before its first consonant (or before bl, br, pr, tr, ch ...): toe-RIST, pro-BLEEM, ge-SPREK
    const pre = /^(ge|be|ver|ont|her)(?=[^aeiou])/.exec(head), m = /(ist|ant|ent|aat|ief|iek|ijn|oot|oon|ees|eel|eem|aal|oor|aan|ier|eit|uur|uut|in)$/.exec(head);
    let i = m ? m.index : pre && syl === 2 ? pre[0].length : -1;
    if (i > 0 && m && !/[aeiouy]/.test(head[i - 1])) { i--; if (i > 0 && (/[lr]/.test(head[i]) && /[bdfgkpt]/.test(head[i - 1]) || head.slice(i - 1, i + 1) === 'ch')) i--; }
    if (i > 0) return 'De klemtoon ligt op de laatste lettergreep (' + esc(head.slice(0, i)) + '-<b>' + esc(head.slice(i).toUpperCase()) + '</b>). Dat is geen onbeklemtoonde -el, -em, -en, -er of -je, dus <b>-en</b>.';
    if (/(el|em|en|er)$/.test(head)) return 'Eindigt op -' + esc(head.slice(-2)) + ', maar krijgt toch <b>-en</b>: de klemtoon ligt op die lettergreep (mo-DEL, modellen), of het is een uitzondering (artikelen). Leer dit meervoud mee.';
    return '<b>' + esc(head) + '</b> eindigt niet op een onbeklemtoonde -el, -em, -en, -er of -je, niet op -e en niet op een klinker. Dan is <b>-en</b> de gewone regel.';
  }
  function plurItem(nl, plurals, en, x, rule, key) {
    const none = plurals[0] === '-';
    const head = String(nl).replace(/^(de|het)\s+/, ''), pl = plurals[0] || '';
    // why -en and not -s: only for an -en plural (not -eren / -heden), not a word on -e (gedachte, gedachten), and not when -s is right too (leraars)
    const enWord = !none && /[^ë]en$/.test(pl) && !/(eren|heden)$/.test(pl) && !/e$/.test(head) && !plurals.some(p => /s$/.test(p));
    // spelling changes on top of the rule: s → z, f → v, one vowel letter, double consonant
    const notes = [];
    if (!none && /s$/.test(head) && /zen$/.test(pl)) notes.push('<b>s wordt z</b>: ' + esc(head) + ' → ' + esc(pl) + ' (je hoort een z tussen twee klinkers).');
    if (!none && /f$/.test(head) && /ven$/.test(pl)) notes.push('<b>f wordt v</b>: ' + esc(head) + ' → ' + esc(pl) + '.');
    if (!none && /(aa|ee|oo|uu)[^aeiou]+$/.test(head) && !/(aa|ee|oo|uu)/.test(pl.slice(-head.length - 2))) notes.push('<b>Eén klinker</b>: ' + esc(head) + ' → ' + esc(pl) + ' (open lettergreep, de klank blijft lang).');
    const xs = String(x || '').replace(/<[^>]+>/g, '').toLowerCase();
    const fresh = notes.filter(n => !(/wordt z/.test(n) && /een z/.test(xs)) && !(/wordt v/.test(n) && /een v/.test(xs)) && !(/klinker<\/b>/.test(n) && /één klinker/.test(xs)));
    if (fresh.length) x = (x || '') + '<ul class="x-list">' + fresh.map(n => '<li>' + n + '</li>').join('') + '</ul>';
    if (enWord && !/Waarom -en/.test(x || '')) x = (x || '') + '<b>Waarom -en en niet -s?</b><ul class="x-list"><li>' + plurWhyEn(head) + '</li><li>' + S_RULE + '</li></ul>';
    const a = none ? ['-', 'geen', 'geen meervoud', 'niets'] : plurals.flatMap(p => [p, 'de ' + p]);
    return {
      kind: 'write', html: true, keepPunct: true, key,
      q: '<b>' + esc(nl) + '</b> <span class="q-br">(meervoud' + (en ? ' · ' + esc(en) : '') + ')</span>',
      a, show: none ? '- (geen meervoud)' : plurals[0], x: x || '', rule,
      hint: 'Typ het meervoud. Bestaat er geen meervoud? Typ een streepje (-).', placeholder: 'Typ het meervoud...',
      diagnose: none ? null : g => {
        const t = norm(g).replace(/^de /, '');
        if (enWord && /s$/.test(t) && !/en$/.test(t)) return 'Met -s? ' + plurWhyEn(head).replace(/<[^>]+>/g, '');
        if (/s$/.test(pl) && !/'s$/.test(pl) && /en$/.test(t)) return /(el|em|en|er|je)$/.test(head) ? head + ' eindigt op een onbeklemtoonde -' + head.slice(-2) + ': dan -s (' + pl + ').' : /e$/.test(head) ? head + ' eindigt op -e: dan -s (' + pl + ').' : 'Dit woord krijgt -s: ' + pl + '.';
        if (/zen$/.test(pl) && (t === pl.replace(/zen$/, 'sen') || t === pl.replace(/zen$/, 'ssen'))) return 'De s wordt een z: ' + pl;
        if (/ven$/.test(pl) && (t === pl.replace(/ven$/, 'fen') || t === pl.replace(/ven$/, 'ffen'))) return 'De f wordt een v: ' + pl;
        return '';
      },
    };
  }
  function plurBank(mv) {
    const R = (mv && mv.rules) || {};
    return L(mv && mv.words).map(w => plurItem(w.nl, w.a, w.en, (R[w.rule] ? '<b>' + esc(R[w.rule].t) + '</b>: ' : '') + w.x, 'Meervoud: ' + (R[w.rule] || {}).t, 'mv:' + w.nl));
  }
  // Verkleinwoord typen: de bal -> het balletje. Hand-written bank with a rule per word (-je, -tje, -pje, -etje, -kje, irregular).
  function verkBank(vk) {
    const R = (vk && vk.rules) || {};
    return L(vk && vk.words).map(w => {
      const r = R[w.rule] || {};
      return {
        kind: 'write', html: true, key: 'vk:' + w.nl,
        q: '<b>' + esc(w.nl) + '</b> <span class="q-br">(verkleinwoord' + (w.en ? ' · ' + esc(w.en) : '') + ')</span>',
        a: w.a, show: w.a[0],
        x: '<ul class="x-list">' + (r.t ? '<li><b>' + esc(r.t) + '</b>' + (w.x ? ': ' + w.x : '') + '</li>' : w.x ? '<li>' + w.x + '</li>' : '') + '<li>Een verkleinwoord is altijd een <b>het</b>-woord: het ' + esc(String(w.a[0]).replace(/^het\s+/, '')) + '.</li></ul>',
        rule: 'Verkleinwoord: ' + (r.t || w.rule), hint: 'Typ het verkleinwoord (het mag erbij).', placeholder: 'Typ het verkleinwoord...',
      };
    });
  }
  // sentence choices for learning: a calm choice (no timer) in normal play, typed in the sentence in Zwaar (it.typed)
  const learnFirst = items => items.map(it => it.kind !== 'choice' ? it : Object.assign({}, it, { grad: true, eng: 'choice', typed: Object.assign({}, it, { eng: 'typ' }) }));
  // a preposition typed in a sentence (vz_tekst): the verb underlined instead of '(zeggen ...)' after it, the answer underlined
  // with it, and a table of this verb with its preposition and the other prepositions it really takes (zeggen tegen / over)
  // er / daar + voorzetsel and similar questions: the verb (with its fixed preposition) underlined in the sentence, its meaning
  // beside it, like the preposition questions. The verb comes from the explanation (<b>rekenen op</b>, Het werkwoord is
  // <b>hopen op</b>); the meaning is in English only, so it never gives the Dutch preposition away
  const PREP_RE = new RegExp('^(.+?)\\s(' + ['aan', 'achter', 'bij', 'door', 'in', 'met', 'na', 'naar', 'om', 'onder', 'op', 'over', 'tegen', 'tot', 'uit', 'van', 'voor', 'zonder'].join('|') + ')$');
  // no verb in the explanation: the preposition from the answer (erop, daarmee, op hem, mee) and the verb + preposition from
  // the list whose words all stand in the sentence (Ja, ik wacht ___ with erop: wachten op)
  function phraseFromAnswer(it, tail) {
    const a = String(Array.isArray(it.a) ? it.a[0] : it.a).toLowerCase().trim();
    let prep = (/^(?:er|daar|waar)(\w+)$/.exec(a) || [])[1] || a.split(/\s+/)[0];
    const norm = x => x === 'mee' ? 'met' : x === 'toe' ? 'tot' : x;
    prep = norm(prep);
    if (!PREP_RE.test('x ' + prep)) prep = norm(((/\b(?:er|daar)(aan|bij|door|in|mee|naar|om|op|over|tegen|toe|uit|van|voor)\b/i.exec(tail) || [])[1] || '').toLowerCase()); // Ik geniet ervan ___ (om)
    if (!PREP_RE.test('x ' + prep)) return null;
    let best = null;
    for (const k of Object.keys(PREP_EN)) {
      if (!k.endsWith(' ' + prep) || /^zich /.test(k) && !/\b(me|je|zich|ons)\b/.test(tail)) continue;
      const own = k.split(/\s+/).slice(0, -1).filter(w => !PREP_SKIP.has(w) && w.length > 1);
      const und = own.length && prepSentence({ phrase: k, prep, example: tail.replace('___', '§'), gap: true });
      const n = und ? (und.match(/q-verb/g) || []).length : 0;
      if (n >= own.length && (!best || own.length > best.n)) best = { k, n: own.length };
    }
    return best && best.k;
  }
  function focusVerb(items) {
    return items.map(it => {
      if (typeof it.q !== 'string' || /<|q-hint/.test(it.q) || !/___/.test(it.q)) return it;
      const bs = [...String(it.x || '').matchAll(/<b>([^<]{3,40})<\/b>/g)].map(m => m[1].replace(/\s*=.*$/, '').trim().toLowerCase());
      const m = /^(.*?[?!.:]\s+)?([^?!.:]*___.*)$/.exec(it.q), head = m && m[1] || '', tail = m ? m[2] : it.q;
      const phrase = bs.find(b => PREP_RE.test(b) && b.split(' ').length <= 4) || phraseFromAnswer(it, tail); if (!phrase) return it;
      const [, base, prep] = PREP_RE.exec(phrase), c = COMBOS[base] || {};
      const xm = new RegExp('<b>' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\s*=\\s*([^<]+))?</b>\\s*(?:\\(([^)]+)\\)|=\\s*([^<.;]+))?', 'i').exec(it.x || '');
      let en = (xm && (xm[1] || xm[2] || xm[3]) || PREP_EN[phrase] || (c[prep] && c[prep].en) || '').trim();
      // the sentence may hold a question and an answer (Wacht je op de bus? Ja, ik wacht ___.): underline in the part with the gap
      if (phrase === 'zorgen voor' && /\bdat\b/.test(tail + ' ' + (it.a || ''))) en = 'to make sure'; // ervoor zorgen dat, not to take care of
      const und = prepSentence({ phrase, prep, example: tail.replace('___', '§'), gap: true });
      if (!und || !/q-verb/.test(und)) return en ? Object.assign(it, { q: esc(it.q) + ' <span class="q-hint">' + esc(en) + '</span>', html: true }) : it;
      return Object.assign(it, { q: esc(head) + und + (en ? ' <span class="q-hint">' + esc(en) + '</span>' : ''), html: true });
    });
  }
  function vzTekstItems(list, prefix) {
    return writeItems(list, prefix).map(it => {
      const m = /\s*\(([^()]*?)\s*\.\.\.\)\s*$/.exec(it.q), prep = String(it.a[0] || '').trim();
      // the verb: from '(zeggen ...)' after the sentence, else from the explanation (<b>luisteren naar</b>)
      const xb = /<b>([^<=]+?)(?:\s*=\s*([^<]+))?<\/b>(?:\s*=\s*([^<.]+))?/.exec(it.x || '');
      const base = m ? m[1].trim() : xb && prep && new RegExp('\\s' + prep + '$').test(xb[1].trim()) ? xb[1].trim().replace(new RegExp('\\s' + prep + '$'), '') : '';
      if (!base || !prep || /\s/.test(prep)) return it;
      const q0 = (m ? it.q.slice(0, m.index) : it.q).trim(), phrase = base + ' ' + prep;
      const c = COMBOS[base] || {};
      const en = (xb && (xb[2] || xb[3]) || PREP_EN[phrase] || (c[prep] && c[prep].en) || '').trim();
      const und = prepSentence({ phrase, prep, example: q0.replace('___', '§'), gap: true });
      // what the explanation adds after the combination itself (niet naar, daar + tegen = daartegen)
      const rest = String(it.x || '').replace(/^\s*<b>[^<]*<\/b>(\s*=\s*[^<.]*)?\.?\s*/, '').replace(/Leer de combinatie als één geheel\.\s*/g, '').trim();
      return Object.assign(it, {
        // the same as the other preposition questions: the sentence with the verb underlined, the meaning beside it
        q: (und || esc(q0)) + (en ? ' <span class="q-hint">' + esc(en) + '</span>' : ''), html: true, prepBase: base, prepEn: en,
        x: '<b>' + esc(phrase) + '</b>' + (en ? ' = ' + esc(en) : '') + (rest ? '<br>' + rest : ''),
        noGloss: !en, // the table comes from prepGloss (addGloss), like the other preposition questions
        a: [...new Set([...it.a, ...Object.keys(c).filter(k => c[k].same)])], // a 'mag ook' preposition counts too
      });
    });
  }
  // a typed verb form with the verb in plain brackets, "(lezen)": the hint as in Werkwoordbaas, the verb with its meaning
  // (lezen · to read), so you know which verb it is without looking it up
  function verbHint(items) {
    return items.map(it => {
      // (lezen), (zich gedragen), (uitzetten, presens)
      const m = typeof it.q === 'string' && !it.html && /^(.*\S)\s*\(((?:zich )?([a-zë]+n))(, [^()]+)?\)\s*$/.exec(it.q);
      const en = m && (VERB_EN[m[3]] || GLOSS[m[3]] || PREP_EN[m[2]]); if (!en) return it;
      return Object.assign(it, { q: esc(m[1]) + ' <span class="q-hint">(' + esc(m[2]) + ' &middot; ' + esc(en) + esc(m[4] || '') + ')</span>', html: true });
    });
  }
  function writeItems(list, prefix) {
    return L(list).map(it => ({ kind: 'write', key: prefix + ':' + it.q, q: it.q, a: it.a, show: it.show || it.a[0], x: it.x || '', en: it.en || '', rule: it.rule || null, hint: it.hint || '' }));
  }
  // Spreken, typed: the speaking exam tasks as typed tasks in the Examenopdracht game (no microphone).
  // Per kind of task: minimum words and what a good answer has (with English).
  const SPEAK_EXAM = {
    situatie: { level: 'B1', min: 20, rule: 'Spreken: reageren op een situatie', label: 'Reageren', label_en: 'Respond',
      points: ['Je reageert direct op de situatie (beleefd)', 'Je geeft een reden of uitleg', 'Je doet een voorstel of stelt een vraag terug', '2 of 3 hele zinnen'],
      points_en: ['You respond directly to the situation (politely)', 'You give a reason or explanation', 'You make a suggestion or ask a question back', '2 or 3 full sentences'] },
    vertellen: { level: 'B1', min: 45, rule: 'Spreken: vertellen over een ervaring', label: 'Vertel', label_en: 'Tell',
      points: ['Wat, waar en wanneer', 'In de verleden tijd (ik ging, ik heb ... gedaan)', 'De volgorde: eerst, daarna, uiteindelijk', 'Hoe het afliep of wat je ervan vond'],
      points_en: ['What, where and when', 'In the past tense (ik ging, ik heb ... gedaan)', 'The order: first, then, finally', 'How it ended or what you thought of it'] },
    advies: { level: 'B1', min: 30, rule: 'Spreken: een advies geven', label: 'Advies', label_en: 'Advice',
      points: ['Een duidelijk advies (Je zou ... moeten / Ik raad je aan om ...)', 'Waarom: een reden', 'Een tweede tip of een alternatief'],
      points_en: ['Clear advice (Je zou ... moeten / Ik raad je aan om ...)', 'Why: a reason', 'A second tip or an alternative'] },
    vergelijken: { level: 'B2', min: 60, rule: 'Spreken: vergelijken en kiezen', label: 'Vergelijk', label_en: 'Compare',
      points: ['Je noemt beide mogelijkheden', 'Je vergelijkt ze (goedkoper dan, even ... als)', 'Je kiest er één', 'Je geeft twee redenen voor je keuze'],
      points_en: ['You mention both options', 'You compare them (cheaper than, just as ... as)', 'You choose one', 'You give two reasons for your choice'] },
    mening: { level: 'B2', min: 60, rule: 'Spreken: je mening geven', label: 'Mening', label_en: 'Opinion',
      points: ['Je mening duidelijk vooraan (Ik vind dat ... / Volgens mij ...)', 'Twee argumenten (ten eerste, bovendien)', 'Een voorbeeld uit je eigen leven', 'Een conclusie (kortom, daarom)'],
      points_en: ['Your opinion clearly at the start (Ik vind dat ... / Volgens mij ...)', 'Two arguments (ten eerste, bovendien)', 'An example from your own life', 'A conclusion (kortom, daarom)'] },
    betoog: { level: 'B2', min: 90, rule: 'Spreken: een standpunt verdedigen', label: 'Standpunt', label_en: 'Position',
      points: ['Je standpunt vooraan', 'Twee of drie argumenten, met signaalwoorden', 'Een tegenargument en waarom je het er toch niet mee eens bent (aan de andere kant ..., maar ...)', 'Een conclusie aan het eind'],
      points_en: ['Your position at the start', 'Two or three arguments, with signal words', 'A counter-argument and why you still disagree (aan de andere kant ..., maar ...)', 'A conclusion at the end'] },
  };
  const cut = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + ' ...' : t; };
  function speakTyped(list, kind, prefix, d) {
    const base = SPEAK_EXAM[kind];
    return opdrachtItems(L(list).map(it => ({
      type: 'spreken', level: base.level, min: base.min,
      title: base.label + ': ' + cut(it.stelling, 60), title_en: base.label_en + ': ' + cut(it.stelling_en, 60),
      q: it.stelling + (it.task ? '\n' + it.task : '') + '\nTyp wat je zou zeggen.',
      q_en: (it.stelling_en || '') + (it.task_en ? '\n' + it.task_en : '') + '\nType what you would say.',
      points: base.points, points_en: base.points_en, words: [],
      starters: (it.zinnen || []).slice(0, 4), starters_en: (it.zinnen_en || []).slice(0, 4),
      model: it.voorbeeld || '', model_en: it.voorbeeld_en || '',
    })), prefix, d).map(t => Object.assign(t, { rule: base.rule }));
  }
  // reading: two texts per round, questions kept in order
  function readItems(list) {
    return shuffle(L(list)).flatMap(tx => tx.questions.map((q, i) => ({
      kind: 'read', key: 'lz:' + tx.title + ':' + i, title: tx.title, text: tx.text, textKey: tx.title, text_en: tx.text_en || '', q_en: ((tx.questions_en || [])[i] || {}).q || '', en: ((tx.questions_en || [])[i] || {}).q || '', a_en: ((tx.questions_en || [])[i] || {}).a || '', q: q.q, o: q.o, a: q.a, x: q.x || '', qi: i + 1, qn: tx.questions.length, rule: q.rule || 'Lezen: ' + tx.title,
    })));
  }
  const WEAK_PREPS = ['denken aan', 'deelnemen aan', 'twijfelen aan', 'zich ergeren aan', 'gewend zijn aan', 'bijdragen aan', 'lijden aan', 'wennen aan',
    'zoeken naar', 'zorgen voor', 'klagen over', 'lachen om', 'bestaan uit', 'reageren op', 'hopen op', 'lijden onder', 'zich aanpassen aan', 'recht hebben op'];

  // Every game has topics. Playing the game without a topic (#/spel/<game>) interleaves all topics
  // evenly; a topic link plays only that topic.
  const prepsAll = d => d.preps.map(p => prepItem(p.phrase, p.prep, p.example, p.en, p.example_en, p.id));
  // Voorzetselrenner: only the verb or phrase (wachten ___), so you learn which
  // preposition belongs to which verb. The idea behind each preposition helps it stick.
  const PREP_IDEA = {
    op: 'op = gericht op iets (een doel, iets wat komt): wachten, hopen, rekenen, reageren, letten op.',
    aan: 'aan = in je hoofd of handen bezig met iets: denken, twijfelen, wennen, werken, deelnemen aan.',
    van: 'van = iets komt van iets af, of een gevoel dat iets je geeft: houden, genieten, schrikken, afhangen van.',
    met: 'met = samen met, of beginnen en stoppen: trouwen, praten, stoppen, beginnen, omgaan met.',
    voor: 'voor = ten behoeve van, of angst: zorgen, kiezen, bang zijn, zich inzetten voor.',
    over: 'over = het onderwerp: praten, nadenken, klagen, tevreden zijn over.',
    in: 'in = geloof en interesse: geloven, geïnteresseerd zijn, zich verdiepen in.',
    naar: 'naar = een richting of verlangen: kijken, zoeken, luisteren, verlangen naar.',
    om: 'om = een verzoek of een reden: vragen, lachen, huilen, gaan om.',
    tegen: 'tegen = ertegenin: protesteren, zich verzetten, kunnen, waarschuwen tegen.',
    bij: 'bij = erbij horen of helpen: helpen, horen, passen bij.',
    uit: 'uit = waar iets uit bestaat of vandaan komt: bestaan, afkomstig zijn, blijken uit.',
    tot: 'tot = het eindpunt: behoren, leiden, beperken tot.',
    onder: 'onder = eronder lijden: lijden onder.',
  };
  const isPhrase = p => /\b(zijn|hebben|maken|geven|doen|krijgen|nemen|komen|raken|houden)\b/.test(p.phrase.replace(/^zich\s+/, '').split(' ').slice(1, -1).join(' ')) || p.phrase.replace(/^zich\s+/, '').split(' ').length > 3;
  // contrast sets: one choice per sentence, the same options for every sentence,
  // then a table that puts the meanings next to each other
  function setItems(list, prefix) {
    return (list || []).map(st => ({
      kind: 'set', engine: 'contrast', key: prefix + ':' + st.parts.map(x => x.q).join('|'), title: st.verb || st.title || '',
      parts: st.parts, o: st.o, table: st.table || [], th: st.th || null, noMeaning: !!st.noMeaning /* basic words: no Wat betekent elk woord? step */, x: st.x || '', rule: st.rule || ('Verschil: ' + (st.verb || st.title || '')),
    }));
  }
  const headOf = p => p.phrase.replace(new RegExp('\\s' + p.prep + '$'), '').replace(/^zich\s+/, '');
  // every preposition a verb can take (helpen met / helpen bij): never offer another right one as wrong
  function prepRunItems(d, filter) {
    const byHead = {};
    d.preps.forEach(p => { (byHead[headOf(p)] = byHead[headOf(p)] || new Set()).add(p.prep); });
    return d.preps.filter(filter || (() => true)).map(p => prepRunItem(p, byHead[headOf(p)]));
  }
  // the example sentence with the preposition as the gap and the verb (or word) it belongs to underlined:
  // Je kunt altijd ___ mij <u>rekenen</u>. null when the preposition is not in the sentence exactly once
  const PREP_SKIP = new Set(['zich', 'iets', 'iemand', 'zijn', 'worden', 'hebben', 'een', 'de', 'het', 'er']);
  function prepSentence(p) {
    // p.gap: the example holds § where the preposition goes (the gap is known, even when the preposition is twice in the
    // sentence or glued to daar / er)
    const ex = String(p.example || ''), re = p.gap ? /()(§)/gu : new RegExp('(^|[^\\p{L}])(' + p.prep + ')(?![\\p{L}])', 'giu');
    const hits = [...ex.matchAll(re)];
    if (hits.length !== 1) return null;
    // the phrase's own words and every form of them: wijzen -> wijs, wees, gewezen; ingaan -> ga, ging, in; zin -> zin
    const own = p.phrase.toLowerCase().split(/\s+/).filter(w => w !== p.prep && !PREP_SKIP.has(w) && w.length > 1);
    // per word of the phrase: its forms (gaf, gegeven), its stems, and its separate first part (uit in geeft ... uit)
    const groups = own.map(w => {
      const forms = new Set([w]), stems = [], parts = new Set();
      const addVerb = inf => {
        const st = stemOf(inf), v = VERB_BY_INF[inf];
        [inf, st, st + 't', st.replace(/d$/, '')].forEach(f => forms.add(f));
        // the stem without a doubled vowel (luisteren: luister, not luisteer) and short verbs (gaan: ga, gaat; doen: doe, doet)
        const raw = inf.replace(/en$/, ''); if (raw !== inf && raw.length >= 3) { forms.add(raw); forms.add(raw + 't'); stems.push(raw); }
        if (/(aan|oen|ien)$/.test(inf)) { const n1 = inf.replace(/n$/, ''); [n1.replace(/aa$/, 'a'), n1 + 't'].forEach(f => forms.add(f)); }
        if (v) [v.imp_s, v.imp_p, v.pp].forEach(f => String(f || '').split(' ').forEach(x => x && x !== '-' && forms.add(x)));
        stems.push(st);
      };
      if (!/(en|aan|ien|oen)$/.test(w) || w.length < 4) return { forms, stems, parts };
      addVerb(w);
      if (PAST[w]) PAST[w].split(/[\s,]+/).forEach(f => f && forms.add(f)); // the past forms we know (stelde bloot, blootgesteld)
      const pre = PARTICLES.concat(SEP).sort((a, b) => b.length - a.length).find(x => w.startsWith(x) && w.length - x.length > 3);
      // an inseparable prefix on a known verb: ver + wijzen gives verwees, verwezen
      const ins = INSEP.filter(x => x !== 'ge').find(x => w.startsWith(x) && VERB_BY_INF[w.slice(x.length)]);
      if (ins) { const v = VERB_BY_INF[w.slice(ins.length)]; [v.imp_s, v.imp_p, String(v.pp || '').replace(/^ge/, '')].forEach(f => f && forms.add(ins + f)); }
      // a first part that is no particle but stands apart in the sentence: voort + komen, overeen + komen
      const suf = pre && VERB_BY_INF[w.slice(pre.length)] || ins ? null : [...Array(w.length).keys()].slice(2).map(k => w.slice(k)).find(t => t.length >= 4 && VERB_BY_INF[t]);
      const split = (head, b) => { // geeft ... uit; the participle in one word: uitgegeven, (inseparable) onderworpen
        const v = VERB_BY_INF[b]; parts.add(head); addVerb(b);
        if (v && v.pp) { forms.add(head + v.pp); forms.add(head + v.pp.replace(/^ge/, '')); }
        stems.push(head + 'ge' + b.replace(/en$/, ''));
      };
      if (suf) split(w.slice(0, w.length - suf.length), suf);
      else if (pre) split(pre, w.slice(pre.length));
      return { forms, stems, parts };
    });
    // which word of the phrase a word in the sentence is (and whether it is the separate first part), else null
    const whose = word => {
      const l = word.toLowerCase();
      for (let k = 0; k < groups.length; k++) {
        const g = groups[k];
        if (g.parts.has(l)) return k + ':part';
        if (g.forms.has(l) || g.stems.some(st => st.length >= 3 && (l.startsWith(st) || l.replace(/^ge/, '').startsWith(st)))) return k + ':word';
      }
      return null;
    };
    const m = hits[0], at = m.index + m[1].length, end = at + m[2].length;
    // each word of the phrase underlined once, where it stands closest to the gap (Ga iets doen wat geen beroep doet op:
    // doet, not the first doen; In die functie kom ik in aanraking met: the second in)
    const best = new Map();
    for (const w of ex.matchAll(/[\p{L}'-]+/gu)) {
      if (w.index >= at && w.index < end) continue;
      const key = whose(w[0]); if (!key) continue;
      const dist = w.index < at ? at - w.index : w.index - end;
      if (!best.has(key) || dist < best.get(key).dist) best.set(key, { i: w.index, dist });
    }
    const marked = new Set([...best.values()].map(b => b.i));
    const mark = (from, to) => {
      let out = '', pos = from;
      for (const w of ex.slice(from, to).matchAll(/[\p{L}'-]+/gu)) {
        const k = from + w.index;
        out += esc(ex.slice(pos, k)) + (marked.has(k) ? '<u class="q-verb">' + esc(w[0]) + '</u>' : esc(w[0]));
        pos = k + w[0].length;
      }
      return out + esc(ex.slice(pos, to));
    };
    return mark(0, at) + '___' + mark(end, ex.length);
  }
  function prepRunItem(p, valid) {
    const other = [...new Set([...(valid || []), ...alsoOk(p.phrase, p.prep), ...sameOk(p.phrase, p.prep)])].filter(x => x !== p.prep);
    const pool = [...shuffle(CONFUSE[p.prep] || []), ...shuffle(PREPS)].filter(x => x !== p.prep && !other.includes(x));
    const conf = [...new Set(pool)].slice(0, 2);
    const q = prepSentence(p) || '<b>' + esc(blankWord(p.phrase, p.prep) || p.phrase + ' ___') + '</b>';
    return {
      kind: 'choice', eng: 'typ', key: 'vzr:' + p.id, q: q + ' <span class="q-hint">' + esc(p.en) + '</span>', o: shuffle([p.prep, ...conf]), a: p.prep,
      x: '<b>' + esc(p.phrase) + '</b> = ' + esc(p.en) + (p.example ? '<br>' + esc(p.example) : '') + (PREP_IDEA[p.prep] ? '<br><span class="x-idea">' + PREP_IDEA[p.prep] + '</span>' : ''),
      en: p.example_en || '', rule: 'Werkwoorden en uitdrukkingen met ' + p.prep, alsoOk: other,
      prepBase: p.phrase.replace(new RegExp('\\s' + p.prep + '$'), ''), prepEn: p.en,
    };
  }
  // ---------- Quick drills: grammar reflexes (game snelregels) ----------
  // short phrases, no full sentences: one rule per drill, many quick items, built from grammar-games.json (drill_*) and verbs.json
  // why the spelling changes (dik → dikke / dikker): shown when it applies
  // the same rule with another word as example, for a hint above the question (never the answer itself)
  const SPELL_EX = { r: [['duur', 'duurder'], ['zwaar', 'zwaarder']], dub: [['dik', 'dikker'], ['snel', 'sneller']], een: [['groot', 'groter'], ['breed', 'breder']],
    fv: [['lief', 'liever'], ['doof', 'dover']], sz: [['vies', 'viezer'], ['boos', 'bozer']] };
  // only for the comparative (-er): the superlative (-st) keeps the word as it is, so it needs no spelling hint
  function adjSpellHint(a, form) {
    const [b, e] = a;
    if (/ste?$/.test(form)) return '';
    const t = /der$/.test(form) && /r$/.test(b) ? 'r' : /([bdfgklmnprstz])\1/.test(e) && !/([bdfgklmnprstz])\1/.test(b) ? 'dub'
      : /([aeou])\1/.test(b) && !/([aeou])\1/.test(e) ? 'een' : /f$/.test(b) && /v/.test(e) ? 'fv' : /s$/.test(b) && /z/.test(e) ? 'sz' : null;
    if (!t) return '';
    const [x, y] = SPELL_EX[t].find(p => p[0] !== b);
    const lab = { r: 'Eindigt op -r: + <b>der</b>', dub: 'Korte klank: medeklinker <b>dubbel</b>', een: 'Lange klank: <b>één</b> klinker', fv: 'f wordt <b>v</b>', sz: 's wordt <b>z</b>' }[t];
    return lab + ' (' + x + ' → ' + y + ').';
  }
  function adjSpell(a, form) {
    const [b, e] = a;
    if (/der$/.test(form) && /r$/.test(b)) return 'Eindigt op -r: + <b>der</b> (' + b + ' → ' + form + ').';
    if (/([bdfgklmnprstz])\1/.test(e) && !/([bdfgklmnprstz])\1/.test(b)) return 'Korte klank: medeklinker <b>dubbel</b> (' + b + ' → ' + form + ').';
    if (/([aeou])\1/.test(b) && !/([aeou])\1/.test(e)) return 'Lange klank, open lettergreep: <b>één</b> klinker (' + b + ' → ' + form + ').';
    if (/f$/.test(b) && /v/.test(e)) return 'f wordt <b>v</b> (' + b + ' → ' + form + ').';
    if (/s$/.test(b) && /z/.test(e)) return 's wordt <b>z</b> (' + b + ' → ' + form + ').';
    return '';
  }
  const Art = a => a.charAt(0).toUpperCase() + a.slice(1);
  const aEn = w => (/^[aeiou]/i.test(w) && !/^(eu|uni|use)/i.test(w) ? 'an ' : 'a ') + w;
  const enLine = t => '<span class="q-verb-en">' + esc(t) + '</span>';
  // the English, unless it holds the answer itself (warm → warmer, laat → late look the same in English): then the cue in brackets is enough
  // the English keeps its place, but a word that is the answer itself (the late registration: late) becomes ___
  const enLineNot = (t, ans) => enLine(String(t).replace(new RegExp('(^|[^\\p{L}])' + String(ans).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[^\\p{L}]|$)', 'giu'), '$1___'));

  // nouns with an adjective that fits them (grammar-games.json drill_nouns), so every phrase makes sense
  const drillNouns = gram => (gram.drill_nouns || []).map(n => ({ art: n.art, w: n.w, en: n.en, cmp: n.cmp, mass: n.mass, a: [n.adj.b, n.adj.e, n.adj.c, n.adj.s, n.adj.en, n.adj.cen, n.adj.sen] }));
  // The -e check as three yes / no questions about this phrase (het-woord? enkelvoud? een / geen / niets ervoor?):
  // three times ja means no -e, one nee is enough for -e. After the verb there is never an -e.
  function adjCheck(art, w, before, full, ans, het) {
    const q = (n, t, ok, why) => '<li class="' + (ok ? 'ok' : 'no') + '">' + n + '. ' + t + ' <b>' + (ok ? 'ja' : 'nee') + '</b>' + (why ? ', ' + why : '') + '</li>';
    const rows = [q(1, 'Is het een het-woord?', het, art + ' ' + w)];
    if (het) {
      rows.push(q(2, 'Enkelvoud?', true, 'één ' + w));
      const loose = before === 'een';
      rows.push(q(3, 'Staat er <i>een</i>, <i>geen</i>, <i>elk</i> of niets voor?', loose, 'er staat <i>' + before + '</i>'));
    }
    const allYes = het && before === 'een';
    return '<ol class="x-list qd-check adj-check">' + rows.join('') + '</ol>' +
      '<div class="adj-out">' + (allYes ? 'Drie keer ja, dus <b>geen -e</b>' : 'Eén keer nee is genoeg, dus <b>-e</b>') + ': <b>' + esc(full) + '</b></div>';
  }
  const ONLY_BEFORE = /^(flink|enkel|zogenaamd|voormalig|hevig|ander|volgend|absoluut|lekkend|centraal|publiek|landelijk|dagelijks|wereldwijd|digitaal|Europees|persoonlijk)$/;
  function adjEItems(gram) {
    return shuffle(drillNouns(gram)).map(({ art, w, en, a, mass }, n) => {
      const het = art === 'het';
      // which of the five phrases fit this noun: no een with an uncountable noun (gft), no 'is ___' with an
      // adjective that only goes before a noun (de volgende, niet: is volgend), no 'heel' with one that has no degrees
      const fits = [0, 1, 2, 3, 4].filter(k => !(mass && (k === 0 || k === 4)) && !(k === 3 && ONLY_BEFORE.test(a[0])) && !(k === 4 && !a[2]));
      const i = fits.includes(n % 5) ? n % 5 : fits[n % fits.length];
      // [question, answer, English, word in front of the adjective (null = after the verb), extra note]
      const F = [
        ['een ___ ' + w, het ? a[0] : a[1], aEn(a[4] + ' ' + en), 'een'],
        [art + ' ___ ' + w, a[1], 'the ' + a[4] + ' ' + en, art],
        [(het ? 'dit' : 'deze') + ' ___ ' + w, a[1], 'this ' + a[4] + ' ' + en, het ? 'dit' : 'deze'],
        [Art(art) + ' ' + w + ' is ___.', a[0], 'The ' + en + ' is ' + a[4] + '.', null],
        ['een heel ___ ' + w, het ? a[0] : a[1], aEn('very ' + a[4] + ' ' + en), 'een', '<i>heel</i> ertussen telt niet mee: kijk naar het woord daarvoor (een).'],
      ];
      const [q, ans, qen, before, note] = F[i];
      const full = q.replace('___', ans);
      const sp = ans === a[1] ? adjSpell(a, a[1]) : '';
      const x = before === null
        ? '<ul class="x-list"><li>Het bijvoeglijk naamwoord staat <b>na het werkwoord</b> (is), niet vóór ' + esc(w) + ': dan <b>nooit -e</b>.</li><li><b>' + esc(full) + '</b> (maar: ' + esc(art + ' ' + a[1] + ' ' + w) + ')</li></ul>'
        : adjCheck(art, w, before, full, ans, het) + (note ? '<div class="x-note">' + note + '</div>' : '') + (sp ? '<div class="x-note">' + sp + '</div>' : '');
      return {
        kind: 'typed', key: 'qe:' + w, q: esc(q) + ' <span class="q-hint">(' + esc(a[0]) + ')</span>' + enLineNot(qen, ans) + '<span class="q-how"><br><span class="q-hint">typ het bijvoeglijk naamwoord, met of zonder -e</span></span>',
        a: [ans], show: ans, x, rule: 'een groot huis, het grote huis, een grote tafel',
      };
    });
  }


  // a question in English is a question in Dutch: end with ? instead of . (word order drill)
  const endMark = en => /\?\s*$/.test(en || '') ? '?' : '.';


  // word order after a linking word
  const WO_RULE = '<b>Gewoon</b> (onderwerp, werkwoord) na <b>en, maar, want, of (or)</b>. Na <b>dus</b> mag allebei. <b>Inversie</b> (werkwoord, onderwerp) als iets anders op plek 1 staat: daarom, toch, daarna, bovendien, gisteren. <b>Werkwoord achteraan</b> na <b>omdat, hoewel, terwijl, toen, als, dat, of (whether), zodat</b>.';
  // natural sentence pairs (grammar-games.json drill_wo): lead + linking word + ___, three orders to choose from
  function woItems(gram) {
    const name = { v2: 'gewoon: onderwerp + werkwoord', inv: 'inversie: werkwoord + onderwerp', end: 'werkwoord achteraan' };
    return shuffle((gram.drill_wo || []).slice()).map(w => {
      const forms = { v2: w.subj + ' ' + w.verb + ' ' + w.rest, inv: w.verb + ' ' + w.subj + ' ' + w.rest, end: w.subj + ' ' + w.rest + ' ' + w.verb };
      const word = w.conn.replace(/^[,.]?\s*/, '');
      return {
        kind: 'choice', eng: 'choice', wide: true, key: 'qw:' + w.lead + w.conn + w.rest, q: esc(w.lead + w.conn) + ' ___' + endMark(w.en) + enLine(w.en),
        o: ['v2', 'inv', 'end'].map(k => forms[k]), a: forms[w.order],
        x: '<ul class="x-list"><li>Na <b>' + esc(word) + '</b>: ' + name[w.order] + '.</li><li>' + WO_RULE + '</li></ul>', rule: 'maar ik werkte; daarom werkte ik; omdat ik werkte',
      };
    });
  }

  const IS_WAS_OPTS = {
    is: ['was', 'zijn', 'heeft', 'had'], was: ['is', 'waren', 'had', 'heeft'], zijn: ['waren', 'is', 'hebben', 'hadden'],
    waren: ['zijn', 'was', 'hadden', 'hebben'], ben: ['was', 'is', 'heb', 'had'], bent: ['was', 'is', 'hebt', 'had'],
  };
  // the English decides the tense: a first line that says what it shows, and why not hebben
  const IS_WAS_NOW = { was: 'is', waren: 'zijn' }, IS_WAS_PAST = { is: 'was', zijn: 'waren', ben: 'was', bent: 'was' };
  const IS_WAS_EN = { was: 'was', waren: 'were', is: 'is', zijn: 'are', ben: 'am', bent: 'are' };
  function isWasWhy(it, a) {
    const x = String(it.x || ''), past = a === 'was' || a === 'waren';
    const B = w => '<b>' + w + '</b>';
    if (/twee infinitieven/.test(x)) return [
      'Kijk naar het Engels: een afgelopen gebeurtenis (' + esc(it.en) + '). Blijven en komen + een tweede werkwoord: ' + B(a) + ' + twee infinitieven (we zijn blijven wonen = we stayed on). ' + B(IS_WAS_PAST[a]) + ' blijven wonen = had stayed on: nog eerder.',
      'Waarom niet ' + B('hebben') + '? Blijven en komen krijgen altijd ' + B('zijn') + '.'];
    const hebDeel = 'Waarom niet ' + B('hebben') + '? Werkwoorden van beweging of verandering (gaan, komen, vertrekken, worden, kapotgaan, verhuizen) en ook blijven en zijn krijgen ' + B('zijn') + ' in de voltooide tijd. Ze hebben geen lijdend voorwerp.';
    if (/is een deelwoord/.test(x)) return past ? [
      'Kijk naar het Engels: ' + B('had') + ' + deelwoord (had left) = nog eerder in het verleden. In het Nederlands: ' + B(a) + ' + deelwoord (was vertrokken). ' + B(IS_WAS_NOW[a]) + ' + deelwoord = has left of left.', hebDeel] : [
      'Kijk naar het Engels: de gewone verleden tijd (broke, went, left). Voor een afgelopen gebeurtenis gebruikt het Nederlands de voltooide tijd: ' + B(a) + ' + deelwoord. ' + B(IS_WAS_PAST[a]) + ' + deelwoord = had ...: nog eerder.', hebDeel];
    const hebBeschr = 'Waarom niet ' + B('hebben') + '? Hier staat geen deelwoord maar een beschrijving (moe, mooi, in Rotterdam). Een beschrijving gaat altijd met ' + B('zijn') + ': het weer was mooi.';
    return past ? [
      'Kijk naar het Engels: ' + B(IS_WAS_EN[a]) + ' = verleden tijd, dus ' + B(a) + '. ' + B(IS_WAS_NOW[a]) + ' is de nu-vorm (' + IS_WAS_EN[IS_WAS_NOW[a]] + '): dat zou betekenen dat het nu zo is.', hebBeschr] : [
      'Kijk naar het Engels: ' + B(IS_WAS_EN[a]) + ' = nu, dus ' + B(a) + '. ' + B(IS_WAS_PAST[a]) + ' is de verleden tijd (' + IS_WAS_EN[IS_WAS_PAST[a]] + ').', hebBeschr];
  }
  // the explanation without the filled sentence (it stands above already) and without the closing Dus: ..., with the
  // reason from the English first and an optional line last
  const reasonX = (x, first, last) => {
    const lis = (String(x || '').match(/<li>[\s\S]*?<\/li>/g) || []).slice(1).filter(li => !/^<li>Dus:/.test(li));
    return '<ul class="x-list"><li>' + first + '</li>' + lis.join('') + (last ? '<li>' + last + '</li>' : '') + '</ul>';
  };
  function isWasItems(list) {
    return list.map(it => {
      const a = String(it.show || it.a[0]).toLowerCase(), [tense, heb] = isWasWhy(it, a);
      // the English line first (after the sentence), the hebben line last
      const x = reasonX(it.x, tense, heb);
      return {
        kind: 'choice', eng: 'choice', key: 'isw:' + it.q, q: esc(it.q) + ' <span class="q-hint">' + esc(it.en) + '</span>',
        o: shuffle([a, ...IS_WAS_OPTS[a]]), a, x, rule: it.rule || null, en: it.en, noWhy: true,
      };
    });
  }
  const WERD_OPTS = { is: ['was', 'werd', 'wordt'], was: ['is', 'werd', 'wordt'], werd: ['is', 'was', 'wordt'], waren: ['zijn', 'werden', 'worden'] };
  function werdWhy(it, a) {
    const B = w => '<b>' + w + '</b>', had = /\bhad\b/.test(it.en || ''), many = a === 'waren';
    // what comes after the gap: a participle (passive, or a verb that takes zijn) or an adjective (boos, donkerder)
    const after = String(it.q).split('___')[1] || '', pp = (after.toLowerCase().match(/\p{L}+/gu) || []).find(w => VLEX.ppInf.has(w));
    const ppInf = pp && [].concat(VLEX.ppInf.get(pp))[0], zijnVerb = ppInf && VERB_BY_INF[ppInf] && /^is/.test(VERB_BY_INF[ppInf].aux);
    if (a === 'werd' && !pp) return 'Kijk naar het Engels: ' + B('became / got') + ' + een beschrijving (boos, donker, beter) = ' + B('werd') + ': worden = veranderen. ' + B('Was') + ' boos = was angry (zo was het). ' + B('Is') + ' boos = is angry (nu).';
    if (a === 'is' && zijnVerb) return 'Kijk naar het Engels: ' + B('has ...ed') + ' (has left, has moved): gewoon het perfectum van ' + B(ppInf) + ', dat ' + B('zijn') + ' krijgt. Geen passief: het onderwerp doet het zelf. ' + B('Werd') + ' + deelwoord is passief, dat past hier niet.';
    if (a === 'werd') return 'Kijk naar het Engels: ' + B('was ...ed') + ' of ' + B('was being ...ed') + ' = het gebeurde toen: ' + B('werd') + ' + deelwoord. ' + B('Is') + ' + deelwoord = has been ...ed (nu klaar). ' + B('Was') + ' + deelwoord = had been ...ed (nog eerder).';
    if (a === 'is') return 'Kijk naar het Engels: ' + B('has been ...ed') + ' = het is nu klaar, je ziet het resultaat: ' + B('is') + ' + deelwoord. ' + B('Werd') + ' = was being ...ed: toen, in een verhaal.';
    if (had) return 'Kijk naar het Engels: ' + B('had (been) ...ed') + ' = nog eerder dan een ander moment in het verleden: ' + B(a) + ' + deelwoord. ' + B(many ? 'Werden' : 'Werd') + ' = ' + (many ? 'were' : 'was') + ' being ...ed: op dat moment zelf.';
    return 'Kijk naar het Engels: ' + B('was') + ' + een beschrijving (vol, moeilijk, boos), geen deelwoord. Dat is gewoon het verleden van zijn: ' + B('was') + '. ' + B('Werd') + ' = became.';
  }
  function werdItems(list) {
    return list.map(it => {
      const a = String(it.show || it.a[0]).toLowerCase();
      return {
        kind: 'choice', eng: 'choice', key: 'iww:' + it.q, q: esc(it.q) + ' <span class="q-hint">' + esc(it.en) + '</span>',
        o: shuffle([a, ...WERD_OPTS[a]]), a, x: reasonX(it.x, werdWhy(it, a)), rule: it.rule || null, en: it.en, noWhy: true,
      };
    });
  }
  // separable verbs: imperfectum, perfectum, om ... te
  // step by step: the base verb, the particle at the end, ge- and te in the middle, heeft or is, and the bijzin
  function sepWhy(v, part, base, auxes, te) {
    const b = VERB_BY_INF[base], k = verbKind(v), impBase = v.imp_s.split(' ')[0];
    const kindTxt = k === 'zwak' ? 'zwak: stam + -te / -de (\'t kofschip)' : k === 'gemengd' ? 'gemengd: half zwak, half sterk' : 'sterk: de klinker verandert, leer de rij';
    const li = t => '<li>' + t + '</li>';
    return '<b>' + esc(v.inf) + '</b> = <b>' + esc(part) + '</b> + <b>' + esc(base) + '</b>' + (v.en ? ' (' + esc(v.en) + ')' : '') +
      '<ul class="x-list">' +
      li('<b>Het werkwoord zelf</b>: ' + esc(base) + (b ? ' → ' + esc(b.imp_s) + ', ' + esc(b.pp) : '') + ' (' + kindTxt + '). Een scheidbaar werkwoord gaat precies zo, met het deeltje erbij.') +
      li('<b>Imperfectum</b>: hij <b>' + esc(impBase) + '</b> ... <b>' + esc(part) + '</b>. In een hoofdzin staat het vervoegde werkwoord op plek 2 en gaat het deeltje naar het <b>eind</b> van de zin (alles wat erbij komt, staat ertussen).') +
      li('<b>Perfectum</b>: hij <b>' + esc(auxes[0]) + '</b> ' + esc(v.pp) + '. Het deelwoord is één woord: <b>' + esc(part) + '</b> + <b>' + esc(v.pp.slice(part.length)) + '</b>' +
        (/^ge/.test(v.pp.slice(part.length)) ? ': <b>ge-</b> staat tussen het deeltje en het werkwoord, niet ervoor (niet <span class="nee">ge' + esc(v.pp) + '</span>).' : '.') +
        ' Hulpwerkwoord <b>' + esc(auxes.join(' / ')) + '</b>' + (auxes.includes('is') ? ': het gaat om een beweging of verandering (van plaats of toestand).' : ': gewone handeling, dus hebben.')) +
      li('<b>Om ... te</b>: om <b>' + esc(te) + '</b>. Ook <b>te</b> staat in het midden, tussen ' + esc(part) + ' en ' + esc(base) + ' (niet <span class="nee">te ' + esc(v.inf) + '</span>).') +
      li('<b>Om ... te heeft geen eigen onderwerp</b>: de vorm blijft hetzelfde, wie het ook doet. Wie het doet, staat in de hoofdzin: <b>Hij</b> is van plan om ' + esc(te) + '. <b>Wij</b> zijn van plan om ' + esc(te) + '. Alleen het werkwoord van de hoofdzin (is / zijn) verandert.') +
      li('<b>Bijzin</b>: alles weer aan elkaar, achteraan: ..., omdat hij <b>' + esc(part + impBase) + '</b> / ..., omdat hij <b>' + esc(v.pp) + '</b> ' + esc(auxes[0]) + '.') +
      '</ul>';
  }
  // the separable verb drill: 20 common verbs, each as a form row and in 4 sentences of different kinds (about 100)
  function sepCore(d) {
    const core = new Set(d.gram.scheidbaar_core);
    const per = {}, zin = d.gram.scheidbaar_zinnen.filter(z => core.has(z.inf)).filter(z => { const p = per[z.inf] = per[z.inf] || new Set(); if (p.size >= 4 || p.has(z.form)) return false; p.add(z.form); return true; });
    return shuffle(sepItems(d.verbs.filter(v => core.has(v.inf))).concat(sepZinItems(zin)));
  }
  function sepItems(verbs) {
    const ok = verbs.filter(v => /\s/.test(v.imp_s || '') && v.pp && v.pp !== '-' && /heeft|is/.test(v.aux) && v.inf.startsWith(v.imp_s.split(' ').pop()));
    return shuffle(ok).map(v => {
      const part = v.imp_s.split(' ').pop(), base = v.inf.slice(part.length), auxes = String(v.aux).split('/'), te = part + ' te ' + base;
      const ans = [];
      auxes.forEach(a => [', ', ',', ' / ', '/', '; '].forEach(sep => { ans.push([v.imp_s, a + ' ' + v.pp, te].join(sep)); ans.push([v.imp_s, a + ' ' + v.pp, 'om ' + te].join(sep)); }));
      return {
        kind: 'typed', rowInputs: true, key: 'qs:' + v.inf,
        q: '<span class="q-rule">Hoofdzin: het deeltje achteraan (kwam ... aan). Deelwoord en te: in het midden (aangekomen, aan te komen).</span><br><b class="qd-inf">' + esc(v.inf) + '</b>' + (v.en ? ' <span class="q-hint">' + esc(v.en) + '</span>' : '') +
          '<span class="qd-rows"><span class="qd-row"><span class="qd-t">imperfectum</span><span class="qd-f">hij ___</span></span><span class="qd-row"><span class="qd-t">perfectum</span><span class="qd-f">hij ___</span></span><span class="qd-row"><span class="qd-t">te + heel werkwoord</span><span class="qd-f">Het is goed om ___ . <i>(It is good to ...)</i></span></span></span>' +
          '<span class="q-how"><span class="q-hint">typ elke vorm in zijn eigen vak; Enter gaat naar het volgende vak (bv. kwam aan, is aangekomen, aan te komen). In het derde vak geen tijd en geen onderwerp: alleen deeltje + te + werkwoord</span></span>',
        feedback: g => rowsFeedback([['imperfectum', [v.imp_s], v.imp_s], ['perfectum', auxes.map(a => a + ' ' + v.pp), auxes[0] + ' ' + v.pp], ['te + heel werkwoord', [te, 'om ' + te], te]], String(g || '').replace(/(^|,\s*)hij\s+/g, '$1')),
        a: ans, show: v.imp_s + ', ' + auxes[0] + ' ' + v.pp + ', ' + te,
        x: sepWhy(v, part, base, auxes, te),
        rule: 'kwam aan, is aangekomen, om aan te komen',
      };
    });
  }

  // separable verbs in real sentences: where does the particle go in this situation? gaps + (verb · situation)
  function sepZinItems(list) {
    return L(list).map(it => {
      const n = (it.q.match(/___/g) || []).length, w = String(it.a[0]).split(' ');
      const parts = n > 1 ? [w[0], w.slice(1).join(' ')] : [it.a[0]];
      let i = 0;
      const filled = esc(it.q).replace(/___/g, () => '<b>' + esc(parts[i++] || '') + '</b>');
      return {
        kind: 'write', html: true, eng: 'typ', key: 'qsz:' + it.q,
        q: esc(it.q).replace(/___/g, '<span class="q-gap">___</span>') + ' <span class="q-br">(' + esc(it.inf) + ' &middot; ' + esc(it.form) + ')</span>',
        a: withSplit(it.a), show: n > 1 ? parts.join(' ... ') : it.a[0], hint: '<i>' + esc(it.en) + '</i>', // the English sentence, so you know what it says
        x: '<ul class="x-list"><li>' + filled + '</li><li>' + it.why + '</li></ul>', en: it.en || '', rule: 'Scheidbare werkwoorden in zinnen',
      };
    });
  }

  // what does zou add? The sentence without zou (with its English) and with zou: choose what the zou sentence means
  // a situation (who you talk to, what you know) and two Dutch sentences, with and without zou: pick the one that fits
  function zouMeaningItems(list, uses) {
    return L(list).filter(it => it.sit).map(it => {
      const [name, why] = (uses || {})[it.use] || ['', ''];
      const a = it.pick === 'zonder' ? it.zonder : it.met;
      return {
        kind: 'choice', wide: true, key: 'zb:' + it.met,
        q: esc(it.sit) + ' <b>Wat zeg je?</b>', show: a, o: shuffle([it.met, it.zonder]), a, en: it.sit_en, fbEn: it.pick === 'zonder' ? it.zonder_en : it.a, noWhy: true, rule: 'Met of zonder zou? ' + name,
        x: '<ul class="x-list"><li><b>Met zou</b>: ' + esc(it.met) + ' <i>' + esc(it.a) + '</i></li><li><b>Zonder zou</b>: ' + esc(it.zonder) + ' <i>' + esc(it.zonder_en) + '</i></li>' +
          '<li>' + (it.pick === 'zonder' ? '<b>Hier zonder zou</b>: het is zeker, gewoon of direct, dus geen zou nodig.' : '<b>Hier met zou</b>: ' + esc(name) + '. ' + why) + '</li></ul>',
      };
    });
  }


  // comparing: groter dan, het grootst, de grootste, even groot als
  const CMP_IRR = [['Dit boek is ___ dan dat boek.', 'goed', 'beter', 'This book is better than that book.'], ['Ik drink ___ koffie dan thee.', 'veel', 'meer', 'I drink more coffee than tea.'],
    ['Ik eet ___ vlees dan vroeger.', 'weinig', 'minder', 'I eat less meat than before.'], ['Ik drink ___ thee dan koffie.', 'graag', 'liever', 'I prefer tea to coffee.'],
    ['Dit is het ___ restaurant van de stad.', 'goed', 'beste', 'This is the best restaurant in the city.'], ['Wie heeft het ___ geld?', 'veel', 'meeste', 'Who has the most money?']];
  // why this spelling: -er has a vowel after it (open syllable rules), -st does not (the word stays as it is)
  function cmpSpellWhy(a, kind) {
    const [b, e, c, st] = a, out = [];
    if (kind === 'b') return out;
    const dub = /([bdfgklmnprstz])\1/.test(e) && !/([bdfgklmnprstz])\1/.test(b), one = /([aeou])\1/.test(b) && !/([aeou])\1/.test(e);
    const fv = /f$/.test(b) && /v/.test(e), sz = /s$/.test(b) && /z/.test(e);
    if (kind === 'c') {
      if (/der$/.test(c) && /r$/.test(b)) out.push('Eindigt op -r: + <b>der</b> (' + b + ' → ' + c + ').');
      else if (dub) out.push('Korte klank: na -er komt een klinker, dus de medeklinker <b>dubbel</b> om de klank kort te houden (' + b + ' → ' + c + ').');
      else if (one) out.push('Lange klank: na -er is de lettergreep open, dus <b>één</b> klinker is genoeg (' + b + ' → ' + c + ').');
      else if (fv) out.push('f wordt <b>v</b> voor -er (' + b + ' → ' + c + ').');
      else if (sz) out.push('s wordt <b>z</b> voor -er (' + b + ' → ' + c + ').');
    } else {
      out.push('Bij <b>-st</b> verandert het woord zelf niet: ' + b + ' + st = <b>' + st + '</b>' + (/s$/.test(b) ? ' (geen extra s)' : '') + '.');
      if (dub) out.push('Dus geen dubbele medeklinker: ' + st + ', niet ' + e.replace(/e$/, '') + 'st. Dubbel alleen als er een klinker achter komt: ' + e + ', ' + c + '.');
      if (one) out.push('De dubbele klinker blijft: ' + st + '. Eén klinker alleen als er direct een klinker achter komt: ' + e + '.');
      if (kind === 'se') out.push('Voor een zelfstandig naamwoord komt er nog <b>-e</b> achter: ' + st + 'e.');
    }
    return out;
  }
  function cmpItems(gram, core) {
    // core: the common adjectives only (one noun each), so the round is about the rules, not 200 words
    const keepAdj = new Set(core), usedAdj = new Set();
    const ns = shuffle(drillNouns(gram).filter(n => n.cmp && n.a[2] && n.a[3] && n.a[5] && n.a[6]).filter(n => keepAdj.has(n.a[0]) && !usedAdj.has(n.a[0]) && usedAdj.add(n.a[0]))).map(({ art, w, en, a }, i) => {
      const het = art === 'het', th = het ? 'dit' : 'deze', that = het ? 'dat' : 'die';
      const F = [
        [Art(th) + ' ' + w + ' is ___ dan ' + that + ' ' + w + '.', a[2], 'This ' + en + ' is ' + a[5] + ' than that one.', 'vergrotende trap: + <b>er</b> (+ dan)'],
        ['Dit is ' + art + ' ___ ' + w + '.', a[3] + 'e', 'This is the ' + a[6] + ' ' + en + '.', 'overtreffende trap voor een zelfstandig naamwoord: + <b>ste</b>'],
        [Art(th) + ' ' + w + ' is even ___ als ' + that + ' ' + w + '.', a[0], 'This ' + en + ' is as ' + a[4] + ' as that one.', '<b>even ... als</b> = as ... as: de twee zijn <b>gelijk</b>, dus de gewone vorm (' + a[0] + '). -er + dan alleen als het ene méér is dan het andere: ' + a[2] + ' dan'],
      ];
      const [q, ans, qen, why] = F[i % F.length], sp = ans !== a[0] ? adjSpellHint(a, ans) : '';
      return {
        kind: 'typed', key: 'qc:' + w, q: (sp ? '<span class="q-rule">' + sp + '</span><br>' : '') + esc(q) + ' <span class="q-hint">(' + esc(a[0]) + ')</span>' + enLineNot(qen, ans),
        diagnose: g => {
          const t = norm(g);
          if (i % F.length === 2 && (t === norm(a[2]) || /e?r$/.test(t) && t !== norm(a[0]))) return 'Dat is de vergrotende trap (' + a[2] + ' dan). Bij even ... als zijn de twee gelijk: ' + a[0] + '.';
          if (i % F.length === 0 && /r$/.test(a[0]) && t === norm(a[0] + 'er')) return 'Eindigt op -r: + der, dus ' + a[2] + '.';
          if (i % F.length === 1 && t === norm(a[3])) return 'Voor een zelfstandig naamwoord komt er -e achter: ' + a[3] + 'e.';
          return '';
        },
        a: [ans], show: ans, x: '<ul class="x-list"><li>' + why + '.</li>' + cmpSpellWhy(a, ['c', 'se', 'b'][i % F.length]).map(t => '<li>' + t + '</li>').join('') +
          (i % F.length === 1 ? '<li><b>' + art + '</b>: dat komt van het zelfstandig naamwoord (' + art + ' ' + esc(w) + '). Een overtreffende trap krijgt altijd de of het ervoor.</li>' : '') +
          '<li>Alle vormen: even ' + esc(a[0]) + ' als · ' + esc(a[2]) + ' dan · het ' + esc(a[3]) + ' · ' + art + ' ' + esc(a[3]) + 'e ' + esc(w) + '</li></ul>', rule: 'groter dan, het grootst, de grootste, even groot als',
      };
    });
    const irr = CMP_IRR.map(([q, b, ans, en]) => ({ kind: 'typed', key: 'qci:' + q, q: '<span class="q-rule">Onregelmatig: deze vorm maak je niet met -er of -st. Je moet hem kennen.</span><br>' + esc(q) + ' <span class="q-hint">(' + b + ')</span>' + enLineNot(en, ans), a: [ans], show: ans, x: esc(b) + ' is onregelmatig: <b>' + ({ goed: 'goed, beter, best', veel: 'veel, meer, meest', weinig: 'weinig, minder, minst', graag: 'graag, liever, liefst' }[b] || '') + '</b>.<br>Alle vier: goed, beter, best · veel, meer, meest · weinig, minder, minst · graag, liever, liefst.' }));
    const out = [];
    ns.forEach((it, i) => { out.push(it); if (i % 4 === 3 && irr.length) out.push(irr.shift()); });
    return out.concat(irr);
  }

  // one drill: all verb kinds mixed (the id stays drill-alles, so earlier scores count)
  const QUICK_DRILLS = [
    { id: 'drill-alles', game: 'werkwoordbaas', short: 'Werkwoordstijden', ex: 'schreef, heeft geschreven, had geschreven', label: 'Quick drill: werkwoordstijden' },
  ];
  // the grammar reflexes (game snelregels)
  // ---- Quick drill: één of twee klinkers, of een dubbele medeklinker (groot / grote, maken / maak), or a double consonant (dik / dikke) ----
  // A long a, e, o, u is written once at the end of a syllable (open: gro-te, ma-ken) and twice when a consonant
  // closes the syllable (groot, maak, maak-te, duur-der). A short vowel before -e / -en keeps its syllable closed
  // by doubling the consonant (dik-ke, zit-ten).
  const KV = 'aeiouyëé';
  const isV = ch => KV.includes(ch);
  // split before the consonant(s) of the last syllable: gro-te, maak-te, dik-ke, wer-ken, la-chen; null without a split
  function sylSplit(w) {
    let i = w.length - 1;
    while (i >= 0 && !isV(w[i])) i--;          // the last vowel (of the ending)
    while (i > 0 && isV(w[i - 1])) i--;          // its whole vowel group
    let j = i;
    while (j > 0 && !isV(w[j - 1])) j--;         // the consonants before it
    if (j === 0 || j === i) return null;
    const run = w.slice(j, i);
    const at = run.length === 1 || run === 'ch' ? j : run.endsWith('ch') ? i - 2 : i - 1;
    return [w.slice(0, at), w.slice(at)];
  }
  const LONG = { a: 'aa', e: 'ee', o: 'oo', u: 'uu' };
  // the vowel sound of a one-syllable word or stem: [letters, start index]
  const lastVowel = w => { const m = /(ooi|aai|oei|eeuw|ieuw|aa|ee|oo|uu|ij|ei|ui|ou|au|oe|ie|eu|[aeiouy])[^aeiouy]*$/.exec(w); return m ? m[1].replace(/w$/, '') : ''; };
  // bold the syllable that matters: before the ending (gro-te), or the last syllable of a word without one (verlaag)
  const showSplit = (w, sp) => boldLast(sp[0]) + '-' + esc(sp[1]);
  const boldLast = w => { const m = /[^aeiouy]?[aeiouy]+[^aeiouy]*$/.exec(w); const i = m ? m.index : 0; return esc(w.slice(0, i)) + '<b>' + esc(w.slice(i)) + '</b>'; };
  const FIXED = 'een vaste klank (ij, ei, ui, ou, au, oe, ie, eu, ooi, aai, oei): die verandert nooit';
  // one line about a word: is the syllable with the vowel open or closed, and what that means.
  // hasEnd: the word has an ending (-e, -en, -er, -te, -de) and is split before it (gro-te); else its last syllable counts (groot, ver-laag)
  function sylLine(w, hasEnd) {
    const sp = hasEnd ? sylSplit(w) : null;
    const s1 = sp ? sp[0] : hasEnd ? w.replace(/(ere|en|er|e)$/, '') : w, v = lastVowel(s1), open = isV(s1[s1.length - 1]);
    const shown = sp ? showSplit(w, sp) : boldLast(w);
    const tail = (/[^aeiouy]+$/.exec(s1) || [''])[0];
    if (v.length >= 2 && !(v.length === 2 && v[0] === v[1] && LONG[v[0]])) return shown + ': <b>' + v + '</b> is ' + FIXED + '.';
    if (open && LONG[v]) return shown + ': de lettergreep eindigt op een klinker (<b>open</b>), dan is één <b>' + v + '</b> al lang.';
    if (!open && v.length === 2) return shown + ': de lettergreep eindigt op een medeklinker (<b>gesloten</b>), dan schrijf je de lange klank met twee: <b>' + v + '</b>.';
    if (sp && s1.slice(-1) === sp[1][0] && /[bdfgklmnprst]/.test(sp[1][0])) return shown + ': korte <b>' + v + '</b>; de medeklinker staat er <b>dubbel</b>, zodat de lettergreep gesloten blijft. Met één ' + sp[1][0] + ' (' + esc(s1.slice(0, -1) + '-' + sp[1]) + ') zou je een lange ' + v + ' horen.';
    if (sp && tail.length >= 1 && !open) return shown + ': korte <b>' + v + '</b>, en de lettergreep blijft gesloten (er staan al twee medeklinkers: ' + esc(tail + sp[1][0]) + '). Niets verdubbelen.';
    if (!open && v.length === 1) return shown + ': korte <b>' + v + '</b> in een gesloten lettergreep.';
    return shown + '.';
  }
  const fvNote = (a, b) => /f$/.test(a) && /v/.test(b) ? 'En f wordt <b>v</b> voor een klinker (' + a + ' → ' + b + ').' : /s$/.test(a) && /z/.test(b) ? 'En s wordt <b>z</b> voor een klinker (' + a + ' → ' + b + ').' : '';
  // the hint under a klinker question: one general rule, split by long and short sound
  const KL_HOW_ALL = '<b>Lange klank</b> (aa, ee, oo, uu): komt er een klinker achter? Dan één letter (bo-men, gro-te). Komt er een medeklinker achter of niets? Dan twee (boom, groot).' +
    '<br><b>Korte klank</b> (a, e, i, o, u): die moet kort blijven. Komt er een klinker achter (-e, -en, -er)? Dan de medeklinker dubbel (pot → pot-ten, dik → dik-ke).';
  function klItem(key, q, ans, from, en, kind, fromEnd, ansEnd) {
    const lines = [sylLine(from, fromEnd), sylLine(ans, ansEnd !== false)];
    const fv = fvNote(from, ans);
    return {
      kind: 'typed', key: 'kl:' + key,
      q: q + enLineNot(en, ans) + '<span class="q-how"><br><span class="q-hint">' + KL_HOW_ALL + '</span></span>',
      a: [ans], show: ans, rule: 'Eén of twee klinkers: open en gesloten lettergrepen',
      x: '<ul class="x-list">' + lines.map(l => '<li>' + l + '</li>').join('') + (fv ? '<li>' + fv + '</li>' : '') + '<li>Dus: <b>' + esc(from) + '</b> → <b>' + esc(ans) + '</b>' + (kind ? ' (' + kind + ')' : '') + '.</li></ul>',
    };
  }
  function klinkerItems(gram, verbs) {
    const out = [], seenA = new Set();
    const one = s => /^[a-z]+$/.test(s);
    const PLAIN = /^(lang|klein|diep|wijd|warm|zacht|blauw|bruin|zwart|nieuw|mooi|kort|oud|vies|vrij|licht|sterk|jong|saai|luid|stijf|goed|vast|grijs|koud|wild)$/;
    shuffle(drillNouns(gram)).forEach(({ art, w, en, cmp, a }) => {
      const [b, e, c] = a;
      if (seenA.has(b) || !one(b) || !e) return;
      const long = /([aeou])\1/.test(b) && !/([aeou])\1/.test(e), dub = /([bdfgklmnprst])\1e$/.test(e) && !/([bdfgklmnprst])\1$/.test(b);
      if (!long && !dub && !PLAIN.test(b)) return;
      seenA.add(b);
      const useCmp = cmp && c && /er$/.test(c) && Math.random() < .4;
      if (useCmp) {
        const dd = art === 'het' ? ['Dit', 'dat'] : ['Deze', 'die'];
        out.push(klItem('n:' + b, esc(dd[0] + ' ' + w + ' is ') + '<span class="q-gap">___</span>' + esc(' dan ' + dd[1] + '.') + ' <span class="q-hint">(' + esc(b) + ')</span>', c, b, 'This ' + en + ' is ' + (a[5] || 'more ' + a[4]) + ' than that one.', 'vergrotende trap'));
      } else out.push(klItem('n:' + b, esc(art + ' ') + '<span class="q-gap">___</span>' + esc(' ' + w) + ' <span class="q-hint">(' + esc(b) + ')</span>', e, b, 'the ' + a[4] + ' ' + en, 'met -e'));
    });
    const NONE = /^(werken|fietsen|antwoorden|helpen|zoeken|kijken|denken|wachten|bouwen|duren|groeien|huilen|lachen|rusten|poetsen|branden)$/;
    shuffle(L(verbs)).forEach(v => {
      if (!/(te|de)$/.test(v.imp_s || '') || /\s/.test(v.imp_s) || !one(v.inf)) return;
      const st = v.imp_s.slice(0, -2), inf = v.inf;
      if (/[^aeiou](er|el|en|em)$/.test(st)) return; // luister-en, wandel-en: an unstressed e (uh), the rule does not apply
      const add = /([aeou])\1[^aeiou]+$/.test(st) && !/([aeou])\1/.test(inf), dub = /([bdfgklmnprst])\1en$/.test(inf);
      if (!add && !dub && !NONE.test(inf)) return;
      const en = (VERB_EN[inf] || v.en || '').split(' / ')[0];
      const r = Math.random();
      if (r < .45) out.push(klItem('v:' + inf, 'ik <span class="q-gap">___</span> <span class="q-hint">(' + esc(inf) + ')</span>', st, inf, 'I ' + en.replace(/^to /, ''), 'ik-vorm, de stam', true, false));
      else if (r < .75) out.push(klItem('v:' + inf, 'ik ' + esc(st) + ', wij <span class="q-gap">___</span> <span class="q-hint">(meervoud)</span>', inf, st, 'I ' + en.replace(/^to /, '') + ', we ' + en.replace(/^to /, ''), 'wij-vorm'));
      else out.push(klItem('v:' + inf, 'gisteren <span class="q-gap">___</span> hij <span class="q-hint">(' + esc(inf) + ', verleden tijd)</span>', v.imp_s, inf, en + ', past tense', 'imperfectum: stam + ' + v.imp_s.slice(-2), true));
    });
    return shuffle(out);
  }
  const QUICK_RULES = [
    { id: 'adjectief', short: 'Bijvoeglijk naamwoord: -e of niet', ex: 'een groot huis, het grote huis', build: d => adjEItems(d.gram) },
    { id: 'woordvolgorde', short: 'Woordvolgorde na een verbindingswoord', ex: 'maar ik werkte, daarom werkte ik, omdat ik werkte', build: d => woItems(d.gram) },
    // the forms (kwam aan, is aangekomen, om aan te komen) and the same verbs in real sentences, mixed
    { id: 'scheidbaar', short: 'Scheidbare werkwoorden', ex: 'kwam aan, is aangekomen, om aan te komen. Gisteren bracht ze haar zus mee.', build: d => sepCore(d) },
    { id: 'vergelijken', short: 'Vergelijken', ex: 'groter dan, het grootst, de grootste', build: d => shuffle(vglTypedItems(L(d.gram.vergelijken)).concat(cmpItems(d.gram, d.gram.vgl_core))) },
    { id: 'klinkers', short: 'Spelling: één of twee klinkers, dubbele medeklinker', ex: 'groot, grote; maken, ik maak; strak, strakke', build: d => klinkerItems(d.gram, d.verbs) },
  ];
  QUICK_RULES.forEach(q => { q.game = 'snelregels'; });
  const GAMES = [
    { id: 'snelregels', group: 'Werk hieraan', engine: 'boss', title: 'Quick drill', sub: 'Grammar reflexes: one rule at a time, short phrases',
      topics: QUICK_RULES.map(q => ({ id: q.id, label: q.short, round: 12, build: q.build })) },
    // Werkwoorden
    { id: 'werkwoordbaas', group: 'Werkwoorden', engine: 'boss', title: 'Werkwoordbaas', sub: 'Type the verb form: present tense and dt, past tense of strong verbs, perfectum, plusquamperfectum',
      topics: [
        { id: 'presens', label: 'Presens: typ de vorm', build: d => presensItems(coreGram(d)) },
        mixedTopic('verleden', 'Verleden tijd typen: imperfectum, perfectum of allebei (werkte, heeft gewerkt; liep, is gelopen)', [
          { id: 'imperfectum', label: 'Imperfectum', use: 'Imperfectum', build: d => imperfectItems(quarter(d, 0), true) },
          { id: 'perfectum', label: 'Perfectum', use: 'Perfectum', build: d => perfectItems(quarter(d, 1)) },
          { id: 'zwak-sterk-rij', label: 'De hele rij typen: werkte, gewerkt / liep, gelopen', use: 'Imperfectum en perfectum', build: d => verbRowItems(quarter(d, 2)) },
          { id: 'sterk-zwak', label: 'Eén vorm typen: sterk en zwak door elkaar', use: 'Eén vorm', build: d => stamItems(quarter(d, 3)) },
          { id: 'regel-toepassen', label: 'Regel toepassen: typ imperfectum en perfectum', use: 'Regel toepassen', build: d => ruleApplyItems(quarter(d, 0).concat(quarter(d, 2)).filter((v, i) => i % 2)) },
        ]),
        { id: 'plusquamperfectum', label: 'Plusquamperfectum', build: d => plusquamItems(d.verbs) },
        // Quick drills (the red block at the top of the hub): one rule of the recipe at a time, 10 questions, rule shown
        ...QUICK_DRILLS.map(q => ({ id: q.id, label: q.label, quick: true, keepOrder: true, round: 10, build: d => quickDrillItems(d.verbs).map(it => Object.assign(it, { ruleId: 'regel-toepassen' })) })),
        { id: 'h1-onregelmatig', label: 'Verleden tijd van de onregelmatige werkwoorden (floot, heeft gefloten)', build: () => onregOpNiveauItems(1) },
        { id: 'h3-onregelmatig', label: 'Verleden tijd van de onregelmatige werkwoorden (koos, heeft gekozen)', build: () => onregOpNiveauItems(3) },
        { id: 'h4-onregelmatig', label: 'Verleden tijd van de onregelmatige werkwoorden (koos, heeft gekozen)', build: () => onregOpNiveauItems(4) },
      ] },
    { id: 'werkwoordrenner', group: 'Werkwoorden', engine: 'choice', round: 15, title: 'Werkwoordkeuze', sub: "Quick choices: d, t or dt ('t kofschip), hebben or zijn, had or was",
      topics: [
        { id: 'dt', label: 'd, t of dt: kies of typ de goede vorm', build: d => dtItems(coreGram(d), coreVerbs(d)) }, // the past forms are in zwak-sterk
        { id: 'zwak-sterk', label: 'Typ de goede vorm: liep of loopte, werkte of werkde?', build: d => verbFormItems(coreVerbs(d), d.gram) },
        { id: 'hebben-zijn', label: 'Hebben of zijn: heb / ben en had / was', build: d => shuffle(hebbenZijnItems(coreVerbs(d)).concat(hadWasItems(coreVerbs(d)))) },
        { id: 'welke-tijd', label: 'Welke tijd?', build: d => chooseItems(L(d.gram.tijd_kiezen), 'tk').map(tijdSteps).map(noRush) },
        { id: 'h4-tijden', label: 'Perfectum of imperfectum?', build: d => chooseItems(L(d.gram.tijden_h4), 'tj4').map(noRush) },
        // is, was or werd: a passive then (werd verkocht), the result now (is verkocht), earlier (was verkocht), became (werd boos)
        { id: 'is-was-werd', label: 'Is, was of werd?', build: d => werdItems(L(d.gram.is_was_werd)) },
        { id: 'toekomst', label: 'Toekomst: zal, gaat of zou + infinitief', build: d => chooseItems(L(d.gram.futurum), 'fut').map(toekomstSteps).map(noRush) },
        { id: 'voltooid-toekomend', label: 'Voltooid toekomende tijd: zal ... hebben gedaan', build: d => chooseItems(L(d.gram.vtt), 'vtt').map(noRush) },
        { id: 'tijden-verschil', label: 'Verschil: tijden', round: 6, build: d => setItems(d.gram.tijden_contrast, 'tc') },
      ] },
    { id: 'modalen', group: 'Werkwoorden', engine: 'choice', title: 'Moet, hoeft of mag?', sub: 'moeten / hoeven / mogen, te or om te or no te',
      topics: [
        { id: 'modalen', label: 'Modale werkwoorden', build: d => chooseItems(d.gram.modalen, 'mod') },
        { id: 'te', label: 'Te / om te / geen te', zelf: d => zelfItems(d.gram.zelf_te, 'zte'), build: d => chooseItems(d.gram.te_om, 'te') },
        { id: 'verschil', label: 'Verschil: zet naast elkaar', round: 6, build: d => setItems(d.gram.mod_contrast, 'mc') },
      ] },

    // Zinnen
    { id: 'er', group: 'Zinnen', engine: 'choice', title: 'Er-keuze', sub: 'Use er: there is, erop / eraan / ermee, ik heb er twee, ik ben er geweest, and when to say hem / het / ze or op hem instead',
      topics: [
        { id: 'er-of-niet', label: 'Er of niets', build: d => chooseItems(d.gram.er_of_niet, 'ern', ['er', '-']) },
        { id: 'er-vz', label: 'Er + voorzetsel', zelf: d => zelfItems(d.gram.zelf_er, 'zer'), build: d => focusVerb(chooseItems(d.gram.er_vz, 'ervz')) },
        { id: 'verwijzen', label: 'Hem, het, ze of er?', build: d => focusVerb(chooseItems(d.gram.er_verwijzen, 'erv')) },
        { id: 'er-getal', label: 'Er bij getal en plaats', build: d => chooseItems(d.gram.er_getal_plaats, 'ergp') },
        { id: 'daar-vz', label: 'Daar + voorzetsel: daarmee, daarop, daarna', build: d => focusVerb(chooseItems(L(d.gram.daar_vz), 'dvz')) },
        { id: 'om-dat', label: 'Er + voorzetsel: om of dat? Ik geniet ervan om, wij zorgen ervoor dat', build: d => focusVerb(chooseItems(L(d.gram.om_dat_h3), 'od3')) },
        { id: 'er-dat', label: 'Er + voorzetsel + dat-zin: erop dat, ervoor zorgen dat', build: d => focusVerb(chooseItems(L(d.gram.er_dat), 'erd')) },
      ] },
    { id: 'zinnenbouwer', group: 'Zinnen', engine: 'build', title: 'Zinnenbouwer', sub: 'Put the blocks in order: word order, split er, het / er / preposition, separable verbs, want / omdat / daarom',
      topics: [
        { id: 'woordvolgorde', label: 'Woordvolgorde', build: d => orderItems(d.gram.woordvolgorde, 'wv') },
        { id: 'niet-plaats', label: 'Waar staat niet?', build: d => orderItems(L(d.gram.niet_plaats), 'nip') },
        { id: 'het-er', label: 'Het, er, voorzetsel', build: d => orderItems(d.gram.het_er, 'het') },
        { id: 'er-splitsen', label: 'Er splitsen', build: d => orderItems(d.gram.er_bouwen, 'erb') },
        { id: 'scheidbaar', label: 'Scheidbare werkwoorden', build: d => orderItems(d.gram.scheidbaar, 'sch') },
        // want / omdat / daarom and omdat / daarom, nadat / daarna in one topic (each bank keeps its key prefix, so saved mistakes stay)
        { id: 'voegwoorden', label: 'Want, omdat, daarom; nadat, daarna', build: d => [...orderItems(d.gram.voegwoorden, 'vw'), ...orderItems(L(d.gram.zb_bijwoorden), 'zbb')] },
        { id: 'betoog', label: 'Ten eerste, bovendien, kortom: de volgorde', build: d => orderItems(L(d.gram.betoog_zinnen), 'btz') },
        { id: 'betoog-structuur', label: 'Een betoog in de goede volgorde', build: d => orderItems(L(d.gram.betoog_structuur), 'bts', true) },
        { id: 'scheidbaar-zich', label: 'Scheidbaar + zich + voorzetsel (B2)', build: d => orderItems(L(d.gram.scheidbaar_zich), 'szo') },
        { id: 'bijzin-werkwoorden', label: 'Werkwoorden achteraan (B2)', build: d => orderItems(L(d.gram.bijzin_werkwoorden), 'bzw') },
        { id: 'afhangen-eens', label: 'Zinnen bouwen: afhangen van, het eens zijn', build: d => orderItems(L(d.gram.afh_eens_bouw), 'afhb') },
        { id: 'het-er-uitdr', label: 'Zinnen bouwen met vaste uitdrukkingen: het en er', build: d => orderItems(L(d.gram.het_er_bouw), 'hebw') },
        // Op Niveau H6: er / daar with separable and reflexive verbs (Ik ga daar niet op in, Hij legt zich er niet bij neer)
        { id: 'h3-o6', label: 'Maak de zin af, let op het werkwoord', build: d => orderItems(d.gram.zinnen_h3_o6, 'o63') },
        { id: 'er-positie', label: 'Er en het voorzetsel in de zin: Ik wacht er al weken op, Ik denk er even over na', build: d => orderItems(L(d.gram.er_positie_h3), 'erp3') },
        { id: 'conj-h1', label: 'Conjuncties en adverbia: de woordvolgorde (aangezien, naarmate, hoe ... hoe, indirecte vraag)', build: d => orderItems(L(d.gram.conj_volgorde_h1), 'cjv1') },
        { id: 'er-scheidbaar', label: 'Er en daar bij scheidbare en wederkerende werkwoorden: daar niet op in, zich er niet bij neer (H6)', build: d => orderItems(L(d.gram.er_scheidbaar), 'ers') },
        { id: 'twee-objecten', label: 'Twee objecten: ik geef het hem, ik geef hem het boek', build: d => orderItems(L(d.gram.twee_objecten), 'two') },
      ] },
    { id: 'grammatica', group: 'Zinnen', engine: 'choice', title: 'Grammaticakeuze', sub: 'Relative pronouns, waar + preposition, possessives, hun/hen, zich, comparing, reported speech',
      topics: [
        // die / dat / wat / waar, waar + voorzetsel and met wie in one topic; each bank keeps its own key prefix, so saved mistakes stay
        { id: 'die-dat', label: 'Die, dat, wat, waar(over), met wie', zelf: d => zelfItems(d.gram.zelf_rel, 'zrel'), build: d => uniqQ([...chooseItems(d.gram.die_dat_wat, 'ddw'), ...chooseItems(d.gram.waar_vz, 'wvz'), ...chooseItems(L(d.gram.rel_wie), 'rw')]) },
        { id: 'zijn-haar', label: 'Zijn / haar / hun', build: d => chooseItems(d.gram.zijn_haar_zich, 'zh').map(it => { it.gloss = it.o.map(o => [o, POSS_EN[o] || '']); return it; }) },
        { id: 'hun-hen', label: 'Hun / hen / ze', build: d => chooseItems(d.gram.hun_hen, 'hh') },
        { id: 'zich', label: 'Zich (wederkerend)', build: d => chooseItems(d.gram.zich, 'zi') },
        { id: 'vergelijken', label: 'Vergelijken: kies de vorm, dan of als', zelf: d => zelfItems(d.gram.zelf_vgl, 'zvgl'), build: d => shuffle(chooseItems(L(d.gram.vergelijken), 'vgl').concat(chooseItems(d.gram.dan_als, 'da'))) },
        { id: 'vergelijken-verschil', label: 'Verschil: even / -er / -st', round: 6, build: d => setItems(d.gram.vergelijken_contrast, 'vglc') },
        { id: 'scheidbaar-zich', label: 'Scheidbaar + zich (invullen)', build: d => chooseItems(L(d.gram.scheidbaar_zich_choice), 'szc') },
        { id: 'verschil', label: 'Verschil: zet naast elkaar', round: 6, build: d => setItems(d.gram.gram_contrast, 'gc') },
      ] },

    // A2 basis: the small words you need everywhere
    { id: 'basis', group: 'Woorden', engine: 'choice', title: 'Basis', sub: 'A2 basics: prepositions of time and place, question words, pronouns, where niet goes',
      topics: [
        { id: 'vz-tijd', label: 'Voorzetsels van tijd: om drie uur, op maandag, in mei', build: d => chooseItems(L(d.gram.vz_tijd), 'vzt') },
        { id: 'vz-plaats', label: 'Voorzetsels van plaats: op tafel, in de kast, aan de muur, naar huis', build: d => chooseItems(L(d.gram.vz_plaats), 'vzp') },
        { id: 'vraagwoorden', label: 'Vraagwoorden: wie, wat, waar, wanneer, hoe, welk / welke', build: d => chooseItems(L(d.gram.vraagwoorden), 'vrw') },
        { id: 'voornaamwoorden', label: 'Persoonlijke voornaamwoorden: ik / mij / me, hij / hem', build: d => chooseItems(L(d.gram.voornaamwoorden), 'pvn').map(pronounX) },
        { id: 'niet', label: 'Waar staat niet?', build: d => nietTyped(d.gram.niet_a2) },
      ] },
    // Woorden
    { id: 'snelrenner', group: 'Woorden', engine: 'choice', round: 15, title: 'Snelle keuze', sub: 'Two-way choices: de or het, niet or geen, mooi or mooie, dan or als',
      topics: [
        { id: 'de-het', label: 'De / het', noHard: true, build: d => nounItems(d.gram) },
        { id: 'niet-geen', label: 'Niet / geen', build: d => chooseItems(d.gram.niet_geen, 'ng', ['niet', 'geen']) },
        { id: 'adjectief', label: 'Mooi / mooie', build: d => chooseItems(d.gram.adjectief_e, 'adj') },
        { id: 'verschil', label: 'Verschil: zet naast elkaar', round: 6, build: d => setItems(d.gram.snel_contrast, 'sc') },
      ] },
    { id: 'voorzetsels', group: 'Woorden', engine: 'choice', title: 'Voorzetselkeuze', sub: 'Fixed prepositions',
      topics: [
        { id: 'valkuilen', label: 'Mijn valkuilen', build: d => prepsAll(d).filter((it, i) => WEAK_PREPS.includes(d.preps[i].phrase)) },
      ] },
    { id: 'voorzetselrenner', group: 'Woorden', engine: 'choice', round: 15, title: 'Voorzetsels bij werkwoorden', sub: 'Which preposition goes with which verb or phrase, in a whole sentence with the verb underlined.',
      topics: [
        { id: 'werkwoorden', label: 'Werkwoord + voorzetsel: typ het voorzetsel', build: d => prepRunItems(d, p => !isPhrase(p)) },
        { id: 'uitdrukkingen', label: 'Zijn / hebben + voorzetsel: typ het voorzetsel', build: d => prepRunItems(d, isPhrase) },
        { id: 'verschil', label: 'Verschil: aan / van / over, aan / naar', round: 6, build: d => setItems(d.gram.vz_contrast, 'vzc') },
      ] },
    { id: 'woordkoppel', group: 'Woorden', engine: 'choice', title: 'Woordkoppel', sub: 'Use each word: fill it into its example sentence, or pick the Dutch for the English. The wrong options are words of the same kind.',
      topics: [
        { id: 'uitdrukkingen', label: 'Uitdrukkingen', build: words(d => [...pairItems(d.vocab, isIdiom), ...bankPairs(d.gram.uitdrukkingen, 'uitd')]) },
        { id: 'brief', label: 'Briefzinnen', build: words(d => bankPairs(d.gram.brief_paren, 'brp')) },
      ] },

    // Examen
    { id: 'schrijven', group: 'Examen', engine: 'choice', title: 'Schrijfkeuze', sub: 'For the writing exam: linking words (bovendien, echter, daardoor), the word order after them, and fixed phrases for formal letters',
      topics: [
        mixedTopic('signaalwoorden', 'Signaalwoorden: welk woord past, en de woordvolgorde erna', [
          { id: 'verbinders', label: 'Welk signaalwoord past? (betekenis)', use: 'Betekenis', build: d => chooseItems(d.gram.verbinders, 'vb') },
          { id: 'in-de-zin', label: 'Woordvolgorde na het signaalwoord', use: 'Woordvolgorde', build: d => chooseItems(d.gram.verbinder_zin, 'vbz') },
          { id: 'b2', label: 'B2-signaalwoorden: niettemin, immers, vandaar dat', use: 'Betekenis', build: d => chooseItems(L(d.gram.signaal_extra), 'sgx') },
          { id: 'structuur', label: 'Structuurwoorden: welk woord past? tijd, opsomming, reden, tegenstelling ...', use: 'Betekenis', build: d => chooseItems(L(d.gram.structuurwoorden), 'stw') },
        ], { zelf: d => zelfItems(d.gram.zelf_signaal.concat(d.gram.combineren), 'zsg') }),
        { id: 'brief', label: 'Formele brief', build: d => chooseItems(d.gram.brief_zinnen, 'brf') },
        { id: 'formeel', label: 'Formeler schrijven', build: d => chooseItems(L(d.gram.formeel), 'frm') },
      ] },
    { id: 'conjuncties', group: 'Zinnen', engine: 'choice', title: 'Conjuncties', sub: 'Linking words: en / maar / want, toen / nadat / zodra, omdat / doordat / zodat, mits / tenzij / hoewel, and omdat versus daarom',
      topics: [
        { id: 'tijd', label: 'Tijd: toen, nadat, zodra ...', zelf: d => zelfItems(d.gram.zelf_tijd, 'ztijd'), build: d => chooseItems(L(d.gram.conj_tijd), 'cjt') },
        { id: 'reden', label: 'Reden en gevolg: omdat, daarom, want, dus', zelf: d => zelfItems(d.gram.zelf_reden, 'zred'), build: d => uniqQ([...chooseItems(L(d.gram.conj_reden), 'cjr'), ...chooseItems(L(d.gram.conj_adverbia), 'cja')]) },
        { id: 'daar-woorden', label: 'Daar-woorden en voegwoorden: daarom, daardoor, daarvoor, daarna; doordat, zodat, nadat', zelf: d => zelfItems(d.gram.zelf_daar, 'zdaar'), build: d => chooseItems(L(d.gram.daar_woorden), 'dwd') },
        { id: 'voorwaarde', label: 'Voorwaarde en tegenstelling', zelf: d => zelfItems(d.gram.zelf_voorwaarde, 'zvw'), build: d => chooseItems(L(d.gram.conj_voorwaarde), 'cjv') },
        { id: 'verschil', label: 'Verschil: zet naast elkaar', round: 6, build: d => setItems(d.gram.conj_contrast, 'cjc') },
      ] },
    { id: 'zou', group: 'Werkwoorden', engine: 'choice', title: 'Zou(den)', sub: 'Every use of zou: a wish, the unreal (als ik ... had), unconfirmed news, advice, polite requests',
      topics: [
        { id: 'betekenis', label: 'Met of zonder zou? Kies de zin die bij de situatie past', build: d => zouMeaningItems(d.gram.zou_betekenis, d.gram.zou_betekenis_uses) },
        mixedTopic('alle', 'Wanneer zou? Wens, irrealis, onzeker nieuws, advies en zou of zal door elkaar', [
          { id: 'wens', label: 'Een wens', use: 'Gebruik: een wens', build: d => chooseItems(L(d.gram.zou_wens), 'zw') },
          { id: 'irrealis', label: 'Als ik ... had (irrealis)', use: 'Gebruik: niet echt (als ik ... had)', build: d => chooseItems(L(d.gram.zou_irrealis), 'zir') },
          { id: 'onzeker', label: 'Onzekere informatie', use: 'Gebruik: onzeker nieuws', build: d => chooseItems(L(d.gram.zou_onzeker), 'zon') },
          { id: 'advies', label: 'Een advies', use: 'Gebruik: een advies', build: d => chooseItems(L(d.gram.zou_advies), 'zad') },
          { id: 'mogelijkheid', label: 'Een mogelijkheid (zou kunnen)', use: 'Gebruik: een mogelijkheid', build: d => chooseItems(L(d.gram.zou_mogelijkheid), 'zmo') },
          { id: 'zal', label: 'Zou of zal', use: 'Zou of zal?', build: d => chooseItems(L(d.gram.zou), 'zou') },
          { id: 'voorstel', label: 'Een voorstel of een afspraak die niet doorging', use: 'Gebruik: een voorstel of een afspraak', build: d => chooseItems(L(d.gram.zou_voorstel), 'zvs') },
        ], { zelf: d => zelfItems(d.gram.zelf_zou, 'zzou') }),
        { id: 'verschil', label: 'Verschil: zet naast elkaar', round: 6, build: d => setItems(d.gram.zou_contrast, 'zc') },
      ] },
    { id: 'passief', group: 'Zinnen', engine: 'choice', title: 'Passief', sub: 'Passive in every tense, with modals, worden or zijn, and the door phrase',
      topics: [
        { id: 'tijden', label: 'In alle tijden', zelf: d => zelfItems(d.gram.passief_omzetten, 'pot', pasSteps), build: d => uniqQ([...chooseItems(L(d.gram.passief_tijden), 'pt'), ...chooseItems(L(d.gram.passief), 'pas')]) },
        { id: 'modaal', label: 'Met kan / moet / zou kunnen', zelf: d => zelfItems(d.gram.passief_omzetten_modaal, 'pom', pasSteps), build: d => chooseItems(L(d.gram.passief_modaal), 'pm') },
        { id: 'worden-zijn', label: 'Worden of zijn', zelf: d => zelfItems(d.gram.passief_omzetten, 'pot', pasSteps), build: d => chooseItems(L(d.gram.passief_worden_zijn), 'pwz') },
        { id: 'er', label: 'Er wordt gedanst: passief zonder onderwerp', zelf: d => zelfItems(d.gram.passief_omzetten_er, 'poe', pasSteps), build: d => chooseItems(L(d.gram.passief_er), 'per') },
      ] },
    // the passive typed: the active sentence is given, you type the passive one
    { id: 'passieftypen', group: 'Zinnen', engine: 'typ', title: 'Passief typen', sub: 'Rewrite an active sentence as a passive one, in the same tense',
      topics: [
        { id: 'tijden', label: 'Actief naar passief: alle tijden, met of zonder door', build: d => writeItems(L(d.gram.passief_omzetten), 'pot').map(pasSteps) },
        { id: 'modaal', label: 'Actief naar passief: met moet / kan / mag', build: d => writeItems(L(d.gram.passief_omzetten_modaal), 'pom').map(pasSteps) },
        { id: 'er', label: 'Actief naar passief: met er (Er is een fiets gestolen)', build: d => writeItems(L(d.gram.passief_omzetten_er), 'poe').map(pasSteps) },
        { id: 'h2-modaal', label: 'Passief met een modaal (mag geleend worden)', build: d => verbHint(writeItems(L(d.gram.passief_modaal_h2), 'pm2')) },
        { id: 'actief', label: 'Passief naar actief: maak de zin actief', build: d => writeItems(L(d.gram.passief_naar_actief), 'pna') },
      ] },
    { id: 'combinaties', group: 'Woorden', engine: 'choice', round: 15, title: 'Woordcombinaties', sub: 'Fixed verb + noun pairs (een besluit nemen) and word formation (be- / ver- / ont-, -ing, -heid)',
      topics: [
        { id: 'collocaties', label: 'Werkwoord + naamwoord', build: d => chooseItems(L(d.gram.collocaties), 'col') },
        { id: 'woordvorming', label: 'Woordvorming', build: d => chooseItems(L(d.gram.woordvorming), 'wvm') },
        mixedTopic('families', 'Werkwoordfamilies door elkaar: denken, doen, gaan, geven, kijken, plegen, raken, stellen ...', [
          { id: 'denken', label: 'Denken: nadenken, bedenken, verdenken', use: 'denken', build: d => chooseItems(L(d.gram.denken), 'dnk') },
          { id: 'doen', label: 'Doen: aandoen, opdoen, meedoen', use: 'doen', build: d => chooseItems(L(d.gram.doen), 'den') },
          { id: 'gaan', label: 'Gaan: langsgaan, meegaan, vergaan, omgaan', use: 'gaan', build: d => chooseItems(L(d.gram.gaan), 'gan') },
          { id: 'geven', label: 'Geven: aangeven, opgeven, toegeven', use: 'geven', build: d => chooseItems(L(d.gram.geven), 'gvn') },
          { id: 'halen', label: 'Halen: ophalen, inhalen, herhalen', use: 'halen', build: d => chooseItems(L(d.gram.halen), 'hln') },
          { id: 'houden', label: 'Houden: ophouden, onthouden, inhouden', use: 'houden', build: d => chooseItems(L(d.gram.houden), 'hdn') },
          { id: 'kijken', label: 'Kijken: opkijken, uitkijken, verkijken', use: 'kijken', build: d => chooseItems(L(d.gram.kijken), 'kjk') },
          { id: 'laten', label: 'Laten: verlaten, loslaten, toelaten', use: 'laten', build: d => chooseItems(L(d.gram.laten), 'ltn') },
          { id: 'leiden', label: 'Leiden: afleiden, begeleiden, aanleiding', use: 'leiden', build: d => chooseItems(L(d.gram.leiden), 'ldn') },
          { id: 'lichten', label: 'Lichten: inlichten, toelichten, oplichten', use: 'lichten', build: d => chooseItems(L(d.gram.lichten), 'lch') },
          { id: 'lopen', label: 'Lopen: verlopen, oplopen, uitlopen', use: 'lopen', build: d => chooseItems(L(d.gram.lopen), 'lpn') },
          { id: 'maken', label: 'Maken: meemaken, afmaken, uitmaken', use: 'maken', build: d => chooseItems(L(d.gram.maken), 'mkn') },
          { id: 'plegen', label: 'Plegen: wat pleeg je?', use: 'plegen', build: d => chooseItems(L(d.gram.coll_plegen), 'plg') },
          { id: 'raken', label: 'Raken: gewond, verliefd, gewend raken', use: 'raken', build: d => chooseItems(L(d.gram.raken), 'rkn') },
          { id: 'slaan', label: 'Slaan: afslaan, opslaan, overslaan', use: 'slaan', build: d => chooseItems(L(d.gram.slaan), 'sln') },
          { id: 'staan', label: 'Staan: bestaan, vaststaan, verstaan', use: 'staan', build: d => chooseItems(L(d.gram.staan), 'stn') },
          { id: 'stellen', label: 'Stellen: uitstellen, voorstellen, vaststellen', use: 'stellen', build: d => chooseItems(L(d.gram.stellen), 'stl') },
          { id: 'vallen', label: 'Vallen: opvallen, meevallen, tegenvallen', use: 'vallen', build: d => chooseItems(L(d.gram.vallen), 'vln') },
          { id: 'vangen', label: 'Vangen: opvangen, vervangen, ontvangen', use: 'vangen', build: d => chooseItems(L(d.gram.vangen), 'vng') },
          { id: 'werken', label: 'Werken: meewerken, uitwerken, verwerken', use: 'werken', build: d => chooseItems(L(d.gram.werken), 'wrk') },
          { id: 'zetten', label: 'Zetten: verzetten, inzetten, uitzetten', use: 'zetten', build: d => chooseItems(L(d.gram.zetten), 'ztn') },
        ]),
        { id: 'rekenen', label: 'Rekenen: optellen, delen, keer', build: d => learnFirst(chooseItems(L(d.gram.rekenen), 'rek')) },
        { id: 'grafiek', label: 'Een grafiek of tabel beschrijven', build: d => learnFirst(chooseItems(L(d.gram.grafiek_beschrijven), 'grf')) },
      ] },
    { id: 'zinnen', group: 'Woorden', engine: 'choice', title: 'Veelgebruikte zinnen', sub: 'Ready-made phrases for everyday Dutch, so you do not have to build every sentence from scratch',
      topics: [
        { id: 'alledaags', label: 'Alledaags', build: words(d => bankPairs(L(d.gram.zinnen_alledaags), 'zal')) },
        { id: 'boek', label: 'B2-uitdrukkingen per thema', build: words(d => bankPairs(L(d.gram.zinnen_boek), 'zbk')) },
        { id: 'gesprek', label: 'Mening en gesprek', build: words(d => bankPairs(L(d.phrases).filter(p => ['opinion', 'argument', 'conversation', 'emotion'].includes(p.cat)), 'phg')) },
        { id: 'uitdrukkingen', label: 'Uitdrukkingen', build: words(d => bankPairs(L(d.phrases).filter(p => p.cat === 'idiom'), 'phi')) },
        { id: 'tijd', label: 'Over vroeger en nu vertellen: In die tijd, Sindsdien, Tegenwoordig', build: words(d => bankPairs(L(d.phrases).filter(p => p.cat === 'time'), 'pht')) },
        { id: 'formeel', label: 'Formeel vragen en schrijven: Zou u mij kunnen vertellen, Naar aanleiding van', build: words(d => bankPairs(L(d.phrases).filter(p => p.cat === 'formal'), 'phf')) },
        { id: 'verbinden', label: 'Verbindingswoorden in een zin: zodra, terwijl, tenzij', build: words(d => bankPairs(L(d.phrases).filter(p => p.cat === 'connectors'), 'phc')) },
        { id: 'chattaal', label: 'Chattaal: ff, idd, mss, sws, m\'n (en hoe je het netjes zegt)', build: d => chooseItems(L(d.gram.chattaal), 'cht') },
        { id: 'afhangen-eens', label: 'Het hangt ervan af, ik ben het ermee eens, akkoord gaan, afspreken', zelf: d => zelfItems(d.gram.zelf_afh_eens, 'zafh'), build: d => focusVerb(chooseItems(L(d.gram.afh_eens), 'afh')) },
        { id: 'het-er-uitdr', label: 'Het redden, het opgeven, er goed uitzien: vaste uitdrukkingen met het en er', zelf: d => zelfItems(d.gram.zelf_het_er, 'zher'), build: d => chooseItems(L(d.gram.het_er_uitdr), 'her') },
        { id: 'vz-of-niet', label: 'Met of zonder voorzetsel? Ik zie de hond, ik kijk naar de hond', build: d => focusVerb(chooseItems(L(d.gram.vz_of_niet_h3), 'vzn')) },
        { id: 'vaste-paren', label: 'Vaste paren: wikken en wegen, voor dag en dauw', build: d => chooseItems(L(d.gram.vaste_paren_h3), 'vp3') },
        { id: 'ter-ten', label: 'Ter of ten? Ter vergelijking, ten gevolge van, ten noorden van', build: d => chooseItems(L(d.gram.ter_ten), 'ttn') },
        { id: 'oude-naamval', label: 'Oude naamvalsvormen: ten einde raad, uit den boze, op den duur', build: d => chooseItems(L(d.gram.oude_naamval), 'onv') },
        { id: 'woordkeuze-h2', label: 'Welk woord past het best?', build: d => chooseItems(L(d.gram.woordkeuze_h2), 'wk2') },
        { id: 'idioom-h2', label: 'Uitdrukkingen en receptieve woorden', build: d => chooseItems(L(d.gram.idioom_h2), 'id2') },
        { id: 'versterkingen-h2', label: 'Versterkingen (kerngezond, apetrots, doodmoe)', build: d => writeItems(L(d.gram.versterkingen_h2), 'vst2').map(it => Object.assign(it, { eng: 'typ' })) },
        { id: 'woordkeuze-h3', label: 'Welk woord past het best?', build: d => chooseItems(L(d.gram.woordkeuze_h3), 'wk3') },
        { id: 'uitgaan-naar-h4', label: 'Handige zinnen (mijn voorkeur gaat uit naar, de voorkeur geven aan, tegenvallen, betreuren, goed voor elkaar)', build: d => chooseItems(L(d.gram.uitgaan_naar_h4), 'uin4') },
        { id: 'woordkeuze-h4', label: 'Welk woord past het best?', build: d => chooseItems(L(d.gram.woordkeuze_h4), 'wk4') },
        { id: 'samengesteld-h4', label: 'Samengestelde woorden en de tussen-s', build: d => writeItems(L(d.gram.samengesteld_h4), 'sw4').map(it => Object.assign(it, { eng: 'typ' })) },
        { id: 'ter', label: 'Ter plaatse, ter sprake, ter beschikking: vaste combinaties met ter', zelf: d => zelfItems(d.gram.zelf_ter, 'zter'), build: d => chooseItems(L(d.gram.ter), 'ter') },
      ] },
    { id: 'betoog', group: 'Examen', engine: 'choice', title: 'Betoog', sub: 'Build an argument: ten eerste / ten tweede / ten slotte, bovendien, enerzijds ... anderzijds, weliswaar ... maar, kortom',
      topics: [
        { id: 'meer-argumenten', label: 'Meerdere argumenten: daarbij komt, wat nog belangrijker is, reden temeer om (H3)', build: d => chooseItems(L(d.gram.meer_argumenten), 'mar') },
        { id: 'opbouw', label: 'Signaalwoorden in een betoog', zelf: d => zelfItems(d.gram.zelf_signaal, 'zsg'), build: d => chooseItems(L(d.gram.betoog_opbouw), 'bto') },
        { id: 'verschil', label: 'Verschil: zet naast elkaar', round: 6, build: d => setItems(d.gram.betoog_contrast, 'btc') },
      ] },
    { id: 'woordfamilies', group: 'Woorden', engine: 'choice', title: 'Woorden die op elkaar lijken', sub: 'Similar words side by side: one verb with different prefixes (aankijken, opkijken, uitkijken) and words learners mix up (kennen, weten, kunnen)',
      topics: [
        { id: 'werkwoorden', label: 'Eén werkwoord, andere voorvoegsels', round: 6, build: d => setItems(L(d.gram.wf_werkwoorden), 'wfw') },
        { id: 'verwar', label: 'Bijna hetzelfde: kennen of weten, liggen of leggen, al of nog', round: 6, build: d => setItems(L(d.gram.wf_verwar), 'wfv') },
        { id: 'voorvoegsels', label: 'Werkwoordfamilies: aanstellen, uitstellen, vaststellen ... (de betekenis)', build: words(d => pairItems(d.vocab, v => outsideBook(v) && isFamily(v))) },
      ] },
    { id: 'opniveau', group: 'Woorden', engine: 'choice', title: 'Op Niveau', sub: 'The words, idioms and verbs with a preposition of each Op Niveau chapter',
      topics: OP_NIVEAU.flatMap(([n, name]) => {
        const inCh = v => chaptersOf(v).includes(n);
        return [
          { id: 'h' + n + '-woorden', label: 'H' + n + ' ' + name + ': woorden', build: words(d => pairItems(d.vocab, v => inCh(v) && !isIdiom(v) && !v.tags.some(isPrepTag))) },
          { id: 'h' + n + '-uitdrukkingen', label: 'H' + n + ' ' + name + ': uitdrukkingen', build: words(d => pairItems(d.vocab, v => inCh(v) && isIdiom(v) && !v.tags.some(isPrepTag))) },
          { id: 'h' + n + '-voorzetsels', label: 'H' + n + ' ' + name + ': werkwoord + voorzetsel', build: d => d.vocab.filter(v => inCh(v) && v.tags.some(isPrepTag)).map(v => {
            const ws = v.nl.replace(/[()]/g, '').split(/\s+/), last = ws.filter(w => PREPS.includes(w)).pop();
            const phrase = v.nl.replace(/[()]/g, '').replace(/\s+/g, ' ');
            if (!last || !v.example) return null;
            const it = prepItem(phrase, last, v.example, v.en, v.example_en || '', 'onvz:' + v.nl, v.diff);
            // a verb in a hand-written comparison (letten op / passen op, besteden aan / doorbrengen): the comparison under the answer
            const vs = it && vsHtml([{ nl: v.nl, en: v.en, example: v.example, exampleEn: v.example_en }], d.gram.woord_verschil);
            if (vs && it && /x-vs/.test(vs) && (d.gram.woord_verschil || []).some(st => st.words.some(z => (z.m || [z.w]).some(m => m.toLowerCase() === v.nl.toLowerCase())))) it.x = (it.x || '') + vs;
            return it;
          }).filter(Boolean) },
        ];
      }).concat([
        // every Op Niveau word by how common it is (bold, italic or normal in the book): top 2000 you type (use it),
        // 2000 tot 5000 you pick and then spell (recognise and use), boven 5000 you only pick (recognise)
        // top 2000: typed in its example sentence with only the English as a clue (also the form: bestaat for bestaan uit);
        // a word whose sentence does not work that way is typed from the English
        { id: 'freq-vet', label: 'Top 2000: typ het woord', build: d => {
          const inS = wordTypeItems(d.vocab, d.verbs, v => v.freq === 'vet', 'f2k', true).map(it => Object.assign(it, { eng: 'typ' })), done = new Set(inS.map(it => it.src));
          return inS.concat(words(d => pairItems(d.vocab, v => v.freq === 'vet' && !done.has(v.nl)))(d).map(it => it.kind === 'choice' && it.typed ? Object.assign({}, it.typed) : it));
        } },
        { id: 'freq-cursief', label: '2000 tot 5000: kies het woord en spel het', build: words(d => pairItems(d.vocab, v => v.freq === 'cursief')) },
        { id: 'freq-normaal', label: 'Boven 5000: herken het woord', build: d => words(d => pairItems(d.vocab, v => v.freq === 'normaal'))(d).map(it => it.kind === 'choice' ? Object.assign({}, it, { spell: null, typed: undefined, noPromote: true }) : it) },
      ]) },
    { id: 'situaties', group: 'Woorden', engine: 'choice', title: 'Woorden per situatie', sub: 'Concrete words for describing a picture or a situation: clothing, appearance, the kitchen, safety, graphs and more',
      topics: THEMES.map(([id, label]) => ({ id, label, build: words(d => bankPairs(L(d.gram['thema_' + id]), 'th-' + id).concat(pairItems(d.vocab, v => vocThemeOf(v) === id))) })) },
    { id: 'woordtypen', group: 'Woorden', engine: 'typ', title: 'Woorden typen', sub: 'Every word of an Op Niveau chapter in its example sentence (type the word, or the form the sentence needs: bewegen, bewoog), and every verb as a row (koos, heeft gekozen)',
      how: 'Typ wat er op de lege plek hoort en druk Enter. Tussen haakjes: de betekenis, of het woord als de zin een andere vorm nodig heeft (bewegen: bewoog). Zie je alleen een werkwoord? Typ dan de rij: imperfectum en perfectum (koos, heeft gekozen). Hint: eerst de eerste letters, dan de helft. Weet ik niet: je ziet het antwoord (telt als fout).',
      topics: [
        ...OP_NIVEAU.map(([n, name]) => ({ id: 'h' + n, label: 'Op Niveau H' + n + ' ' + name + ': typ de woorden in de zin en de verleden tijd van de werkwoorden', build: d => wordTypeItems(d.vocab, d.verbs, inChapter(n), 'wt').concat(verbRowWriteItems(chapterVerbRows(d.vocab, d.verbs, n))) })),
      ] },
    { id: 'meervoud', group: 'Woorden', engine: 'typ', title: 'Meervoud', sub: 'Type the plural: -en, -s, \'s, -ën, -eren, spelling changes (vriendinnen, bomen, brieven) and words with no plural',
      how: 'Typ het meervoud en druk Enter (de mag erbij). Geen meervoud? Typ een streepje (-). Hint: eerst de eerste letters, dan de helft. Na elk antwoord zie je de regel.',
      topics: [
        { id: 'regels', label: 'Meervoud: alle regels (vriendinnen, bomen, auto\'s, kinderen, geen meervoud)', build: d => plurBank(d.gram.meervoud) },
        { id: 'verkleinwoord', label: 'Verkleinwoorden: huisje, autootje, boompje, balletje, koninkje', build: d => verkBank(d.gram.verkleinwoord) },
      ] },
    { id: 'vervoegen', group: 'Werkwoorden', engine: 'typ', title: 'Vul in en vervoeg', sub: 'Type the verb phrase in the right form and order: Gisteren ___ niet aan de afwas (ik · ontkomen aan · imperfectum). Hint helps.',
      how: 'Typ alleen wat er op de lege plek hoort (het werkwoord, en wat er tussen staat) en druk Enter. Hoofdletters en leestekens tellen niet, spelling wel. Hint: eerst de eerste letters, dan de helft van elk woord. Weet ik niet: je ziet het antwoord (telt als fout).',
      topics: [
        { id: 'gebiedende-wijs', label: 'Gebiedende wijs: Doe het raam dicht. Wacht u hier maar.', build: d => writeItems(L(d.gram.gebiedende_wijs), 'gbw') },
        // is / was, zijn / waren: a description or a deelwoord, an earlier past or not; the English decides
        { id: 'is-was', label: 'Is of was, zijn of waren?', build: d => isWasItems(L(d.gram.is_was)) },
        { id: 'reageer-h2', label: 'Herschrijf en reageer met het woord', build: d => writeItems(L(d.gram.reageer_h2), 'rg2') },
        { id: 'reageer-h3', label: 'Reageer met het woord', build: d => writeItems(L(d.gram.reageer_h3), 'rg3') },
        { id: 'het-er', label: 'Het of er, dat of daar: Ik probeer het, Ik wacht erop, Daar wacht ik op', build: d => focusVerb(writeItems(L(d.gram.het_er_dat_daar), 'hed')) },
        { id: 'h1-voorzetsels', label: 'Het voorzetsel in een zin', build: d => vzTekstItems(L(d.gram.vz_tekst_h1), 'vzt1') },
        { id: 'h1-vorm', label: 'Verleden tijd of deelwoord?', build: d => verbHint(writeItems(L(d.gram.vorm_h1), 'vm1')) },
        { id: 'h2-voorzetsels', label: 'Het voorzetsel in een zin', build: d => vzTekstItems(L(d.gram.vz_tekst_h2), 'vzt2') },
        { id: 'h2-vorm', label: 'Onregelmatige werkwoorden, verleden tijd of deelwoord?', build: d => verbHint(writeItems(L(d.gram.vorm_h2), 'vm2')) },
        { id: 'h1-formeel', label: 'Formele conjuncties (aangezien, mits, indien, ofschoon, opdat, naarmate)', build: d => writeItems(L(d.gram.conj_formeel), 'cjf') },
        { id: 'h2-zinnen', label: 'Vul in en vervoeg', build: d => vervoegItems(d.gram.zin_vervoegen_h2, 'vv2') },
        { id: 'h3-zinnen', label: 'Vul in en vervoeg', build: d => vervoegItems(d.gram.zin_vervoegen_h3, 'vv3') },
        { id: 'h4-zinnen', label: 'Vul in en vervoeg', build: d => vervoegItems(d.gram.zin_vervoegen_h4, 'vv4') },
        { id: 'h4-imperfectum', label: 'Kon, moest, wist, vond', build: d => vervoegItems(d.gram.imperfectum_h4, 'ip4') },
        { id: 'h4-grafiek', label: 'Een grafiek beschrijven, stijgen en dalen vervoegen', build: d => vervoegItems(d.gram.grafiek_vervoegen_h4, 'gv4') },
        { id: 'h4-voorzetsels', label: 'Het voorzetsel in een tekst', build: d => vzTekstItems(L(d.gram.vz_tekst_h4), 'vzt4') },
        { id: 'vorm', label: 'Imperfectum of participium? Vul de goede vorm in (las of gelezen)', build: d => verbHint(writeItems(L(d.gram.vorm_kiezen), 'vmk').concat(writeItems(L(d.gram.vorm_h4), 'vm4'), writeItems(L(d.gram.vorm_h1), 'vm1'), writeItems(L(d.gram.vorm_h2), 'vm2'))) },
        { id: 'h4-vorm', label: 'Verleden tijd of deelwoord?', build: d => verbHint(writeItems(L(d.gram.vorm_h4), 'vm4')) },
      ] },
    { id: 'examenopdracht', group: 'Examen', engine: 'opdracht', title: 'Examenopdracht', sub: 'A B2 writing or speaking task, typed: target words light up as you use them, word count, linking words, sentence starters and a model answer',
      topics: [
        { id: 'spreken-b1', label: 'Spreken B1 (getypt): reageren, vertellen, advies geven', build: d => speakTyped(d.gram.spreken_situatie, 'situatie', 'sps', d).concat(speakTyped(d.gram.spreken_vertellen, 'vertellen', 'spe', d), speakTyped(d.gram.spreken_advies, 'advies', 'spa', d), opdrachtItems(L(d.gram.examen_opdracht).filter(t => t.type === 'spreken' && t.level === 'B1'), 'exo', d)) },
        { id: 'spreken-b2', label: 'Spreken B2 (getypt): vergelijken, mening, standpunt verdedigen', build: d => speakTyped(d.gram.spreken_vergelijken, 'vergelijken', 'spg', d).concat(speakTyped(d.gram.spreken_mening, 'mening', 'spm', d), speakTyped(d.gram.betoog_mening, 'betoog', 'spb', d), opdrachtItems(L(d.gram.examen_opdracht).filter(t => t.type === 'spreken' && t.level === 'B2'), 'exo', d)) },
        { id: 'h1', label: 'Schrijven en spreken (typen)', build: d => opdrachtItems(d.gram.examen_opdracht_h1, 'exo1', d) },
        { id: 'h2', label: 'Schrijven en spreken (typen)', build: d => opdrachtItems(d.gram.examen_opdracht_h2, 'exo2', d) },
        { id: 'h3-h4', label: 'Schrijven en spreken (typen)', build: d => opdrachtItems(d.gram.examen_opdracht_h34, 'exo', d) },
        { id: 'h5-h6', label: 'Schrijven en spreken (typen)', build: d => opdrachtItems(d.gram.examen_opdracht_h56, 'exo56', d) },
        { id: 'schrijven-b1', label: 'Schrijven B1: formulier, e-mail, zinnen afmaken', build: d => opdrachtItems(L(d.gram.examen_opdracht).filter(t => t.type === 'schrijven' && t.level === 'B1'), 'exs', d) },
        { id: 'schrijven-b2', label: 'Schrijven B2: formele e-mail, samenvatting, betoog', build: d => opdrachtItems(L(d.gram.examen_opdracht).filter(t => t.type === 'schrijven' && t.level === 'B2'), 'exs', d) },
      ] },
    { id: 'combineren', group: 'Examen', engine: 'typ', title: 'Zinnen combineren', sub: 'Join two sentences with a linking word and type the result',
      topics: [
        { id: 'combineren', label: 'Twee zinnen, één zin', build: d => writeItems(d.gram.combineren, 'cmb') },
        { id: 'nominaliseren', label: 'Nominaliseren: omdat de prijzen stijgen → door de prijsstijging', build: d => writeItems(L(d.gram.nominaliseren), 'nom') },
        { id: 'formeler', label: 'Maak het formeel: je → u, krijgen → ontvangen', build: d => writeItems(L(d.gram.formeler), 'fml') },
      ] },
    { id: 'lezen', group: 'Examen', engine: 'lezen', title: 'Lezen', sub: 'Short texts with exam-style questions: main idea, what dit refers to, signal words',
      topics: [
        { id: 'praktisch', label: 'Praktische teksten (B1): brieven, regels, advertenties, bijsluiter', keepOrder: true, round: 8, build: d => readItems(L(d.gram.lezen).filter(t => t.level === 'B1')) },
        { id: 'teksten', label: 'Artikelen en meningen (B2): hoofdgedachte, verwijswoorden, bedoeling van de schrijver', keepOrder: true, round: 8, build: d => readItems(L(d.gram.lezen).filter(t => t.level !== 'B1')) },
      ] },
  ];

  // Items for a game: one topic, or (topicId null) all topics interleaved so a
  // big pool (450 dt items) cannot crowd out a small one (14 toen/als items).
  // Items shared by two topics (valkuilen is part of alle) appear once.
  function itemsFor(game, d, topicId) {
    if (topicId) { const t = game.topics.find(t => t.id === topicId); return t ? tagged(t, d) : []; }
    const lists = game.topics.map(t => shuffle(tagged(t, d)));
    const out = [], seen = new Set();
    for (let i = 0; lists.some(l => i < l.length); i++) {
      shuffle(lists).forEach(l => { const it = l[i]; if (it && !seen.has(it.key)) { seen.add(it.key); out.push(it); } });
    }
    return out;
  }
  function allItems(game, d) { return game.topics.flatMap(t => tagged(t, d)); }
  function tagged(t, d) { return t.build(d).map(it => { it.topic = t.label; it.topicId = t.id; dropSynonyms(it); if (!it.gloss) addGloss(it); cleanTags(it); return it; }); }
  // no tag ever shows as text: in HTML fields an escaped <em>, <strong>, <b>, <i>, <br> from a note becomes real formatting again,
  // plain-text fields (the English line, the rule name, the word table) lose their tags, and a [[word]] link mark is just the word
  const WIKI = t => t.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a);
  const UNESC = t => t.replace(/&lt;(\/?(?:em|strong|b|i|u|br)\s*\/?)&gt;/gi, '<$1>');
  const PLAIN = t => t.replace(/<br\s*\/?>/gi, ' ').replace(/&lt;\/?[a-z]+\s*\/?&gt;/gi, '').replace(/<[^>]+>/g, '').replace(/\s{2,}/g, ' ').trim();
  function cleanTags(it) {
    ['q', 'x'].forEach(f => { if (typeof it[f] === 'string') it[f] = WIKI(UNESC(it[f])); });
    ['en', 'fbEn', 'rule', 'tag'].forEach(f => { if (typeof it[f] === 'string') it[f] = PLAIN(WIKI(it[f])); });
    if (Array.isArray(it.gloss)) it.gloss = it.gloss.map(g => Array.isArray(g) ? g.map(z => typeof z === 'string' ? PLAIN(WIKI(z)) : z) : g);
  }
  // a multiple-choice option that fits just as well as the answer (trouwens / overigens) is taken out
  function dropSynonyms(it) {
    if (it.kind !== 'choice' || !Array.isArray(it.o) || typeof it.a !== 'string') return;
    const o = it.o.filter(x => x === it.a || !synOf(String(it.a), String(x)));
    if (o.length >= 2 && o.length < it.o.length) it.o = o;
  }
  // a word choice (options of one to three words): every option with its English, when at least two are known
  // a verb + preposition: every option as a combination (bang zijn voor, bang zijn op) with its meaning, only real ones get one
  const COMBOS = {};
  // an option that makes a separable verb with the verb (geven + op = opgeven, to give up): a different verb, not a combination,
  // so it gets its own row. Only verbs in our lists, and only particles that are always separable (om, over, door ... can be both)
  const SEP_SAFE = ['op', 'aan', 'af', 'uit', 'in', 'mee', 'toe', 'weg', 'terug', 'bij', 'na', 'los', 'neer', 'vast', 'tegen'];
  function sepVerb(base, op) {
    const w = base.replace(/^zich\s+/, '');
    if (/\s/.test(w) || !/en$/.test(w)) return null;
    const v = op + w, vb = VERB_BY_INF[v], en = (vb && vb.en) || VERB_EN[v];
    if (!en) return null;
    const sep = vb ? new RegExp('^' + op + 'ge').test(vb.pp || '') : SEP_SAFE.includes(op);
    return sep ? [v + ' (scheidbaar werkwoord)', String(en).split(' / ')[0] + ', een ander werkwoord: ' + op + ' gaat naar het eind'] : null;
  }
  function prepGloss(it) {
    // a word without a list of other prepositions still gets its own row (never the bare prepositions: aan = on, to, at)
    const c = COMBOS[it.prepBase] || {}, a = Array.isArray(it.a) ? it.a[0] : it.a, o = it.o || [];
    if (!it.prepEn) return null;
    // only combinations that are used: the answer first, then every other preposition this word really takes (zeggen tegen /
    // over / van, not only the ones on screen), then look-alike separable verbs among the options (geven + op = opgeven)
    const rows = [...new Set([a, ...o, ...Object.keys(c)])].map(op => [it.prepBase + ' ' + op, op === a ? it.prepEn : c[op] ? c[op].en + (c[op].same ? ' (mag ook)' : '') : ''])
      .filter(r => r[1]).sort((x, y) => (y[0].endsWith(' ' + a)) - (x[0].endsWith(' ' + a)));
    // another preposition that is also right here (bijdragen aan / tot): always in the table, right after the answer
    (it.alsoOk || []).filter(p => !rows.some(r => r[0] === it.prepBase + ' ' + p)).forEach((p, k) => rows.splice(1 + k, 0, [it.prepBase + ' ' + p, (c[p] ? c[p].en.replace(/\s*\(.*\)$/, '') : it.prepEn) + ' (mag ook)']));
    o.forEach(op => { if (op !== a && !c[op]) { const r = sepVerb(it.prepBase, op); if (r) rows.push(r); } });
    return rows.length > 1 ? rows : null; // one row says no more than the line above it (luisteren naar = to listen to)
  }
  function addGloss(it) {
    if (it.noGloss) return;
    if (it.prepBase) { const g = prepGloss(it); if (g) it.gloss = g; return; } // a preposition question: only verb + preposition rows
    if (it.kind !== 'choice' || !Array.isArray(it.o) || it.o.length < 2) return;
    const opts = it.o.map(o => String(o).replace(/<[^>]+>/g, '').trim());
    if (opts.some(o => !o || o.split(/\s+/).length > 3)) return;
    // a passive sentence (a participle after the gap, worden and zijn among the options): what each helper means here
    const PASS = { worden: 'passief, het gebeurt (nu of steeds): is/are (being) ...ed', wordt: 'passief, het gebeurt (nu of steeds): is (being) ...ed',
      werd: 'passief, toen: was ...ed', werden: 'passief, toen: were ...ed', is: 'passief, klaar: has been ...ed', zijn: 'passief, klaar: have been ...ed',
      was: 'passief, al klaar (eerder): had been ...ed', waren: 'passief, al klaar (eerder): had been ...ed',
      heeft: 'actief: has ...ed (het onderwerp doet het zelf)', hebben: 'actief: have ...ed (het onderwerp doet het zelf)', had: 'actief: had ...ed', hadden: 'actief: had ...ed' };
    const after = String(it.q || '').replace(/<[^>]+>/g, ' ').split('___')[1] || '';
    const passive = /\b(ge\w+(d|t|en)|\w+(eerd|ord|oord))\b/i.test(after) && opts.some(o => /^(worden|wordt|werd|werden)$/i.test(o)) && opts.some(o => /^(is|zijn|was|waren)$/i.test(o));
    // a verb form that is in no list: the English of its verb, with the tense (antwoordden = to answer, imperfectum)
    const vfEn = o => { const v = verbForm(o), e = v && GLOSS[glossKey(v.inf)]; return e ? e + ' (' + v.kind + ')' : ''; };
    const rows = opts.map(o => [o, passive && PASS[o.toLowerCase()] || GLOSS[glossKey(o)] || vfEn(o) || '']);
    // only a full table: a row without English reads as a mistake
    if (rows.every(r => r[1])) it.gloss = rows;
  }

  // Zwaar (type it all yourself) only where the questions are whole sentences; topics of single words or forms
  // (de / het, verb forms, adjective -e, verb + preposition lists, vocabulary words, short reactions) have no Zwaar
  // (vocabulary is the exception: a choice in normal play, typed in Zwaar)
  const NO_HARD = /^(snelrenner\/(de-het|adjectief)|werkwoordrenner\/(dt|zwak-sterk|hebben-zijn)|voorzetselrenner\/(werkwoorden|uitdrukkingen))$/;
  GAMES.forEach(g => g.topics.forEach(t => { if (NO_HARD.test(g.id + '/' + t.id)) t.noHard = true; }));
  // a Dutch word (or a form of a verb: lijkt, gebleken) -> { nl: the dictionary form, en }, for the line under a wrong choice
  function lemmaOf(w) {
    const f = String(w || '').toLowerCase().replace(/<[^>]+>/g, '').trim();
    if (!f) return null;
    if (GLOSS[glossKey(f)]) return f;
    const e = VLEX.fin.get(f); if (e) { const inf = [...e.infs].find(i => GLOSS[i]); if (inf) return inf; }
    const pi = VLEX.ppInf.get(f); if (pi && GLOSS[[].concat(pi)[0]]) return [].concat(pi)[0];
    return null;
  }
  // a verb form and where it comes from: verhief -> { inf: verheffen, kind: imperfectum }; heeft verheven -> perfectum.
  // null for an infinitive, a non-verb, or a longer answer
  function verbForm(w) {
    const t = String(w || '').toLowerCase().replace(/<[^>]+>/g, '').trim();
    if (!t || /[,;/]/.test(t)) return null;
    const ws = t.split(/\s+/); if (ws.length > 2) return null;
    if (ws.length === 2) {
      if (!/^(heeft|hebben|heb|hebt|is|zijn|ben|bent|had|hadden|was|waren)$/.test(ws[0])) return null;
      const inf = VLEX.ppInf.get(ws[1]); if (!inf) return null;
      return { inf: [].concat(inf)[0], kind: /^(had|hadden|was|waren)$/.test(ws[0]) ? 'plusquamperfectum' : 'perfectum' };
    }
    const e = VLEX.fin.get(t), pp = VLEX.ppInf.get(t);
    if (e && e.kinds.has('past')) return { inf: [...e.infs][0], kind: 'imperfectum' };
    if (pp && [].concat(pp)[0] !== t) return { inf: [].concat(pp)[0], kind: 'voltooid deelwoord' };
    if (e && (e.kinds.has('t') || e.kinds.has('stem')) && !VLEX.inf.has(t)) return { inf: [...e.infs][0], kind: 'presens' };
    return null;
  }
  function glossOf(w) { const l = lemmaOf(w); return l ? { nl: l, en: GLOSS[glossKey(l)] || GLOSS[l] } : null; }
  global.SpeelhalBanks = { BOTH_HINT, bothAnswers, lemmaOf, glossOf, verbForm, subCommaAt, GAMES, QUICK_DRILLS: QUICK_DRILLS.concat(QUICK_RULES), loadAll, esc, itemsFor, allItems, ONREG_OP_NIVEAU, OP_NIVEAU, PREPS, chaptersOf, isPrepTag };
})(window);
