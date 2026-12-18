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
