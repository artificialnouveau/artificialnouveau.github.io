// NT2 Oefenen: B1/B2 scenario woordenschat, Op Niveau chapter tracker, and the
// spreken/schrijven video sets (engine in core/exam.js).

// ==========================================
// NT2 B1 Woordenschat — Scenario Practice Cards
// ==========================================

// NT2 B1/B2 Woordenschat: scenario cards (vocab + standard phrases) per level.
const NT2_WOORDENSCHAT = {
  b1: {
    scenarios: () => NT2_SCENARIOS,
    container: 'examWoorenschatContent',
    intro: 'Veelvoorkomende scenario\'s in NT2 B1 spreek- en schrijfopdrachten. Leer de woordenschat en standaardzinnen per situatie.',
    printTitle: 'NT2 B1 Woordenschat per Scenario',
  },
  b2: {
    scenarios: () => NT2_B2_SCENARIOS,
    container: 'examB2WoordenschatContent',
    intro: 'Gevorderde scenario\'s voor NT2 B2. Professionele, academische en maatschappelijke contexten met formeler taalgebruik.',
    printTitle: 'NT2 B2 Woordenschat per Scenario',
  },
};

function renderScenarioWoordenschat(level) {
  const cfg = NT2_WOORDENSCHAT[level];
  let html = '<p class="nt2-intro">' + cfg.intro + '</p>';
  html += '<div class="nt2-scenario-grid">';
  cfg.scenarios().forEach(s => {
    html += '<div class="nt2-scenario-card" data-scenario="' + s.id + '">';
    html += '<div class="nt2-scenario-header"><span class="nt2-icon">' + s.icon + '</span>' + s.title + '</div>';
    html += '<div class="nt2-scenario-body">';
    html += '<div class="nt2-scenario-desc">' + s.desc + '</div>';
    html += '<div class="nt2-vocab-section"><div class="nt2-vocab-section-title">Woordenschat</div>';
    s.vocab.forEach(v => {
      html += '<div class="nt2-vocab-item"><span class="nt2-vocab-nl">' + v.nl + '</span><span class="nt2-vocab-en">' + v.en + '</span></div>';
    });
    html += '</div>';
    html += '<div class="nt2-vocab-section"><div class="nt2-vocab-section-title">Standaardzinnen</div>';
    s.phrases.forEach(p => {
      html += '<div class="nt2-phrase-item"><div class="nt2-phrase-nl">' + p.nl + '</div><div class="nt2-phrase-en">' + p.en + '</div></div>';
    });
    html += '</div>';
    if (s.tip) html += '<div class="nt2-tip-box"><strong>Tip:</strong> ' + s.tip + '</div>';
    html += '</div></div>';
  });
  html += '</div>';
  html += '<div class="nt2-download-bar"><button class="mondrian-btn btn-export btn-export-blue" onclick="exportScenarioWoordenschat(\'' + level + '\')">Download Woordenschat PDF</button></div>';
  document.getElementById(cfg.container).innerHTML = html;
}

function exportScenarioWoordenschat(level) {
  const cfg = NT2_WOORDENSCHAT[level];
  const scenarios = cfg.scenarios();
  let rows = '';
  scenarios.forEach(s => {
    rows += '<h2 style="color:var(--mondrian-blue);margin-top:24px;">' + s.icon + ' ' + s.title + '</h2>';
    rows += '<p style="font-size:11px;color:#666;margin-bottom:8px;">' + s.desc + '</p>';
    rows += '<table><thead><tr><th style="width:40%">Nederlands</th><th style="width:40%">Engels</th></tr></thead><tbody>';
    s.vocab.forEach(v => {
      rows += '<tr><td><strong>' + v.nl + '</strong></td><td>' + v.en + '</td></tr>';
    });
    rows += '</tbody></table>';
    rows += '<h3 style="font-size:13px;color:#333;margin:10px 0 4px;">Standaardzinnen</h3>';
    rows += '<table><thead><tr><th style="width:50%">Nederlands</th><th style="width:50%">Engels</th></tr></thead><tbody>';
    s.phrases.forEach(p => {
      rows += '<tr><td><strong>' + p.nl + '</strong></td><td style="font-size:11px;">' + p.en + '</td></tr>';
    });
    rows += '</tbody></table>';
    if (s.tip) rows += '<div class="tip"><strong>Tip:</strong> ' + s.tip + '</div>';
  });
  const total = scenarios.reduce((n, s) => n + s.vocab.length + s.phrases.length, 0);
  rows += '<div class="tip">Totaal: ' + scenarios.length + ' scenario\'s, ' + total + ' items</div>';
  generatePDFContent(cfg.printTitle, rows);
}

// ==========================================
// OP NIVEAU B1-B2 Chapter Tracker
// ==========================================

async function initOpNiveau() {
  const container = document.getElementById('opNiveauContent');

  // Load vocabulary data
  await ensureVnetData();
  const vocabByChapter = {};
  OP_NIVEAU_CHAPTERS.forEach(c => {
    vocabByChapter[c.ch] = vnetData.filter(w => w.tags && w.tags.includes(c.vocabTag));
  });

  function renderCards() {
    let html = '<div style="margin-bottom:16px;">'
      + '<input id="onv-search" type="search" placeholder="Zoek grammatica of woordenschat..." '
      + 'oninput="filterOpNiveauCards(this.value)" '
      + 'style="width:100%;padding:10px 14px;border:3px solid #000;font-family:\'Space Grotesk\',sans-serif;font-size:14px;box-sizing:border-box;outline:none;" />'
      + '</div>'
      + '<div id="onv-gen-area">'
      + '<p style="font-family:\'Inter\',sans-serif;font-size:13px;color:#666;margin-bottom:12px;line-height:1.6;">Op Niveau B1-B2. Klik op een hoofdstuk om de woordenschat te bekijken.</p>';

    // ---- General cross-chapter reference card: werkwoord + vast voorzetsel ----
    const prepGroup = function(color, prep, hook, verbs) {
      let h = '<div style="margin:0 0 14px;border-left:4px solid ' + color + ';padding:4px 0 4px 12px;">';
      h += '<div style="font-size:14px;font-weight:700;color:' + color + ';">&rarr; ' + prep + '</div>';
      h += '<div style="font-size:11px;color:#888;font-style:italic;margin:1px 0 5px;">' + hook + '</div>';
      h += '<div style="font-size:13px;line-height:1.8;color:#333;">' + verbs + '</div>';
      return h + '</div>';
    };
    let prepCard = '<div style="font-size:12px;color:#555;line-height:1.6;">';
    prepCard += '<p style="margin:0 0 12px;">Vaste voorzetsels zijn niet logisch, je leert het <strong>paar</strong> uit je hoofd. Maar ze klitten samen per voorzetsel, en elk groepje heeft een &ldquo;mentale haak&rdquo;. Zeg de combinatie altijd hardop in een korte zin (&ldquo;Ik denk <strong>aan</strong> jou&rdquo;).</p>';
    prepCard += prepGroup('#1a237e', 'AAN', 'mentale gerichtheid op een persoon of een vast doel', '<strong>denken</strong> aan, <strong>herinneren</strong> aan, zich <strong>ergeren</strong> aan, een <strong>hekel hebben</strong> aan, <strong>wennen</strong> aan, <strong>verslaafd zijn</strong> aan, <strong>voorstellen</strong> aan, <strong>meedoen</strong>/deelnemen aan, <strong>toevoegen</strong> aan, <strong>geven</strong> aan, <strong>vertellen</strong> aan, <strong>vragen</strong> aan, <strong>besteden</strong> aan, <strong>leveren</strong> aan, <strong>toegeven</strong> aan, <strong>trekken</strong> aan');
    prepCard += prepGroup('#D40920', 'OP', 'een doelwit waar je je op richt, op mikt of op reageert', '<strong>wachten</strong> op, <strong>letten</strong> op, <strong>reageren</strong> op, <strong>rekenen</strong> op, <strong>hopen</strong> op, <strong>lijken</strong> op, de <strong>nadruk leggen</strong> op, zich <strong>richten</strong> op, zich <strong>voorbereiden</strong> op, <strong>passen</strong> op, <strong>stemmen</strong> op, <strong>controleren</strong> op, <strong>ingaan</strong> op, <strong>gericht zijn</strong> op, een <strong>effect hebben</strong> op');
    prepCard += prepGroup('var(--mondrian-blue)', 'OVER', 'een onderwerp waar je &ldquo;omheen&rdquo; denkt of praat', '<strong>nadenken</strong> over, <strong>praten</strong> over, <strong>klagen</strong> over, <strong>beslissen</strong> over, <strong>enthousiast zijn</strong> over, <strong>dromen</strong> over (ook: van)');
    prepCard += prepGroup('#2d8a56', 'MET', 'samen met, een partner of een instrument', '<strong>oefenen</strong> met, <strong>beginnen</strong> met, <strong>stoppen</strong> met, <strong>doorgaan</strong> met, <strong>helpen</strong> met, <strong>delen</strong> met, <strong>trouwen</strong> met, <strong>vergelijken</strong> met, <strong>rekening houden</strong> met, <strong>doorbrengen</strong> met (tijd)');
    prepCard += prepGroup('#e08a00', 'NAAR', 'beweging of richting naartoe, ook met ogen en oren', '<strong>kijken</strong> naar, <strong>luisteren</strong> naar, <strong>zoeken</strong> naar, <strong>staren</strong> naar, <strong>wijzen</strong> naar, <strong>gaan</strong> naar, <strong>brengen</strong> naar, <strong>onderzoek doen</strong> naar, <strong>verlangen</strong> naar, <strong>schrijven</strong> naar (ook: aan)');
    prepCard += prepGroup('#6a1b9a', 'VAN', 'bron, herkomst, of een sterke emotie-prikkel', '<strong>houden</strong> van, <strong>genieten</strong> van, <strong>schrikken</strong> van, <strong>leren</strong> van, <strong>afhankelijk zijn</strong> van, <strong>afstand nemen</strong> van, <strong>opkijken</strong> van, <strong>balen</strong> van, <strong>weten</strong> van');
    prepCard += prepGroup('#00897b', 'OM', 'de eigenzinnige groep, leer deze los uit je hoofd', '<strong>lachen</strong> om (laugh at), <strong>vragen</strong> om (ask <em>for</em>), <strong>geven</strong> om (care about), <strong>denken</strong> om (watch out for / mind), <strong>huilen</strong> om, <strong>bekendstaan</strong> om (be known for), <strong>het gaat / draait</strong> om (it&rsquo;s about)<br><span style="font-size:11px;color:#888;">Let op: <strong>om ... te</strong> + infinitief = doel (&ldquo;in order to&rdquo;): <em>Ik bel om af te spreken.</em></span>');
    prepCard += prepGroup('#455a64', 'OVERIGE', 'kleinere groepjes, ook handig om te kennen', '<strong>geloven</strong> in, <strong>zin hebben</strong> in &middot; <strong>bestaan</strong> uit, <strong>blijken</strong> uit, <strong>afleiden</strong> uit &middot; <strong>leiden</strong> tot, <strong>behoren</strong> tot, <strong>beperken</strong> tot &middot; <strong>horen</strong> bij, <strong>passen</strong> bij &middot; <strong>zeggen</strong> tegen, <strong>waarschuwen</strong> tegen &middot; <strong>opkomen</strong> voor, <strong>zorgen</strong> voor');
    prepCard += '<hr style="border:0;border-top:2px solid #000;margin:14px 0 10px;">';
    prepCard += '<strong style="font-size:14px;color:#D40920;">7 manieren om ze te onthouden</strong>';
    prepCard += '<ol style="margin:8px 0 0;padding-left:20px;line-height:1.7;">';
    prepCard += '<li><strong>Vertaal het Engelse voorzetsel NIET.</strong> Dat is fout nr. 1 voor Engelstaligen. &ldquo;wait <em>for</em>&rdquo; = wachten <strong>op</strong>, &ldquo;look <em>at</em>&rdquo; = kijken <strong>naar</strong>, &ldquo;think <em>about</em>&rdquo; = denken <strong>aan</strong>. Het Nederlandse voorzetsel staat los van het Engelse.</li>';
    prepCard += '<li><strong>Leer het paar als &eacute;&eacute;n brok</strong>, niet als twee woorden. &ldquo;denkenaan&rdquo;, &ldquo;houdenvan&rdquo;, &ldquo;wachtenop&rdquo;.</li>';
    prepCard += '<li><strong>Ken je standaard-gok.</strong> Je brein grijpt vanzelf naar <em>aan</em> en <em>van</em>. De fouten zitten meestal in <strong>op / over / met</strong>, dus check die groepen extra.</li>';
    prepCard += '<li><strong>Betekenis verandert mee.</strong> <em>denken <strong>aan</strong></em> = think of, maar <em>denken <strong>over</strong></em> = consider/ponder. <em>vragen <strong>aan</strong></em> = ask a person, <em>vragen <strong>om</strong></em> = ask for a thing.</li>';
    prepCard += '<li><strong>Oefen met &ldquo;er-&rdquo;.</strong> In een echte zin smelt het voorzetsel: <em>Ik houd <strong>ervan</strong></em>, <em>denk er niet <strong>aan</strong></em>, <em>ik kijk <strong>ernaar</strong> uit</em>. Wie het paar kent, maakt deze vorm automatisch goed.</li>';
    prepCard += '<li><strong>Test in de richting EN &rarr; NL</strong>, niet andersom. Herkennen is makkelijk; het voorzetsel zelf produceren is de echte toets.</li>';
    prepCard += '<li><strong>Bouw een mini-zin per paar.</strong> Een beeld plakt beter dan een lijst: <em>Ik <strong>erger me aan</strong> fietsers op de stoep.</em></li>';
    prepCard += '</ol>';
    prepCard += '</div>';
    html += '<div style="margin-bottom:16px;">';
    html += '<span class="onv-grammar-tag" style="cursor:pointer;display:inline-block;background:#000;color:#fff;padding:8px 14px;font-weight:700;" onclick="var el=document.getElementById(\'onv-prep-spiek\');el.style.display=el.style.display===\'none\'?\'block\':\'none\';">Spiekbriefje: werkwoord + vast voorzetsel (alle hoofdstukken) &#9660;</span>';
    html += '<div id="onv-prep-spiek" style="display:none;margin-top:8px;padding:14px;border:2px solid #000;background:#fff;">' + prepCard + '</div>';
    html += '</div>';

    // ---- General grammar overview card (all chapters, English) ----
    const gramBlock = function(color, title, sub, items) {
      let h = '<div style="margin:0 0 12px;border-left:4px solid ' + color + ';padding:2px 0 2px 12px;">';
      h += '<div style="font-size:14px;font-weight:700;color:' + color + ';">' + title + '</div>';
      h += '<div style="font-size:11px;color:#888;font-style:italic;margin-bottom:4px;">' + sub + '</div>';
      h += '<ul style="margin:0;padding-left:18px;line-height:1.7;">' + items + '</ul></div>';
      return h;
    };
    let gramCard = '<div style="font-size:12px;color:#555;line-height:1.6;">';
    gramCard += '<p style="margin:0 0 12px;">The core grammar rule(s) per chapter, in one place. Open a chapter card below for the full examples.</p>';
    gramCard += gramBlock('#D40920', 'H1 &mdash; Positief', 'Verbindingswoorden (connectors)',
      '<li><strong>...dat</strong> (omdat, doordat, voordat, nadat) sends the verb to the END; <strong>daar...</strong> (daarom, daardoor) triggers inversion (verb in 2nd position).</li>'
      + '<li><strong>omdat</strong> = chosen/personal reason; <strong>doordat</strong> = external cause nobody picked.</li>'
      + '<li>Nevenschikkend (en, maar, of, want, dus) keeps normal word order.</li>');
    gramCard += gramBlock('var(--mondrian-blue)', 'H2 &mdash; Stad', 'Passief &amp; er',
      '<li>Passive = <strong>worden</strong> + voltooid deelwoord (<strong>zijn</strong> + deelwoord in the perfect).</li>'
      + '<li><strong>er</strong> as dummy subject when there is no agent.</li>');
    gramCard += gramBlock('#2d8a56', 'H3 &mdash; Progressief', 'Er (the big one) + het',
      '<li><strong>Gate:</strong> no preposition &rarr; <strong>het</strong>; verb has a preposition &rarr; <strong>er</strong>.</li>'
      + '<li><strong>The 5 ers:</strong> dummy-subject, place, count, preposition (er+vz), forward (erop dat...).</li>'
      + '<li>Persons &rarr; <strong>hem/haar/hen/ze</strong> + question word <strong>wie</strong>; never er.</li>'
      + '<li>er hugs the verb (after pronouns); <strong>daar/hier</strong> = the stressed, frontable version.</li>'
      + '<li><strong>zou + toch</strong> = reminding of a promise.</li>');
    gramCard += gramBlock('#e08a00', 'H4 &mdash; Internationaal', 'Past tenses + conditional',
      '<li><strong>Imperfectum</strong> = story chains + descriptions; <strong>perfectum</strong> = a fact linked to now; <strong>plusquamperfectum</strong> = a flashback to something earlier.</li>'
      + '<li><strong>toen</strong> &rarr; imperfectum/plusquamperfectum; <strong>nadat</strong> &rarr; push that clause one tense further back.</li>'
      + '<li><strong>zou + als</strong> = conditional/unreal (zou and imperfectum interchangeable).</li>');
    gramCard += gramBlock('#6a1b9a', 'H5 &mdash; Creatief', 'Relative pronouns + reported info',
      '<li><strong>die</strong> (de-word/plural/person) vs <strong>dat</strong> (het-word), no preposition.</li>'
      + '<li><strong>waar + preposition</strong> (things; met&rarr;mee, tot&rarr;toe); <strong>waar</strong> alone = place; <strong>preposition + wie</strong> = persons.</li>'
      + '<li><strong>wat</strong> = whole sentence / after a superlative / after alles-iets-niets / unnamed thing.</li>'
      + '<li>bare <strong>zou</strong> (no als, no moeten) = supposedly / reported.</li>');
    gramCard += gramBlock('#00897b', 'H6 &mdash; Duurzaam', 'Separable/reflexive verbs + er',
      '<li><strong>Order:</strong> verb &rarr; reflexive (me/zich) &rarr; <strong>er</strong> &rarr; ... &rarr; <strong>preposition</strong> &rarr; prefix/verb at the end.</li>'
      + '<li>Separable verbs: the preposition sits before the prefix (er ... op in, er ... van uit).</li>'
      + '<li>daar/hier for emphasis (frontable, with inversion).</li>'
      + '<li><strong>zou + moeten</strong> = advice (&ldquo;should&rdquo;).</li>');
    gramCard += '<div style="background:#fffbe6;border:1px solid #f0d000;padding:8px 10px;font-size:13px;margin-top:6px;">'
      + '<strong>The 4 jobs of zou(den):</strong> bare zou = supposedly (H5) &middot; zou + als = unreal/if (H4) &middot; zou + toch = promise reminder (H3) &middot; zou + moeten = advice (H6).'
      + '</div>';
    gramCard += '</div>';
    html += '<div style="margin-bottom:16px;">';
    html += '<span class="onv-grammar-tag" style="cursor:pointer;display:inline-block;background:#000;color:#fff;padding:8px 14px;font-weight:700;" onclick="var el=document.getElementById(\'onv-gram-overview\');el.style.display=el.style.display===\'none\'?\'block\':\'none\';">Grammatica-overzicht: alle hoofdstukken (English) &#9660;</span>';
    html += '<div id="onv-gram-overview" style="display:none;margin-top:8px;padding:14px;border:2px solid #000;background:#fff;">' + gramCard + '</div>';
    html += '</div>';

    html += '</div>'; // close onv-gen-area

    html += '<div class="onv-grid">';
    OP_NIVEAU_CHAPTERS.forEach(c => {
      html += '<div class="onv-card" data-ch="' + c.ch + '" id="onv-card-' + c.ch + '">';
      html += '<div class="onv-card-header" onclick="toggleOpNiveauCard(' + c.ch + ')">';
      html += '<div><span class="onv-ch-num">Hoofdstuk ' + c.ch + '</span><br>' + c.title + '</div>';
      html += '<span class="onv-card-toggle">&#9660;</span></div>';

      html += '<div class="onv-card-body">';
      // Grammar
      html += '<div class="onv-section"><div class="onv-section-title">Grammatica</div>';
      c.grammar.forEach((g, gi) => {
        if (typeof g === 'string') {
          html += '<div class="onv-grammar-list"><span class="onv-grammar-tag">' + g + '</span></div>';
        } else {
          const gid = 'onv-gram-' + c.ch + '-' + gi;
          html += '<div style="margin-bottom:8px;">';
          html += '<span class="onv-grammar-tag" style="cursor:pointer;" onclick="var el=document.getElementById(\'' + gid + '\');el.style.display=el.style.display===\'none\'?\'block\':\'none\';">' + g.title + ' &#9660;</span>';
          html += '<div id="' + gid + '" style="display:none;margin-top:8px;padding:12px;border:2px solid #eee;background:#fafafa;">' + g.content + '</div>';
          html += '</div>';
        }
      });
      html += '</div>';

      // Vocabulary from vocabulary.json
      const chVocab = vocabByChapter[c.ch] || [];
      function sortAlpha(arr) { return arr.slice().sort((a, b) => a.nl.localeCompare(b.nl, 'nl')); }
      function renderVocabCard(words) {
        let h = '<div style="display:flex;flex-direction:column;gap:6px;">';
        words.forEach(w => {
          h += '<div style="border:1px solid #eee;border-radius:4px;padding:6px 8px;background:#fafafa;">';
          h += '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;"><span class="nt2-vocab-nl">' + w.nl + '</span><span class="nt2-vocab-en">' + w.en + '</span></div>';
          if (w.note) { const noteClean = w.note.replace(/^Op Niveau [A-Z0-9]+[\s.:-]*/i, '').replace(/^Positief[\s.:-]*/i, ''); if (noteClean) h += '<div style="font-size:11px;color:#555;margin-top:3px;line-height:1.4;">' + noteClean + '</div>'; }
          if (w.example) h += '<div style="font-size:11px;color:var(--mondrian-blue);margin-top:2px;font-style:italic;">' + w.example + '</div>';
          h += '</div>';
        });
        h += '</div>';
        return h;
      }
      if (c.vocabSections) {
        const hasVocab = c.vocabSections.some(sec => vnetData.some(w => w.tags && w.tags.includes(sec.tag)));
        if (hasVocab) {
          html += '<div class="onv-section"><div class="onv-section-title">Vocabulaire</div>';
          c.vocabSections.forEach((sec, si) => {
            const secWords = sortAlpha(vnetData.filter(w => w.tags && w.tags.includes(sec.tag)));
            if (secWords.length > 0) {
              const vid = 'onv-vocab-' + c.ch + '-' + si;
              html += '<div style="margin-bottom:8px;">';
              html += '<span class="onv-grammar-tag" style="cursor:pointer;" onclick="var el=document.getElementById(\'' + vid + '\');el.style.display=el.style.display===\'none\'?\'block\':\'none\';">' + sec.label + ' (' + secWords.length + ' woorden) &#9660;</span>';
              html += '<div id="' + vid + '" style="display:none;margin-top:8px;">';
              html += renderVocabCard(secWords);
              html += '</div></div>';
            }
          });
          html += '</div>';
        }
      } else if (chVocab.length > 0) {
        const sorted = sortAlpha(chVocab);
        const vid = 'onv-vocab-' + c.ch + '-all';
        html += '<div class="onv-section"><div class="onv-section-title">Vocabulaire</div>';
        html += '<div style="margin-bottom:8px;">';
        html += '<span class="onv-grammar-tag" style="cursor:pointer;" onclick="var el=document.getElementById(\'' + vid + '\');el.style.display=el.style.display===\'none\'?\'block\':\'none\';">Woordenschat (' + sorted.length + ' woorden) &#9660;</span>';
        html += '<div id="' + vid + '" style="display:none;margin-top:8px;">';
        html += renderVocabCard(sorted);
        html += '</div></div>';
        html += '</div>';
      }

      // Per-chapter buttons
      html += '<div style="margin-top:12px;text-align:right;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">';
      const oefenCount = (vocabByChapter[c.ch] || []).length;
      if (oefenCount >= 4) {
        html += '<button class="mondrian-btn" onclick="startOpNiveauOefenen(' + c.ch + ')" style="font-size:11px;padding:6px 14px;background:var(--mondrian-yellow);color:#000;border:2px solid var(--mondrian-black);cursor:pointer;font-weight:700;">Oefenen (' + oefenCount + ' woorden)</button>';
      }
      if (c.ch === 1) {
        html += '<button class="mondrian-btn" onclick="exportConjunctiesCheatsheet()" style="font-size:11px;padding:6px 14px;background:#D40920;color:#fff;border:2px solid var(--mondrian-black);cursor:pointer;">Verbindingswoorden — A4 cheatsheet</button>';
      }
      if (c.ch === 2) {
        html += '<button class="mondrian-btn" onclick="exportPassiefErCheatsheet()" style="font-size:11px;padding:6px 14px;background:#D40920;color:#fff;border:2px solid var(--mondrian-black);cursor:pointer;">Passief &amp; Er — A4 cheatsheet</button>';
        html += '<button class="mondrian-btn" onclick="exportCollocatiesCheatsheet()" style="font-size:11px;padding:6px 14px;background:#2d8a56;color:#fff;border:2px solid var(--mondrian-black);cursor:pointer;">Uitdrukkingen &amp; Collocaties — A4</button>';
      }
      html += '<button class="mondrian-btn" onclick="exportOpNiveauChapter(' + c.ch + ')" style="font-size:11px;padding:6px 14px;background:var(--mondrian-blue);color:#fff;border:2px solid var(--mondrian-black);cursor:pointer;">Download H' + c.ch + ' PDF</button>';
      html += '</div>';

      html += '</div></div>';
    });
    html += '</div>';
    html += '<div id="onv-no-results" style="display:none;text-align:center;padding:30px;color:#666;font-family:\'Inter\',sans-serif;font-size:14px;">Geen resultaten gevonden voor je zoekopdracht.</div>';
    // Download all button
    html += '<div style="margin-top:20px;text-align:center;padding-top:16px;border-top:3px solid var(--mondrian-black);"><button class="mondrian-btn" onclick="exportOpNiveauAll()" style="font-size:13px;padding:10px 22px;background:var(--mondrian-blue);color:#fff;border:2px solid var(--mondrian-black);cursor:pointer;">Download alle hoofdstukken als PDF</button></div>';
    return html;
  }

  function buildChapterPDFRows(c) {
    const chVocab = vocabByChapter[c.ch] || [];
    let rows = '';
    // Grammar
    rows += '<h2 style="color:var(--mondrian-blue);">Grammatica</h2>';
    c.grammar.forEach(g => {
      if (typeof g === 'string') {
        rows += '<div style="display:inline-block;padding:4px 10px;border:2px solid #000;background:#f5f5f5;font-size:12px;font-weight:600;margin:0 4px 4px 0;">' + g + '</div>';
      } else {
        rows += '<h3 style="color:#333;margin:12px 0 6px;">' + g.title + '</h3>';
        rows += g.content;
      }
    });
    // Vocabulary
    function buildVocabTable(label, words) {
      const sorted = words.slice().sort((a, b) => a.nl.localeCompare(b.nl, 'nl'));
      let t = '<table style="margin-top:20px;"><thead><tr><th colspan="3" class="section-label">' + label + '</th></tr><tr><th style="width:25%">Nederlands</th><th style="width:35%">Engels / Notities</th><th style="width:40%">Voorbeeld</th></tr></thead><tbody>';
      sorted.forEach(w => {
        const noteClean = (w.note || '').replace(/^Op Niveau [A-Z0-9]+[\s.:-]*/i, '').replace(/^Positief[\s.:-]*/i, '');
        const enCol = '<strong>' + w.en + '</strong>' + (noteClean ? '<br><span style="font-size:10px;color:#555;">' + noteClean + '</span>' : '');
        t += '<tr><td><strong>' + w.nl + '</strong></td><td>' + enCol + '</td><td style="font-style:italic;color:#333;font-size:11px;">' + (w.example || '') + '</td></tr>';
      });
      t += '</tbody></table>';
      return t;
    }
    if (c.vocabSections) {
      c.vocabSections.forEach(sec => {
        const secWords = vnetData.filter(w => w.tags && w.tags.includes(sec.tag));
        if (secWords.length > 0) {
          rows += buildVocabTable(sec.label + ' (' + secWords.length + ' woorden)', secWords);
        }
      });
    } else if (chVocab.length > 0) {
      rows += buildVocabTable('Woordenschat (' + chVocab.length + ' woorden)', chVocab);
    }
    return rows;
  }

  window.exportOpNiveauChapter = function(ch) {
    const c = OP_NIVEAU_CHAPTERS.find(x => x.ch === ch);
    const rows = '<h2 style="color:#D40920;font-size:20px;">Hoofdstuk ' + c.ch + ': ' + c.title + ' <span style="font-size:14px;color:#666;font-weight:normal;">(p.' + c.pages + ')</span></h2>' + buildChapterPDFRows(c);
    generatePDFContent('Op Niveau B1-B2 — Hoofdstuk ' + c.ch + ': ' + c.title, rows);
  };

  window.exportOpNiveauAll = function() {
    let rows = '';
    OP_NIVEAU_CHAPTERS.forEach(c => {
      if (rows) rows += '<div style="page-break-before:always;"></div>';
      rows += '<h2 style="color:#D40920;font-size:20px;margin-top:24px;">Hoofdstuk ' + c.ch + ': ' + c.title + ' <span style="font-size:14px;color:#666;font-weight:normal;">(p.' + c.pages + ')</span></h2>';
      rows += buildChapterPDFRows(c);
    });
    generatePDFContent('Op Niveau B1-B2 — Alle Hoofdstukken', rows);
  };

  // ---- Per-chapter randomly-generated practice (multiple choice) ----
  let onvQuizState = null;
  function onvShuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  function onvQuizOverlay() {
    let ov = document.getElementById('onvQuizOverlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'onvQuizOverlay';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;';
    ov.addEventListener('click', function(e) { if (e.target === ov) window.closeOnvQuiz(); });
    const box = document.createElement('div');
    box.id = 'onvQuizBox';
    box.style.cssText = 'background:#fff;border:3px solid var(--mondrian-black);max-width:520px;width:100%;max-height:90vh;overflow:auto;';
    ov.appendChild(box);
    document.body.appendChild(ov);
    return ov;
  }

  window.closeOnvQuiz = function() { const ov = document.getElementById('onvQuizOverlay'); if (ov) ov.remove(); onvQuizState = null; };

  window.startOpNiveauOefenen = function(ch) {
    const c = OP_NIVEAU_CHAPTERS.find(function(x){ return x.ch === ch; });
    const pool = (vocabByChapter[ch] || []).filter(function(w){ return w.nl && w.en; });
    if (pool.length < 4) { alert('Niet genoeg woorden in dit hoofdstuk om te oefenen.'); return; }
    const n = Math.min(10, pool.length);
    onvQuizState = { ch: ch, title: c.title, pool: pool, queue: onvShuffle(pool).slice(0, n), idx: 0, score: 0, answered: false };
    onvRenderQuiz();
  };

  function onvRenderQuiz() {
    onvQuizOverlay();
    const box = document.getElementById('onvQuizBox');
    const q = onvQuizState;
    if (q.idx >= q.queue.length) {
      const pct = Math.round(q.score / q.queue.length * 100);
      box.innerHTML = '<div style="padding:24px;font-family:Inter,sans-serif;text-align:center;">'
        + '<h2 style="font-family:Syne,sans-serif;margin:0 0 8px;">Klaar!</h2>'
        + '<p style="font-size:34px;font-weight:700;color:var(--mondrian-blue);margin:8px 0;">' + q.score + ' / ' + q.queue.length + '</p>'
        + '<p style="color:#666;margin-bottom:18px;">' + pct + '% goed &mdash; Hoofdstuk ' + q.ch + ': ' + q.title + '</p>'
        + '<button onclick="startOpNiveauOefenen(' + q.ch + ')" style="padding:9px 18px;margin:0 4px;background:var(--mondrian-yellow);color:#000;border:2px solid var(--mondrian-black);font-family:Inter,sans-serif;font-weight:700;cursor:pointer;">Opnieuw</button>'
        + '<button onclick="closeOnvQuiz()" style="padding:9px 18px;margin:0 4px;background:var(--mondrian-blue);color:#fff;border:2px solid var(--mondrian-black);font-family:Inter,sans-serif;cursor:pointer;">Sluiten</button>'
        + '</div>';
      return;
    }
    const w = q.queue[q.idx];
    const nl2en = Math.random() < 0.5;
    const promptText = nl2en ? w.nl : w.en;
    const answer = nl2en ? w.en : w.nl;
    const distractPool = onvShuffle(q.pool.filter(function(x){ return (nl2en ? x.en : x.nl) !== answer; }));
    const seen = {}; const distract = [];
    for (let i = 0; i < distractPool.length && distract.length < 3; i++) {
      const v = nl2en ? distractPool[i].en : distractPool[i].nl;
      if (!seen[v]) { seen[v] = 1; distract.push(v); }
    }
    const options = onvShuffle([answer].concat(distract));
    let opts = '';
    options.forEach(function(o) {
      opts += '<button class="onv-quiz-opt" data-correct="' + (o === answer) + '" onclick="answerOnvQuiz(this)" style="display:block;width:100%;text-align:left;margin:6px 0;padding:10px 12px;border:2px solid var(--mondrian-black);background:#fff;font-family:Inter,sans-serif;font-size:14px;cursor:pointer;">' + o + '</button>';
    });
    box.innerHTML = '<div style="padding:20px;font-family:Inter,sans-serif;">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;font-size:12px;color:#666;">'
      + '<span>Hoofdstuk ' + q.ch + ' &mdash; ' + (q.idx + 1) + ' / ' + q.queue.length + '</span>'
      + '<span>Score: ' + q.score + '</span>'
      + '<button onclick="closeOnvQuiz()" style="border:none;background:none;font-size:20px;line-height:1;cursor:pointer;color:#999;">&times;</button>'
      + '</div>'
      + '<p style="font-size:11px;color:#999;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">' + (nl2en ? 'Wat betekent (NL &rarr; EN)' : 'Welk Nederlands woord (EN &rarr; NL)') + '</p>'
      + '<p style="font-family:Syne,sans-serif;font-size:23px;font-weight:700;margin:0 0 16px;color:var(--mondrian-black);">' + promptText + '</p>'
      + opts
      + '<div id="onvQuizFeedback" style="min-height:24px;margin-top:10px;"></div>'
      + '</div>';
    q.answered = false;
  }

  window.answerOnvQuiz = function(btn) {
    const q = onvQuizState; if (!q || q.answered) return;
    q.answered = true;
    const correct = btn.dataset.correct === 'true';
    const box = document.getElementById('onvQuizBox');
    const w = q.queue[q.idx];
    const btns = box.querySelectorAll('.onv-quiz-opt');
    btns.forEach(function(b) {
      b.style.cursor = 'default'; b.onclick = null;
      if (b.dataset.correct === 'true') { b.style.background = '#d7f5dd'; b.style.borderColor = '#2d8a56'; }
      else if (b === btn) { b.style.background = '#ffe0e0'; b.style.borderColor = 'var(--mondrian-red)'; }
    });
    if (correct) q.score++;
    const last = (q.idx + 1 >= q.queue.length);
    const fb = document.getElementById('onvQuizFeedback');
    fb.innerHTML = (correct ? '<span style="color:#2d8a56;font-weight:700;">Goed!</span> ' : '<span style="color:var(--mondrian-red);font-weight:700;">Helaas, het juiste antwoord staat groen.</span>')
      + (w.example ? '<div style="font-style:italic;color:var(--mondrian-blue);font-size:13px;margin-top:4px;">' + w.example + '</div>' : '')
      + '<button onclick="nextOnvQuiz()" style="display:block;margin-top:10px;padding:8px 18px;background:var(--mondrian-blue);color:#fff;border:2px solid var(--mondrian-black);font-family:Inter,sans-serif;cursor:pointer;">' + (last ? 'Resultaat' : 'Volgende') + ' &rarr;</button>';
  };

  window.nextOnvQuiz = function() { if (!onvQuizState) return; onvQuizState.idx++; onvRenderQuiz(); };

  container.innerHTML = renderCards();

  // Search/filter
  window.filterOpNiveauCards = function(q) {
    q = (q || '').trim().toLowerCase();
    const genArea = document.getElementById('onv-gen-area');
    const noResults = document.getElementById('onv-no-results');
    const cards = document.querySelectorAll('#opNiveauContent .onv-card');
    if (!q) {
      if (genArea) genArea.style.display = '';
      if (noResults) noResults.style.display = 'none';
      cards.forEach(function(card) { card.style.display = ''; });
      return;
    }
    if (genArea) genArea.style.display = 'none';
    let found = 0;
    cards.forEach(function(card) {
      const matches = card.textContent.toLowerCase().includes(q);
      card.style.display = matches ? '' : 'none';
      if (matches) found++;
    });
    if (noResults) noResults.style.display = found ? 'none' : '';
  };

  // Expose functions globally
  window.toggleOpNiveauCard = function(ch) {
    document.getElementById('onv-card-' + ch).classList.toggle('open');
  };

}

// ==========================================
// NT2 B2 Woordenschat — Scenario Practice Cards
// ==========================================

// Spreken/Schrijven video sets: engine in core/exam.js (shared with nt2-oefenen.html)
function initExamen() { return initExamPractice(''); }
