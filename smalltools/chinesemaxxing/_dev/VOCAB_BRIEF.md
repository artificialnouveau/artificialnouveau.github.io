# Writing HSK vocabulary items

The learner (an adult computational artist living in the Netherlands, speaking-focused, aiming for C2) gets a
Chinese sentence with one gap, its pinyin, the English with the gap's meaning underlined, and a short gloss.
She types the missing word in pinyin. The goal is to cover every official HSK 3.0 word of levels 4 to 9.

Read CONVENTIONS.md (pinyin orthography, sandhi, punctuation) and ENGLISH_MARKS.md (how to mark English) first.

## Input
_dev/vocab/in-NN.json: a list of { zh, hsk, ref_py, ref_en }. ref_py and ref_en come from a dictionary and are
hints only (ref_py spaces every syllable; write the word's pinyin in normal joined form, e.g. jiǎnchá).

## Output
_dev/vocab/out-NN.json: { "items": [ ... ], "skipped": [ { "zh": "...", "why": "..." } ] }
One item per input word, in the same order:

{ "zh": "检查", "py": "jiǎnchá", "en": "check, inspect", "hsk": 4, "topic": "health",
  "ex": "医生说要再{检查}一次。", "expy": "Yīshēng shuō yào zài {jiǎnchá} yí cì.",
  "exen": "The doctor says I need to be {examined} again." }

- zh and hsk exactly as given. py: the word's pinyin with tone marks as used in this sentence.
- en: a short gloss (1 to 4 senses) for the sense used in the sentence first.
- ex: ONE natural, real-life sentence, 8 to 28 characters, with the word exactly once, as {zh}. Spoken or
  everyday written Chinese, the kind a native would really say or write. Varied situations: work, art, tech,
  life in the Netherlands, family, news, health, travel, study, feelings. Avoid repeating the same frame.
- Unambiguous: the sentence plus its English should point to THIS word. If a more common word would fit the gap
  just as well, change the sentence (a collocation only this word takes, or a context that excludes the rival).
- Keep the rest of the sentence easy: mostly words of HSK level <= the target word's level.
- expy: pinyin of the whole sentence, same {gap}, sentence-initial capital, proper nouns capitalised.
- exen: faithful, natural English; wrap exactly the words the gap stands for in {..}.
- topic: one of
  work (jobs, office, careers) · money (business, economy, finance, shopping costs) · tech (technology, internet,
  science, research) · art (art, culture, music, media, literature) · society (politics, law, news, public life)
  · nature (environment, weather, animals, plants) · health (body, illness, sport) · people (family,
  relationships, social life) · feelings (emotions, character, attitudes) · daily (home, food, chores, routines)
  · travel (transport, places, directions) · study (school, learning, language) · actions (general verbs that
  fit no topic) · describe (general adjectives that fit no topic) · little (adverbs, conjunctions,
  prepositions, measure words, time and amount words)
  Use a real topic whenever the word clearly belongs to one; actions/describe/little only for general words.
- Single characters and measure words: use them as they really work (了解 is not 了; 届 as a measure word:
  第三{届}艺术节). Polyphones: use the reading listed for the target sense.
- Skip only entries that cannot make a fair item (proper names, pure bound morphemes, near-duplicates of another
  entry in your list); give a reason. Expect under 3 percent skips.
- No em or en dashes, no "——", no emojis, no semicolons. Chinese punctuation in ex, English punctuation in expy.

## Check
node _dev/validate.mjs --part _dev/vocab/out-NN.json   (run from smalltools/chinesemaxxing)
It must print "all good". It also flags sentences that duplicate existing app content.

## Words that also fit
If a common synonym fits the gap just as naturally and you cannot rule it out without making the sentence
strange, keep the sentence and list the synonym: "also": [{ "zh": "到底", "py": "dàodǐ" }]. The app then tells
the learner that word fits too and asks for the target word, without counting a miss. Use it sparingly; first
try to choose a context only the target word fits. Never list a word with the same toneless pinyin as the answer.

## HSK 7 to 9 (batches in-24 and later)
HSK 3.0 lists levels 7 to 9 as one band. The hsk value you get (7, 8 or 9) is an estimate from word frequency; copy it.
- Many of these words are formal, written or specialised (news, law, economics, science, literature). Use each in
  the register it really lives in: a news sentence, an official notice, a work email, an essay line or, for
  colloquial words (搞笑, 没准, 说真的), casual speech. Do not force a formal word into chat.
- The rest of the sentence may use words up to HSK 6 freely. Keep at most one other word above HSK 6.
- Four-character set phrases: use them as a native would, with a context that makes the meaning clear.
- Some inputs carry "note": "plain form of X儿 (erhua)". Write the item for the plain form (zh as given, no 儿 in
  zh, py or the gap); the sentence should sound right with the plain form.
- Fragments that only live inside a longer word: skip with a reason. Words that are really two listed words
  (受过, 如果说) are fine: test the whole thing.
- Near-duplicates across the band are common (for example two spellings or a word plus its shortened form): if a
  rival would fit the gap, use "also" or a sentence that excludes it.
