# Marking the English of a gap

The learner sees a Chinese sentence with a gap and its English translation, and types the gap.
The English must show exactly which words the gap stands for, so they know how much to translate.

Rule: in the English field, wrap the words that translate the gapped Chinese in {curly braces}.

- Wrap only what the gap covers. 周末我帮姐姐照顾{孩子}。 -> "At weekends I help my sister look after her {kids}."
  "her" is not in the gap, so it stays outside.
- If the English cannot be split cleanly, reword it minimally so it can, keeping it natural and faithful.
  Never change the Chinese, the pinyin, hsk or any other field.
- Several gaps: one {span} per gap where each has an English counterpart. Gapped words with no English
  counterpart (把, 了, 的, measure words, 被 marker) get no mark of their own; mark the words that do map.
- Every English field of a gapped sentence gets at least one {span}. For 了/过/着 particle items, wrap the
  verb phrase whose aspect is tested: "I {bought} a new bike yesterday."
- Collocations (ex has {verb} and [object]): in exen wrap the verb's English in {} and the object's in [].
  If English fuses them ("make a decision" for 做决定 is fine to split: {make} a [decision]), split; if truly
  inseparable, wrap the whole phrase in {}.
- Synonyms: the ex has the plain word in {}; wrap its English in exen.
- No other braces or brackets in English text. No em dashes, no semicolons joining clauses, no emojis.

Formatting: edit each English value by exact string replacement in the file text, so the rest of the
file keeps its layout byte for byte. Do not reserialize the whole file unless JSON.stringify(d, null, 2)
reproduces it exactly (check with git diff that only English lines changed).
