"""The Grant Desk taxonomy, loaded from taxonomy.json.

taxonomy.json is the single declaration of categories, regions, region and
category groups and the type rules. This module turns it into the Python
structures the generator and the bots use; the generator inlines the same JSON
into the desk page for its JavaScript, and add.html fetches it. Nothing here
should hard-code a slug: change taxonomy.json instead.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

HERE = Path(__file__).parent
TAXONOMY_FILE = HERE / "taxonomy.json"
RAW = json.loads(TAXONOMY_FILE.read_text(encoding="utf-8"))

# --- Regions -----------------------------------------------------------------
_REGIONS = RAW["regions"]
REGIONS = [r["slug"] for r in _REGIONS]
# Regions a grant may carry as its primary ``region`` (the intake bot and the
# add form offer only these). Sub-regions are tag-driven and never primary.
PRIMARY_REGIONS = [r["slug"] for r in _REGIONS if r.get("primary")]
# Regions the RSS and calendar pickers do not offer (see README for the rule).
FEED_REGIONS_EXCLUDED = {r["slug"] for r in _REGIONS if r.get("feeds") is False}
REGION_GROUPS = {g["slug"]: list(g["members"]) for g in RAW["regionGroups"]}
# Syndication labels (feeds, calendars, overlap note).
REGION_LABELS = {r["slug"]: r["feedLabel"] for r in _REGIONS}
REGION_LABELS.update({g["slug"]: g["label"] for g in RAW["regionGroups"]})
# Static SEO page wording.
REGION_PHRASE = {r["slug"]: r["phrase"] for r in _REGIONS}
REGION_TITLE_TAIL = {r["slug"]: r["titleTail"] for r in _REGIONS}
# Containment: a grant in NL is also in the EU view.
REGION_CONTAINED_IN = {r["slug"]: r["containedIn"] for r in _REGIONS if r.get("containedIn")}
# Tag-driven sub-regions: {slug: (parent region, tags)}.
SUB_REGIONS = {r["slug"]: (r["subRegionOf"], set(r["tags"]))
               for r in _REGIONS if r.get("subRegionOf")}

# --- Categories --------------------------------------------------------------
_CATEGORIES = RAW["categories"]
CATEGORIES = [c["slug"] for c in _CATEGORIES]
CATEGORY_GROUPS = {g["slug"]: list(g["members"]) for g in RAW["categoryGroups"]}
# Groups the subscribe picker deliberately does not offer.
PICKER_EXCLUDED = {g["slug"] for g in RAW["categoryGroups"] if g.get("picker") is False}
CATEGORY_LABELS = {c["slug"]: c["label"] for c in _CATEGORIES}
CATEGORY_LABELS.update({g["slug"]: g["label"] for g in RAW["categoryGroups"]})
# Syndication-only relabels (writers feeds also carry journalism-tagged calls).
SYNDICATION_LABELS = {**CATEGORY_LABELS,
                      **{c["slug"]: c["syndicationLabel"] for c in _CATEGORIES
                         if c.get("syndicationLabel")}}
CATEGORY_TITLE_PHRASE = {c["slug"]: c["titlePhrase"] for c in _CATEGORIES}

# --- Types -------------------------------------------------------------------
# re.ASCII: JavaScript regexes without the u flag treat accented letters as
# non-word characters for \b, so Python must too or the two could disagree.
_RULES = {r["type"]: r for r in RAW["typeRules"]}
FEED_TYPE_RULES = {r["feedType"]: (r["tag"], r["title"]) for r in RAW["typeRules"] if r.get("feedType")}
FEED_TYPE_RES = {t: (re.compile(a, re.ASCII), re.compile(b, re.ASCII))
                 for t, (a, b) in FEED_TYPE_RULES.items()}
CURATOR_TAG_RE = re.compile(_RULES["curatorial"]["tag"], re.ASCII)
CURATOR_TITLE_RE = re.compile(_RULES["curatorial"]["title"], re.ASCII)
OPEN_CALL_TAGS = set(RAW["openCallRule"]["tags"])
OPEN_CALL_TITLE_KEYS = list(RAW["openCallRule"]["titleKeys"])
_IGNORED = RAW["ignoredTypeTags"]


def type_tags(grant):
    """Lowercased tags that may signal a type. ``cash-award`` says money is
    attached, and ``no-`` tags (no-stipend) state an absence: neither is a type."""
    return [t for t in (str(x).lower() for x in (grant.get("tags") or []))
            if t not in _IGNORED["exact"] and not t.startswith(_IGNORED["prefix"])]


def region_matches(grant, region):
    """True when a grant belongs to a region view.

    The singular ``region`` is the canonical primary; an optional ``regions``
    list widens the views it appears in. Containment (NL inside EU) and the
    tag-driven sub-regions (Switzerland and Germany inside EU, China-HK-Taiwan
    inside Asia) come from taxonomy.json. A region group slug
    (``remote-worldwide``) matches when the grant is in any member.

    A region label can be earned by HOST (where the funder sits), ELIGIBILITY
    (where applicants may be based) or CONTAINMENT. Do NOT award ``Worldwide``
    for international activity whose applicants must be local."""
    members = REGION_GROUPS.get(region)
    if members:
        return any(region_matches(grant, m) for m in members)
    own = [grant.get("region")] + list(grant.get("regions") or [])
    if region in own:
        return True
    if any(REGION_CONTAINED_IN.get(r) == region for r in own if r):
        return True
    sub = SUB_REGIONS.get(region)
    return bool(sub) and bool(sub[1] & set(grant.get("tags") or []))


def category_matches(grant, category):
    """True when a grant belongs to a category view (or any member of a group).
    The singular ``category`` is canonical; ``categories`` only widens views."""
    members = CATEGORY_GROUPS.get(category)
    if members:
        return any(category_matches(grant, m) for m in members)
    if grant.get("category") == category:
        return True
    return category in (grant.get("categories") or [])

# Regions the RSS subscribe picker does not offer. Switzerland sits almost
# entirely inside EU (95%) and mostly gave subscribers the same grants twice;
# China-HK-Taiwan sits inside Asia the same way. NL (91% inside EU) was excluded
# for the same reason until 5 Nov 2026, when it came back at her request as a
# home-region feed and calendar (3.5 new calls a week). This is a
# SYNDICATION decision only: the website's region filter, the static SEO pages
# and the calendars all still carry them in full. Since 4 Nov 2026 no feed of
# any kind is built for them. Rule since 4 Nov 2026 (stated in the picker):
# a region gets RSS feeds only if it averages at least 2 new calls a week.
# Africa (0.5), Canada (0.9), Latin America (0.8) and Australia (1.1) fell
# short over 7 Sep - 1 Nov 2026 and were dropped; their calendars stay.
# FEED_REGIONS_EXCLUDED (taxonomy.json: "feeds": false) holds the regions above.

# Remote and Worldwide overlapped by 29 percent (12 shared calls) and read as the
# same promise to a subscriber, so the pickers offer them as ONE box backed by one
# real combined slice, exactly like CATEGORY_GROUPS below. Syndication only: the
# website's region filter and the static SEO pages still carry each region on its
# own, and both members keep their own calendars as compatibility aliases for
# anyone who subscribed before the merge. No member-only feed is built any more
# (4 Nov 2026); the orphan sweep removed them.
_GROUPED_REGION_MEMBERS = {m for ms in REGION_GROUPS.values() for m in ms}
SYNDICATION_REGIONS = REGIONS + list(REGION_GROUPS)
PICKER_REGIONS = [
    r for r in SYNDICATION_REGIONS
    if r not in FEED_REGIONS_EXCLUDED and r not in _GROUPED_REGION_MEMBERS
]
# The calendar picker offers exactly the RSS picker's slices (5 Nov 2026):
# the Africa, Canada, Australia and Latin America calendars, the bare
# Remote/Worldwide/Switzerland/China-HK-Taiwan calendars and the single-category
# ones were retired (served empty until 5 Dec 2026, then deleted).
CAL_PICKER_REGIONS = PICKER_REGIONS
# "curator" was a category until 19 Nov 2026; it is now an opportunity type
# (see OPPORTUNITY_TYPES), because curating is a kind of call, not a discipline.

# Two of the subscribe-picker checkboxes bundle a pair of categories under one
# label. Without a real combined slice, one ticked box produced TWO feed URLs
# (one per member), which is not what "one option, one feed" should mean. These
# groups get their own feeds and calendars so each checkbox maps to exactly one
# file. They are syndication-only: static SEO pages stay on the canonical
# single categories so the group slugs never become indexable duplicate pages.
# CATEGORY_GROUPS comes from taxonomy.json.
SYNDICATION_CATEGORIES = CATEGORIES + list(CATEGORY_GROUPS)

# What the subscribe picker actually offers as tickboxes: the grouped slugs plus
# the singles no group absorbed. Overlap reporting must use THIS list, not
# SYNDICATION_CATEGORIES, or it reports group-vs-member containment that no user
# can ever tick (ai-tech always contains all of ai).
_GROUPED_MEMBERS = {m for ms in CATEGORY_GROUPS.values() for m in ms}
# Categories the picker deliberately does not offer despite being ungrouped.
# Being ungrouped is not the same as being offered; without this the derivation
# below hands every loose single a checkbox automatically.
#   design-games - 40% of it sits inside the media group; too thin to earn a row
#   ("picker": false in taxonomy.json). Group slugs are filtered too.
PICKER_CATEGORIES = [
    c for c in SYNDICATION_CATEGORIES
    if c not in _GROUPED_MEMBERS and c not in PICKER_EXCLUDED
]


def picker_region(region):
    """Nearest region the feed picker offers (Switzerland and Germany sit in
    Europe, China-HK-Taiwan in Asia, Remote and Worldwide in the merged box)."""
    if region is None or region in PICKER_REGIONS:
        return region
    for group, members in REGION_GROUPS.items():
        if region in members:
            return group
    # A tag-driven sub-region falls back to its parent. Africa, Canada, Latin
    # America and Australia have no feed of their own: their pages offer the
    # all-grants feed.
    parent = SUB_REGIONS.get(region, (None,))[0]
    return parent if parent in PICKER_REGIONS else None


def picker_category(category):
    """Nearest category the feed picker offers: a merged single maps to its group;
    an unoffered one (design, game) falls back to all categories."""
    if category is None or category in PICKER_CATEGORIES:
        return category
    for group, members in CATEGORY_GROUPS.items():
        if category in members and group in PICKER_CATEGORIES:
            return group
    return None


# Syndication-only widening (4 Nov 2026): the Writers feed and calendar became
# "Journalism & Writers" and also carry journalism-tagged calls, most of which
# are filed under "research". Slug and URLs stay "writers" so subscriptions
# keep working; the website's own category filter and SEO pages are unchanged.
# The relabel is "syndicationLabel" in taxonomy.json (SYNDICATION_LABELS).
def syndication_category_matches(grant, category):
    if category_matches(grant, category):
        return True
    if category == "writers":
        return any("journalism" in str(t).lower() for t in (grant.get("tags") or []))
    return False


def filter_grants(grants, region, category=None, opp_type=None):
    out = []
    for g in grants:
        if opp_type and not type_matches(g, opp_type):
            continue
        if category and not syndication_category_matches(g, category):
            continue
        if region and not region_matches(g, region):
            continue
        out.append(g)
    return out

# --- Opportunity-type axis ---------------------------------------------------
# A third landing-page axis alongside region and category. Discipline ("arts")
# and place ("eu") together still miss how people actually search: "artist
# residencies in europe" and "art fellowships" are much higher-volume queries
# than either axis expresses. Matching is precision-first - an explicit tag, or
# the word in the title. Nothing is inferred from descriptions, because a
# description that merely mentions a residency does not make the entry one.
# "prizes" was a type until 17 Nov 2026, when prize, award and competition
# entries were dropped from the desk; its pages, feeds and calendars are swept.
# "curator" (a category until 19 Nov 2026) keeps its singular slug so the old
# category pages (curator/, curator-eu/ ...) stay at the same URLs.
OPPORTUNITY_TYPES = ["residencies", "fellowships", "open-calls", "curator"]

# What the subscribe picker offers and what type-sliced feeds are built for.
# Deliberately NOT the same list as OPPORTUNITY_TYPES: "grants" is a feed/picker
# type only, and "open-calls" stays a static SEO page but is dropped from the
# picker, because as a type it mostly restated categories people already filter.
FEED_TYPES = ["grants", "residencies", "fellowships"]

# Type rules for the feed/picker types (FEED_TYPE_RULES), the curator SEO type
# (CURATOR_TAG_RE / CURATOR_TITLE_RE) and the site's TYPE_RULES all come from
# the typeRules list in taxonomy.json, so a call the site labels "Grant" is in
# the Grants feed and calendar too. Each rule is (tag regex, title regex),
# searched in lowercase; tags starting "no-" and the cash-award tag say nothing
# about type and are ignored (type_tags). Every rule matches whole words (tags
# split on hyphens): "Funded residency", "Grantham" and "Immigrant" are not
# grants, "monaco-presidency" is not a residency. "stipend" and "fonds" match
# inside words for German and Dutch compounds (Arbeitsstipendium,
# Stimuleringsfonds).

# "open-calls" is a static SEO page type only (not in the picker); its exact-tag
# and title-phrase rule is "openCallRule" in taxonomy.json.

OPPORTUNITY_TYPE_TITLE_PHRASE = {
    "grants": "Grants",
    "residencies": "Artist Residencies",
    "fellowships": "Fellowships",
    "open-calls": "Open Calls",
    "curator": "Curatorial Opportunities",
}

OPPORTUNITY_TYPE_PHRASE = {
    "grants": "grants and funds",
    "residencies": "funded artist residencies",
    "fellowships": "fellowships",
    "open-calls": "open calls",
    "curator": "curatorial calls, residencies and fellowships",
}


def type_matches(grant, opp_type):
    if not opp_type:
        return True
    tags = type_tags(grant)
    title = str(grant.get("title") or "").lower()
    if opp_type == "open-calls":
        return bool(set(tags) & OPEN_CALL_TAGS) or any(k in title for k in OPEN_CALL_TITLE_KEYS)
    if opp_type == "curator":
        return any(CURATOR_TAG_RE.search(t) for t in tags) or bool(CURATOR_TITLE_RE.search(title))
    tag_re, title_re = FEED_TYPE_RES[opp_type]
    return any(tag_re.search(t) for t in tags) or bool(title_re.search(title))
