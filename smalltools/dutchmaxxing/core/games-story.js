// Dutchmaxxing Speelhal: Verhaal. A story game in episodes. You walk through scenes and talk to people,
// and the voices in your head (your language skills) comment, help and sometimes get it wrong.
// Choices keep the story moving; at key moments you type the line yourself (a check): a white check can be
// tried again, a red check is one shot and the story branches. Skills go up when you pass a check without
// much help; a higher skill gives more hints and unlocks extra lines and choices.
// Progress is saved per episode (games.verhaal), finished episodes in games.verhaalDone.
//
// Episode data: nodes { id: { scene, say: [[who, nl, en, cond]], fx, choices | check | write | go | end } }
//   who: 'n' (narration), 'jij', a skill id or an npc id
//   cond: 'woord>=2', 'flag:x', '!flag:x', 'rep:bakker>=1', 'thought:volgorde', joined with &
//   fx: { set: {skill: level}, flag, rep: {npc: n}, moed: n, words: [[nl, en]], thought }
//   go: a node id, or [[cond, id], ..., [null, id]]
(function (global) {
  'use strict';
  const { esc } = global.SpeelhalBanks;
  const { Sound, Stats, Speech, RM } = global.SpeelhalKit;
  const $ = (s, r) => (r || document).querySelector(s);
  const KEY = 'games.verhaal', DONE = 'games.verhaalDone';
  const MAX_LV = 5, MOED = 3, STEP = 0.32; // seconds between lines appearing

  const SKILLS = {
    volgorde: { name: 'Woordvolgorde', bio: 'Houdt van orde. Weet altijd waar het werkwoord staat.' },
    werkwoord: { name: 'Werkwoord', bio: 'Dramatisch. Leeft het liefst in de verleden tijd.' },
    voorzetsel: { name: 'Voorzetsel', bio: 'Zenuwachtig. Twijfelt eeuwig tussen op, aan en over.' },
    register: { name: 'Register', bio: 'Let op je manieren: u of je, deftig of gewoon.' },
    woord: { name: 'Woordenschat', bio: 'Verzamelt woorden. Soms iets te enthousiast.' },
  };
  const LEVEL_WORD = { 2: 'Makkelijk', 3: 'Gemiddeld', 4: 'Moeilijk', 5: 'Heel moeilijk' };

  // ======================================================================
  // Aflevering 1: De kat van driehoog (Op Niveau H4 words: de kroeg, de branche, inrichten, waarnemen, overtuigen)
  // ======================================================================
  const EP1 = {
    id: 'kat', nr: 1, title: 'De kat van driehoog', ch: 'H4', mins: 10,
    sub: 'Boven je hoofd miauwt al twee dagen een kat. Je buurvrouw is weg. Praat met de buurman, de kroegbaas en nog iemand, en vind haar. Met de woorden van H4: de kroeg, de branche, inrichten, waarnemen, overtuigen.',
    npcs: { bakker: 'Meneer Bakker', sanne: 'Sanne', marieke: 'Marieke' },
    scenes: {
      begin: { place: 'Je hoofd', time: 'Voordat het begint' },
      trap: { place: 'Het trappenhuis', time: 'Kraanstraat 14 · dinsdag, 07:40 · regen' },
      flat: { place: 'Driehoog', time: 'De flat van Marieke Verhoef · 08:05' },
      kroeg: { place: 'Café Het Anker', time: 'Op de hoek · 09:15 · nog dicht' },
      wissel: { place: 'Lindestraat', time: 'Een pand met papier voor de ramen · 10:30' },
    },
    start: 'begin',
    nodes: {
      begin: {
        scene: 'begin',
        say: [
          ['n', 'Wie ben jij? Kies hoe jouw Nederlands klinkt. Dat bepaalt wat de stemmen in je hoofd je vertellen.', 'Who are you? Choose how your Dutch sounds. It decides what the voices in your head tell you.'],
          ['n', 'Die stemmen zijn je taalvaardigheden. Ze helpen je. Meestal.', 'Those voices are your language skills. They help you. Usually.'],
        ],
        choices: [
          { plain: true, t: 'De lezer: je leest elke dag de krant. (Woordenschat 3, Register 2)', en: 'The reader: you read the paper every day.', fx: { set: { woord: 3, register: 2, werkwoord: 1, volgorde: 1, voorzetsel: 1 } }, go: 'intro' },
          { plain: true, t: 'De perfectionist: je kent elke tabel uit je hoofd. (Werkwoord 3, Woordvolgorde 2)', en: 'The perfectionist: you know every table by heart.', fx: { set: { werkwoord: 3, volgorde: 2, woord: 1, register: 1, voorzetsel: 1 } }, go: 'intro' },
          { plain: true, t: 'De prater: je zegt gewoon iets, en dat werkt meestal. (Register 3, Voorzetsel 2)', en: 'The talker: you just say something, and it usually works.', fx: { set: { register: 3, voorzetsel: 2, woord: 1, werkwoord: 1, volgorde: 1 } }, go: 'intro' },
        ],
      },
      intro: {
        scene: 'trap',
        say: [
          ['n', 'Het trappenhuis ruikt naar natte jassen. Boven je hoofd miauwt een kat. Dat doet hij al twee dagen.', 'The stairwell smells of wet coats. Above your head a cat is meowing. It has been doing that for two days.'],
          ['n', 'Op de deur van driehoog hangt een briefje: "Ben zo terug! M." Het papier krult al om.', 'On the third-floor door hangs a note: "Back soon! M." The paper is already curling.'],
          ['woord', 'Ben zo terug. Maar het papier krult. Dat briefje hangt hier niet sinds vanochtend. Het hangt hier al dagen.', 'Back soon. But the paper is curling. That note has not been here since this morning. It has been here for days.'],
          ['werkwoord', '"Het hangt hier al dagen": tegenwoordige tijd met "al". Het begon in het verleden en is nog steeds zo. Het Engels zegt "has been", wij niet.', '"It hangs here already days": present tense with "al". It started in the past and is still true. English says "has been", Dutch does not.', 'werkwoord>=2'],
          ['n', 'Beneden gaat een deur open. Meneer Bakker van de begane grond kijkt omhoog, zijn krant onder zijn arm.', 'Downstairs a door opens. Mr Bakker from the ground floor looks up, his newspaper under his arm.'],
          ['bakker', 'Hoort u dat ook? Die kat van mevrouw Verhoef. Ik word er gek van.', 'Do you hear that too? Mrs Verhoef\'s cat. It is driving me mad.'],
          ['register', 'Hij zegt "u". Hij is tachtig en draagt een stropdas op een dinsdag. Zeg nu niet "je" tegen hem.', 'He says "u". He is eighty and wears a tie on a Tuesday. Do not say "je" to him now.'],
        ],
        choices: [
          { t: 'Goedemorgen, meneer Bakker. Weet u waar mevrouw Verhoef is?', en: 'Good morning, Mr Bakker. Do you know where Mrs Verhoef is?', fx: { rep: { bakker: 1 } }, go: 'bakker1' },
          { t: 'Hoi! Weet jij waar Marieke is?', en: 'Hi! Do you know where Marieke is?', fx: { rep: { bakker: -1 }, moed: -1 }, go: 'bakkerKoud' },
          { need: 'woord>=3', t: 'Meneer Bakker, heeft u de afgelopen dagen iets bijzonders waargenomen?', en: 'Mr Bakker, have you noticed anything unusual in the last few days?', fx: { rep: { bakker: 2 }, words: [['waarnemen', 'to observe, to notice (formal)']] }, go: 'bakkerWaar' },
        ],
      },
      bakkerKoud: {
        say: [
          ['bakker', '"Jij"? Wij hebben samen geen varkens gehoed.', '"Jij"? We have not herded pigs together.'],
          ['register', 'Een uitdrukking: we kennen elkaar niet zo goed. Je hebt hem beledigd. Herstel het, snel.', 'An idiom: we do not know each other that well. You have offended him. Fix it, quickly.'],
        ],
        fx: { words: [['samen geen varkens gehoed hebben', 'to not be on familiar terms']] },
        choices: [
          { t: 'Neemt u mij niet kwalijk, meneer Bakker. Weet u waar mevrouw Verhoef is?', en: 'I beg your pardon, Mr Bakker. Do you know where Mrs Verhoef is?', fx: { rep: { bakker: 1 } }, go: 'bakker1' },
        ],
      },
      bakkerWaar: {
        say: [
          ['bakker', 'Waargenomen! Zo, u spreekt keurig Nederlands.', '"Waargenomen"! My, you speak very proper Dutch.'],
          ['woord', 'Waarnemen: zien, opmerken, maar deftiger. Hij is onder de indruk. Wij ook, van onszelf.', 'Waarnemen: to see, to notice, but more formal. He is impressed. So are we, with ourselves.'],
        ],
        go: 'bakker1',
      },
      bakker1: {
        say: [
          ['bakker', 'Zaterdagavond heb ik haar voor het laatst gezien. Ze sjouwde een grote doos de trap af. Ze had haast.', 'I last saw her on Saturday evening. She was lugging a big box down the stairs. She was in a hurry.'],
          ['volgorde', '"Zaterdagavond heb ik haar..." De tijd staat vooraan, dus het werkwoord komt meteen daarna, en pas dan "ik". Inversie. Prachtig.', '"Saturday evening have I her..." Time comes first, so the verb comes straight after, and only then "ik". Inversion. Beautiful.'],
          ['bakker', 'Ze zei ook nog iets. Maar ik bemoei me niet met andermans zaken, hoor.', 'She said something too. But I do not meddle in other people\'s business, you know.'],
          ['n', 'Hij bemoeit zich overal mee. Dat zie je aan de stoel bij zijn raam.', 'He meddles in everything. You can tell from the chair by his window.'],
          ['werkwoord', 'Vraag het hem. Netjes, met "ze" erin. En in het perfectum: het is al gebeurd.', 'Ask him. Politely, with "ze" in it. And in the perfect tense: it already happened.'],
        ],
        check: {
          skill: 'werkwoord', task: 'Vraag wat ze precies heeft gezegd.', taskEn: 'Ask what exactly she said.',
          q: 'Wat ___ ze precies ___?', cue: 'zeggen · perfectum', a: ['heeft gezegd'], full: 'Wat heeft ze precies gezegd?',
          hints: ['Perfectum: een vorm van hebben of zijn, en het voltooid deelwoord aan het eind.', 'Zeggen gaat met hebben. Het deelwoord: ge + zeg + d.', 'h.... ... g.....'],
          why: 'Perfectum = hebben of zijn + voltooid deelwoord aan het eind. Zeggen: zei, heeft gezegd.',
          ok: 'bakker2',
        },
      },
      bakker2: {
        say: [
          ['bakker', 'Dat ze een zaak ging inrichten. In de horeca! "Een nieuwe branche, meneer Bakker!" Op haar leeftijd.', 'That she was going to fit out a place of her own. In hospitality! "A new line of work, Mr Bakker!" At her age.'],
          ['woord', 'Inrichten: een ruimte vullen met meubels, lampen, alles. Een branche: een sector. Opschrijven!', 'Inrichten: to fill a space with furniture, lamps, everything. Een branche: a sector. Write that down!'],
          ['bakker', 'En die kat? Ik heb een sleutel, voor de planten. Maar ik kan niet meer zo goed trappen lopen.', 'And that cat? I have a key, for the plants. But I cannot manage stairs very well any more.'],
        ],
        fx: { words: [['inrichten', 'to furnish, to fit out'], ['de branche', 'the sector, line of business']] },
        choices: [
          { t: 'Geeft u mij de sleutel maar. Dan geef ik de kat eten.', en: 'Give me the key. Then I will feed the cat.', fx: { flag: 'sleutel' }, go: 'gedachte' },
          { t: 'Ik ga eerst naar de kroeg op de hoek. Misschien weten ze daar meer.', en: 'I will go to the pub on the corner first. Maybe they know more there.', fx: { words: [['de kroeg', 'the pub']] }, go: 'gedachte' },
        ],
      },
      gedachte: {
        say: [
          ['n', 'Op de trap blijft een gedachte in je hoofd hangen. Je kunt er maar één tegelijk vasthouden.', 'On the stairs a thought lingers in your head. You can only hold on to one at a time.'],
        ],
        choices: [
          { plain: true, t: 'Gedachte: "Tijd vooraan, werkwoord tweede." (Woordvolgorde +1)', en: 'Thought: "Time first, verb second."', fx: { thought: 'volgorde' }, go: [['flag:sleutel', 'flat'], [null, 'kroeg']] },
          { plain: true, t: 'Gedachte: "Het voorzetsel hoort bij het werkwoord." (Voorzetsel +1)', en: 'Thought: "The preposition belongs to the verb."', fx: { thought: 'voorzetsel' }, go: [['flag:sleutel', 'flat'], [null, 'kroeg']] },
          { plain: true, t: 'Gedachte: "Ken je publiek." (Register +1)', en: 'Thought: "Know your audience."', fx: { thought: 'register' }, go: [['flag:sleutel', 'flat'], [null, 'kroeg']] },
        ],
      },
      flat: {
        scene: 'flat',
        say: [
          ['n', 'De sleutel draait stroef. Een dikke rode kater schiet tussen je benen door: Pinda.', 'The key turns stiffly. A fat ginger tomcat shoots between your legs: Pinda.'],
          ['n', 'Je vult zijn bakje. Hij eet alsof hij al dagen niets heeft gehad. Dat klopt waarschijnlijk ook.', 'You fill his bowl. He eats as if he has not had anything for days. Which is probably true.'],
          ['n', 'Op de keukentafel ligt een lijstje: verf, lampen, zes barkrukken, bierglazen. En een folder: "Binnenkort open: Café De Wissel."', 'On the kitchen table there is a list: paint, lamps, six bar stools, beer glasses. And a flyer: "Opening soon: Café De Wissel."'],
          ['woord', 'Barkrukken. Bierglazen. Dit is geen verhuizing. Iemand is een kroeg aan het inrichten.', 'Bar stools. Beer glasses. This is not a move. Someone is fitting out a pub.'],
          ['werkwoord', '"Is aan het inrichten": zijn + aan het + infinitief. Iets wat nu bezig is.', '"Is aan het inrichten": zijn + aan het + infinitive. Something that is going on right now.', 'werkwoord>=2'],
          ['n', 'Er staat geen adres op de folder. Wel onderaan, met pen: "Vragen? Sanne, Het Anker."', 'There is no address on the flyer. But at the bottom, in pen: "Questions? Sanne, Het Anker."'],
        ],
        fx: { flag: ['gevoerd', 'folder'], moed: 1, words: [['de barkruk', 'the bar stool']] },
        choices: [
          { plain: true, t: 'Je stopt de folder in je zak en loopt naar Het Anker.', en: 'You put the flyer in your pocket and walk to Het Anker.', fx: { words: [['de kroeg', 'the pub']] }, go: 'kroeg' },
        ],
      },
      kroeg: {
        scene: 'kroeg',
        say: [
          ['n', 'Café Het Anker is nog dicht, maar de deur staat open. Het ruikt naar bier van gisteren en schoonmaakmiddel.', 'Café Het Anker is still closed, but the door is open. It smells of yesterday\'s beer and cleaning products.'],
          ['n', 'Een vrouw haalt de stoelen van de tafels. Ze kijkt niet op.', 'A woman is taking the chairs off the tables. She does not look up.'],
          ['sanne', 'We zijn dicht. Om twaalf uur gaan we open.', 'We are closed. We open at twelve.'],
          ['register', 'Een kroeg. Hier zeg je "je". Zeg je hier "u", dan denkt ze dat je van de Belastingdienst bent.', 'A pub. Here you say "je". Say "u" here and she will think you are from the tax office.'],
        ],
        choices: [
          { t: 'Sorry dat ik stoor. Ik zoek Marieke, mijn buurvrouw.', en: 'Sorry to bother you. I am looking for Marieke, my neighbour.', go: 'sanne1' },
          { t: 'Goedemorgen, mevrouw. Mag ik u een paar vragen stellen?', en: 'Good morning, madam. May I ask you a few questions?', fx: { rep: { sanne: -1 }, moed: -1 }, go: 'sanneWantrouw' },
          { if: 'flag:folder', t: 'Jij bent Sanne, toch? Je naam staat op deze folder.', en: 'You are Sanne, right? Your name is on this flyer.', fx: { rep: { sanne: 1 } }, go: 'sanneFolder' },
        ],
      },
      sanneWantrouw: {
        say: [
          ['sanne', 'Mevrouw? Mag ik u? Ben je van de politie of zo?', '"Madam"? "May I ask you"? Are you from the police or something?'],
          ['register', 'Te formeel. Ik zei het nog. Gewoon praten.', 'Too formal. I told you. Just talk normally.'],
        ],
        choices: [
          { t: 'Nee, nee. Ik zoek gewoon Marieke, mijn buurvrouw.', en: 'No, no. I am just looking for Marieke, my neighbour.', go: 'sanne1' },
        ],
      },
      sanneFolder: {
        say: [
          ['sanne', 'Hé, die heb ik gemaakt. Waar heb je die vandaan?', 'Hey, I made that. Where did you get it?'],
          ['n', 'Je vertelt over de kat, de sleutel en het lijstje op de keukentafel.', 'You tell her about the cat, the key and the list on the kitchen table.'],
          ['sanne', 'Pinda! Die arme jongen.', 'Pinda! That poor boy.'],
        ],
        go: 'sanne1',
      },
      sanne1: {
        say: [
          ['sanne', 'Marieke heeft hier tien jaar achter de bar gestaan. Vorige maand is ze gestopt. Ze wil voor zichzelf beginnen.', 'Marieke worked behind the bar here for ten years. Last month she quit. She wants to start her own business.'],
          ['woord', 'Voor jezelf beginnen: je eigen bedrijf starten.', 'Voor jezelf beginnen: to start your own business.'],
          ['sanne', 'Ik heb haar gewaarschuwd: de horeca is een zware branche. Maar ja, Marieke luistert niet.', 'I warned her: hospitality is a tough sector. But well, Marieke does not listen.'],
          ['sanne', 'Waarom wil je dat eigenlijk allemaal weten?', 'Why do you want to know all this anyway?'],
          ['woord', 'Zeg: "Ik ben bezorgd van haar!" Dat klinkt deftig en serieus.', 'Say: "Ik ben bezorgd van haar!" That sounds posh and serious.'],
          ['voorzetsel', 'Nee. Nee nee nee. Bezorgd OM iemand. Je zorgen maken OVER iemand. Nooit "van". Laat mij dit doen.', 'No. No no no. Bezorgd OM someone. Je zorgen maken OVER someone. Never "van". Let me do this.'],
          ['voorzetsel', 'En daarna: rekenen OP iemand. Ik voel het. Ik voel het in mijn knieën.', 'And after that: rekenen OP someone. I can feel it. I can feel it in my knees.', 'voorzetsel>=3'],
        ],
        check: {
          skill: 'voorzetsel', red: true, task: 'Overtuig Sanne. Je hebt maar één kans.', taskEn: 'Convince Sanne. You only get one chance.',
          q: 'Ik maak me echt zorgen ___ haar. Ik reken ___ jouw hulp.', cue: 'twee vaste voorzetsels', a: ['over op', 'om op'],
          full: 'Ik maak me echt zorgen over haar. Ik reken op jouw hulp.',
          hints: ['Zich zorgen maken + ...? En rekenen + ...?', 'Het eerste: over (of om). Het tweede is hetzelfde als in "wachten ___ de bus".', 'o... ... o.'],
          why: 'Zich zorgen maken over (of om) iemand; rekenen op iemand. Vaste voorzetsels: leer ze samen met het werkwoord.',
          ok: 'sanneOk', fail: 'sanneNee', failFx: { moed: -1 },
        },
      },
      sanneOk: {
        say: [
          ['sanne', 'Oké, oké. Je hebt me overtuigd.', 'Okay, okay. You have convinced me.'],
          ['sanne', 'Ze is een kroeg aan het inrichten in de Lindestraat. De Wissel. Haar telefoon is vorige week in een emmer verf gevallen, dus bellen heeft geen zin.', 'She is fitting out a pub in the Lindestraat. De Wissel. Her phone fell into a bucket of paint last week, so there is no point calling.'],
          ['voorzetsel', 'Over. Op. Ik heb het altijd geweten. Altijd.', 'Over. Op. I always knew it. Always.'],
        ],
        fx: { flag: 'adres', words: [['iemand overtuigen', 'to convince someone']] },
        choices: [
          { t: 'Bedankt, Sanne. Ik ga meteen.', en: 'Thanks, Sanne. I will go right away.', go: 'wissel' },
        ],
      },
      sanneNee: {
        say: [
          ['sanne', 'Hm. Ik ken je niet. Ik ga niet zomaar vertellen waar Marieke is.', 'Hm. I do not know you. I am not just going to tell you where Marieke is.'],
          ['voorzetsel', 'Ik... ik twijfelde. Ik twijfel altijd. Waarom luister je ook naar mij?', 'I... I was doubting. I always doubt. Why do you even listen to me?'],
          ['volgorde', 'Rustig. Zeg eerst wat er aan de hand is. Dan "daarom". En na "daarom" komt meteen het werkwoord. Logica overtuigt.', 'Calm down. First say what is going on. Then "daarom". And right after "daarom" comes the verb. Logic convinces.'],
        ],
        check: {
          skill: 'volgorde', task: 'Leg het uit: de kat is al twee dagen alleen. Maak de zin af.', taskEn: 'Explain: the cat has been alone for two days. Finish the sentence.',
          q: 'Haar kat is al twee dagen alleen. Daarom ___ ___ je hulp nodig.', cue: 'ik · hebben', a: ['heb ik'],
          full: 'Haar kat is al twee dagen alleen. Daarom heb ik je hulp nodig.',
          hints: ['Na "daarom" staat de persoonsvorm op de tweede plaats.', 'Eerst het werkwoord, dan pas "ik".', 'h.. i.'],
          why: '"Daarom" staat op de eerste plaats. Dan komt de persoonsvorm (heb) en pas daarna het onderwerp (ik): inversie. Vergelijk: ..., omdat ik je hulp nodig heb.',
          ok: 'sanneZacht',
        },
      },
      sanneZacht: {
        say: [
          ['sanne', 'Al twee dagen? Die arme Pinda.', 'Two days already? Poor Pinda.'],
          ['sanne', 'Lindestraat. Meer zeg ik niet.', 'Lindestraat. That is all I am saying.'],
        ],
        choices: [
          { t: 'Bedankt. Echt.', en: 'Thanks. Really.', go: 'wissel' },
        ],
      },
      wissel: {
        scene: 'wissel',
        say: [
          ['n', 'In de Lindestraat hangt krantenpapier voor de ramen van een oud pand. Binnen hoor je een boormachine. En iemand die vloekt.', 'In the Lindestraat, newspaper is hanging over the windows of an old building. Inside you hear a drill. And someone swearing.'],
          ['n', 'Er is maar één pand in de straat met papier voor de ramen. "Lindestraat" was genoeg.', 'There is only one building in the street with paper over the windows. "Lindestraat" was enough.', '!flag:adres'],
          ['n', 'Marieke staat op een ladder, met witte verf in haar haar.', 'Marieke is standing on a ladder, with white paint in her hair.'],
          ['marieke', 'We zijn nog niet open, hoor! Over twee weken.', 'We are not open yet! In two weeks.'],
        ],
        choices: [
          { t: 'Marieke! Pinda zit al twee dagen alleen!', en: 'Marieke! Pinda has been alone for two days!', go: 'mar1' },
          { need: 'register>=2', t: 'Hoi Marieke. Ik woon onder je, op tweehoog. Sorry dat ik zomaar binnenval.', en: 'Hi Marieke. I live below you, on the second floor. Sorry for barging in.', fx: { rep: { marieke: 1 } }, go: 'mar1' },
        ],
      },
      mar1: {
        say: [
          ['marieke', 'Pinda! O nee. Mijn zus zou hem eten geven. Ze is het vast vergeten.', 'Pinda! Oh no. My sister was going to feed him. She must have forgotten.'],
          ['werkwoord', '"Mijn zus zou hem eten geven": zou voor een plan dat niet is doorgegaan. Wat de bedoeling was.', '"My sister would feed him": zou for a plan that did not happen. What was meant to happen.', 'werkwoord>=2'],
          ['marieke', 'Mijn telefoon ligt in de verf. Ik heb het ontzettend druk. Ik heb niemand kunnen bellen.', 'My phone is in the paint. I am incredibly busy. I have not been able to call anyone.'],
          ['volgorde', '"Ik heb niemand kunnen bellen": twee infinitieven aan het eind, geen "gekund". Mooi, toch?', '"I have no one could call": two infinitives at the end, not "gekund". Lovely, right?', 'volgorde>=2'],
        ],
        go: [['flag:gevoerd', 'marGevoerd'], [null, 'marNiet']],
      },
      marGevoerd: {
        say: [['werkwoord', 'Vertel het haar. Het is al gebeurd, dus: perfectum.', 'Tell her. It already happened, so: perfect tense.']],
        check: {
          skill: 'werkwoord', task: 'Vertel dat je Pinda vanochtend al eten hebt gegeven.', taskEn: 'Tell her you already fed Pinda this morning.',
          q: 'Rustig maar. Ik ___ hem vanochtend al eten ___.', cue: 'geven · perfectum', a: ['heb gegeven'],
          full: 'Rustig maar. Ik heb hem vanochtend al eten gegeven.',
          hints: ['Perfectum: hebben + voltooid deelwoord aan het eind.', 'Geven is sterk: gaf, heeft ...', 'h.. ... geg.....'],
          why: 'Geven: gaf, heeft gegeven. Bij een sterk werkwoord eindigt het deelwoord op -en.',
          ok: 'mar2', okFx: { rep: { marieke: 1 } },
        },
      },
      marNiet: {
        say: [['werkwoord', 'Je hebt de kat nog geen eten gegeven. Beloof het dan. Een belofte: zullen.', 'You have not fed the cat yet. Promise it then. A promise: zullen.']],
        check: {
          skill: 'werkwoord', task: 'Beloof dat je Pinda straks eten geeft.', taskEn: 'Promise you will feed Pinda later.',
          q: 'Maak je geen zorgen. Ik ___ hem straks eten ___.', cue: 'geven · belofte', a: ['zal geven', 'ga geven'],
          full: 'Maak je geen zorgen. Ik zal hem straks eten geven.',
          hints: ['Een belofte: zullen + het hele werkwoord aan het eind.', 'Ik zal ... (en dan geven).', 'z.. ... g....'],
          why: 'Een belofte: ik zal + infinitief aan het eind. "Ik ga hem straks eten geven" kan ook.',
          ok: 'mar2',
        },
      },
      mar2: {
        say: [
          ['marieke', 'Je bent een schat. Weet je wat? Mijn zus Anouk komt morgen pas terug. Kun jij een briefje voor haar schrijven? Mijn handen zitten onder de verf.', 'You are a treasure. You know what? My sister Anouk only gets back tomorrow. Could you write a note for her? My hands are covered in paint.'],
          ['register', 'Een briefje voor haar zus: informeel, dus "je". Maar wel duidelijk: wat, wanneer, waar.', 'A note for her sister: informal, so "je". But clear: what, when, where.'],
        ],
        write: {
          task: 'Schrijf een briefje aan Anouk, de zus van Marieke.', taskEn: 'Write a note to Anouk, Marieke\'s sister.',
          points: ['Wat is er gebeurd, en waarom kon Marieke niet bellen?', 'Wat moet Anouk doen, en wanneer?', 'Waar ligt de sleutel?'],
          words: [
            { w: 'eten geven', re: 'eten\\s+(geven|geeft|geef|gegeven|gaf|gaven)' },
            { w: 'de sleutel', re: 'sleutel' },
            { w: 'inrichten', re: 'inricht|ingericht|\\brichten?\\b' },
            { w: 'zich zorgen maken', re: 'zorgen' },
            { w: 'omdat / want', re: '\\b(omdat|want)\\b' },
            { w: 'daarom', re: '\\bdaarom\\b' },
          ],
          min: 30,
          model: 'Hoi Anouk,\nMarieke is een nieuwe kroeg aan het inrichten en haar telefoon is kapot. Daarom kon ze je niet bellen. Pinda heeft twee dagen alleen gezeten, want jij was weg. Ik heb hem vanochtend eten gegeven. Wil jij hem morgen en overmorgen eten geven? De sleutel ligt bij meneer Bakker op de begane grond. Je hoeft je geen zorgen te maken: Pinda is dik en tevreden.\nGroetjes, je buur van tweehoog',
          comments(t) {
            const out = [], low = ' ' + t.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ') + ' ';
            if (/ u /.test(low) || / uw /.test(low)) out.push(['register', '"U" in een briefje aan Anouk? Ze is geen notaris. Bij familie van je buurvrouw zeg je "je".', '"U" in a note to Anouk? She is not a notary. With your neighbour\'s family you say "je".']);
            else out.push(['register', 'Informeel en duidelijk. Anouk weet wat ze moet doen.', 'Informal and clear. Anouk knows what to do.']);
            if (/ daarom (ik|je|jij|ze|zij|hij|we|wij|marieke|anouk|pinda) /.test(low)) out.push(['volgorde', 'Na "daarom" eerst het werkwoord: "Daarom kon ze...", niet "Daarom ze kon...". Ik zeg het maar.', 'After "daarom" the verb comes first: "Daarom kon ze...", not "Daarom ze kon...". Just saying.']);
            else if (/ daarom /.test(low)) out.push(['volgorde', 'Daarom, en dan meteen het werkwoord. Precies zoals het hoort.', 'Daarom, and then the verb straight away. Exactly as it should be.']);
            if (/eten geven|eten gegeven|eten geeft|eten geef/.test(low)) out.push(['woord', 'Eten geven: dat is het. Niet "voeden", dat zeg je eerder van een baby.', 'Eten geven: that is the one. Not "voeden", which you would rather say of a baby.']);
            return out;
          },
          go: 'einde',
        },
      },
      einde: {
        say: [
          ['n', 'Marieke leest je briefje en lacht. Er zit verf op het papier, maar het is duidelijk.', 'Marieke reads your note and laughs. There is paint on the paper, but it is clear.'],
          ['marieke', 'Kom over twee weken naar de opening. Je eerste biertje is gratis.', 'Come to the opening in two weeks. Your first beer is free.'],
          ['n', 'Op weg naar huis zwaait meneer Bakker vanachter zijn raam. Hij heeft alles gezien, natuurlijk.', 'On your way home Mr Bakker waves from behind his window. He saw everything, of course.', 'rep:bakker>=1'],
          ['n', 'Meneer Bakker doet zijn gordijn dicht als je langsloopt. Varkens hoeden kost tijd.', 'Mr Bakker closes his curtain as you walk past. Herding pigs takes time.', 'rep:bakker<1'],
          ['n', 'Boven is het stil. Pinda slaapt op de verwarming.', 'Upstairs it is quiet. Pinda is asleep on the radiator.', 'flag:gevoerd'],
          ['n', 'Je haalt de sleutel bij meneer Bakker en geeft Pinda eindelijk eten. Hij kijkt je verwijtend aan, en eet alles op.', 'You get the key from Mr Bakker and finally feed Pinda. He gives you a reproachful look, and eats everything.', '!flag:gevoerd'],
        ],
        end: true,
      },
    },
  };
  const EPISODES = [EP1];

  // ---------- state ----------
  let ep = null, st = null, root = null, live = false, timers = [];
  const newState = () => ({ sk: { volgorde: 1, werkwoord: 1, voorzetsel: 1, register: 1, woord: 1 }, moed: MOED, rep: {}, flags: {}, words: [], thought: null, checks: { ok: 0, n: 0 }, scene: null, cp: null });
  const clone = o => JSON.parse(JSON.stringify(o));
  const saves = () => store.get(KEY, {});
  const lv = k => Math.min(MAX_LV, (st.sk[k] || 1) + (st.thought === k ? 1 : 0));
  const cmp = (a, op, b) => op === '>=' ? a >= b : op === '<=' ? a <= b : op === '>' ? a > b : a < b;
  function test(c) {
    if (!c) return true;
    return c.split('&').every(raw => {
      let p = raw.trim(), m, r = false;
      const neg = p[0] === '!'; if (neg) p = p.slice(1);
      if ((m = /^flag:(\w+)$/.exec(p))) r = !!st.flags[m[1]];
      else if ((m = /^thought:(\w+)$/.exec(p))) r = st.thought === m[1];
      else if ((m = /^rep:(\w+)(>=|<=|>|<)(-?\d+)$/.exec(p))) r = cmp(st.rep[m[1]] || 0, m[2], +m[3]);
      else if ((m = /^(\w+)>=(\d+)$/.exec(p)) && SKILLS[m[1]]) r = lv(m[1]) >= +m[2];
      return neg ? !r : r;
    });
  }
  const skillNeed = c => { const m = c && /(?:^|&)\s*(\w+)>=(\d+)/.exec(c); return m && SKILLS[m[1]] ? [m[1], +m[2]] : null; };
  const resolve = go => typeof go === 'string' ? go : (go.find(([c]) => test(c)) || [])[1];
  const later = (fn, ms) => { const t = setTimeout(() => { if (live) fn(); }, ms); timers.push(t); return t; };

  // ---------- log ----------
  const log = () => $('.vh-log', root), act = () => $('.vh-act', root);
  function lineHtml(l) {
    const [who, nl, en, cond] = l;
    let cls = 'vl-n', head = '', say = '';
    if (who === 'jij') { cls = 'vl-you'; head = '<span class="vw">Jij</span>'; }
    else if (SKILLS[who]) {
      const need = skillNeed(cond);
      cls = 'vl-sk sk-' + who;
      head = '<span class="vw" title="' + esc(SKILLS[who].bio) + '">' + SKILLS[who].name + '</span>' + (need ? '<span class="vl-chk">[' + LEVEL_WORD[need[1]] + ': geslaagd]</span>' : '');
    } else if (ep.npcs[who]) {
      cls = 'vl-npc npc-' + who; head = '<span class="vw">' + esc(ep.npcs[who]) + '</span>';
      if (Speech.ok) say = '<button type="button" class="vl-say" data-say="' + esc(nl) + '" title="Luister" aria-label="Luister"></button>';
    }
    return '<p class="vl ' + cls + '">' + head + '<span class="vl-nl">' + esc(nl) + '</span>' + say + (en ? '<span class="vl-en">' + esc(en) + '</span>' : '') + '</p>';
  }
  const sysHtml = (t, cls) => '<p class="vl vl-sys ' + (cls || '') + '">' + t + '</p>';
  // append lines that fade in one after another; returns the delay (s) after the last one
  function push(htmls, from) {
    const lg = log(); let i = 0;
    htmls.forEach(h => {
      lg.insertAdjacentHTML('beforeend', h);
      const n = lg.lastElementChild;
      n.classList.add('vl-in');
      if (!RM) n.style.animationDelay = ((from || 0) + i * STEP).toFixed(2) + 's';
      i++;
    });
    later(() => { lg.scrollTo({ top: lg.scrollHeight, behavior: RM ? 'auto' : 'smooth' }); }, 30);
    return (from || 0) + i * STEP;
  }
  function showAct(html, delay) {
    const a = act();
    a.innerHTML = html;
    a.classList.remove('vh-act-in'); void a.offsetWidth; a.classList.add('vh-act-in');
    a.style.animationDelay = RM ? '0s' : (delay || 0).toFixed(2) + 's';
    later(() => {
      const lg = log(); lg.scrollTo({ top: lg.scrollHeight, behavior: RM ? 'auto' : 'smooth' });
      if (window.innerWidth < 760) a.scrollIntoView({ block: 'end', behavior: RM ? 'auto' : 'smooth' });
      const f = $('input, textarea', a); if (f) f.focus({ preventScroll: true });
    }, (delay || 0) * 1000 + 60);
  }

  // ---------- effects ----------
  function apply(fx) {
    const out = [];
    if (!fx) return out;
    if (fx.set) Object.assign(st.sk, fx.set);
    if (fx.flag) [].concat(fx.flag).forEach(f => { st.flags[f] = true; });
    if (fx.rep) Object.entries(fx.rep).forEach(([k, v]) => { st.rep[k] = (st.rep[k] || 0) + v; out.push(sysHtml(esc(ep.npcs[k]) + ': vertrouwen ' + (v > 0 ? '+' : '') + v, v > 0 ? 'up' : 'down')); });
    if (fx.moed) { const was = st.moed; st.moed = Math.max(0, Math.min(MOED, st.moed + fx.moed)); if (st.moed !== was) out.push(sysHtml('Moed ' + (fx.moed > 0 ? '+1' : '-1'), fx.moed > 0 ? 'up' : 'down')); }
    if (fx.words) fx.words.forEach(([nl, en]) => { if (!st.words.some(w => w[0] === nl)) { st.words.push([nl, en]); out.push(sysHtml('Nieuw in je woordenschrift: <b>' + esc(nl) + '</b> (' + esc(en) + ')', 'word')); } });
    if (fx.thought) { st.thought = fx.thought; out.push(sysHtml('Je houdt de gedachte vast. ' + SKILLS[fx.thought].name + ' +1 zolang je hem hebt.', 'up')); }
    side();
    return out;
  }

  // ---------- nodes ----------
  function save(id) {
    const all = saves(), lg = log();
    const kids = [...lg.children].slice(-80).map(n => n.outerHTML).join('');
    all[ep.id] = { node: id, st: clone(st), log: kids };
    store.set(KEY, all);
  }
  function enter(id) {
    const node = ep.nodes[id];
    if (!node) { finish(); return; }
    if (node.scene && node.scene !== st.scene) { st.scene = node.scene; st.cp = id; scene(); }
    save(id); // saved before the node's effects: resuming plays this node again
    const lines = (node.say || []).filter(l => test(l[3])).map(lineHtml);
    let d = push(lines);
    d = push(apply(node.fx), d);
    if (st.moed <= 0) { giveUp(d); return; }
    if (node.check) checkUi(node.check, d);
    else if (node.write) writeUi(node.write, d);
    else if (node.choices) choicesUi(node.choices, d);
    else if (node.end) finish(d);
    else if (node.go) showAct('<button type="button" class="btn vh-next" data-go="' + esc(resolve(node.go)) + '">Verder <span class="kbd">Enter</span></button>', d);
  }
  function choicesUi(list, d) {
    const shown = list.map((c, i) => [c, i]).filter(([c]) => test(c.if));
    let n = 0;
    const html = '<ol class="vh-choices">' + shown.map(([c, i]) => {
      const need = c.need && skillNeed(c.need), ok = !c.need || test(c.need);
      if (ok) n++;
      const tag = need ? '<span class="vc-gate sk-' + need[0] + '">[' + SKILLS[need[0]].name + ' ' + need[1] + ']</span> ' : '';
      return '<li><button type="button" class="vh-ch' + (ok ? '' : ' locked') + '"' + (ok ? ' data-ch="' + i + '"' : ' disabled title="Je ' + (need ? SKILLS[need[0]].name : '') + ' is nog te laag"') + '>' +
        (ok ? '<span class="vh-n">' + n + '.</span>' : '<span class="vh-n">-</span>') + '<span class="vh-ct">' + tag + esc(c.t) + (c.en ? '<span class="vl-en">' + esc(c.en) + '</span>' : '') + '</span></button></li>';
    }).join('') + '</ol>';
    showAct(html, d);
  }
  function choose(i) {
    const node = ep.nodes[current()], c = node && node.choices && node.choices[i];
    if (!c) return;
    act().innerHTML = '';
    Sound.tone([520], 0.05, 'triangle', 0.04);
    const lines = [c.plain ? sysHtml(esc(c.t), 'pick') : lineHtml(['jij', c.t, c.en])];
    let d = push(lines);
    const fxLines = apply(c.fx);
    if (fxLines.length) d = push(fxLines, d);
    later(() => enter(resolve(c.go)), RM ? 0 : d * 1000);
  }
  const current = () => (saves()[ep.id] || {}).node;

  // ---------- checks ----------
  const norm = s => String(s || '').toLowerCase().replace(/[.,!?;:"'()]/g, ' ').replace(/\s+/g, ' ').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // accents do not count (geinvesteerd = geïnvesteerd)
  function fills(c) {
    // the full sentences that count: c.full, and q with each accepted answer put in its gaps (one word per gap)
    const gaps = c.q.split('___').length - 1, out = [c.full];
    c.a.forEach(a => { const w = a.split(/\s+/); if (w.length === gaps) { let i = 0; out.push(c.q.replace(/___/g, () => w[i++])); } });
    return out.map(norm);
  }
  function checkUi(c, d) {
    const k = c.skill, avail = Math.min(c.hints.length, lv(k));
    const gaps = /___/.test(c.q);
    const html = '<div class="vc ' + (c.red ? 'vc-red' : 'vc-white') + '">' +
      '<div class="vc-tag">' + (c.red ? 'Rode check' : 'Witte check') + ' · <span class="sk-' + k + '">' + SKILLS[k].name + ' ' + lv(k) + '</span>' + (c.red ? ' · je hebt één kans' : ' · je mag het opnieuw proberen') + '</div>' +
      '<div class="vc-task">' + esc(c.task) + (c.taskEn ? '<span class="vl-en">' + esc(c.taskEn) + '</span>' : '') + '</div>' +
      '<div class="vc-q">' + esc(c.q).replace(/___/g, '<span class="vc-gap"></span>') + (c.cue ? ' <span class="vc-cue">(' + esc(c.cue) + ')</span>' : '') + '</div>' +
      '<form class="vc-row" autocomplete="off"><input class="vc-in" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Je antwoord" placeholder="' + (gaps ? 'Typ de ontbrekende woorden' : 'Typ de zin') + '">' +
      '<button type="submit" class="btn btn-go">Zeg het</button></form>' +
      '<div class="vc-btns"><button type="button" class="btn btn-small btn-ghost" data-vc="hint">Vraag ' + SKILLS[k].name + ' om hulp (<span class="vc-left">' + avail + '</span>)</button></div>' +
      '<div class="vc-help"></div></div>';
    showAct(html, d);
    const box = $('.vc', act()), help = $('.vc-help', box);
    let tries = 0, used = 0, over = false;
    const voice = (t, cls) => { help.insertAdjacentHTML('beforeend', '<p class="vl vl-sk sk-' + k + ' ' + (cls || '') + '"><span class="vw">' + SKILLS[k].name + '</span><span class="vl-nl">' + t + '</span></p>'); };
    $('[data-vc="hint"]', box).onclick = () => {
      if (over) return;
      if (used < avail) { voice(esc(c.hints[used])); used++; $('.vc-left', box).textContent = avail - used; }
      else voice(avail < c.hints.length ? 'Meer weet ik niet. Nog niet. Word eerst beter in ' + SKILLS[k].name.toLowerCase() + '.' : 'Ik heb je alles gegeven wat ik heb.');
      $('.vc-in', box).focus();
    };
    $('form', box).onsubmit = e => {
      e.preventDefault();
      if (over) return;
      const inp = $('.vc-in', box), val = inp.value;
      if (!norm(val)) { inp.focus(); return; }
      const ok = c.a.some(a => norm(a) === norm(val)) || fills(c).includes(norm(val));
      Stats.note('verhaal', {}, ok);
      if (ok) { over = true; resolveCheck(c, true, used); return; }
      tries++;
      Sound.bad();
      box.classList.remove('vc-shake'); void box.offsetWidth; box.classList.add('vc-shake');
      if (c.red || tries >= 2) { over = true; resolveCheck(c, false, used, val); return; }
      voice('Niet helemaal' + (val ? ': "' + esc(val) + '"' : '') + '. ' + (used < c.hints.length ? esc(c.hints[used]) : 'Kijk nog eens goed.') + ' Nog één poging.', 'vc-oops');
      if (used < c.hints.length) { used++; $('.vc-left', box).textContent = Math.max(0, avail - used); }
      inp.select();
    };
  }
  function resolveCheck(c, ok, used, given) {
    const k = c.skill;
    st.checks.n++;
    // what you said: the full sentence, or after a mistake your own words in the gaps
    let said = c.full;
    if (!ok && given) {
      const w = given.trim().split(/\s+/), n = c.q.split('___').length - 1;
      let i = 0;
      said = !n ? given : w.length === n ? c.q.replace(/___/g, () => w[i++]) : c.q.replace('___', given.trim()).replace(/\s*___\s*/g, ' ');
    }
    const lines = [lineHtml(['jij', said])];
    if (ok) {
      st.checks.ok++;
      Sound.good();
      lines.push('<p class="vl vl-sk sk-' + k + '"><span class="vw">' + SKILLS[k].name + '</span><span class="vl-chk">[' + (c.red ? 'Rode check' : 'Witte check') + ': geslaagd]</span><span class="vl-nl">' + esc(c.why) + '</span></p>');
      if (used < 2 && st.sk[k] < MAX_LV) { st.sk[k]++; lines.push(sysHtml(SKILLS[k].name + ' gaat omhoog naar ' + lv(k) + '.', 'up lvl')); later(() => Sound.win(), 300); }
    } else {
      lines.push('<p class="vl vl-sk sk-' + k + ' vl-fail"><span class="vw">' + SKILLS[k].name + '</span><span class="vl-chk">[' + (c.red ? 'Rode check' : 'Witte check') + ': mislukt]</span><span class="vl-nl">' +
        (given ? 'Jij zei: <span class="nee">' + esc(given) + '</span>. ' : '') + 'Het moest zijn: <b>' + esc(c.a[0]) + '</b>. ' + esc(c.why) + '</span></p>');
    }
    let d = push(lines);
    d = push(apply(ok ? c.okFx : c.failFx), d);
    side();
    if (st.moed <= 0) { act().innerHTML = ''; giveUp(d); return; }
    const next = ok ? c.ok : (c.fail || c.ok);
    // after a mistake you get a moment to read the explanation
    if (ok) { act().innerHTML = ''; later(() => enter(next), RM ? 0 : d * 1000); }
    else showAct('<button type="button" class="btn vh-next" data-go="' + esc(next) + '">Verder <span class="kbd">Enter</span></button>', d);
  }

  // ---------- writing ----------
  function writeUi(w, d) {
    const html = '<div class="vc vc-write"><div class="vc-tag">Schrijven · alle stemmen kijken mee</div>' +
      '<div class="vc-task">' + esc(w.task) + (w.taskEn ? '<span class="vl-en">' + esc(w.taskEn) + '</span>' : '') + '</div>' +
      '<ul class="vw-points">' + w.points.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul>' +
      '<div class="vw-words">' + w.words.map((x, i) => '<span class="vw-w" data-w="' + i + '">' + esc(x.w) + '</span>').join('') + '</div>' +
      '<textarea class="vw-text" rows="7" spellcheck="false" autocapitalize="sentences" placeholder="Hoi Anouk, ..."></textarea>' +
      '<div class="vw-meter"><span class="vw-count">0 / ' + w.min + ' woorden</span><button type="button" class="btn btn-go" data-vw="done">Geef het briefje</button></div></div>';
    showAct(html, d);
    const box = $('.vc-write', act()), ta = $('.vw-text', box);
    const count = t => (t.trim().match(/[\p{L}\d'-]+/gu) || []).length;
    const hit = (x, t) => { try { return new RegExp(x.re, 'iu').test(t); } catch (e) { return false; } };
    ta.addEventListener('input', () => {
      const t = ta.value, n = count(t);
      w.words.forEach((x, i) => $('[data-w="' + i + '"]', box).classList.toggle('on', hit(x, t)));
      const c = $('.vw-count', box); c.textContent = n + ' / ' + w.min + ' woorden'; c.classList.toggle('ok', n >= w.min);
    });
    $('[data-vw="done"]', box).onclick = () => {
      const t = ta.value.trim();
      if (!t) { ta.focus(); return; }
      const n = count(t), used = w.words.filter(x => hit(x, t));
      const good = n >= w.min && used.length >= 3;
      Stats.note('verhaal', {}, good);
      st.checks.n++; if (good) st.checks.ok++;
      act().innerHTML = '';
      const lines = ['<p class="vl vl-you vl-letter"><span class="vw">Jij schrijft</span><span class="vl-nl">' + esc(t).replace(/\n/g, '<br>') + '</span></p>',
        sysHtml(n + ' woorden (doel ' + w.min + ') · ' + used.length + ' van ' + w.words.length + ' woorden gebruikt' + (used.length ? ': ' + used.map(x => esc(x.w)).join(', ') : ''), good ? 'up' : 'down')];
      (w.comments ? w.comments(t) : []).forEach(l => lines.push(lineHtml(l)));
      lines.push('<details class="vl vl-model"><summary>Zo had het ook gekund (voorbeeld)</summary><div>' + esc(w.model).replace(/\n/g, '<br>') + '</div></details>');
      if (good && st.sk.register < MAX_LV) { st.sk.register++; lines.push(sysHtml('Register gaat omhoog naar ' + lv('register') + '.', 'up lvl')); }
      side();
      const dd = push(lines);
      showAct('<button type="button" class="btn vh-next" data-go="' + esc(w.go) + '">Verder <span class="kbd">Enter</span></button>', dd);
    };
  }

  // ---------- end, give up ----------
  function giveUp(d) {
    push([sysHtml('Je moed is op.', 'down'), lineHtml(['n', 'Het is te veel. Je gaat naar huis, zet thee en staart naar het plafond. Boven miauwt een kat.', 'It is too much. You go home, make tea and stare at the ceiling. Upstairs a cat meows.'])], d);
    showAct('<button type="button" class="btn vh-next" data-retry="1">Neem een slok thee en probeer het opnieuw</button>', d + STEP * 2);
  }
  function finish(d) {
    const all = saves(); delete all[ep.id]; store.set(KEY, all);
    const done = store.get(DONE, {}); done[ep.id] = { n: ((done[ep.id] || {}).n || 0) + 1, ok: st.checks.ok, of: st.checks.n }; store.set(DONE, done);
    Sound.win();
    showAct('<div class="vh-end"><div class="vc-tag">Einde van aflevering ' + ep.nr + '</div><h3>' + esc(ep.title) + '</h3>' +
      '<p>Checks gehaald: <b>' + st.checks.ok + ' van ' + st.checks.n + '</b> · moed ' + st.moed + ' van ' + MOED + '</p>' +
      '<p class="vh-end-sk">' + Object.keys(SKILLS).map(k => SKILLS[k].name + ' ' + lv(k)).join(' · ') + '</p>' +
      (st.words.length ? '<p class="vh-end-w"><b>Je woordenschrift:</b> ' + st.words.map(w => '<span title="' + esc(w[1]) + '">' + esc(w[0]) + '</span>').join(', ') + '</p>' : '') +
      '<p class="vh-end-tip">Speel nog eens met een andere achtergrond of andere keuzes: je krijgt andere zinnen, andere checks en een ander einde.</p>' +
      '<div class="vh-end-btns"><a class="btn btn-go" href="#/verhaal/' + ep.id + '/nieuw">Opnieuw spelen</a><a class="btn btn-ghost" href="#/">Terug naar de Speelhal</a></div></div>', d || 0);
  }

  // ---------- side panel ----------
  function scene() {
    const sc = ep.scenes[st.scene] || {}, card = $('.vh-scene', root);
    if (!card) return;
    card.className = 'vh-scene sc-' + (st.scene || 'begin');
    card.innerHTML = '<div class="vh-place">' + esc(sc.place || '') + '</div><div class="vh-time">' + esc(sc.time || '') + '</div>';
  }
  function side() {
    const s = $('.vh-stats', root); if (!s) return;
    s.innerHTML = '<div class="vh-moed" title="Moed: als die op is, ga je naar huis">Moed ' + Array.from({ length: MOED }, (_, i) => '<i class="' + (i < st.moed ? 'on' : '') + '"></i>').join('') + '</div>' +
      '<ul class="vh-skills">' + Object.keys(SKILLS).map(k => '<li class="sk-' + k + '" title="' + esc(SKILLS[k].bio) + '"><span>' + SKILLS[k].name + (st.thought === k ? ' <small>+1</small>' : '') + '</span><b>' +
        Array.from({ length: MAX_LV }, (_, i) => '<i class="' + (i < lv(k) ? 'on' : '') + '"></i>').join('') + '</b></li>').join('') + '</ul>' +
      (st.thought ? '<p class="vh-thought">Gedachte: ' + ({ volgorde: '"Tijd vooraan, werkwoord tweede."', voorzetsel: '"Het voorzetsel hoort bij het werkwoord."', register: '"Ken je publiek."' }[st.thought] || '') + '</p>' : '') +
      '<details class="vh-words"' + (st.words.length ? '' : ' hidden') + '><summary>Woordenschrift (' + st.words.length + ')</summary><ul>' + st.words.map(w => '<li><b>' + esc(w[0]) + '</b> ' + esc(w[1]) + '</li>').join('') + '</ul></details>';
  }

  // ---------- shell, start, stop ----------
  const enOn = () => store.get('games.verhaalEn', false);
  function shell() {
    return '<div class="vh' + (enOn() ? ' en-on' : '') + '">' +
      '<aside class="vh-side"><div class="vh-scene"></div><div class="vh-stats"></div></aside>' +
      '<section class="vh-main"><div class="vh-top"><span class="vh-ep">Aflevering ' + ep.nr + ': ' + esc(ep.title) + '</span>' +
      '<button type="button" class="btn btn-small btn-ghost vh-en" aria-pressed="' + enOn() + '">Vertaling ' + (enOn() ? 'aan' : 'uit') + '</button></div>' +
      '<div class="vh-log" aria-live="polite"></div><div class="vh-act"></div>' +
      '<p class="vh-how">Tik op een zin voor de Engelse vertaling. Kies met 1, 2, 3. Je voortgang wordt bewaard.</p></section></div>';
  }
  function start(id, el, fresh) {
    stop();
    ep = EPISODES.find(e => e.id === id);
    if (!ep) return false;
    root = el; live = true;
    const all = saves();
    if (fresh) { delete all[id]; store.set(KEY, all); }
    const sv = !fresh && all[id] && all[id].node && ep.nodes[all[id].node] ? all[id] : null;
    st = sv ? Object.assign(newState(), sv.st) : newState();
    root.innerHTML = shell();
    if (sv && sv.log) {
      log().innerHTML = sv.log + sysHtml('Je gaat verder waar je was.', 'pick');
      log().querySelectorAll('.vl-in').forEach(n => { n.classList.remove('vl-in'); n.style.animationDelay = ''; });
      log().querySelectorAll('details[open]').forEach(n => n.removeAttribute('open'));
    }
    scene(); side();
    enter(sv ? sv.node : ep.start);
    return true;
  }
  function stop() { live = false; timers.forEach(clearTimeout); timers = []; }

  // clicks: choices, Verder, translation
  document.addEventListener('click', e => {
    if (!live || !root || !root.contains(e.target)) return;
    const ch = e.target.closest('[data-ch]'); if (ch) { choose(+ch.dataset.ch); return; }
    const g = e.target.closest('[data-go]'); if (g) { act().innerHTML = ''; enter(g.dataset.go); return; }
    if (e.target.closest('[data-retry]')) { act().innerHTML = ''; st.moed = 2; side(); push([sysHtml('Moed terug naar 2. Je begint opnieuw bij ' + esc((ep.scenes[st.scene] || {}).place || '') + '.', 'up')]); enter(st.cp || ep.start); return; }
    const en = e.target.closest('.vh-en');
    if (en) { const on = !enOn(); store.set('games.verhaalEn', on); $('.vh', root).classList.toggle('en-on', on); en.setAttribute('aria-pressed', on); en.textContent = 'Vertaling ' + (on ? 'aan' : 'uit'); return; }
    const line = e.target.closest('.vh-log .vl');
    if (line && !e.target.closest('button, a, summary')) line.classList.toggle('show-en');
  });
  // keys: 1-9 pick a choice, Enter = Verder
  document.addEventListener('keydown', e => {
    if (!live || !root || root.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (/^[1-9]$/.test(e.key)) {
      const b = act().querySelectorAll('[data-ch]')[+e.key - 1];
      if (b) { e.preventDefault(); b.click(); }
    } else if (e.key === 'Enter' && !e.target.closest('button, a, summary')) {
      const b = $('.vh-next', act()); if (b) { e.preventDefault(); b.click(); }
    }
  });

  // the hub tab
  function panelHtml() {
    const all = saves(), done = store.get(DONE, {});
    return '<div class="hub-test pt-intro"><span><b>Verhaal</b><br>Een detectiveverhaal waarin jouw Nederlands je vaardigheid is. De stemmen in je hoofd (Woordvolgorde, Werkwoord, Voorzetsel, Register, Woordenschat) helpen je, en zitten er soms naast. Kies wat je zegt; op belangrijke momenten typ je de zin zelf. Een witte check mag je opnieuw proberen, een rode check niet.</span></div>' +
      '<ul class="sk-list pt-list">' + EPISODES.map(e => {
        const sv = all[e.id] && all[e.id].node, d = done[e.id];
        return '<li class="pt-row"><div class="pt-txt"><h3>Aflevering ' + e.nr + ': ' + esc(e.title) + ' <span class="pt-who">' + esc(e.ch) + ' · ' + e.mins + ' min</span></h3><p>' + esc(e.sub) + '</p>' +
          (d ? '<p class="vh-done">Uitgespeeld' + (d.n > 1 ? ' (' + d.n + ' keer)' : '') + ' · laatste keer ' + d.ok + ' van ' + d.of + ' checks</p>' : '') + '</div>' +
          '<div class="vh-row-btns">' + (sv ? '<a class="btn btn-go" href="#/verhaal/' + e.id + '">Verder</a><a class="btn btn-small btn-ghost" href="#/verhaal/' + e.id + '/nieuw">Opnieuw</a>'
            : '<a class="btn btn-go" href="#/verhaal/' + e.id + '/nieuw">' + (d ? 'Nog eens' : 'Speel') + '</a>') + '</div></li>';
      }).join('') + '</ul>';
  }

  global.SpeelhalStory = { panelHtml, start, stop };
})(window);
