# Chinesemaxxing data conventions (read before writing any data file)

Learner: an artist / AI engineer living in the Netherlands, Chinese around B1 to B2, aiming at C2.
Levels use the current HSK standard (HSK 3.0, levels 1 to 9) in an integer field "hsk":
1-3 elementary, 4-6 intermediate (about B1 to B2), 7-9 advanced (about C1 to C2).
Chengyu, formal written register (书面语) and advanced connectors are usually 7 to 9. Good pronunciation, understands a lot, struggles to FIND words while speaking.
Content is for speaking confidence: natural spoken Mandarin, not textbook-stiff, not literary.
Write it natively in Chinese (do not translate Dutch or English sentences word for word).
Themes to favour: work, tech and AI, art, daily life in the Netherlands (cycling, rain, housing,
bureaucracy, Dutch directness), family, news and society, health, feelings.

Formatting rules (the validator enforces most of them):
- zh: Simplified Chinese, full-width Chinese punctuation (，。？！：、). Ellipsis "……" only where a schema says so.
- py: Hanyu Pinyin with tone marks (ā á ǎ à, ü with marks ǖ ǘ ǚ ǜ), neutral tone unmarked.
  Join words per standard orthography (Zhōngwén, gōngzuò, wǒmen). Separate words with spaces.
  ASCII punctuation in pinyin (, . ? !). Capitalise the first word of a sentence and proper names.
  Mark the spoken tone sandhi of 不 and 一 (bú shì, bù hǎo, yídìng, yìqǐ, yí gè), but write
  third-tone sandhi in citation form (nǐ hǎo, not ní hǎo).
  Apostrophe before a/e/o-initial syllables inside a word (Xī'ān, nǚ'ér, jī'è).
- The number of hanzi must equal the number of pinyin syllables. So: no erhua (write 一点 yìdiǎn,
  not 一点儿), no Arabic digits unless the pinyin has the same digits, Latin acronyms like AI
  written in capitals in BOTH zh and py.
- Gaps: {...} in zh and the same gaps, in the same order, in py.
- en: natural English.
- NEVER use em dashes or en dashes (no "—", "–", "——") anywhere, also not in English. No emojis.
- Chinese dashes: never "——". In 歇后语 use a comma between the two halves.
- Validate with: node smalltools/chinesemaxxing/_dev/validate.mjs <file.json>
  (run from the repo root /Users/ahnjili_harmony/Documents/GitHub/artificialnouveau.github.io)
  Fix every problem until it prints "all good" for your files.
- Tones: double-check every tone mark. Common traps: 觉得 juéde, 认为 rènwéi, 意思 yìsi, 东西 dōngxi,
  事情 shìqing, 时候 shíhou, 知道 zhīdào, 已经 yǐjīng, 应该 yīnggāi, 习惯 xíguàn, 问题 wèntí,
  比较 bǐjiào, 关系 guānxi, 地方 dìfang, 喜欢 xǐhuan, 休息 xiūxi, 朋友 péngyou, 告诉 gàosu.
