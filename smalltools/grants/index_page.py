"""The desk page: renders index.html from the hand-edited _index.src.html,
filling in the JSON-LD, the overlap note and the inlined taxonomy.
"""
from __future__ import annotations

import hashlib
import json
import re
from datetime import date, timedelta
from xml.sax.saxutils import escape

from feeds import HERE, OVERLAP_WEEKS, added_date
from seo_pages import (GRANTS_BASE_PATH, SITE_ROOT_URL, filter_active, itemlist_jsonld,
                       sort_by_deadline, website_jsonld)
from taxonomy import (FEED_TYPES, OPPORTUNITY_TYPE_TITLE_PHRASE, PICKER_CATEGORIES,
                      PICKER_REGIONS, REGION_LABELS, SYNDICATION_LABELS, region_matches,
                      syndication_category_matches, type_matches)
from taxonomy import RAW as TAXONOMY_RAW


# Overlap note ---------------------------------------------------------------
# A grant can legitimately sit in several regions (the optional `regions` array),
# several categories (the optional `categories` array), and match several types
# (type matching is tag- and title-driven). So ticking two boxes can surface the
# same grant twice. Rather than hand-maintain a list of "watch out for EU and
# NL", the note is COMPUTED from the live data each build. It counts what the
# feeds carry: feed-eligible grants added in the last OVERLAP_WEEKS weeks
# (a feed's window), not the whole archive.
# ONE threshold for both the asterisks on the checkboxes and the explanatory
# note, so the two can never disagree. Running two different bars meant the note
# listed pairs that carried no star, which just read as a bug to anyone looking
# at the panel. A pair qualifies when it covers this much of the smaller side.
OVERLAP_SHARE = 0.25


def heavy_overlap_pairs(grants):
    """Pairs where the smaller filter is largely swallowed by the larger one.

    Returned per axis with the picker's own values (lowercased for regions, which
    the markup writes in lowercase) so the subscribe picker can mark the exact
    checkboxes involved without duplicating any of this logic client-side."""
    import itertools
    axes = [
        ("regions", PICKER_REGIONS, region_matches,
         {r: REGION_LABELS.get(r, r) for r in PICKER_REGIONS}, True),
        ("categories", PICKER_CATEGORIES, syndication_category_matches,
         {c: SYNDICATION_LABELS.get(c, c) for c in PICKER_CATEGORIES}, False),
        ("types", FEED_TYPES, type_matches,
         {t: OPPORTUNITY_TYPE_TITLE_PHRASE.get(t, t) for t in FEED_TYPES}, False),
    ]
    out = []
    for axis, keys, matcher, labels, lower in axes:
        sets = {k: {g.get("id") for g in grants if matcher(g, k)} for k in keys}
        for a, b in itertools.combinations(keys, 2):
            shared = len(sets[a] & sets[b])
            if not shared:
                continue
            small, big = (a, b) if len(sets[a]) <= len(sets[b]) else (b, a)
            share = shared / len(sets[small])
            if share < OVERLAP_SHARE:
                continue
            out.append({
                "axis": axis,
                "a": small.lower() if lower else small,
                "b": big.lower() if lower else big,
                "aLabel": labels[small],
                "bLabel": labels[big],
                "shared": shared,
                "share": round(share, 3),
            })
    out.sort(key=lambda r: -r["share"])
    return out


def overlap_sample(grants, today):
    """Feed-eligible grants (not opted out) added within OVERLAP_WEEKS weeks."""
    since = today - timedelta(weeks=OVERLAP_WEEKS)
    return [g for g in grants
            if g.get("feed") is not False and (added_date(g) or date.min) >= since]


def build_overlap_note(grants):
    """Explain the asterisks. Renders exactly the pairs heavy_overlap_pairs()
    marks, so the prose and the checkbox markers are the same list by
    construction. Emits nothing at all when no pair qualifies."""
    rows = heavy_overlap_pairs(grants)
    if not rows:
        return "<!-- BEGIN_OVERLAP_NOTE --><!-- END_OVERLAP_NOTE -->"

    axis_titles = {"regions": "Regions", "categories": "Categories", "types": "Types"}
    blocks = []
    for axis in ("regions", "categories", "types"):
        in_axis = [r for r in rows if r["axis"] == axis]
        if not in_axis:
            continue
        items = "".join(
            f"<li><strong>{escape(r['aLabel'])}</strong> and "
            f"<strong>{escape(r['bLabel'])}</strong>: {r['shared']} shared</li>"
            for r in in_axis
        )
        blocks.append(
            f'<p class="overlap-axis">{escape(axis_titles[axis])}</p><ul>{items}</ul>'
        )

    # The star data ships INLINE, in the same injected block as the prose. It used
    # to be fetched from feeds-manifest.json, which meant the HTML and the JSON
    # cached independently: a browser could hold fresh markup saying "some filters
    # are marked *" next to a stale manifest that produced no stars at all. Same
    # payload, same response, so they cannot disagree.
    payload = json.dumps(rows, separators=(",", ":"))
    return (
        "<!-- BEGIN_OVERLAP_NOTE -->\n"
        f'<script type="application/json" id="overlap-data">{payload}</script>\n'
        '<details class="overlap-note">\n'
        "<summary>Why some filters are marked *</summary>\n"
        "<p>A single grant can sit in more than one region, category or type, so two "
        "filters can hand you the same call twice. The pairs below overlap enough to "
        "be worth flagging, and every filter involved carries an asterisk above. "
        f"Counted over the grants added in the last {OVERLAP_WEEKS} weeks.</p>\n"
        + "\n".join(blocks)
        + "\n</details>\n"
        "<!-- END_OVERLAP_NOTE -->"
    )


# The desk page is rendered from a hand-edited template: everything except the
# marked blocks below (JSON-LD, the overlap note and the inlined taxonomy) is
# edited in _index.src.html, never in the generated index.html.
INDEX_TEMPLATE = "_index.src.html"


_ASSET_RE = re.compile(r'((?:src|href)="(/(?:smalltools/grants/(?:js|css)|assets/js)/[\w.-]+\.(?:js|css)))"')


def version_assets(html):
    """Append ?v=<content hash> to the desk's own scripts and stylesheet, so a
    deploy never pairs fresh HTML with a browser's cached older scripts."""
    def tag(m):
        path = HERE.parent.parent / m.group(2).lstrip("/")
        if not path.exists():
            return m.group(0)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()[:10]
        return f'{m.group(1)}?v={digest}"'
    return _ASSET_RE.sub(tag, html)


def inject_into_main_index(grants, today):
    index_path = HERE / "index.html"
    text = (HERE / INDEX_TEMPLATE).read_text(encoding="utf-8")

    active = sort_by_deadline(filter_active(grants, today))
    page_url = SITE_ROOT_URL + GRANTS_BASE_PATH
    itemlist = itemlist_jsonld(active, page_url, "The Grant Desk")
    website = website_jsonld()

    jsonld_block = (
        "<!-- BEGIN_JSONLD -->\n"
        f'<script type="application/ld+json">\n{website}\n</script>\n'
        f'<script type="application/ld+json">\n{itemlist}\n</script>\n'
        "<!-- END_JSONLD -->"
    )
    text = re.sub(
        r"<!-- BEGIN_JSONLD -->.*?<!-- END_JSONLD -->",
        lambda m: jsonld_block,
        text,
        flags=re.DOTALL,
    )
    # The taxonomy ships inline so the page's filters need no extra request.
    taxonomy_block = (
        "<!-- BEGIN_TAXONOMY -->\n"
        '<script type="application/json" id="taxonomy-data">'
        + json.dumps(TAXONOMY_RAW, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
        + "</script>\n<!-- END_TAXONOMY -->"
    )
    text = re.sub(
        r"<!-- BEGIN_TAXONOMY -->.*?<!-- END_TAXONOMY -->",
        lambda m: taxonomy_block,
        text,
        flags=re.DOTALL,
    )
    overlap_block = build_overlap_note(overlap_sample(grants, today))
    text = re.sub(
        r"<!-- BEGIN_OVERLAP_NOTE -->.*?<!-- END_OVERLAP_NOTE -->",
        lambda m: overlap_block,
        text,
        flags=re.DOTALL,
    )

    index_path.write_text(version_assets(text), encoding="utf-8")
