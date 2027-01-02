// Chinesemaxxing Speelhal: speaking-first Mandarin practice, HSK 1 to 9, one level at a time.
// Hash routes:
//   #/                     hub
//   #/play/<game>[/<arg>]  typed rounds (any GAMES key: words, grammar, connectors, register, logs, review, level check)
//   #/themes/<mode>        theme picker (mode: burst | words)
//   #/burst/<theme>        60 second word burst
//   #/around               talk around the word you cannot find
//   #/turn[/<n>]           three-step turn (reason, concession, conclusion)
//   #/debate[/<n>]         five-step argument (claim, evidence, counter, rebuttal, conclusion)
//   #/respond/<set>        answer a view or a social situation, compare with a model (rebut | prag)
//   #/read[/<id>]          read a text, retell it, compress it into one sentence
//   #/three                say one sentence three ways
//   #/write[/<n>]          formal writing tasks
//   #/retell[/<story>]     retell a story panel by panel
//   #/speak[/<tab>]        speaking prompts, error log, upgrade log, sessions
//   #/rules/<topic>        connectors or a grammar section
//   #/browse/<set>         phrasebook lists (words, chunks, col, syn, cy, near)
(function () {
  'use strict';

  // ---------- storage ----------
  const NS = 'cm.';
  const S = {
    get(k, f) { try { const v = localStorage.getItem(NS + k); return v === null ? f : JSON.parse(v); } catch (e) { return f; } },
    set(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) { /* private mode or full */ } },
  };

  // ---------- helpers ----------
  const $ = sel => document.querySelector(sel);
  const app = () => $('#app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); };
  const dayStr = n => new Date(n * 86400000).toISOString().slice(0, 10);
  const gaps = s => [...String(s).matchAll(/\{([^}]*)\}/g)].map(m => m[1]);
  const hskTag = h => h ? `<span class="q-tag hsk">HSK ${h}</span>` : '';

  // Render text with {gap} and ⟦highlight⟧ markers. fill=true shows the gap contents.
  function marked(s, fill) {
    return esc(s)
      .replace(/\{([^}]*)\}/g, (m, g) => fill ? `<span class="gap filled">${g || '∅'}</span>` : '<span class="gap">&nbsp;</span>')
      .replace(/⟦([^⟧]*)⟧/g, '<span class="hl">$1</span>');
  }
  // Hanzi over pinyin. opts.fill fills gaps, opts.always keeps pinyin when the toggle is off.
  function zhp(zh, py, opts = {}) {
    return `<span class="zhp"><span class="zh">${marked(zh, opts.fill)}</span>${py ? `<span class="py${opts.always ? ' always' : ''}">${marked(py, opts.fill)}</span>` : ''}</span>`;
  }
  // English text: {..} and [..] mark the words the gap stands for; they are underlined.
  const enx = s => esc(s).replace(/\{([^}]*)\}|\[([^\]]*)\]/g, (m, a, b) => `<u class="en-gap">${a == null ? b : a}</u>`);
  const enPlain = s => String(s || '').replace(/[{}\[\]]/g, '');
  function zhi(zh, py) { return `<span class="zhi"><span class="zh">${esc(zh)}</span><span class="py">${esc(py || '')}</span></span>`; }

  // ---------- data ----------
  const FILES = ['chunks', 'collocations', 'synonyms', 'themes', 'connectors', 'grammar', 'stories', 'circumlocution', 'prompts', 'chengyu', 'nearsyn', 'register', 'pragmatics', 'debates', 'paraphrase', 'vocab'];
  const D = {};
  async function load() {
    await Promise.all(FILES.map(async f => {
      try { const r = await fetch('data/' + f + '.json?v=20270102a'); D[f] = r.ok ? await r.json() : {}; }
      catch (e) { D[f] = {}; }
    }));
    // Missing or broken files become empty lists, so every page still renders.
    const lists = { chunks: ['items'], collocations: ['items'], synonyms: ['items'], themes: ['themes'], connectors: ['items', 'turns'], grammar: ['sections'], stories: ['items'], circumlocution: ['items', 'frames'], prompts: ['items'], chengyu: ['items'], nearsyn: ['sets'], register: ['items'], pragmatics: ['situations', 'xiehouyu'], debates: ['debates', 'rebuttals'], paraphrase: ['texts', 'threeways'], vocab: ['items'] };
    for (const f in lists) for (const k of lists[f]) D[f][k] = D[f][k] || [];
  }

  const CAT_EN = { opinion: 'Giving your opinion', honest: 'Being frank', structure: 'Structuring what you say', agree: 'Agreeing and disagreeing', hedge: 'Hedging', react: 'Reacting', 'gain-time': 'Buying time', social: 'Social glue', plans: 'Plans and wishes', emphasis: 'Emphasis and contrast' };
  const TONE_EN = { pos: 'Positive', neg: 'Critical', neutral: 'Neutral' };
  // Topic sets for words: the HSK word list (vocab.json) plus the theme words, mapped onto the same topics.
  const TOPICS = {
    work: ['工作', 'Work and careers'], money: ['经济', 'Money and business'], tech: ['科技', 'Tech and science'],
    art: ['文化', 'Art, culture and media'], society: ['社会', 'Society, politics and law'], nature: ['自然', 'Nature and environment'],
    health: ['健康', 'Health, body and sport'], people: ['人际', 'People and relationships'], feelings: ['情感', 'Feelings and character'],
    daily: ['生活', 'Daily life, home and food'], travel: ['出行', 'Travel and places'], study: ['学习', 'Study and language'],
    actions: ['动作', 'Everyday actions'], describe: ['描述', 'Describing things'], little: ['虚词', 'Little words: adverbs, measure words, time'],
  };
  const THEME_TOPIC = { work: 'work', tech: 'tech', art: 'art', nl: 'daily', family: 'people', society: 'society', health: 'health', feelings: 'feelings' };
  const THEME_EN = { work: 'Work', tech: 'Tech and AI', art: 'Art', nl: 'Life in the Netherlands', family: 'Family', society: 'News and society', health: 'Health', feelings: 'Feelings', daily: 'Daily life', social: 'Social', study: 'Study' };

  // ---------- games: build typed items ----------
  // Item: { id, game, kind: 'type'|'choice', zh, py (sentence with {gaps}), en, cue, note, hsk,
  //         answers: [{zh, py}], full: {zh, py, en}, choices }
  function gapItem(id, game, o, extra = {}) {
    const gz = gaps(o.zh), gp = gaps(o.py);
    return Object.assign({
      id, game, kind: 'type', zh: o.zh, py: o.py, en: o.en, note: o.note, hsk: o.hsk,
      answers: [{ zh: gz.join(''), py: gp.join(' ') }],
      // Several gaps show as separate pieces in feedback; the typed answer is all of them in order.
      show: gz.length > 1 ? { zh: gz.join(' … '), py: gp.join(' … ') } : undefined,
      full: { zh: o.zh, py: o.py, en: o.en },
    }, extra);
  }
  const GAMES = {
    'chunk-ctx': {
      title: 'Chunk in a sentence', zh: '词块',
      desc: 'A sentence with a chunk missing. Type the chunk, the English helps.',
      items: () => D.chunks.items.map(c => ({
        id: 'chunk:' + c.zh, game: 'chunk-ctx', kind: 'type', zh: c.ex, py: c.expy, en: c.exen,
        cue: c.en, hsk: c.hsk, tag: CAT_EN[c.cat], answers: [{ zh: c.zh.replace(/……/g, ''), py: c.py.replace(/\.\.\./g, ' ') }],
        full: { zh: c.ex, py: c.expy, en: c.exen }, show: { zh: c.zh, py: c.py },
      })),
    },
    'col-obj': {
      title: 'Finish the pair', zh: '搭配',
      desc: 'You get the verb, type the object that goes with it: 养成 ___ 习惯.',
      items: () => D.collocations.items.map(c => colItem(c, 'obj')),
    },
    'col-verb': {
      title: 'Which verb?', zh: '搭配',
      desc: 'You get the object, type the verb: ___ 问题 → 解决.',
      items: () => D.collocations.items.map(c => colItem(c, 'verb')),
    },
    'syn': {
      title: 'Say it another way', zh: '换个说法',
      desc: 'A sentence with an overused word like 很好 or 很难. Type a sharper word for it.',
      items: () => D.synonyms.items.map(s => ({
        id: 'syn:' + s.zh, game: 'syn', kind: 'type', hsk: s.hsk,
        instr: 'Swap the highlighted ' + s.zh + ' (' + s.en + ') for a sharper word',
        zh: s.ex ? s.ex.replace(/\{([^}]*)\}/g, '⟦$1⟧') : '⟦' + s.zh + '⟧', py: s.expy ? s.expy.replace(/\{([^}]*)\}/g, '⟦$1⟧') : '⟦' + s.py + '⟧', en: s.exen || s.en,
        answers: s.alts.map(a => ({ zh: a.zh, py: a.py })), alts: s.alts, note: s.note,
      })),
    },
    'words': {
      title: 'Words', zh: '词汇', arg: 1,
      desc: 'Every HSK word, each in a sentence with a gap, one topic at a time.',
      items: arg => [
        ...D.themes.themes.filter(t => !arg || THEME_TOPIC[t.id] === arg).flatMap(t => t.words.map(w => themeItem(t, w))),
        ...D.vocab.items.filter(w => !arg || w.topic === arg).map(vocabItem),
      ],
    },
    'conn-gap': {
      title: 'Connector gaps', zh: '连接词', arg: 1,
      desc: '不但…而且, 即使…也, 既然…就, 否则, 固然…但 and more, in sentences.',
      items: arg => D.connectors.items.filter(c => !arg || c.id === arg).flatMap(c => c.items.map(o =>
        gapItem('conn:' + o.zh, 'conn-gap', o, { tag: c.zh, note: c.use, hsk: o.hsk || c.hsk }))),
    },
    'cy-gap': {
      title: 'Idiom in a sentence', zh: '成语',
      desc: 'A sentence with the idiom missing. The English and its meaning are your clue.',
      items: () => D.chengyu.items.map(c => ({
        id: 'cy:' + c.zh, game: 'cy-gap', kind: 'type', zh: c.ex, py: c.expy, en: c.exen, cue: c.en, cueLabel: c.kind === 'chengyu' ? 'Idiom' : 'Expression',
        hsk: c.hsk, tag: TONE_EN[c.tone], note: c.use, answers: [{ zh: c.zh, py: c.py }], show: { zh: c.zh, py: c.py },
        full: { zh: c.ex, py: c.expy, en: c.exen },
      })),
    },
    'cy-up': {
      title: 'Upgrade to an idiom', zh: '换成成语',
      desc: 'The sentence says it plainly. Replace the highlighted phrase with the idiom.',
      items: () => D.chengyu.items.map(c => ({
        id: 'cy-up:' + c.zh, game: 'cy-up', kind: 'type', instr: 'Say the highlighted part with an idiom',
        zh: c.plainex.replace(/\{([^}]*)\}/g, '⟦$1⟧'), py: c.plainexpy.replace(/\{([^}]*)\}/g, '⟦$1⟧'), en: c.exen,
        hsk: c.hsk, tag: TONE_EN[c.tone], note: c.use, answers: [{ zh: c.zh, py: c.py }], show: { zh: c.zh, py: c.py },
        full: { zh: c.ex, py: c.expy, en: c.exen },
      })),
    },
    'xhy': {
      title: '歇后语', zh: '歇后语',
      desc: 'Two-part puns natives drop into conversation. You get the first half, type the second.',
      items: () => D.pragmatics.xiehouyu.map(x => ({
        id: 'xhy:' + x.first, game: 'xhy', kind: 'type', zh: x.ex, py: x.expy, en: x.exen, cue: x.meaning, cueLabel: 'Means',
        hsk: x.hsk, answers: [{ zh: x.second, py: x.secondpy }], show: { zh: x.first + '，' + x.second, py: x.firstpy + ', ' + x.secondpy },
        full: { zh: x.ex, py: x.expy, en: x.exen },
      })),
    },
    'near': {
      title: 'Near-synonyms', zh: '辨析', arg: 1,
      desc: '改善 or 改进? 发现 or 察觉? Only one fits the sentence. The first hint shows the options.',
      items: arg => D.nearsyn.sets.filter(st => !arg || st.id === arg).flatMap(st => st.items.map(o => {
        const opts = st.words.map(w => w.zh + ' ' + w.py).join(' · ');
        const w = st.words.find(x => x.zh === gaps(o.zh)[0]) || {};
        return gapItem('near:' + o.zh, 'near', o, { tag: st.words.map(x => x.zh).join(' / '), hsk: w.hsk, note: o.note + ' ' + st.diff, hintList: ['One of: ' + opts] });
      })),
    },
    'reg-up': {
      title: 'Make it formal', zh: '口语→书面语',
      desc: 'You see the casual version. Type the formal words for the gaps: 因为 → 鉴于.',
      items: () => D.register.items.map(r => regItem(r, 'up')),
    },
    'reg-down': {
      title: 'Make it casual', zh: '书面语→口语',
      desc: 'You see the formal version. Type how you would actually say it.',
      items: () => D.register.items.map(r => regItem(r, 'down')),
    },
    'errors': {
      title: 'My errors', zh: '我的常见错误',
      desc: 'The mistakes your tutor caught. Say them right until they stick.',
      items: () => S.get('errors', []).map(e => logItem(e, 'errors')),
    },
    'upgrades': {
      title: 'My upgrades', zh: '说得更好',
      desc: 'Things you said that were correct but plain, and the better version.',
      items: () => S.get('upgrades', []).map(e => logItem(e, 'upgrades')),
    },
    'check': {
      title: 'Level check', zh: '水平测试',
      desc: 'One sentence per level, HSK 1 to 9. Go all the way to the end and see where you are.',
      items: () => {
        const pools = ['words', 'chunk-ctx', 'col-obj', 'cy-gap', 'near', 'conn-gap', 'gram-ba', 'gram-result', 'gram-direction'].flatMap(g => GAMES[g].items());
        return ALL_LEVELS.map(lv => pools.filter(i => i.hsk === lv && i.en)).filter(l => l.length).map(pick);
      },
    },
    'review': {
      title: 'Daily review', zh: '今天复习',
      desc: 'Everything that is due today, errors first.',
      items: () => dueItems(25),
    },
  };
  ['ba', 'result', 'direction', 'le'].forEach(sec => {
    const meta = { ba: ['把 sentences', '把字句', 'Put the object first: 把钥匙忘在家里了.'], result: ['Result complements', '结果补语', '听懂, 做完, 找到, 来不及: did it work out?'], direction: ['Direction complements', '趋向补语', '想起来, 说出来, 坚持下去, literal and figurative.'], le: ['了, 过 or 着', '了过着', 'Pick the particle, or nothing at all.'] }[sec];
    GAMES['gram-' + sec] = {
      title: meta[0], zh: meta[1], desc: meta[2], rules: sec,
      items: () => {
        const s = D.grammar.sections.find(x => x.id === sec);
        return s ? s.items.map(o => gapItem('gram:' + sec + ':' + o.zh, 'gram-' + sec, o, o.choices ? { kind: 'choice', choices: o.choices } : {})) : [];
      },
    };
  });
  function colItem(c, mode) {
    // ex marks {verb} and [object]. Gap one, highlight the other.
    const toGap = (s, keepCurly) => keepCurly ? s.replace(/\[([^\]]*)\]/g, '⟦$1⟧') : s.replace(/\{([^}]*)\}/g, '⟦$1⟧').replace(/\[([^\]]*)\]/g, '{$1}');
    const verb = mode === 'verb';
    const zh = toGap(c.ex, verb), py = toGap(c.expy, verb);
    const fullZh = c.ex.replace(/\{([^}]*)\}/g, '⟦$1⟧').replace(/\[([^\]]*)\]/g, '⟦$1⟧');
    const fullPy = c.expy.replace(/\{([^}]*)\}/g, '⟦$1⟧').replace(/\[([^\]]*)\]/g, '⟦$1⟧');
    return {
      id: 'col-' + mode + ':' + c.v + c.o, game: 'col-' + mode, kind: 'type', zh, py, cue: c.en, hsk: c.hsk,
      en: verb ? String(c.exen).replace(/\[([^\]]*)\]/g, '$1') : String(c.exen).replace(/\{([^}]*)\}/g, '$1').replace(/\[([^\]]*)\]/g, '{$1}'),
      tag: THEME_EN[c.theme] || c.theme,
      answers: [verb ? { zh: c.v, py: c.vpy } : { zh: c.o, py: c.opy }],
      full: { zh: fullZh, py: fullPy, en: c.exen }, show: { zh: c.v + c.o, py: c.vpy + ' ' + c.opy },
    };
  }
  function vocabItem(w) {
    return {
      id: 'voc:' + w.zh, game: 'words', kind: 'type', cue: w.en, cueLabel: 'Word', hsk: w.hsk, tag: (TOPICS[w.topic] || [, w.topic])[1],
      zh: w.ex, py: w.expy, en: w.exen,
      answers: [{ zh: w.zh, py: w.py }], show: { zh: w.zh, py: w.py }, also: w.also,
      full: { zh: w.ex, py: w.expy, en: w.exen },
    };
  }
  function themeItem(t, w) {
    return {
      id: 'theme:' + t.id + ':' + w.zh, game: 'words', kind: 'type', cue: w.en, cueLabel: 'Word', hsk: w.hsk, tag: t.en,
      zh: w.ex, py: w.expy, en: w.exen,
      answers: [{ zh: w.zh, py: w.py }], show: { zh: w.zh, py: w.py },
      full: w.ex ? { zh: w.ex, py: w.expy, en: w.exen } : undefined,
    };
  }
  // Tutor logs: errors (wrong -> right) and upgrades (plain -> better). Same shape, different wording.
  const LOGS = {
    errors: { prefix: 'err', tag: 'From your tutor', said: 'You said', strike: true },
    upgrades: { prefix: 'upg', tag: 'Upgrade', said: 'Plain version', strike: false },
  };
  function logItem(e, kind) {
    const L = LOGS[kind];
    return {
      id: L.prefix + ':' + e.id, game: kind, kind: 'type', cue: e.en || 'Say it better', wrong: e.wrong, said: L.said, strike: L.strike, note: e.note,
      tag: L.tag, answers: [{ zh: e.zh, py: e.py }], show: { zh: e.zh, py: e.py },
    };
  }
  function regItem(r, dir) {
    const up = dir === 'up';
    const src = up ? { zh: r.casual, py: r.casualpy } : { zh: r.formal, py: r.formalpy };
    const dst = up ? { zh: r.formal, py: r.formalpy } : { zh: r.casual, py: r.casualpy };
    const hl = x => x.replace(/\{([^}]*)\}/g, '⟦$1⟧');
    return gapItem('reg-' + dir + ':' + r.formal, 'reg-' + dir, { zh: dst.zh, py: dst.py, en: r.en, note: r.note, hsk: r.hsk }, {
      tag: r.setting, src: { zh: hl(src.zh), py: hl(src.py), label: up ? 'Casual' : 'Formal' }, instr: up ? 'Now say it formally' : 'Now say it casually',
    });
  }

  // Lookup table of every typed item, for the daily review.
  function allItems() {
    const map = {};
    for (const g in GAMES) {
      if (g === 'review' || g === 'check') continue;
      try { (GAMES[g].items() || []).forEach(it => { map[it.id] = it; }); } catch (e) { /* data not loaded yet */ }
    }
    return map;
  }

  // ---------- levels (HSK filter) ----------
  const ALL_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  // The selected level is read once and cached: inLevel runs over every item on the home page.
  let level = null;
  const curLevel = () => { if (level === null) { const n = Number(S.get('level', 4)); level = ALL_LEVELS.includes(n) ? n : 4; } return level; };
  const setLevel = n => { level = n; S.set('level', n); };
  const inLevel = it => !it.hsk || it.hsk === curLevel();
  const noneAtLevel = () => `<div class="qcard empty">Nothing at HSK ${curLevel()} here yet. Pick another level on the <a href="#/">home page</a>.</div><div class="btn-row"><a class="btn" href="#/">Back</a></div>`;

  // ---------- spaced review (Leitner boxes) ----------
  const GAPS = [0, 1, 3, 7, 16, 35, 80];
  function srsMark(id, credit) {
    const srs = S.get('srs', {});
    const r = srs[id] || { box: 0, due: today(), seen: 0, miss: 0 };
    r.seen++;
    if (credit >= 1) r.box = Math.min(r.box + 1, GAPS.length - 1);
    else if (credit > 0) r.box = Math.max(1, r.box);
    else { r.box = 0; r.miss++; }
    r.due = today() + (credit > 0 ? GAPS[r.box] : 0);
    srs[id] = r; S.set('srs', srs);
  }
  function dueIds() {
    const srs = S.get('srs', {}), t = today();
    return Object.keys(srs).filter(id => srs[id].due <= t).sort((a, b) => srs[a].box - srs[b].box);
  }
  function dueItems(max) {
    const map = allItems();
    const ids = dueIds().filter(id => map[id]);
    const isLog = id => id.startsWith('err:') || id.startsWith('upg:');
    const err = ids.filter(isLog);
    const rest = shuffle(ids.filter(id => !isLog(id)));
    // Log entries never practised yet are due right away.
    const srs = S.get('srs', {});
    const fresh = [...S.get('errors', []).map(e => 'err:' + e.id), ...S.get('upgrades', []).map(e => 'upg:' + e.id)].filter(id => !srs[id]);
    return [...fresh, ...err, ...rest].slice(0, max).map(id => map[id]);
  }

  // ---------- scores ----------
  function saveScore(game, pct) {
    const sc = S.get('scores', {});
    sc[game] = [...(sc[game] || []), pct].slice(-3);
    S.set('scores', sc);
  }
  function pctBadge(game) {
    const l = S.get('scores', {})[game];
    if (!l || !l.length) return '';
    const p = Math.round(l.reduce((a, b) => a + b, 0) / l.length);
    return `<span class="pct ${p >= 85 ? 'good' : p >= 60 ? 'mid' : 'low'}" title="Average of your last ${l.length} rounds">${p}%</span>`;
  }

  // ---------- router ----------
  let cleanup = null;
  function route() {
    if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; }
    stopRecorder();
    const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    const [r, a, b] = parts;
    window.scrollTo(0, 0);
    // the header link: inside a game back to the CHINESEMAXXING home, on the home page back to the tools
    const back = $('.sh-back');
    if (back) { const home = !r; back.href = home ? '/smalltools/' : '#/'; back.innerHTML = home ? '&larr;<span> Tools</span>' : '&larr;<span> Home</span>'; back.setAttribute('aria-label', home ? 'Back to small tools' : 'Back to the CHINESEMAXXING home page'); }
    if (r === 'play' && Object.hasOwn(GAMES, a)) return play(a, b);
    if (r === 'themes') return themePicker();
    if (r === 'burst') return burst(a);
    if (r === 'around') return around();
    if (r === 'turn') return turn(a, 'turn');
    if (r === 'debate') return turn(a, 'debate');
    if (r === 'respond') return respond(a);
    if (r === 'read') return a ? readText(a) : readList();
    if (r === 'three') return threeWays();
    if (r === 'write') return writeTask(a);
    if (r === 'retell') return a ? retell(a) : retellList();
    if (r === 'speak') return speak(a || 'prompt');
    if (r === 'rules') return rules(a, b);
    if (r === 'browse') return browse(a || 'chunks');
    hub();
  }

  // ---------- hub ----------
  function gameCard(g, href, extra = '') {
    const G = GAMES[g];
    return `<a class="game" href="${href || '#/play/' + g}">${pctBadge(g)}<b><span class="zh">${esc(G.zh)}</span> ${esc(G.title)}</b><span>${esc(G.desc)}</span>${extra}</a>`;
  }
  function linkCard(href, zh, title, desc, extra = '') {
    return `<a class="game" href="${href}"><b><span class="zh">${esc(zh)}</span> ${esc(title)}</b><span>${desc}</span>${extra}</a>`;
  }
  function weekSessions() {
    const s = S.get('sessions', []), t = today();
    const d = new Date(); const dow = (d.getDay() + 6) % 7; // Monday = 0
    const start = t - dow;
    return { list: s.filter(x => x.day >= start && x.day <= t), start };
  }
  function hub() {
    const due = dueItems(999).length;
    const errs = S.get('errors', []).length;
    const ups = S.get('upgrades', []).length;
    const wk = weekSessions();
    const lv = curLevel();
    const dots = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => `<i class="${wk.list.some(x => x.day === wk.start + i) ? 'on' : ''}">${l}</i>`).join('');
    app().innerHTML = `
      <div class="hub-intro">
        <div class="hub-seal">说</div>
        <div>
          <h1>Say more, plan less</h1>
          <p>Mandarin from HSK 1 to 9, built around speaking. Pick a level, then work through its words, grammar, connectors and speaking. Every game makes you <b>produce</b> Chinese in a sentence, and the underlined English is what the gap stands for. Answer in pinyin, tones are not graded. Press Enter on an empty box for a hint. Not sure where you are? Take the <a href="#/play/check">level check</a>.</p>
        </div>
      </div>
      <div class="today">
        <div class="card red">
          <h3>Today</h3>
          <p class="muted small">Spaced review of everything you missed, at every level, your tutor errors first.</p>
          <div class="stat-row"><span><b>${due}</b>due now</span><span><b>${errs}</b>errors logged</span></div>
          <div class="btn-row"><a class="btn btn-gold" href="#/play/review">${due ? 'Start review' : 'Nothing due, play a game'}</a><a class="btn" href="#/speak">Speaking prompt</a></div>
        </div>
        <div class="card">
          <h3>Conversations this week</h3>
          <p class="muted small">Aim for 3 or 4 sessions with a tutor or partner who corrects you. Log the errors you repeat.</p>
          <div class="week">${dots}</div>
          <div class="stat-row"><span><b>${wk.list.length} / 4</b>this week</span></div>
          <div class="btn-row"><a class="btn btn-small" href="#/speak/sessions">Log a session</a><a class="btn btn-small" href="#/speak/errors">Add an error</a></div>
        </div>
      </div>

      <nav class="tabs level-tabs" aria-label="HSK level">
        ${ALL_LEVELS.map(n => `<button type="button" class="tab ${n === lv ? 'on' : ''}" data-lv="${n}" aria-pressed="${n === lv}">HSK ${n}</button>`).join('')}
      </nav>
      <p class="level-note muted small">${LEVEL_NOTE[lv]}</p>
      ${levelGroups(lv)}

      <section class="group">
        <div class="group-h"><span class="zh">复习</span><h2 style="margin:0">My review</h2><p>Across all levels: what you missed, what your tutor corrected, what you said better.</p></div>
        <div class="games">
          ${gameCard('review', '#/play/review', due ? `<span class="due">${due} due</span>` : '')}
          ${gameCard('errors', '#/speak/errors', errs ? `<span class="due">${errs} logged</span>` : '')}
          ${gameCard('upgrades', '#/speak/upgrades', ups ? `<span class="due">${ups} logged</span>` : '')}
          ${linkCard('#/speak/sessions', '对话', 'Sessions', 'Log each tutor or partner conversation. Goal: 3 or 4 a week.')}
        </div>
      </section>

      <section class="group">
        <div class="group-h"><span class="zh">水平测试</span><h2 style="margin:0">Level check</h2><p>One sentence at each level, HSK 1, 2, 3 up to 9. You go all the way to the end, then see your level and where to practise.</p></div>
        <div class="games">${linkCard('#/play/check', '水平测试', 'Take the level check', 'Nine sentences, about five minutes. Hints count against you here.')}</div>
      </section>
      <p class="footer-note">Progress is saved in this browser only. Export your error and upgrade logs from the Speaking page to keep a backup. Word levels follow the official HSK 3.0 list. It treats 7 to 9 as one band, so the split between 7, 8 and 9 is an estimate.</p>`;
    app().querySelectorAll('[data-lv]').forEach(b => b.addEventListener('click', () => { setLevel(Number(b.dataset.lv)); hub(); }));
  }

  const LEVEL_NOTE = {
    1: 'HSK 1: about 500 words. Everyday basics, short sentences.',
    2: 'HSK 2: about 1,270 words. Daily life, simple past and plans, 了 and result complements start here.',
    3: 'HSK 3: about 2,250 words. 把, direction complements, longer explanations.',
    4: 'HSK 4: about 3,250 words. Work, opinions, comparisons, connected speech (around B1).',
    5: 'HSK 5: about 4,300 words. News, abstract topics, more formal connectors (around B2).',
    6: 'HSK 6: about 5,450 words. Nuance, register, arguing a point (B2 to C1).',
    7: 'HSK 7: start of the 7 to 9 band, about 11,000 words in total. Idioms, written register, debate (C1).',
    8: 'HSK 8: the middle of the 7 to 9 band. Precise word choice, formal writing, rebuttals (C1 to C2).',
    9: 'HSK 9: the top of the band. Rare idioms and the most formal register (C2).',
  };

  // Cards for one level, grouped by module. A card shows how many items sit at this level and hides when there are none.
  function levelGroups(lv) {
    const at = list => (list || []).filter(inLevel).length;
    const n = (g, arg) => { try { return GAMES[g].items(arg).filter(inLevel).length; } catch (e) { return 0; } };
    const cnt = k => `<span class="due">${k} at HSK ${lv}</span>`;
    const card = (g, href, k) => k ? gameCard(g, href, cnt(k)) : '';
    const link = (href, zh, title, desc, k, extra = '') => k ? linkCard(href, zh, title, desc, cnt(k) + extra) : '';
    const themeWords = D.themes.themes.flatMap(t => t.words);
    const mods = [
      ['词汇', 'Words by topic', (lv >= 7 ? 'Every word on the official HSK 7 to 9 list (one shared list, split into 7, 8 and 9 by how common each word is), ' : 'Every word on the official list for this level, ') + 'in short topic sets. Each round is 12 sentences; misses come back in review.',
        Object.keys(TOPICS).map(tp => { const k = n('words', tp); return k ? `<a class="game" href="#/play/words/${tp}">${pctBadge('words:' + tp)}<b><span class="zh">${TOPICS[tp][0]}</span> ${esc(TOPICS[tp][1])}</b>${cnt(k)}</a>` : ''; }).concat([
        link('#/browse/words', '词表', 'Word list', 'Every word at this level by topic, with its sentence.', n('words')),
      ])],
      ['短语', 'Phrases and word choice', 'Whole phrases, verb + object pairs, sharper words, near-synonyms, idioms, and what to do when a word will not come.', [
        card('chunk-ctx', '', n('chunk-ctx')),
        card('col-obj', '', n('col-obj')),
        card('col-verb', '', n('col-verb')),
        card('syn', '', n('syn')),
        card('near', '', n('near')),
        card('cy-gap', '', n('cy-gap')),
        card('cy-up', '', n('cy-up')),
        card('xhy', '', n('xhy')),
        link('#/themes/burst', '一分钟', 'Word burst', 'Sixty seconds: type every word you know for a topic. Missed words at this level go into review.', at(themeWords)),
        link('#/around', '说不出来', 'Talk around it', 'The word is gone. Describe it with 就是那个…, 一种用来…的东西 and keep talking.', at(D.circumlocution.items)),
        link('#/browse/chunks', '词库', 'Phrasebook', 'Browse this level\'s chunks, pairs, synonyms, idioms and near-synonyms.', at(D.chunks.items) + at(D.collocations.items) + at(D.synonyms.items) + at(D.chengyu.items)),
      ]],
      ['语法', 'Grammar', 'The structures natural speech needs. Retelling a story forces them all at once.', [
        ...['ba', 'result', 'direction', 'le'].map(sec => card('gram-' + sec, '', n('gram-' + sec))),
        link('#/retell', '讲故事', 'Retell a story', 'English cues, panel by panel, then the whole story aloud in one go.', at(D.stories.items)),
      ]],
      ['连接', 'Connectors and arguments', 'Link sentences into longer turns: reasons, concessions, conclusions, then full arguments.', [
        card('conn-gap', '', n('conn-gap')),
        link('#/turn', '三步回答', 'Three-step turn', 'Answer a question in three moves: reason, concession, conclusion.', at(D.connectors.turns)),
        link('#/debate', '五步论证', 'Five-step argument', 'Claim, evidence, counter-argument, rebuttal, conclusion, move by move.', at(D.debates.debates)),
        link('#/rules/conn', '用法', 'Connector guide', 'When to use each connector, the pattern and examples.', D.connectors.items.filter(c => c.items.some(inLevel)).length),
      ]],
      ['语体', 'Register and nuance', 'Say it casually or formally on purpose, and with the right degree of politeness.', [
        card('reg-up', '', n('reg-up')),
        card('reg-down', '', n('reg-down')),
        link('#/respond/prag', '说话的分寸', 'Social situations', 'A situation and a goal. Say it with the right politeness and indirectness.', at(D.pragmatics.situations)),
        link('#/respond/rebut', '反驳', 'Respond to a view', 'Someone states an opinion. Disagree tactfully, then compare with a model.', at(D.debates.rebuttals)),
      ]],
      ['说写', 'Speaking and writing', 'Open practice: say it aloud, retell, paraphrase, write.', [
        link('#/speak/prompt', '开口', 'Speaking prompts', 'Timed prompts with target chunks and a recorder.', at(D.prompts.items.filter(p => p.mode !== 'write'))),
        link('#/read', '读后复述', 'Read and retell', 'Short news, essay and museum texts. Retell aloud, then summarise in one sentence.', at(D.paraphrase.texts)),
        link('#/three', '一句三说', 'Three ways', 'One sentence, three other ways to say it: structure, register, idiom.', at(D.paraphrase.threeways)),
        link('#/write', '写作', 'Formal writing', 'Emails, applications, statements in 书面语, with a model text.', at(D.prompts.items.filter(p => p.mode === 'write'))),
      ]],
    ];
    const html = mods.map(([zh, title, desc, cards]) => {
      const c = cards.filter(Boolean).join('');
      return c ? `<section class="group"><div class="group-h"><span class="zh">${zh}</span><h2 style="margin:0">${title}</h2><p>${desc}</p></div><div class="games">${c}</div></section>` : '';
    }).join('');
    return html || `<div class="qcard empty">Nothing at HSK ${lv} yet.</div>`;
  }

  // ---------- typed rounds ----------
  const ROUND = 12;
  function buildRound(game, arg) {
    if (game === 'review' || game === 'check') return GAMES[game].items();
    const items = GAMES[game].items(arg).filter(inLevel);
    if (game in LOGS) return shuffle(items).slice(0, 20);
    const srs = S.get('srs', {}), t = today();
    const due = shuffle(items.filter(i => srs[i.id] && srs[i.id].due <= t));
    const fresh = shuffle(items.filter(i => !srs[i.id]));
    const later = shuffle(items.filter(i => srs[i.id] && srs[i.id].due > t)).sort((a, b) => srs[a.id].box - srs[b.id].box);
    return [...due, ...fresh, ...later].slice(0, ROUND);
  }

  function play(game, arg) {
    const G = GAMES[game];
    const queue = buildRound(game, arg);
    const n = queue.length;
    let pos = 0, total = 0, done = 0;
    const missed = [], results = [];
    const argName = !arg ? '' : game === 'words' ? (TOPICS[arg] || [, arg])[1]
      : game === 'conn-gap' ? (D.connectors.items.find(c => c.id === arg) || {}).zh
      : game === 'near' ? (D.nearsyn.sets.find(x => x.id === arg) || { words: [] }).words.map(w => w.zh).join(' / ') : arg;
    const title = G.title + (argName ? ': ' + argName : '');
    if (!n) {
      app().innerHTML = `<div class="qcard empty">${game in LOGS ? `Nothing logged yet. <a href="#/speak/${game}">Add the ones your tutor gives you.</a>` : game === 'review' ? 'Nothing is due. Play any game and your misses will come back here.' : `No items at HSK ${curLevel()} yet. Pick another level on the <a href="#/">home page</a>.`}</div><div class="btn-row"><a class="btn" href="#/">Back</a></div>`;
      return;
    }
    let item, state, hints, firstTry, input;

    function next() {
      if (pos >= queue.length) return end();
      item = queue[pos]; state = 'ask'; hints = 0; firstTry = true;
      render();
    }
    function prompt() {
      const it = item;
      let h = '';
      const tags = [it.again ? '<span class="q-tag again">Again</span>' : '', it.tag ? `<span class="q-tag">${esc(it.tag)}</span>` : '', hskTag(it.hsk)].join(' ');
      h += `<div>${tags}</div>`;
      if (it.answers && it.game in LOGS) {
        h += `<div class="q-cue">${esc(it.cue)}</div>${it.wrong ? `<p class="q-note">${esc(it.said)}: <span class="zh" style="color:var(--red)${it.strike ? ';text-decoration:line-through' : ''}">${esc(it.wrong)}</span></p>` : ''}`;
      } else if (it.zh) {
        if (it.src) h += `<p class="q-note" style="margin:0 0 4px">${esc(it.src.label)}:</p><div class="q-src">${zhp(it.src.zh, it.src.py)}</div>`;
        if (it.instr) h += `<p class="q-note" style="margin:0 0 8px">${esc(it.instr)}:</p>`;
        h += `<div class="q-main">${zhp(it.zh, it.py)}</div>`;
        if (it.en) h += `<p class="q-en">${enx(it.en)}</p>`;
        if (it.cue) h += `<p class="q-note">${esc(it.cueLabel || 'Chunk')}: <b>${esc(it.cue)}</b></p>`;
      } else {
        h += `<div class="q-cue">${esc(it.cue)}</div>`;
      }
      return h;
    }
    function render() {
      const it = item;
      const answerUi = it.kind === 'choice'
        ? `<div class="choices">${it.choices.map((c, i) => `<button type="button" class="btn" data-c="${esc(c)}"><span class="kbd">${i + 1}</span> ${c === '∅' ? '<span>(nothing)</span>' : zhi(c, { '了': 'le', '过': 'guo', '着': 'zhe' }[c] || '')}</button>`).join('')}</div>`
        : `<form class="answer-row" autocomplete="off"><input id="ans" type="text" lang="zh-Latn" autocapitalize="off" spellcheck="false" placeholder="type pinyin, e.g. dui wo lai shuo" aria-label="Your answer in pinyin"><button class="btn btn-go" type="submit">Check</button><button class="btn" type="button" id="hintBtn">Hint</button></form><div class="hintbox" id="hint"></div>`;
      app().innerHTML = `
        <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Stop</a><div class="hud-title">${esc(title)}</div>${G.rules ? `<a class="btn btn-small btn-ghost" href="#/rules/gram/${G.rules}" target="_blank">Rule</a>` : ''}<div class="hud-prog">${Math.min(pos + 1, queue.length)} / ${queue.length}</div></div>
        <div class="bar"><i style="width:${(done / n) * 100}%"></i></div>
        <div class="qcard" id="qcard">${prompt()}${answerUi}
          <p class="how">${it.kind === 'choice' ? 'Press 1 to 4.' : 'Enter checks. Enter on an empty box gives a hint. Tone marks and numbers are optional.'}</p>
        </div>
        <div id="fb"></div>`;
      input = $('#ans');
      if (input) {
        input.focus();
        $('.answer-row').addEventListener('submit', e => { e.preventDefault(); submit(); });
        $('#hintBtn').addEventListener('click', () => { hint(); input.focus(); });
      } else {
        app().querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => choose(b.dataset.c)));
      }
    }
    function hint() {
      if (state !== 'ask') return;
      const a = item.answers[0];
      hints++;
      const box = $('#hint');
      // Optional item hints come first, then initials, then characters, then give up.
      const steps = [...(item.hintList || []).map(t => esc(t)), `Starts with: <b>${esc(PY.initials(a.py))}</b>`, `Characters: <span class="zh">${esc(a.zh)}</span> <span class="muted small">(${esc(PY.initials(a.py))})</span>`];
      if (hints <= steps.length) box.innerHTML = steps.slice(0, hints).join('<br>');
      else grade(false, '');
    }
    function submit() {
      const val = input.value.trim();
      if (state === 'ask') {
        if (!val) return hint();
        const ok = item.answers.some(a => PY.matches(val, a));
        // A word that also fits is not wrong: say so and ask for the word this item practises.
        const also = !ok && (item.also || []).find(a => PY.matches(val, a));
        if (also) {
          $('#hint').innerHTML = `<b>${esc(also.zh)}</b> fits too. This one practises a different word with the same meaning: starts with <b>${esc(PY.initials(item.answers[0].py))}</b>`;
          input.value = ''; return;
        }
        grade(ok, val);
      } else if (state === 'retype') {
        if (!val) return;
        if (item.answers.some(a => PY.matches(val, a))) { state = 'done'; feedbackRetyped(); }
        else { input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake'); }
      } else if (state === 'done') advance();
    }
    function choose(c) {
      if (state !== 'ask') { if (state === 'done') advance(); return; }
      const ans = gaps(item.zh)[0] || '∅';
      grade(c === ans, c);
    }
    function grade(ok, given) {
      const credit = ok ? (hints ? 0.5 : 1) : 0;
      if (firstTry) {
        // A repeat at the end of the round updates review, not the score.
        if (!item.again) { total += credit; done++; }
        // The level check is a placement test: its answers stay out of the spaced review.
        if (game === 'check') results.push({ hsk: item.hsk, credit, item });
        else srsMark(item.id, credit);
        if (!ok) { missed.push(item); if (!item.again && game !== 'check') queue.push(Object.assign({}, item, { again: true })); }
      }
      firstTry = false;
      state = ok || item.kind === 'choice' ? 'done' : 'retype';
      feedback(ok, given, credit);
    }
    function answerBlock() {
      const it = item, a = it.answers[0];
      let h = `<div class="fb-ans">${zhp(it.show ? it.show.zh : a.zh, it.show ? it.show.py : a.py, { always: true })}</div>`;
      if (it.alts) h = `<div class="fb-ans">${it.alts.map(x => `${zhi(x.zh, x.py)}<span class="small muted"> ${esc(x.en)}</span>`).join('<br>')}</div><div class="fb-full">${zhp(it.zh, it.py)}</div><p class="fb-en">${enx(it.en)}</p>`;
      if (it.full && (it.full.zh !== (it.show && it.show.zh))) h += `<div class="fb-full">${zhp(it.full.zh, it.full.py, { fill: true })}</div><p class="fb-en">${enx(it.full.en || '')}</p>`;
      if (it.kind === 'choice') h = `<div class="fb-full">${zhp(it.zh, it.py, { fill: true, always: true })}</div><p class="fb-en">${enx(it.en)}</p>`;
      if (it.note) h += `<p class="fb-note">${esc(it.note)}</p>`;
      return h;
    }
    function feedback(ok, given, credit) {
      const cls = ok ? (credit < 1 ? 'half' : 'ok') : 'x';
      const head = ok ? (credit < 1 ? 'Right, with a hint' : pick(['对！', '好！', '没错！', '很好！'])) : 'Not quite';
      const mine = given && !ok && item.kind !== 'choice' ? `<p class="fb-mine">You typed: ${esc(given)}</p>` : '';
      const tail = ok || item.kind === 'choice'
        ? `<div class="btn-row"><button class="btn btn-go" id="nextBtn" type="button">Next <span class="kbd">Enter</span></button></div>`
        : `<p class="fb-note"><b>Type it once to lock it in</b>, then press Enter. It comes back at the end of the round.</p><div class="btn-row"><button class="btn btn-small" id="skipBtn" type="button">Skip</button></div>`;
      // the answer pops up over the question; typing it once to lock it in happens in the popup itself
      const re = state === 'retype' ? `<form class="answer-row fb-re" autocomplete="off"><input id="reAns" type="text" lang="zh-Latn" autocapitalize="off" spellcheck="false" placeholder="type the answer above" aria-label="Type the answer once"><button class="btn btn-go" type="submit">Check</button></form>` : '';
      $('#fb').innerHTML = `<div class="fb ${cls}" role="status"><div class="fb-title zh">${head}</div>${answerBlock()}${mine}${re}${tail}</div>`;
      if (re) { const own = input; own && (own.disabled = true); input = $('#reAns'); $('.fb-re').addEventListener('submit', e => { e.preventDefault(); submit(); }); }
      const nb = $('#nextBtn'); if (nb) nb.focus();
      const sb = $('#skipBtn'); if (sb) sb.addEventListener('click', advance);
      if (nb) nb.addEventListener('click', advance);
      if (input) { if (state === 'retype') { input.value = ''; input.focus(); } else input.blur(); }
      $('#hintBtn') && ($('#hintBtn').disabled = true);
    }
    function feedbackRetyped() {
      const f = $('#fb .fb');
      f.classList.remove('x'); f.classList.add('half');
      const rf = f.querySelector('.fb-re'); if (rf) rf.remove();
      f.querySelector('.btn-row').innerHTML = `<button class="btn btn-go" id="nextBtn" type="button">Next <span class="kbd">Enter</span></button>`;
      $('#nextBtn').addEventListener('click', advance);
      $('#nextBtn').focus();
    }
    function advance() { pos++; next(); }
    function onKey(e) {
      if (!item) return;
      if (item.kind === 'choice' && state === 'ask' && /^[1-4]$/.test(e.key)) { const c = item.choices[Number(e.key) - 1]; if (c) choose(c); }
      else if (e.key === 'Enter' && state === 'done' && document.activeElement !== input && document.activeElement?.id !== 'nextBtn') { e.preventDefault(); advance(); }
      else if (e.key === 'Escape') location.hash = '#/';
    }
    document.addEventListener('keydown', onKey);
    cleanup = () => document.removeEventListener('keydown', onKey);

    function end() {
      item = null; // Enter on the end screen must not advance (and save the score) again
      if (game === 'check') return checkEnd(results);
      const pct = Math.round((total / n) * 100);
      if (game !== 'review') saveScore(arg ? game + ':' + arg : game, pct);
      const uniq = []; const seen = new Set();
      missed.forEach(m => { if (!seen.has(m.id)) { seen.add(m.id); uniq.push(m); } });
      app().innerHTML = `
        <div class="qcard">
          <div class="end-big">${pct}%</div>
          <p class="muted">${esc(title)}: ${n} questions${uniq.length ? `, ${uniq.length} missed. They come back in your daily review.` : '. Clean round.'}</p>
          ${uniq.length ? `<ul class="miss-list">${uniq.map(m => { const a = m.show || m.answers[0]; return `<li>${zhp(a.zh, a.py, { always: true })}<span class="en">${esc(m.cue || enPlain(m.en))}</span></li>`; }).join('')}</ul>` : ''}
          <p class="fb-note">${game === 'review' ? 'Now say something: one speaking prompt takes two minutes.' : 'Say each missed one out loud twice before you move on.'}</p>
          <div class="btn-row"><button class="btn btn-go" id="againBtn" type="button">Another round</button>${game === 'review' ? '<a class="btn btn-red" href="#/speak/prompt">Speaking prompt</a>' : ''}<a class="btn" href="#/">Home</a></div>
        </div>`;
      $('#againBtn').addEventListener('click', () => play(game, arg));
      $('#againBtn').focus();
    }
    next();
  }

  // ---------- level check result ----------
  function checkEnd(results) {
    // Your level: the last level in an unbroken run of clean answers from the bottom.
    let lv = 0;
    for (const r of results) { if (r.credit === 1) lv = r.hsk; else break; }
    const nextLv = Math.min(9, Math.max(1, lv + 1));
    const row = r => { const a = r.item.show || r.item.answers[0]; return `<li><b>HSK ${r.hsk}</b> <span class="pct ${r.credit === 1 ? 'good' : r.credit ? 'mid' : 'low'}">${r.credit === 1 ? 'right' : r.credit ? 'with a hint' : 'missed'}</span> ${zhp(a.zh, a.py, { always: true })}<span class="en">${enx(r.item.en)}</span></li>`; };
    app().innerHTML = `
      <div class="qcard">
        <p class="muted" style="margin:0">Level check</p>
        <div class="end-big">${lv ? 'HSK ' + lv : 'Start at HSK 1'}</div>
        <p class="muted">${lv ? `Clean answers up to HSK ${lv}. ` : ''}One sentence per level is a rough check: take it again for new sentences, and trust it when it says the same thing twice.</p>
        <ul class="miss-list check-list">${results.map(row).join('')}</ul>
        <div class="btn-row"><button class="btn btn-go" id="lvBtn" type="button">Practise HSK ${nextLv}</button><button class="btn" id="againBtn" type="button">Take it again</button><a class="btn" href="#/">Home</a></div>
      </div>`;
    $('#lvBtn').addEventListener('click', () => { setLevel(nextLv); location.hash = '#/'; });
    $('#againBtn').addEventListener('click', () => play('check'));
    $('#lvBtn').focus();
  }

  // ---------- theme picker ----------
  function themePicker() {
    const best = S.get('burstBest', {});
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Back</a><div class="hud-title">Word burst: pick a topic</div></div>
      <p class="muted">You get 60 seconds. Type a word in pinyin, press Enter, type the next. Anything you know counts. At the end you see what you did not reach for.</p>
      <div class="games" style="margin-top:14px">${D.themes.themes.map(t => `<a class="game" href="#/burst/${esc(t.id)}">${best[t.id] ? `<span class="pct mid">best ${best[t.id]}</span>` : ''}<b>${zhi(t.zh, t.py)}</b><span>${esc(t.en)}, ${t.words.length} words</span></a>`).join('')}</div>`;
  }

  // ---------- word burst ----------
  function burst(id) {
    const t = D.themes.themes.find(x => x.id === id);
    if (!t) return themePicker('burst');
    const others = D.themes.themes.filter(x => x !== t).flatMap(x => x.words);
    let left = 60, timer = null, started = false;
    const got = [], extra = [];
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/themes/burst">Back</a><div class="hud-title">Word burst: ${zhi(t.zh, t.py)} ${esc(t.en)}</div><div class="timer" id="timer">60</div></div>
      <div class="qcard">
        <p class="q-note">Every word, chunk or phrase you can say about <b>${esc(t.en.toLowerCase())}</b>. The clock starts on your first word.</p>
        <form class="answer-row" autocomplete="off"><input id="ans" type="text" autocapitalize="off" spellcheck="false" placeholder="type pinyin and press Enter" aria-label="A word in pinyin"><button class="btn btn-go" type="submit">Add</button></form>
        <div class="burst-got" id="got"></div>
        <p class="how" id="count">0 words</p>
      </div><div id="fb"></div>`;
    const input = $('#ans');
    input.focus();
    const tick = () => {
      left--; $('#timer').textContent = left; if (left <= 10) $('#timer').classList.add('low');
      if (left <= 0) finish();
    };
    $('.answer-row').addEventListener('submit', e => {
      e.preventDefault();
      const v = input.value.trim(); input.value = '';
      if (!v || left <= 0) return;
      if (!started) { started = true; timer = setInterval(tick, 1000); }
      const w = t.words.find(x => PY.matches(v, x));
      if (w) { if (!got.includes(w)) got.push(w); }
      else {
        const o = others.find(x => PY.matches(v, x));
        const x = o ? { zh: o.zh, py: o.py } : { raw: v };
        if (!extra.some(e => (x.zh && e.zh === x.zh) || (x.raw && e.raw && PY.toneless(e.raw) === PY.toneless(x.raw)))) extra.push(x);
      }
      $('#got').innerHTML = got.map(w => `<span class="chip">${esc(w.zh)}<span class="py">${esc(w.py)}</span></span>`).join('') +
        extra.map(x => x.zh ? `<span class="chip">${esc(x.zh)}<span class="py">${esc(x.py)}</span></span>` : `<span class="chip unk" title="Not in the list, still counts">${esc(x.raw)}</span>`).join('');
      $('#count').textContent = (got.length + extra.length) + ' words';
    });
    cleanup = () => clearInterval(timer);
    function finish() {
      clearInterval(timer);
      input.disabled = true;
      const score = got.length + extra.length;
      const best = S.get('burstBest', {});
      const isBest = score > (best[t.id] || 0);
      if (isBest) { best[t.id] = score; S.set('burstBest', best); }
      const miss = t.words.filter(w => !got.includes(w) && inLevel(w));
      const preSel = new Set(miss.slice(0, 8).map(w => w.zh));
      $('#fb').innerHTML = `<div class="fb ok">
        <div class="fb-title">${score} words${isBest ? ', a new best' : ''}</div>
        <p class="fb-note">Words you did not reach for. Tap to choose which go into your review (8 are picked), then say each aloud.</p>
        <div class="burst-got" id="missed">${miss.map(w => `<button type="button" class="chip miss ${preSel.has(w.zh) ? 'sel' : ''}" data-zh="${esc(w.zh)}" aria-pressed="${preSel.has(w.zh)}">${esc(w.zh)}<span class="py always">${esc(w.py)}</span><span class="py always">${esc(w.en)}</span></button>`).join('')}</div>
        <div class="btn-row"><button class="btn btn-go" id="addBtn" type="button">Add to review</button><a class="btn" href="#/burst/${t.id}">Again</a><a class="btn" href="#/play/words/${THEME_TOPIC[t.id]}">Drill this topic</a></div></div>`;
      $('#missed').addEventListener('click', e => { const b = e.target.closest('[data-zh]'); if (!b) return; b.classList.toggle('sel'); b.setAttribute('aria-pressed', b.classList.contains('sel')); });
      $('#addBtn').addEventListener('click', () => {
        const srs = S.get('srs', {});
        let k = 0;
        app().querySelectorAll('#missed .sel').forEach(b => { const id = 'theme:' + t.id + ':' + b.dataset.zh; if (!srs[id]) { srs[id] = { box: 0, due: today(), seen: 0, miss: 0 }; k++; } });
        S.set('srs', srs);
        $('#addBtn').textContent = k ? `Added ${k}` : 'Already in review'; $('#addBtn').disabled = true;
      });
    }
  }

  // ---------- recorder (local only) ----------
  let rec = null;
  function stopRecorder() { if (rec && rec.mr && rec.mr.state === 'recording') { try { rec.mr.stop(); } catch (e) { /* ignore */ } } if (rec && rec.stream) rec.stream.getTracks().forEach(t => t.stop()); rec = null; }
  function recorderUi(el) {
    if (!navigator.mediaDevices || !window.MediaRecorder) { el.innerHTML = '<span class="small muted">Recording is not supported in this browser.</span>'; return; }
    el.innerHTML = `<button class="btn btn-red btn-small" type="button" data-rec>Record yourself</button><span class="small muted">Stays on this device, gone when you leave the page.</span>`;
    el.querySelector('[data-rec]').addEventListener('click', async function go() {
      const btn = this;
      if (rec && rec.mr.state === 'recording') { rec.mr.stop(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream); const chunks = [];
        rec = { mr, stream };
        mr.ondataavailable = e => chunks.push(e.data);
        mr.onstop = () => {
          stream.getTracks().forEach(t => t.stop());
          const url = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }));
          el.innerHTML = `<audio controls src="${url}"></audio><button class="btn btn-small" type="button" data-again>Record again</button><span class="small muted">Listen for the spots where you paused to find a word. Those are your next chunks.</span>`;
          el.querySelector('[data-again]').addEventListener('click', () => recorderUi(el));
        };
        mr.start();
        btn.innerHTML = '<span class="rec-dot"></span> Stop recording';
      } catch (e) { el.innerHTML = '<span class="small muted">Microphone access was refused.</span>'; }
    });
  }

  // ---------- self rating, shared ----------
  function selfRate(el, onDone) {
    el.innerHTML = `<p class="small muted">How did it go?</p><div class="selfrate"><button class="btn btn-go btn-small" data-r="2">Said it fluently</button><button class="btn btn-gold btn-small" data-r="1">Got there, slowly</button><button class="btn btn-small" data-r="0">Got stuck</button></div>`;
    el.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', onDone));
  }

  // ---------- talk around it ----------
  function around() {
    const C = D.circumlocution;
    const list = shuffle(C.items.filter(inLevel)).slice(0, 6);
    if (!list.length) { app().innerHTML = noneAtLevel(); return; }
    let i = 0;
    const framesHtml = `<details class="card" style="margin-top:14px"><summary><b>Fallback phrases</b> (open if you need them)</summary><ul class="ex-list">${C.frames.map(f => `<li>${zhp(f.zh, f.py)}<span class="en">${esc(f.en)}</span></li>`).join('')}</ul></details>`;
    function show() {
      if (i >= list.length) {
        app().innerHTML = `<div class="qcard"><div class="end-big">好！</div><p>${list.length} words you could not find, and ${list.length} times you kept talking anyway. That is the skill.</p><div class="btn-row"><button class="btn btn-go" id="more" type="button">More</button><a class="btn" href="#/">Home</a></div></div>`;
        $('#more').addEventListener('click', around);
        return;
      }
      const it = list[i];
      app().innerHTML = `
        <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Stop</a><div class="hud-title">Talk around it</div><div class="hud-prog">${i + 1} / ${list.length}</div></div>
        <div class="qcard">
          <div>${hskTag(it.hsk)}</div>
          <p class="q-note">Mid-sentence you need the word for:</p>
          <div class="q-cue">${esc(it.en)}</div>
          <p class="q-note">Pretend it is gone. Describe it so the other person can guess it, using a fallback phrase. Say it aloud, then type it (pinyin or characters).</p>
          <div class="answer-row"><textarea id="ans" placeholder="jiu shi nage ..." aria-label="Your description"></textarea></div>
          <div class="btn-row"><button class="btn btn-go" id="chk" type="button">Compare</button><button class="btn btn-small" id="peek" type="button">I actually know the word</button></div>
        </div>${framesHtml}<div id="fb"></div>`;
      $('#ans').focus();
      $('#peek').addEventListener('click', () => { $('#peek').outerHTML = `<span class="zh" style="font-size:20px">${zhi(it.zh, it.py)}</span><span class="small muted"> Good. Describe it anyway, it trains the escape route.</span>`; });
      $('#chk').addEventListener('click', () => {
        const v = $('#ans').value;
        const usedFrame = C.frames.some(f => {
          const zhParts = f.zh.split('……').filter(Boolean), pyParts = f.py.split('...').map(s => s.trim()).filter(Boolean);
          return PY.hasHan(v) ? zhParts.every(p => PY.han(v).includes(PY.han(p))) : pyParts.every(p => PY.toneless(v).includes(PY.toneless(p)));
        });
        const usedWord = v.trim() && PY.contains(v, it);
        const lines = v.trim() ? `<p class="check-line ${usedFrame ? 'ok' : 'no'}">${usedFrame ? 'You used a fallback phrase.' : 'No fallback phrase spotted. Try starting with 就是那个… or 一种用来…的东西.'}</p>${usedWord ? '<p class="check-line no">You used the word itself. The point is to get by without it.</p>' : ''}` : '';
        $('#fb').innerHTML = `<div class="fb half"><div class="fb-title">One way to say it</div><div class="fb-full">${zhp(it.model, it.modelpy, { always: true })}</div><p class="fb-en">${esc(it.modelen)}</p><p class="fb-note">The word: ${zhi(it.zh, it.py)} ${esc(it.en)}</p>${lines}<div id="rate"></div></div>`;
        selfRate($('#rate'), () => { i++; show(); });
      });
    }
    show();
  }

  // ---------- three-step turn ----------
  const STEP_ROLE = { reason: 'Give a reason', concession: 'Make a concession', conclusion: 'Draw a conclusion', claim: 'State your claim', evidence: 'Back it up', counter: 'Acknowledge the other side', rebuttal: 'Answer it', };
  function turn(idx, mode) {
    const debate = mode === 'debate';
    const T = (debate ? D.debates.debates : D.connectors.turns).filter(inLevel);
    if (!T.length) { app().innerHTML = noneAtLevel(); return; }
    const n = idx !== undefined && T[Number(idx)] ? Number(idx) : Math.floor(Math.random() * T.length);
    const t = T[n];
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Stop</a><div class="hud-title">${debate ? 'Five-step argument' : 'Three-step turn'}</div><div class="hud-prog">${n + 1} / ${T.length}</div></div>
      <div class="qcard">
        <div class="q-main">${zhp(t.topic_zh, t.topic_py)}</div><p class="q-en">${esc(t.topic_en)}</p>
        <p class="q-note">Answer in ${t.steps.length} moves. Say each one aloud first, then type it if you like. Use the suggested connector or your own.</p>
        <div class="steps">${t.steps.map((s, i) => `<div class="step"><div class="role">${i + 1}. ${esc(STEP_ROLE[s.role] || s.role)}</div><div class="small">Try: <span class="zh" style="font-size:18px">${esc(s.connector)}</span></div><textarea data-step="${i}" placeholder="say it, then type it (optional)" aria-label="${esc(STEP_ROLE[s.role] || s.role)}"></textarea><div data-model="${i}"></div></div>`).join('')}</div>
        <div class="btn-row"><button class="btn btn-go" id="chk" type="button">Show a model answer</button></div>
        <div class="rec-row" id="rec"></div>
      </div><div id="fb"></div>`;
    recorderUi($('#rec'));
    $('#chk').addEventListener('click', () => {
      t.steps.forEach((s, i) => {
        const v = app().querySelector(`[data-step="${i}"]`).value;
        let line = '';
        if (v.trim()) {
          const ok = s.key.every((k, j) => PY.contains(v, { zh: k, py: (s.keypy || [])[j] }));
          line = `<p class="check-line ${ok ? 'ok' : 'no'}">${ok ? 'Connector used.' : 'Connector ' + esc(s.key.join(' … ')) + ' not spotted.'}</p>`;
        }
        app().querySelector(`[data-model="${i}"]`).innerHTML = `<div class="fb-full" style="margin-top:8px">${zhp(s.zh, s.py, { always: true })}</div><p class="fb-en">${esc(s.en)}</p>${line}`;
      });
      $('#fb').innerHTML = `<div class="fb half"><div class="fb-title">Now say the whole answer in one go</div><p class="fb-note">Read the model once, cover it, and record all the moves without stopping. Pauses are fine, restarts are not.</p><div id="rate"></div><div class="btn-row"><a class="btn" href="#/${mode}/${(n + 1) % T.length}">Skip</a></div></div>`;
      selfRate($('#rate'), () => { location.hash = '#/' + mode + '/' + ((n + 1) % T.length); });
      $('#chk').disabled = true;
    });
  }
  // ---------- retell ----------
  function retellList() {
    const done = S.get('storiesDone', {});
    const list = D.stories.items.filter(inLevel);
    if (!list.length) { app().innerHTML = noneAtLevel(); return; }
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Back</a><div class="hud-title">Retell a story</div></div>
      <p class="muted">Each panel gives you an English cue and the structure to use (把, a complement, 了, a connector). Tell it in Chinese, compare, then tell the whole story aloud at the end. Stories force all the grammar at once.</p>
      <div class="games" style="margin-top:14px">${list.map(s => `<a class="game" href="#/retell/${esc(s.id)}">${done[s.id] ? `<span class="pct good">done ${done[s.id]}x</span>` : ''}<b>${zhi(s.title_zh, s.title_py)}</b><span>${esc(s.title_en)} · ${s.panels.length} panels ${s.hsk ? '· HSK ' + s.hsk : ''}</span></a>`).join('')}</div>`;
  }
  function retell(id) {
    const st = D.stories.items.find(s => s.id === id);
    if (!st) return retellList();
    let i = 0;
    function panel() {
      if (i >= st.panels.length) return whole();
      const p = st.panels[i];
      app().innerHTML = `
        <div class="hud"><a class="btn btn-small btn-ghost" href="#/retell">Stop</a><div class="hud-title">${zhi(st.title_zh, st.title_py)} ${esc(st.title_en)}</div><div class="hud-prog">${i + 1} / ${st.panels.length}</div></div>
        <div class="bar"><i style="width:${(i / st.panels.length) * 100}%"></i></div>
        <div class="qcard">
          <div><span class="q-tag">${esc(p.focus)}</span></div>
          <div class="q-cue">${esc(p.en)}</div>
          <p class="q-note">Tell this part in Chinese using <b>${esc(p.focus)}</b>. Say it aloud, then type it if you want it checked.</p>
          <div class="answer-row"><textarea id="ans" placeholder="say it, then type it (optional)" aria-label="Your sentence"></textarea></div>
          <div class="btn-row"><button class="btn btn-go" id="chk" type="button">Compare</button></div>
        </div><div id="fb"></div>`;
      $('#ans').focus();
      $('#chk').addEventListener('click', () => {
        const v = $('#ans').value.trim();
        const hit = v ? PY.contains(v, { zh: p.key, py: p.keypy }) : null;
        const line = v ? `<p class="check-line ${hit ? 'ok' : 'no'}">${hit ? 'You used the same structure.' : 'The model uses <span class="zh">' + esc(p.key) + '</span>. Different can still be right, so check your structure.'}</p>` : '';
        const zhHl = esc(p.zh).replace(esc(p.key), `<span class="hl">${esc(p.key)}</span>`);
        $('#fb').innerHTML = `<div class="fb half"><div class="fb-title">How a fluent speaker tells it</div><div class="fb-full"><span class="zhp"><span class="zh">${zhHl}</span><span class="py always">${esc(p.py)}</span></span></div>${line}<div id="rate"></div></div>`;
        selfRate($('#rate'), () => { i++; panel(); });
        $('#chk').disabled = true;
      });
    }
    function whole() {
      app().innerHTML = `
        <div class="hud"><a class="btn btn-small btn-ghost" href="#/retell">Back</a><div class="hud-title">${zhi(st.title_zh, st.title_py)} Now the whole story</div></div>
        <div class="qcard">
          <p class="q-note">Tell the whole story aloud, in one go, from the English cues. Record it if you can.</p>
          <ol class="rule-list">${st.panels.map(p => `<li>${esc(p.en)} <span class="small muted">(${esc(p.focus)})</span></li>`).join('')}</ol>
          <div class="rec-row" id="rec"></div>
          <details style="margin-top:14px"><summary><b>Model story</b></summary><div class="fb-full" style="margin-top:8px">${st.panels.map(p => zhp(p.zh, p.py)).join('')}</div></details>
          <div class="btn-row"><button class="btn btn-go" id="fin" type="button">Done</button><a class="btn" href="#/retell">Other stories</a></div>
        </div>`;
      recorderUi($('#rec'));
      $('#fin').addEventListener('click', () => { const d = S.get('storiesDone', {}); d[st.id] = (d[st.id] || 0) + 1; S.set('storiesDone', d); location.hash = '#/retell'; });
    }
    panel();
  }


  // ---------- respond: a view or a situation, compared with a model ----------
  function respond(set) {
    const rebut = set === 'rebut';
    const pool = shuffle((rebut ? D.debates.rebuttals : D.pragmatics.situations).filter(inLevel)).slice(0, 6);
    if (!pool.length) { app().innerHTML = noneAtLevel(); return; }
    let i = 0;
    function show() {
      if (i >= pool.length) {
        app().innerHTML = `<div class="qcard"><div class="end-big">好！</div><p>${pool.length} done. Pick the model phrase you liked best and use it in your next real conversation.</p><div class="btn-row"><button class="btn btn-go" id="more" type="button">More</button><a class="btn" href="#/">Home</a></div></div>`;
        $('#more').addEventListener('click', () => respond(set));
        return;
      }
      const o = pool[i];
      const ask = rebut
        ? `<p class="q-note">Someone says:</p><div class="q-main">${zhp(o.view_zh, o.view_py)}</div><p class="q-en">${esc(o.view_en)}</p><p class="q-note">Disagree politely but firmly. Acknowledge first, then make your point.</p>`
        : `<div class="q-cue">${esc(o.task_en)}</div><p class="q-en">${esc(o.situation_en)}</p><p class="q-note">Say it aloud, then type it if you want the key phrases checked.</p>`;
      app().innerHTML = `
        <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Stop</a><div class="hud-title">${rebut ? 'Respond to a view' : 'Social situations'}</div><div class="hud-prog">${i + 1} / ${pool.length}</div></div>
        <div class="qcard"><div>${hskTag(o.hsk)}</div>${ask}
          <div class="answer-row"><textarea id="ans" placeholder="say it, then type it (optional)" aria-label="Your answer"></textarea></div>
          <div class="btn-row"><button class="btn btn-go" id="chk" type="button">Compare</button></div>
          <div class="rec-row" id="rec"></div>
        </div><div id="fb"></div>`;
      recorderUi($('#rec'));
      $('#ans').focus();
      $('#chk').addEventListener('click', () => {
        const v = $('#ans').value.trim();
        const used = o.key.filter((k, j) => v && PY.contains(v, { zh: k, py: o.keypy[j] }));
        const line = v ? `<p class="check-line ${used.length ? 'ok' : 'no'}">${used.length ? 'You used: ' + esc(used.join(', ')) : 'None of the key phrases spotted. Yours can still work: compare the tone.'}</p>` : '';
        let model = esc(o.model);
        o.key.forEach(k => { model = model.split(esc(k)).join(`<span class="hl">${esc(k)}</span>`); });
        $('#fb').innerHTML = `<div class="fb half"><div class="fb-title">One way to say it</div><div class="fb-full"><span class="zhp"><span class="zh">${model}</span><span class="py always">${esc(o.modelpy)}</span></span></div><p class="fb-en">${esc(o.modelen)}</p>${line}<div id="rate"></div></div>`;
        selfRate($('#rate'), () => { i++; show(); });
        $('#chk').disabled = true;
      });
    }
    show();
  }

  // ---------- read, retell, summarise ----------
  function readList() {
    const done = S.get('readDone', {});
    const list = D.paraphrase.texts.filter(inLevel);
    if (!list.length) { app().innerHTML = noneAtLevel(); return; }
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Back</a><div class="hud-title">Read and retell</div></div>
      <p class="muted">Read the text once or twice. Hide it, retell it aloud in your own words, then write a one-sentence summary and compare.</p>
      <div class="games" style="margin-top:14px">${list.map(t => `<a class="game" href="#/read/${esc(t.id)}">${done[t.id] ? '<span class="pct good">done</span>' : ''}<b>${zhi(t.title_zh, t.title_py)}</b><span>${esc(t.title_en)} ${hskTag(t.hsk)}</span></a>`).join('')}</div>`;
  }
  function readText(id) {
    const t = D.paraphrase.texts.find(x => x.id === id);
    if (!t) return readList();
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/read">Back</a><div class="hud-title">${zhi(t.title_zh, t.title_py)} ${esc(t.title_en)}</div></div>
      <div class="qcard">
        <div>${hskTag(t.hsk)}</div>
        <div id="txt" class="read-text pre">${zhp(t.zh, t.py)}<details style="margin-top:8px"><summary class="small">English</summary><p class="q-en">${esc(t.en)}</p></details></div>
        <div class="btn-row"><button class="btn btn-red" id="hide" type="button">Hide the text and retell it</button></div>
        <div class="rec-row" id="rec"></div>
        <h3 style="margin-top:18px">Now in one sentence</h3>
        <p class="q-note">Summarise the whole text in one Chinese sentence (pinyin or characters).</p>
        <div class="answer-row"><textarea id="ans" placeholder="zhe pian wenzhang zhuyao shuo ..." aria-label="Your summary"></textarea></div>
        <div class="btn-row"><button class="btn btn-go" id="chk" type="button">Compare</button></div>
      </div><div id="fb"></div>`;
    recorderUi($('#rec'));
    $('#hide').addEventListener('click', () => {
      const tx = $('#txt'); tx.hidden = !tx.hidden;
      $('#hide').textContent = tx.hidden ? 'Show the text again' : 'Hide the text and retell it';
    });
    $('#chk').addEventListener('click', () => {
      $('#fb').innerHTML = `<div class="fb half"><div class="fb-title">A model summary</div><div class="fb-full">${zhp(t.summary, t.summarypy, { always: true })}</div><p class="fb-en">${esc(t.summaryen)}</p><p class="fb-note">Did yours keep the main point and drop the details? Good summaries use words like 主要, 指出, 认为, 呼吁.</p><div id="rate"></div></div>`;
      selfRate($('#rate'), () => { const d = S.get('readDone', {}); d[t.id] = 1; S.set('readDone', d); location.hash = '#/read'; });
      $('#chk').disabled = true;
    });
  }

  // ---------- say it three ways ----------
  function threeWays() {
    const pool = shuffle(D.paraphrase.threeways.filter(inLevel)).slice(0, 6);
    if (!pool.length) { app().innerHTML = noneAtLevel(); return; }
    let i = 0;
    function show() {
      if (i >= pool.length) {
        app().innerHTML = `<div class="qcard"><div class="end-big">好！</div><p>Flexibility is what C2 sounds like: never stuck on one way of saying something.</p><div class="btn-row"><button class="btn btn-go" id="more" type="button">More</button><a class="btn" href="#/">Home</a></div></div>`;
        $('#more').addEventListener('click', threeWays);
        return;
      }
      const o = pool[i];
      app().innerHTML = `
        <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Stop</a><div class="hud-title">Three ways</div><div class="hud-prog">${i + 1} / ${pool.length}</div></div>
        <div class="qcard"><div>${hskTag(o.hsk)}</div>
          <div class="q-main">${zhp(o.zh, o.py)}</div><p class="q-en">${esc(o.en)}</p>
          <p class="q-note">Say the same thing two or three other ways: change the structure, the register, or use an idiom. Type them one per line if you like.</p>
          <div class="answer-row"><textarea id="ans" placeholder="one version per line" aria-label="Your versions"></textarea></div>
          <div class="btn-row"><button class="btn btn-go" id="chk" type="button">Show three ways</button></div>
        </div><div id="fb"></div>`;
      $('#ans').focus();
      $('#chk').addEventListener('click', () => {
        $('#fb').innerHTML = `<div class="fb half"><div class="fb-title">Three other ways</div><ul class="ex-list">${o.ways.map(w => `<li>${zhp(w.zh, w.py, { always: true })}<span class="en">${esc(w.en)}</span></li>`).join('')}</ul><div id="rate"></div></div>`;
        selfRate($('#rate'), () => { i++; show(); });
        $('#chk').disabled = true;
      });
    }
    show();
  }

  // ---------- formal writing ----------
  function writeTask(idx) {
    const tasks = D.prompts.items.filter(p => p.mode === 'write');
    if (idx === undefined) {
      const done = S.get('writeDone', {});
      const list = tasks.map((p, i) => [p, i]).filter(([p]) => inLevel(p));
      if (!list.length) { app().innerHTML = noneAtLevel(); return; }
      app().innerHTML = `
        <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Back</a><div class="hud-title">Formal writing</div></div>
        <p class="muted">Write in 书面语, aim for the character count, then compare with the model. Your text is kept in this browser.</p>
        <div class="games" style="margin-top:14px">${list.map(([p, i]) => `<a class="game" href="#/write/${i}">${done[i] ? '<span class="pct good">done</span>' : ''}<b>${esc(p.en.split(/[.:?]/)[0])}</b><span>${p.chars} characters ${hskTag(p.hsk)}</span></a>`).join('')}</div>`;
      return;
    }
    const n = Number(idx), p = tasks[n];
    if (!p) return writeTask();
    const drafts = S.get('writeDrafts', {});
    const chunkPy = c => (allPhrases().find(k => k.zh === c) || {}).py || '';
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/write">Back</a><div class="hud-title">Formal writing</div><div class="hud-prog">${n + 1} / ${tasks.length}</div></div>
      <div class="qcard"><div>${hskTag(p.hsk)}</div>
        <div class="q-main">${zhp(p.zh, p.py)}</div><p class="q-en">${esc(p.en)}</p>
        <p class="q-note">Try to use:</p><div class="chunk-ticks">${p.chunks.map(c => `<label><input type="checkbox">${zhi(c, chunkPy(c))}</label>`).join('')}</div>
        <textarea id="ans" style="min-height:220px;margin-top:14px" aria-label="Your text">${esc(drafts[n] || '')}</textarea>
        <p class="how" id="count"></p>
        <div class="btn-row"><button class="btn btn-go" id="chk" type="button">Compare with a model</button></div>
      </div><div id="fb"></div>`;
    const ta = $('#ans');
    const count = () => { const c = (ta.value.match(/[\u3400-\u9fff]/g) || []).length; $('#count').textContent = `${c} / ${p.chars} characters`; };
    count();
    ta.addEventListener('input', () => { count(); const d = S.get('writeDrafts', {}); d[n] = ta.value; S.set('writeDrafts', d); });
    $('#chk').addEventListener('click', () => {
      $('#fb').innerHTML = `<div class="fb half"><div class="fb-title">A model text</div><div class="fb-full pre">${zhp(p.model, p.modelpy, { always: true })}</div><details><summary class="small">English</summary><p class="fb-en">${esc(p.modelen)}</p></details><p class="fb-note">Copy one or two phrases from the model that you would not have thought of into your Upgrade log.</p><div id="rate"></div></div>`;
      selfRate($('#rate'), () => { const d = S.get('writeDone', {}); d[n] = 1; S.set('writeDone', d); location.hash = '#/write'; });
      $('#chk').disabled = true;
    });
  }
  const allPhrases = () => [...D.chunks.items, ...D.connectors.items, ...D.chengyu.items];

  // ---------- speaking ----------
  function speak(tab) {
    const tabs = [['prompt', 'Prompts'], ['errors', 'Error log'], ['upgrades', 'Upgrade log'], ['sessions', 'Sessions']];
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Back</a><div class="hud-title"><span class="zh">说</span> Speaking</div></div>
      <nav class="tabs">${tabs.map(([k, l]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/speak/${k}">${l}</a>`).join('')}</nav>
      <div id="pane"></div>`;
    if (Object.hasOwn(LOGS, tab)) return logPane($('#pane'), tab);
    if (tab === 'sessions') return sessionsPane($('#pane'));
    promptPane($('#pane'));
  }
  let promptTimer = null;
  function promptPane(el) {
    const atLevel = D.prompts.items.filter(p => p.mode !== 'write' && inLevel(p));
    const themes = [...new Set(atLevel.map(p => p.theme))];
    let theme = S.get('promptTheme', 'all');
    if (!themes.includes(theme)) theme = 'all';
    const pool = atLevel.filter(p => theme === 'all' || p.theme === theme);
    if (!pool.length) { el.innerHTML = `<div class="qcard empty">No speaking prompts at HSK ${curLevel()} yet. Pick another level on the <a href="#/">home page</a>.</div>`; return; }
    const p = pick(pool);
    const chunkPy = c => (allPhrases().find(k => k.zh === c) || {}).py || '';
    clearInterval(promptTimer);
    const secs = S.get('promptSecs', 60);
    el.innerHTML = `
      <div class="tabs">${['all', ...themes].map(t => `<button type="button" class="tab ${t === theme ? 'on' : ''}" data-th="${esc(t)}">${t === 'all' ? 'All topics' : esc(THEME_EN[t] || t)}</button>`).join('')}</div>
      <div class="qcard prompt-card">
        <div><span class="q-tag">${esc(THEME_EN[p.theme] || p.theme)}</span> ${hskTag(p.hsk)}</div>
        <div class="q-main">${zhp(p.zh, p.py)}</div><p class="q-en">${esc(p.en)}</p>
        <p class="q-note">Work these in, tick each one you managed to use:</p>
        <div class="chunk-ticks">${p.chunks.map(c => `<label><input type="checkbox">${zhi(c, chunkPy(c))}</label>`).join('')}</div>
        <div class="rec-row"><span class="timer" id="timer">${secs}</span>
          ${[30, 60, 120].map(s => `<button type="button" class="btn btn-small ${s === secs ? 'btn-gold' : ''}" data-secs="${s}">${s < 60 ? s + 's' : s / 60 + ' min'}</button>`).join('')}
          <button type="button" class="btn btn-go" id="go">Start talking</button></div>
        <div class="rec-row" id="rec"></div>
        <div class="btn-row"><button type="button" class="btn" id="nextP">Next prompt</button></div>
      </div>
      <p class="footer-note">Don't stop to look up a word: talk around it (就是那个…) and note it down for later.</p>`;
    recorderUi($('#rec'));
    el.querySelectorAll('[data-th]').forEach(b => b.addEventListener('click', () => { S.set('promptTheme', b.dataset.th); promptPane(el); }));
    el.querySelectorAll('[data-secs]').forEach(b => b.addEventListener('click', () => { S.set('promptSecs', Number(b.dataset.secs)); promptPane(el); }));
    $('#nextP').addEventListener('click', () => promptPane(el));
    $('#go').addEventListener('click', () => {
      clearInterval(promptTimer);
      let left = secs; $('#timer').textContent = left; $('#timer').classList.remove('low');
      $('#go').textContent = 'Restart';
      promptTimer = setInterval(() => {
        left--; $('#timer').textContent = Math.max(left, 0);
        if (left <= 10) $('#timer').classList.add('low');
        if (left <= 0) { clearInterval(promptTimer); $('#timer').textContent = '停'; }
      }, 1000);
    });
    cleanup = () => clearInterval(promptTimer);
  }
  const LOG_FORM = {
    errors: { h: 'Add an error your tutor corrected', p: 'Only the ones you repeat, or ones that surprised you. They come first in every daily review until you get them right on several days.', wrong: 'What you said (optional)', wrongPh: '我昨天去了超市买东西了', zh: 'Correct version, in characters', zhPh: '我昨天去超市买东西了', pyPh: 'wǒ zuótiān qù chāoshì mǎi dōngxi le', en: 'What you meant, in English', enPh: 'I went to the supermarket yesterday', notePh: 'only one 了 at the end', empty: 'No errors yet. After your next session, add the corrections you heard more than once.', play: 'Practise my errors' },
    upgrades: { h: 'Add an upgrade', p: 'Something you said that was correct but plain, and the better version your tutor (or a model text) gave you. Correct is B2, precise is C2.', wrong: 'What you said', wrongPh: '这个问题很难解决', zh: 'The better version, in characters', zhPh: '这个问题相当棘手', pyPh: 'zhège wèntí xiāngdāng jíshǒu', en: 'What it means, in English', enPh: 'This problem is really tricky', notePh: '棘手 for problems that are hard to handle', empty: 'No upgrades yet. Ask your tutor: "这句话怎么说更地道？"', play: 'Practise my upgrades' },
  };
  function logPane(el, kind) {
    const F = LOG_FORM[kind], L = LOGS[kind];
    const list = S.get(kind, []);
    const srs = S.get('srs', {});
    el.innerHTML = `
      <div class="card">
        <h3>${F.h}</h3>
        <p class="small muted">${F.p}</p>
        <form class="form-grid" id="logForm" autocomplete="off">
          <label>${F.wrong}<input name="wrong" placeholder="${F.wrongPh}"></label>
          <label>${F.zh}<input name="zh" required placeholder="${F.zhPh}"></label>
          <label>Its pinyin (tone numbers are fine: wo3 zuo2tian1)<input name="py" required placeholder="${F.pyPh}"></label>
          <label>${F.en}<input name="en" required placeholder="${F.enPh}"></label>
          <label>Why (optional)<input name="note" placeholder="${F.notePh}"></label>
          <div class="btn-row" style="margin-top:0"><button class="btn btn-go" type="submit">Add</button></div>
        </form>
      </div>
      <div class="btn-row"><a class="btn btn-red" href="#/play/${kind}">${F.play} (${list.length})</a><button class="btn btn-small" id="exp" type="button">Export</button><label class="btn btn-small">Import<input type="file" id="imp" accept="application/json" hidden></label></div>
      ${list.length ? `<ul class="err-list">${list.slice().reverse().map(e => {
        const r = srs[L.prefix + ':' + e.id];
        return `<li>${e.wrong ? `<span class="${L.strike ? 'wrong' : 'plain'}">${esc(e.wrong)}</span>` : ''}<span class="right">${zhp(e.zh, e.py, { always: true })}</span><span class="small">${esc(e.en)}${e.note ? ' · ' + esc(e.note) : ''}</span><span class="meta">${Number.isFinite(e.day) ? 'added ' + dayStr(e.day) : ''}${r ? ` · level ${r.box} · next ${r.due <= today() ? 'today' : dayStr(r.due)}` : ' · not practised yet'}<button class="btn btn-small btn-ghost" data-del="${esc(e.id)}" type="button">Delete</button></span></li>`;
      }).join('')}</ul>` : `<p class="empty">${F.empty}</p>`}`;
    $('#logForm').addEventListener('submit', ev => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const e = { id: Date.now().toString(36), day: today(), wrong: f.get('wrong').trim(), zh: f.get('zh').trim(), py: PY.numToMarks(f.get('py').trim()), en: f.get('en').trim(), note: f.get('note').trim() };
      if (!e.zh || !e.py) return;
      S.set(kind, [...S.get(kind, []), e]);
      logPane(el, kind);
    });
    el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
      if (!confirm('Delete this entry?')) return;
      S.set(kind, S.get(kind, []).filter(e => e.id !== b.dataset.del));
      const sr = S.get('srs', {}); delete sr[L.prefix + ':' + b.dataset.del]; S.set('srs', sr);
      logPane(el, kind);
    }));
    // Export and import cover both logs and the sessions, as one backup file.
    $('#exp').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ errors: S.get('errors', []), upgrades: S.get('upgrades', []), sessions: S.get('sessions', []) }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'chinesemaxxing-backup-' + dayStr(today()) + '.json'; a.click();
    });
    $('#imp').addEventListener('change', async ev => {
      const file = ev.target.files[0]; if (!file) return;
      try {
        const d = JSON.parse(await file.text());
        for (const k of Object.keys(LOGS)) {
          const have = new Set(S.get(k, []).map(e => e.id));
          const ok = e => e && typeof e.id === 'string' && typeof e.zh === 'string' && typeof e.py === 'string' && Number.isFinite(e.day) && !have.has(e.id);
          S.set(k, [...S.get(k, []), ...(Array.isArray(d[k]) ? d[k] : []).filter(ok)]);
        }
        const hs = new Set(S.get('sessions', []).map(x => x.day + x.kind));
        S.set('sessions', [...S.get('sessions', []), ...(Array.isArray(d.sessions) ? d.sessions : []).filter(x => x && Number.isFinite(x.day) && typeof x.kind === 'string' && !hs.has(x.day + x.kind))]);
        logPane(el, kind);
      } catch (e) { alert('That file could not be read.'); }
    });
  }
  function sessionsPane(el) {
    const s = S.get('sessions', []);
    const t = today();
    const wk = weekSessions();
    const weeks = [];
    for (let w = 7; w >= 0; w--) { const start = wk.start - w * 7; weeks.push({ start, n: s.filter(x => x.day >= start && x.day < start + 7).length }); }
    el.innerHTML = `
      <div class="card">
        <h3>Log a conversation</h3>
        <p class="small muted">Count sessions where someone corrected you: a tutor, a language partner, a friend who stops you.</p>
        <div class="btn-row">${['Tutor', 'Language partner', 'Friend or family'].map(k => `<button class="btn btn-go btn-small" data-kind="${k}" type="button">${k}, today</button>`).join('')}</div>
        <p class="small muted" style="margin-top:10px">After logging, add the errors you repeated on the <a href="#/speak/errors">Error log</a>.</p>
      </div>
      <h2>Last 8 weeks</h2>
      <div class="card">${weeks.map(w => `<div style="display:flex;align-items:center;gap:10px;margin:4px 0"><span class="small" style="width:90px">${dayStr(w.start).slice(5)}</span><div class="bar" style="flex:1;margin:0"><i style="width:${Math.min(w.n / 4, 1) * 100}%;background:${w.n >= 3 ? 'var(--jade)' : 'var(--red)'}"></i></div><b style="width:36px">${w.n}</b></div>`).join('')}</div>
      ${s.length ? `<ul class="err-list">${s.slice().reverse().slice(0, 20).map((x, i) => `<li><span>${dayStr(x.day)} · ${esc(x.kind)}</span><span class="meta"><button class="btn btn-small btn-ghost" data-undo="${s.length - 1 - i}" type="button">Remove</button></span></li>`).join('')}</ul>` : ''}`;
    el.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => { S.set('sessions', [...S.get('sessions', []), { day: t, kind: b.dataset.kind }]); sessionsPane(el); }));
    el.querySelectorAll('[data-undo]').forEach(b => b.addEventListener('click', () => { const l = S.get('sessions', []); l.splice(Number(b.dataset.undo), 1); S.set('sessions', l); sessionsPane(el); }));
  }

  // ---------- rules ----------
  function rules(topic, sec) {
    if (topic === 'gram') {
      const s = D.grammar.sections.find(x => x.id === sec);
      if (!s) return hub();
      const lvItems = s.items.filter(inLevel);
      const ex = (lvItems.length ? lvItems : s.items).slice(0, 6);
      app().innerHTML = `
        <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Back</a><div class="hud-title">${esc(s.title)}</div></div>
        <div class="card"><ul class="rule-list">${s.rule.map(r => `<li>${r}</li>`).join('')}</ul></div>
        <h2>Examples</h2>
        <ul class="ex-list">${ex.map(o => `<li>${zhp(o.zh, o.py, { fill: true })}<span class="en">${enx(o.en)}${o.note ? ' · ' + esc(o.note) : ''}</span></li>`).join('')}</ul>
        <div class="btn-row"><a class="btn btn-go" href="#/play/gram-${s.id}">Practise</a><a class="btn" href="#/retell">Use it in a story</a></div>`;
      return;
    }
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Back</a><div class="hud-title">Connector guide</div></div>
      <p class="muted">The connectors with sentences at HSK ${curLevel()}. Practise one until you can use it without planning, then mix them in the Three-step turn.</p>
      ${D.connectors.items.filter(c => c.items.some(inLevel)).map(c => `<section class="card" style="margin-top:14px">
        <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span style="font-size:24px">${zhp(c.zh, c.py)}</span><b>${esc(c.en)}</b>${hskTag(c.hsk)}</div>
        <p class="small" style="margin-top:6px">${esc(c.use)}</p><span class="pattern">${esc(c.pattern)}</span>
        <ul class="ex-list">${c.items.filter(inLevel).slice(0, 2).map(o => `<li>${zhp(o.zh, o.py, { fill: true })}<span class="en">${enx(o.en)}</span></li>`).join('')}</ul>
        <div class="btn-row"><a class="btn btn-small btn-go" href="#/play/conn-gap/${esc(c.id)}">Practise ${esc(c.zh)}</a></div></section>`).join('')}`;
  }

  // ---------- browse ----------
  function browse(set) {
    const tabs = [['words', 'Words'], ['chunks', 'Chunks'], ['col', 'Verb + object'], ['syn', 'Synonyms'], ['cy', 'Idioms'], ['near', 'Near-synonyms']];
    let body = '';
    if (set === 'words') {
      const by = {}, vt = new Map(D.vocab.items.map(w => ['voc:' + w.zh, w.topic])); GAMES.words.items().filter(inLevel).forEach(it => { const tp = vt.get(it.id) || THEME_TOPIC[it.id.split(':')[1]]; (by[tp] = by[tp] || []).push(it); });
      body = Object.keys(TOPICS).filter(k => by[k]).map(k => `<h2>${esc(TOPICS[k][1])}</h2><ul class="ex-list">${by[k].map(it => `<li>${zhi(it.show.zh, it.show.py)} <b>${esc(it.cue)}</b><span class="en">${zhp(it.zh.replace(/[{}]/g, ''), it.py.replace(/[{}]/g, ''))}${enx(it.en)}</span></li>`).join('')}</ul>`).join('');
    } else if (set === 'col') {
      const by = {}; D.collocations.items.filter(inLevel).forEach(c => (by[c.theme] = by[c.theme] || []).push(c));
      body = Object.keys(by).map(k => `<h2>${esc(THEME_EN[k] || k)}</h2><ul class="ex-list">${by[k].map(c => `<li>${zhi(c.v + c.o, c.vpy + ' ' + c.opy)} <b>${esc(c.en)}</b> ${hskTag(c.hsk)}<span class="en">${zhp(c.ex.replace(/[{}\[\]]/g, ''), c.expy.replace(/[{}\[\]]/g, ''))}${enx(c.exen)}</span></li>`).join('')}</ul>`).join('');
    } else if (set === 'cy') {
      body = `<ul class="ex-list">${D.chengyu.items.filter(inLevel).map(c => `<li>${zhi(c.zh, c.py)} <b>${esc(c.en)}</b> ${hskTag(c.hsk)} <span class="q-tag">${TONE_EN[c.tone]}</span><span class="en">${esc(c.use)}</span><span class="en">${zhp(c.ex.replace(/[{}]/g, ''), c.expy.replace(/[{}]/g, ''))}${enx(c.exen)}</span></li>`).join('')}</ul>`;
    } else if (set === 'near') {
      body = D.nearsyn.sets.filter(st => GAMES.near.items(st.id).some(inLevel)).map(st => `<section class="card" style="margin-top:14px"><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:baseline">${st.words.map(w => `${zhi(w.zh, w.py)}<span class="small muted">${esc(w.en)}</span>`).join(' ')}</div>
        <p class="small" style="margin-top:6px">${esc(st.diff)}</p>
        <ul class="ex-list">${st.words.map(w => { const o = st.items.find(x => gaps(x.zh)[0] === w.zh); return o ? `<li>${zhp(o.zh, o.py, { fill: true })}<span class="en">${enx(o.en)}</span></li>` : ''; }).join('')}</ul>
        <div class="btn-row"><a class="btn btn-small btn-go" href="#/play/near/${esc(st.id)}">Practise this set</a></div></section>`).join('');
    } else if (set === 'syn') {
      body = `<ul class="ex-list">${D.synonyms.items.filter(inLevel).map(s => `<li>${zhi(s.zh, s.py)} <b>${esc(s.en)}</b> → ${s.alts.map(a => `${zhi(a.zh, a.py)}<span class="small muted">${esc(a.en)}</span>`).join(' ')}${s.ex ? `<span class="en">${zhp(s.ex.replace(/[{}]/g, ''), s.expy.replace(/[{}]/g, ''))}${enx(s.exen)}</span>` : ''}${s.note ? `<span class="en">${esc(s.note)}</span>` : ''}</li>`).join('')}</ul>`;
    } else {
      const by = {}; D.chunks.items.filter(inLevel).forEach(c => (by[c.cat] = by[c.cat] || []).push(c));
      body = Object.keys(CAT_EN).filter(k => by[k]).map(k => `<h2>${esc(CAT_EN[k])}</h2><ul class="ex-list">${by[k].map(c => `<li>${zhi(c.zh, c.py)} <b>${esc(c.en)}</b> ${hskTag(c.hsk)}<span class="en">${zhp(c.ex.replace(/[{}]/g, ''), c.expy.replace(/[{}]/g, ''))}${enx(c.exen)}</span></li>`).join('')}</ul>`).join('');
    }
    app().innerHTML = `
      <div class="hud"><a class="btn btn-small btn-ghost" href="#/">Back</a><div class="hud-title">Phrasebook</div></div>
      <nav class="tabs">${tabs.map(([k, l]) => `<a class="tab ${k === set ? 'on' : ''}" href="#/browse/${k}">${l}</a>`).join('')}</nav>
      <p class="small muted">Showing HSK ${curLevel()}. Read a section aloud, then play the matching game.</p>${body}`;
  }

  // ---------- pinyin toggle ----------
  function applyPy() {
    const on = S.get('pinyin', true);
    document.body.classList.toggle('no-py', !on);
    const b = $('#pyBtn'); if (b) { b.setAttribute('aria-pressed', on); b.textContent = on ? 'Pinyin on' : 'Pinyin off'; }
  }

  // ---------- boot ----------
  document.addEventListener('DOMContentLoaded', async () => {
    applyPy();
    $('#pyBtn').addEventListener('click', () => { S.set('pinyin', !S.get('pinyin', true)); applyPy(); });
    await load();
    window.addEventListener('hashchange', route);
    route();
  });
  // ---------- answers as a popup, and Listen buttons ----------
  // Every answer panel (#fb) shows over the page. Close puts it back under the question (for the speaking games,
  // where the recorder sits under the panel). Each Chinese sentence in it, and a question without gaps, gets Listen.
  let zhVoice = null;
  function pickVoice() { const vs = window.speechSynthesis ? speechSynthesis.getVoices() : []; zhVoice = vs.find(v => /^zh[-_]CN/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang)) || null; }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.addEventListener('voiceschanged', pickVoice); }
  function say(text, btn) {
    if (!window.speechSynthesis || !text) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN'; if (zhVoice) u.voice = zhVoice; u.rate = 0.9;
    if (btn) { btn.classList.add('on'); u.onend = u.onerror = () => btn.classList.remove('on'); }
    speechSynthesis.speak(u);
  }
  const zhText = el => { const z = el.querySelector('.zh') || el; return z.textContent.replace(/∅/g, '').replace(/\s+/g, '').trim(); };
  function addListen(root) {
    if (!window.speechSynthesis) return;
    root.querySelectorAll('.fb-ans, .fb-full, .ex-list li, .q-main, .q-src').forEach(el => {
      if (el.querySelector(':scope > .say, :scope > .zhp > .say') || el.closest('.say')) return;
      if (el.matches('.q-main, .q-src') && el.querySelector('.gap:not(.filled)')) return; // a gap: listening would give the answer
      if (!/[\u4e00-\u9fff]/.test(zhText(el))) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-small say'; b.textContent = 'Listen'; b.setAttribute('aria-label', 'Listen to the sentence');
      b.addEventListener('click', e => { e.stopPropagation(); say(zhText(el), b); });
      el.appendChild(b);
    });
  }
  function popFb(fb) {
    if (!fb.innerHTML.trim()) { fb.classList.remove('pop', 'inline'); return; }
    if (!fb.classList.contains('inline')) fb.classList.add('pop');
    const card = fb.querySelector(':scope > .fb');
    if (card && !card.querySelector('.fb-close')) {
      const c = document.createElement('button'); c.type = 'button'; c.className = 'btn btn-small btn-ghost fb-close'; c.textContent = 'Close'; c.setAttribute('aria-label', 'Close the answer and show it under the question');
      c.addEventListener('click', () => { fb.classList.remove('pop'); fb.classList.add('inline'); });
      card.prepend(c);
    }
    addListen(fb);
  }
  function watchApp() {
    const fb = document.getElementById('fb');
    if (fb && !fb.dataset.watch) { fb.dataset.watch = '1'; new MutationObserver(() => popFb(fb)).observe(fb, { childList: true, subtree: true }); popFb(fb); }
    const q = document.getElementById('qcard'); if (q) addListen(q);
  }
  // the script runs in <head>: watch #app once the page is there
  document.addEventListener('DOMContentLoaded', () => { new MutationObserver(watchApp).observe(document.getElementById('app'), { childList: true }); watchApp(); });

  // Exposed for tests.
  window.CM = { GAMES, D, buildRound, S };
})();
