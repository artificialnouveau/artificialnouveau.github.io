// The Grant Desk: Amount, applicant, career and duration parsing behind the filter facets.
// Loaded in order by _index.src.html; top-level names are shared between the
// desk scripts as globals.

// Every applicant-facing figure in an amount string, pool/total figures excluded.
function parseAmountValues(amountStr) {
  if (!amountStr) return [];
  let s = String(amountStr);
  // Only count a number as money if it sits next to a currency marker. This avoids
  // mis-reading text like "1.5 million photographs" or "10x18m warehouse" as an amount.
  const CUR = '(?:US\\$|A\\$|C\\$|NZ\\$|HK\\$|S\\$|R\\$|\\$|€|£|¥|₹|USD|EUR|GBP|AUD|CAD|NZD|RMB|CNY|JPY|CHF|SEK|NOK|DKK|ZAR|INR|SGD|HKD|euros?|dollars?|pounds?)';
  const NUM = '(\\d[\\d.,\\u202f\\u00a0]*\\d|\\d)';
  // A scale word/letter, but only when it is a standalone token (not the start of
  // "million photographs", "maximum", "monthly", "metre", etc.).
  const SCALE = '\\s*((?:million|thousand|billion|mn|bn|k|m)(?![a-z]))?';
  const reBefore = new RegExp(CUR + '\\s*' + NUM + SCALE, 'gi');
  const reAfter = new RegExp(NUM + SCALE + '\\s*' + CUR, 'gi');
  // "INR 300,000 (around USD 3,400 / EUR 2,950)" is ONE award written in three
  // currencies, not three figures. Collapse the native-figure-plus-conversion
  // unit to a single figure, preferring the USD one because the filter bands are
  // USD-denominated: without this an INR 300,000 (~$3.4K) award banded as
  // $100K-$1M and never surfaced under "Under $5K".
  const CONV_HEAD = '(?:around|approx\\.?|approximately|roughly|circa|ca\\.|about|~|=)';
  const reConv = new RegExp(
    CUR + '\\s*' + NUM + SCALE + '[\\s,]*\\(\\s*' + CONV_HEAD + '?\\s*[^)]*\\)', 'gi');
  s = s.replace(reConv, function (m) {
    const usd = m.match(new RegExp('\\((?:[^)]*?)(?:US\\$|USD|\\$)\\s*' + NUM + SCALE, 'i'));
    if (usd) return ' USD ' + usd[1] + ' ' + (usd[2] || '') + ' ';
    // No USD conversion inside: keep the native figure, drop the parenthetical.
    return m.replace(/\([^)]*\)\s*$/, ' ');
  });
  // Exclude figures that describe a TOTAL POOL rather than what one applicant gets,
  // so "overall budget €1,850,000" or "$5M total pool" don't outrank the real award.
  // A qualifier phrase precedes its figure ("round budget €X"); a tag follows it ("$X total").
  const POOL_BEFORE = /(overall|total|combined|aggregate|programme|program|scheme|annual|round)\s+(?:\w+\s+){0,2}(budget|pool|allocation|envelope|amount)[\s~:()\-]*$|(total fund|total pool|overall pool)[\s~:()\-]*$/i;
  const TRAIL = /^[\s)\-–—:;,]*\b(total|pot|pool)\b/i;
  const POOL_AFTER = /\btotal\b(\s+\w+){0,2}\s+(budget|pool)|total pool|across\s+(all\s+|~?\s*\d[\d,\s]*\s+)?(categor|project|grant|award|fellow|recipient|particip|selected)|shared (across|among|between)|spread across/i;
  const CURFIND = /US\$|A\$|C\$|\$|€|£|¥|₹|\b(?:USD|EUR|GBP|AUD|CAD|NZD|RMB|CNY|JPY|CHF|SEK|NOK|DKK|ZAR|INR|SGD|HKD)\b/i;

  function toNum(rawIn, scaleIn) {
    let raw = String(rawIn).replace(/[  \s]/g, '');
    let num;
    if (/^\d{1,3}([,.]\d{3})+$/.test(raw)) {
      num = parseFloat(raw.replace(/[,.]/g, ''));      // thousand-grouped: 1,000,000 or 1.000.000
    } else if (/^\d+[,.]\d{1,2}$/.test(raw)) {
      num = parseFloat(raw.replace(',', '.'));         // decimal: 1.5 or 1,5
    } else {
      num = parseFloat(raw.replace(/,/g, ''));
    }
    const sc = (scaleIn || '').toLowerCase();
    if (sc === 'k') num *= 1e3;
    else if (sc === 'thousand') num *= 1e3;
    else if (sc === 'm' || sc === 'mn' || sc === 'million') num *= 1e6;
    else if (sc === 'bn' || sc === 'billion') num *= 1e9;
    return num;
  }

  function collect(re) {
    const out = [];
    let m;
    while ((m = re.exec(s)) !== null) {
      const n = toNum(m[1], m[2]);
      if (isNaN(n) || n <= 0) continue;
      const e = m.index + m[0].length;
      const before = s.slice(Math.max(0, m.index - 40), m.index);
      // Look forward only within the same clause, and stop at the next currency figure
      // (any pool phrase past it belongs to that other amount, not this one).
      let after = s.slice(e, e + 40).split(/[.;]\s/)[0];
      const ci = after.search(CURFIND);
      const afterOwn = ci >= 0 ? after.slice(0, ci) : after;
      const pool = POOL_BEFORE.test(before) || TRAIL.test(afterOwn) || POOL_AFTER.test(afterOwn);
      out.push({ n: n, pool: pool });
    }
    return out;
  }

  const all = collect(reBefore).concat(collect(reAfter));
  const applicant = all.filter(x => !x.pool).map(x => x.n);
  if (applicant.length) return applicant;
  // If every figure looked like a pool, fall back to them so the grant is not lost.
  return all.map(x => x.n);
}

function amountTierOf(num) {
  if (num < 5000) return 'under-5k';
  if (num < 25000) return '5k-25k';
  if (num < 100000) return '25k-100k';
  if (num < 1000000) return '100k-1m';
  return '1m-plus';
}

// Every amount band a grant spans. A scheme paying EUR 15,000 to individuals and
// EUR 125,000 to producers genuinely belongs in three bands, and filtering to
// "$5K to $25K" should surface it rather than hiding it behind its top figure.
function detectAmountTiers(grant) {
  const vals = parseAmountValues(grant.amount);
  if (!vals.length) return ['in-kind'];
  const out = [];
  for (const n of vals) {
    const t = amountTierOf(n);
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

function detectApplicant(grant) {
  const v = String(grant.applicant || '').toLowerCase();
  if (v === 'individuals' || v === 'organizations') return v;
  return 'both';
}

// Career labels: the stored career value plus an extra 'age-capped' label when
// the call has a maximum applicant age, so "Has age cap" works as its own chip.
function detectCareerLabels(grant) {
  const out = [grant.career || 'unknown'];
  if (grant.ageCap) out.push('age-capped');
  return out;
}

// Duration buckets, derived from the freetext `duration` field. A range like
// "2 to 6 months" genuinely spans two buckets, so this is multi-label like the
// amount tiers. Unparseable text ("Per project", "varies") is 'unknown'.
const DURATION_WORD_NUMS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const DURATION_BUCKET_ORDER = ['short', 'medium', 'long', 'multiyear'];
// Buckets for a day count. "One year" / "12 months" sits exactly on the
// long/multiyear boundary, so anything close to a year matches both chips.
function durationBucketsOf(days) {
  if (days >= 350 && days <= 380) return ['long', 'multiyear'];
  if (days < 30) return ['short'];
  if (days <= 92) return ['medium'];
  if (days < 350) return ['long'];
  return ['multiyear'];
}
function detectDurationBuckets(grant) {
  const text = String(grant.duration || '').toLowerCase();
  if (!text) return ['unknown'];
  const unitDays = { day: 1, week: 7, month: 30, year: 365 };
  const out = [];
  const numOf = (raw) => DURATION_WORD_NUMS[raw] !== undefined ? DURATION_WORD_NUMS[raw] : parseFloat(raw.replace(',', '.'));
  const addDays = (d) => {
    for (const b of durationBucketsOf(d)) if (!out.includes(b)) out.push(b);
  };
  // Lead times and admin turnaround are not durations: "three-month processing
  // period", "apply at least 20 weeks before", "25 days annual leave".
  const badBefore = /(process|decision|turnaround|notice|apply|at least|no later than|report due)[^.;]{0,24}$/;
  const badAfter = /^s?['’]?\s*(?:processing|notice|before|prior|in advance|annual leave|leave|office)/;
  const isAdmin = (start, end) =>
    badBefore.test(text.slice(Math.max(0, start - 30), start)) || badAfter.test(text.slice(end));
  const NUM = '(\\d+(?:[.,]\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
  // Ranges first ("2 to 6 months", "one month to four years"): every bucket
  // between the endpoints counts, not just the endpoints themselves.
  const UNIT = '(day|week|month|year)';
  // Two range shapes: "2 to 6 months" and "one month to four years".
  const rangeRes = [
    new RegExp(NUM + '\\s*(?:-|–|to|through)\\s*' + NUM + '[\\s-]*' + UNIT, 'g'),
    new RegExp(NUM + '[\\s-]*' + UNIT + 's?\\s*(?:-|–|to|through)\\s*' + NUM + '[\\s-]*' + UNIT, 'g'),
  ];
  let m;
  const consumed = [];
  const addRange = (a, b) => {
    if (isNaN(a) || isNaN(b)) return;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const loIdx = DURATION_BUCKET_ORDER.indexOf(durationBucketsOf(lo)[0]);
    const hiBuckets = durationBucketsOf(hi);
    const hiIdx = DURATION_BUCKET_ORDER.indexOf(hiBuckets[hiBuckets.length - 1]);
    for (let i = loIdx; i <= hiIdx; i++) {
      if (!out.includes(DURATION_BUCKET_ORDER[i])) out.push(DURATION_BUCKET_ORDER[i]);
    }
  };
  for (const rangeRe of [rangeRes[1], rangeRes[0]]) {
    while ((m = rangeRe.exec(text)) !== null) {
      if (consumed.some(([a, b]) => m.index >= a && m.index < b)) continue;
      consumed.push([m.index, rangeRe.lastIndex]);
      if (isAdmin(m.index, rangeRe.lastIndex)) continue;
      if (m.length === 5) {
        addRange(numOf(m[1]) * unitDays[m[2]], numOf(m[3]) * unitDays[m[4]]);
      } else {
        addRange(numOf(m[1]) * unitDays[m[3]], numOf(m[2]) * unitDays[m[3]]);
      }
    }
  }
  const re = new RegExp(NUM + '[\\s-]*(day|week|month|year)', 'g');
  while ((m = re.exec(text)) !== null) {
    const idx = m.index;
    if (consumed.some(([a, b]) => idx >= a && idx < b)) continue;
    // "2 days per week" is a cadence, not a duration.
    if (/^s?\s*(?:per|a|each)\b/.test(text.slice(re.lastIndex))) continue;
    if (isAdmin(idx, re.lastIndex)) continue;
    const n = numOf(m[1]);
    if (!n || isNaN(n)) continue;
    addDays(n * unitDays[m[2]]);
  }
  return out.length ? out : ['unknown'];
}
