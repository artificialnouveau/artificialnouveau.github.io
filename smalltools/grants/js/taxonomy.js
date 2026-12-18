// The Grant Desk: Taxonomy tables (from the inlined taxonomy.json), region and category
// membership, type detection, and the date helpers every other module uses.
// Loaded in order by _index.src.html; top-level names are shared between the
// desk scripts as globals.

// The Grant Desk taxonomy: categories, regions, groups and type rules. Declared
// once in taxonomy.json and inlined above (#taxonomy-data) by generate_feed.py,
// which reads the same file. Edit taxonomy.json, never the derived tables here.
const TAXONOMY = JSON.parse(document.getElementById('taxonomy-data').textContent);
const REGION_LABELS = Object.fromEntries(TAXONOMY.regions.map(r => [r.slug, r.label]));
const REGION_CONTAINED_IN = TAXONOMY.regions.filter(r => r.containedIn).map(r => [r.slug, r.containedIn]);
const SUB_REGION_TAGS = TAXONOMY.regions.filter(r => r.subRegionOf).map(r => [r.slug, r.tags]);

// Every region view a grant belongs to. A grant may carry an optional `regions`
// array to sit in several views at once (a Dutch fund is both NL and EU); the
// singular `region` stays the canonical primary and is what the card chip shows.
// Containment (NL is part of Europe) and the tag-driven sub-regions (Germany and
// Switzerland under EU, China-HK-Taiwan under Asia) come from the taxonomy, the
// same rules region_matches() applies to the feeds and SEO pages.
function grantRegions(grant) {
  const out = [];
  if (grant.region) out.push(grant.region);
  if (Array.isArray(grant.regions)) {
    for (const r of grant.regions) if (r && !out.includes(r)) out.push(r);
  }
  for (const [r, parent] of REGION_CONTAINED_IN) {
    if (out.includes(r) && !out.includes(parent)) out.push(parent);
  }
  const tags = grant.tags || [];
  for (const [r, rtags] of SUB_REGION_TAGS) {
    if (rtags.some(t => tags.includes(t)) && !out.includes(r)) out.push(r);
  }
  return out;
}

function parseDate(iso) {
  if (!iso) return null;
  // Normalize the deadline to local midnight so day arithmetic is integer-clean
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}

function daysUntil(date, ref) {
  if (!date) return null;
  // Normalize ref (today) to local midnight too so we compare calendar dates,
  // not wall-clock times. Without this, Math.ceil on a small negative fraction
  // rounds to 0 and a grant that closed late yesterday gets stuck showing as
  // "Due today" instead of moving to the Archive section.
  const refMidnight = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const ms = date.getTime() - refMidnight.getTime();
  return Math.round(ms / 86400000);
}

function formatDate(date) {
  if (!date) return null;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function categorise(grant, today) {
  const deadline = parseDate(grant.deadline);
  if (!deadline) return 'rolling';
  const days = daysUntil(deadline, today);
  if (days < -365) return null;
  if (days < 0) return 'archive';
  if (days <= 30) return 'hot';
  if (days <= 90) return 'new';
  return 'long';
}

function deadlinePill(grant, today) {
  const deadline = parseDate(grant.deadline);
  if (!deadline) return { text: 'Rolling / undated', cls: '' };
  const days = daysUntil(deadline, today);
  const formatted = formatDate(deadline);
  if (days < 0) return { text: `Closed ${formatted}`, cls: 'passed' };
  if (days === 0) return { text: `Due today (${formatted})`, cls: 'urgent' };
  if (days === 1) return { text: `1 day left, ${formatted}`, cls: 'urgent' };
  if (days <= 14) return { text: `${days} days left, ${formatted}`, cls: 'urgent' };
  return { text: `${formatted} (${days}d)`, cls: '' };
}

// 'individuals' covers anyone applying as themselves rather than through a registered
// legal entity, which includes collectives, duos and other unincorporated groups.
// 'organizations' is strictly for calls that require a registered legal entity.
const APPLICANT_LABELS = { individuals: 'Individuals or collectives', organizations: 'Organizations (legal entities)', both: 'Both' };
const TYPE_LABELS = Object.fromEntries(
  [...TAXONOMY.typeRules, TAXONOMY.otherType].map(r => [r.type, r.label]));
// Card tab labels, keyed by detectTypes()[0]. Short forms of TYPE_LABELS; 'other'
// reads as OPEN CALL because an "OTHER" tab tells the reader nothing.
const TAB_TYPE_LABELS = Object.fromEntries(
  [...TAXONOMY.typeRules, TAXONOMY.otherType].map(r => [r.type, r.tab]));

// Every type a grant files under, most significant first. Residency/fellowship
// tags win over a festival mention (e.g. a residency hosted by a festival), but
// festival/conference calls beat prize/grant tags so a festival's competition
// still files under Festivals & Conferences. That order decides the PRIMARY type
// (what the card chip shows); the rest only widen which Type chips it matches,
// so a call that is both a prize and a residency answers to both.
// Tag and title patterns per type, matched most significant first, from the
// taxonomy's typeRules (the feeds build their Grants, Residencies, Fellowships
// and curator slices from the same entries). Titles matter because the intake
// bot's tags are inconsistent ("CFA x IMGN Grant 2026" arrived with no grant-ish
// tag at all). 'publication' sits after 'grant' so a funded writing scheme (e.g.
// Mondriaan Art Media Grant) keeps GRANT as its card tab while still answering
// to the Writing & Publications chip; 'curatorial' sits after grant so a
// curatorial residency or grant keeps that as its card tab. No 'prize' type:
// prizes, awards and competitions were dropped from the desk on 17 Nov 2026.
const TYPE_RULES = TAXONOMY.typeRules.map(r => [r.type, new RegExp(r.tag), new RegExp(r.title)]);
const IGNORED_TYPE_TAGS = TAXONOMY.ignoredTypeTags;

function detectTypes(grant) {
  // 'cash-award' marks that money is attached (residencies and grants carry it
  // too), so it says nothing about type. Tags starting "no-" (no-stipend) state
  // an absence. Same filter as type_tags() in taxonomy.py.
  const tags = (grant.tags || []).map(t => String(t).toLowerCase())
    .filter(t => !IGNORED_TYPE_TAGS.exact.includes(t) && !t.startsWith(IGNORED_TYPE_TAGS.prefix));
  const title = String(grant.title || '').toLowerCase();
  const out = [];
  for (const [type, tagRe, titleRe] of TYPE_RULES) {
    if (tags.some(tag => tagRe.test(tag)) || (titleRe && titleRe.test(title))) {
      if (!out.includes(type)) out.push(type);
    }
  }
  return out.length ? out : ['other'];
}

// Every category view a grant belongs to. Mirrors grantRegions: the singular
// `category` stays canonical (it drives the card chip, the feed category and the
// static SEO page a grant is written into) and an optional `categories` array
// only widens which Category chips and feeds surface it.
// Category slugs the picker knows. Anything else (or a missing category, which
// the intake bot can produce) is normalised to 'other' so it stays filterable
// instead of vanishing from the Category chips.
const KNOWN_GRANT_CATEGORIES = new Set(TAXONOMY.categories.map(c => c.slug));
function grantCategories(grant) {
  const out = [];
  if (grant.category) out.push(grant.category);
  if (Array.isArray(grant.categories)) {
    for (const c of grant.categories) if (c && !out.includes(c)) out.push(c);
  }
  const mapped = [...new Set(out.map(c => KNOWN_GRANT_CATEGORIES.has(c) ? c : 'other'))];
  return mapped.length ? mapped : ['other'];
}
