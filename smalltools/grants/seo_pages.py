"""Static SEO landing pages of The Grant Desk (region, category, type and
country slices), their JSON-LD, embed.json, and what the desk contributes to
the site-root sitemap.xml and llms.txt (scripts/build_site_index.py).
"""
from __future__ import annotations

import json
import re
from datetime import date, datetime, timezone

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # smalltools/, for _desk_common
from _desk_common import parse_date
from feeds import DAILY_FEED, HERE, PAGE_URL, TITLE, deadline_label, feed_filename, with_utm
from ics import calendar_filename
from taxonomy import (CATEGORIES, CATEGORY_TITLE_PHRASE, FEED_TYPES, OPPORTUNITY_TYPE_PHRASE,
                      OPPORTUNITY_TYPE_TITLE_PHRASE, OPPORTUNITY_TYPES, REGION_PHRASE,
                      REGION_TITLE_TAIL, REGIONS, category_matches, picker_category,
                      picker_region, region_matches, type_matches)


SITE_ROOT_URL = "https://www.artificialnouveau.com/"
GRANTS_BASE_PATH = "smalltools/grants/"

# --- Country axis ------------------------------------------------------------
# Country pages catch the highest-volume long-tail query shape in this space
# ("artist residencies in germany"), which the coarse EU/Asia/Africa regions
# cannot serve. Matched on the `location` field ONLY - that field says where the
# opportunity happens, which is exactly what those searches mean - and gated on
# the parent region (or Worldwide) so that "Athens, Georgia" and "New Mexico"
# cannot land on the Greece and Mexico pages. Keys are matched on word
# boundaries. A country only gets a page once it clears MIN_GRANTS_FOR_COUNTRY
# active entries, so thin pages are never emitted.
COUNTRIES = {
    "germany": ("Germany", "EU", ["germany", "berlin", "munich", "hamburg", "cologne",
                                  "leipzig", "frankfurt", "karlsruhe", "stuttgart", "dresden"]),
    "france": ("France", "EU", ["france", "paris", "marseille", "lyon", "nantes", "bordeaux"]),
    "spain": ("Spain", "EU", ["spain", "madrid", "barcelona", "valencia", "bilbao"]),
    "belgium": ("Belgium", "EU", ["belgium", "brussels", "ghent", "antwerp", "liege"]),
    "italy": ("Italy", "EU", ["italy", "rome", "milan", "venice", "florence", "turin",
                              "bologna", "naples"]),
    "austria": ("Austria", "EU", ["austria", "vienna", "linz", "graz", "salzburg"]),
    "greece": ("Greece", "EU", ["greece", "athens", "thessaloniki"]),
    "norway": ("Norway", "EU", ["norway", "oslo", "bergen", "tromso"]),
    "denmark": ("Denmark", "EU", ["denmark", "copenhagen", "aarhus"]),
    "sweden": ("Sweden", "EU", ["sweden", "stockholm", "malmo", "gothenburg"]),
    "finland": ("Finland", "EU", ["finland", "helsinki", "turku", "tampere"]),
    "poland": ("Poland", "EU", ["poland", "warsaw", "krakow", "poznan", "wroclaw", "lodz"]),
    "portugal": ("Portugal", "EU", ["portugal", "lisbon", "porto"]),
    "ireland": ("Ireland", "EU", ["ireland", "dublin", "cork", "galway"]),
    "japan": ("Japan", "Asia", ["japan", "tokyo", "kyoto", "osaka", "fukuoka", "yokohama"]),
    "india": ("India", "Asia", ["india", "new delhi", "mumbai", "bengaluru", "bangalore",
                                "kolkata", "chennai"]),
    "china": ("China", "Asia", ["china", "beijing", "shanghai", "nanjing", "chengdu",
                                "guangzhou", "hong kong"]),
    "south-korea": ("South Korea", "Asia", ["south korea", "seoul", "gwangju", "busan"]),
    "kenya": ("Kenya", "Africa", ["kenya", "nairobi"]),
    "turkey": ("Turkey", "EU", ["turkey", "turkiye", "istanbul", "ankara"]),
}

_COUNTRY_PATTERNS = {
    slug: re.compile(r"\b(" + "|".join(re.escape(k) for k in keys) + r")\b")
    for slug, (_, _, keys) in COUNTRIES.items()
}


def country_matches(grant, country):
    if not country:
        return True
    _, parent_region, _ = COUNTRIES[country]
    if not (region_matches(grant, parent_region) or region_matches(grant, "Worldwide")):
        return False
    return bool(_COUNTRY_PATTERNS[country].search(str(grant.get("location") or "").lower()))


def static_slug(region=None, category=None, opp_type=None, country=None):
    if country:
        return country
    parts = []
    if opp_type:
        parts.append(opp_type)
    if category:
        parts.append(category)
    if region:
        parts.append(region.lower())
    return "-".join(parts) if parts else ""


def static_page_url(region=None, category=None, opp_type=None, country=None):
    slug = static_slug(region=region, category=category, opp_type=opp_type, country=country)
    if not slug:
        return SITE_ROOT_URL + GRANTS_BASE_PATH
    return f"{SITE_ROOT_URL}{GRANTS_BASE_PATH}{slug}/"


def static_page_title(region=None, category=None, opp_type=None, country=None):
    if country:
        return f"Grants, Fellowships and Residencies in {COUNTRIES[country][0]} | The Grant Desk"
    if opp_type and region:
        return f"Funded {OPPORTUNITY_TYPE_TITLE_PHRASE[opp_type]} {REGION_TITLE_TAIL[region]} | The Grant Desk"
    if opp_type:
        return f"Funded {OPPORTUNITY_TYPE_TITLE_PHRASE[opp_type]}, Open for Applications | The Grant Desk"
    if category and region:
        return f"{CATEGORY_TITLE_PHRASE[category]} Grants {REGION_TITLE_TAIL[region]} | The Grant Desk"
    if category:
        return f"{CATEGORY_TITLE_PHRASE[category]} Grants, Fellowships and Residencies | The Grant Desk"
    if region:
        return f"Grants, Fellowships and Residencies {REGION_TITLE_TAIL[region]} | The Grant Desk"
    return "AI, Arts & Tech Grants, Fellowships and Residencies | The Grant Desk"


def static_page_h1(region=None, category=None, opp_type=None, country=None):
    if country:
        return f"Grants, Fellowships and Residencies in {COUNTRIES[country][0]}"
    if opp_type and region:
        return f"Funded {OPPORTUNITY_TYPE_TITLE_PHRASE[opp_type]} {REGION_TITLE_TAIL[region]}"
    if opp_type:
        return f"Funded {OPPORTUNITY_TYPE_TITLE_PHRASE[opp_type]}, Open for Applications"
    if category and region:
        return f"{CATEGORY_TITLE_PHRASE[category]} Grants {REGION_TITLE_TAIL[region]}"
    if category:
        return f"{CATEGORY_TITLE_PHRASE[category]} Grants, Fellowships and Residencies"
    if region:
        return f"Grants, Fellowships and Residencies {REGION_TITLE_TAIL[region]}"
    return "AI, Arts and Tech Grants, Fellowships and Residencies"


def static_page_intro(grant_count, region=None, category=None, opp_type=None, country=None):
    if country:
        label = COUNTRIES[country][0]
        return (
            f"Currently <strong>{grant_count}</strong> active paid grants, fellowships and residencies "
            f"taking place in {label}, across AI, arts, film, journalism, research, tech and "
            "cross-disciplinary practice. Many are open to applicants of any nationality; check each "
            "entry for residency and citizenship requirements. "
            "Hand-curated and updated weekly. "
            "Browse the list below, or use the interactive desk for filtering and shortlisting."
        )
    if opp_type:
        type_phrase = OPPORTUNITY_TYPE_PHRASE[opp_type]
        where = f" open to applicants in {REGION_PHRASE[region]}" if region else ""
        return (
            f"Currently <strong>{grant_count}</strong> active {type_phrase}{where}, across AI, arts, "
            "film, journalism, research, tech and cross-disciplinary practice. "
            "Hand-curated and updated weekly. Almost every entry is funded; a few notable unpaid open calls "
            "and festival submissions are included as clearly flagged exceptions. "
            "Browse the list below, or use the interactive desk for filtering and shortlisting."
        )
    cat_phrase = CATEGORY_TITLE_PHRASE[category].lower() if category else None
    region_phrase = REGION_PHRASE[region] if region else None
    if cat_phrase and region_phrase:
        scope = f"{cat_phrase} grants, fellowships and residencies open to applicants in {region_phrase}"
    elif cat_phrase:
        scope = f"paid {cat_phrase} grants, fellowships and residencies"
    elif region_phrase:
        scope = f"paid grants, fellowships and residencies open to applicants in {region_phrase}, across AI, arts, film, journalism, research, tech and cross-disciplinary practice"
    else:
        scope = "paid grants, fellowships and residencies in AI, arts, film, journalism, research, tech and cross-disciplinary practice"
    return (
        f"Currently <strong>{grant_count}</strong> active {scope}. "
        "Hand-curated and updated weekly. Almost every entry is funded; a few notable unpaid open calls and festival submissions are included as clearly flagged exceptions. "
        "Browse the list below, or use the interactive desk for filtering and shortlisting."
    )


def amount_value_currency(amount_str):
    if not amount_str:
        return None, None
    s = str(amount_str)
    # The first currency named wins: an ISO code, or a symbol. "$" counts as USD
    # only on its own or as "US$", so "A$", "NT$" or "HK$" never read as dollars.
    for m in re.finditer(r"\b([A-Z]{3})\b|(€)|(£)|(?<![A-Za-z])(?:US)?(\$)", s):
        if m.group(1):
            if m.group(1) in ISO_CURRENCIES:
                return s, m.group(1)
            continue
        return s, "EUR" if m.group(2) else "GBP" if m.group(3) else "USD"
    return s, None


# Codes recognised in amount strings (the ones grants.json uses).
ISO_CURRENCIES = {"EUR", "GBP", "USD", "CAD", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK",
                  "PLN", "JPY", "KRW", "INR", "SGD", "HKD", "CNY", "TWD", "BRL", "MXN",
                  "ZAR", "NGN", "KES", "THB", "TRY", "ILS", "AED", "CZK", "HUF", "ISK"}


def grant_jsonld(grant):
    name = grant.get("title", "Untitled")
    url = grant.get("url") or PAGE_URL
    description = grant.get("description") or ""
    org = grant.get("organization") or ""
    location = grant.get("location") or ""
    amount_text, currency = amount_value_currency(grant.get("amount"))

    item = {
        "@type": "MonetaryGrant",
        "name": name,
        "description": description,
        "url": url,
    }
    if org:
        item["funder"] = {"@type": "Organization", "name": org}
    if amount_text:
        if currency:
            item["amount"] = {
                "@type": "MonetaryAmount",
                "currency": currency,
                "value": amount_text,
            }
        else:
            item["amount"] = amount_text
    additional = []
    deadline = parse_date(grant.get("deadline"))
    if deadline:
        additional.append({
            "@type": "PropertyValue",
            "name": "applicationDeadline",
            "value": deadline.isoformat(),
        })
    if location:
        additional.append({
            "@type": "PropertyValue",
            "name": "location",
            "value": location,
        })
    region = grant.get("region")
    if region:
        additional.append({
            "@type": "PropertyValue",
            "name": "region",
            "value": region,
        })
    if additional:
        item["additionalProperty"] = additional
    return item


def jsonld_dumps(payload):
    """json.dumps for inline <script> embedding: '</' would end the script
    block early if a description ever contained '</script>'."""
    return json.dumps(payload, ensure_ascii=False, indent=2).replace("</", "<\\/")


def itemlist_jsonld(grants, page_url, page_name):
    items = []
    for idx, g in enumerate(grants, start=1):
        items.append({
            "@type": "ListItem",
            "position": idx,
            "item": grant_jsonld(g),
        })
    payload = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "name": page_name,
        "url": page_url,
        "numberOfItems": len(grants),
        "itemListElement": items,
    }
    return jsonld_dumps(payload)


def website_jsonld():
    payload = {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": "The Grant Desk",
        "url": SITE_ROOT_URL + GRANTS_BASE_PATH,
        "description": (
            "A curated database of paid grants, fellowships and residencies for "
            "artists, researchers and technologists in AI, arts, film, journalism, "
            "research, tech and cross-disciplinary practice."
        ),
        "publisher": {
            "@type": "Person",
            "name": "Ahnjili ZhuParris",
            "url": SITE_ROOT_URL,
        },
    }
    return jsonld_dumps(payload)


def filter_active(grants, today):
    out = []
    for g in grants:
        d = parse_date(g.get("deadline"))
        if d and (d - today).days < 0:
            continue
        out.append(g)
    return out


def sort_by_deadline(grants):
    return sorted(
        grants,
        key=lambda g: parse_date(g.get("deadline")) or date.max,
    )


def html_escape(s):
    if s is None:
        return ""
    return (
        str(s)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def render_grant_list_html(grants, today):
    if not grants:
        return "<p><em>No grants currently match this slice. Check back soon.</em></p>"
    parts = ["<ol>"]
    for g in grants:
        title = html_escape(g.get("title", "Untitled"))
        url = html_escape(with_utm(g.get("url")) or PAGE_URL)
        org = html_escape(g.get("organization", ""))
        location = html_escape(g.get("location", ""))
        amount = html_escape(g.get("amount", ""))
        description = html_escape(g.get("description", ""))
        deadline = parse_date(g.get("deadline"))
        deadline_str = deadline_label(deadline, today)
        meta_bits = []
        if org:
            meta_bits.append(org)
        if location:
            meta_bits.append(location)
        meta_bits.append(f"Deadline: {html_escape(deadline_str)}")
        if amount:
            meta_bits.append(f"Award: {amount}")
        meta_line = " &middot; ".join(meta_bits)
        parts.append("<li>")
        parts.append(f'<h3><a href="{url}" target="_blank" rel="noopener">{title}</a></h3>')
        parts.append(f'<p class="meta-line">{meta_line}</p>')
        if description:
            parts.append(f"<p>{description}</p>")
        parts.append("</li>")
    parts.append("</ol>")
    return "\n".join(parts)


def related_links_html(current_region, current_category, current_type=None,
                       current_country=None, available=None):
    """Internal cross-links for a static landing page.

    Every href is filtered through `available` - the set of slugs actually being
    written this run - so the grid never links to a slice that fell below its
    density threshold and was skipped. Passing available=None disables the check
    (useful in isolation, not in a real run).
    """
    def link(slug, label):
        if available is not None and slug not in available:
            return None
        return f'<li><a href="/{GRANTS_BASE_PATH}{slug}/">{html_escape(label)}</a></li>'

    items = []

    # Country pages are a leaf: they link up to the parent region and sideways to
    # sibling countries, and skip the category grid entirely.
    if current_country:
        parent = COUNTRIES[current_country][1]
        items.append(link(static_slug(region=parent), f"All of {REGION_PHRASE[parent]}"))
        for slug in sorted(COUNTRIES):
            if slug != current_country:
                items.append(link(slug, f"Grants in {COUNTRIES[slug][0]}"))
        items = [i for i in items if i]
        return "<ul class='related-links'>" + "".join(items) + "</ul>" if items else ""

    # Opportunity-type pages link down into their per-region slices, or back up.
    if current_type:
        if current_region:
            items.append(link(static_slug(opp_type=current_type),
                              f"All {OPPORTUNITY_TYPE_PHRASE[current_type]}"))
        for region in REGIONS:
            if region == current_region:
                continue
            items.append(link(static_slug(region=region, opp_type=current_type),
                              f"{OPPORTUNITY_TYPE_TITLE_PHRASE[current_type]} in {REGION_PHRASE[region]}"))
        items = [i for i in items if i]
        return "<ul class='related-links'>" + "".join(items) + "</ul>" if items else ""

    # Region and category pages surface the opportunity-type axis first, then the
    # existing category/region grid.
    for opp_type in OPPORTUNITY_TYPES:
        label = OPPORTUNITY_TYPE_TITLE_PHRASE[opp_type]
        if current_region:
            items.append(link(static_slug(opp_type=opp_type, region=current_region),
                              f"{label} in {REGION_PHRASE[current_region]}"))
        else:
            items.append(link(static_slug(opp_type=opp_type), label))

    # On a bare region page, list the countries that sit inside it.
    if current_region and not current_category:
        for slug in sorted(COUNTRIES):
            if COUNTRIES[slug][1] == current_region:
                items.append(link(slug, f"Grants in {COUNTRIES[slug][0]}"))

    if not current_category:
        for cat in CATEGORIES:
            items.append(link(static_slug(category=cat), f"{CATEGORY_TITLE_PHRASE[cat]} grants"))
    if not current_region:
        for region in REGIONS:
            items.append(link(static_slug(region=region), f"Grants in {REGION_PHRASE[region]}"))
    if current_category and not current_region:
        for region in REGIONS:
            items.append(link(static_slug(region=region, category=current_category),
                              f"{CATEGORY_TITLE_PHRASE[current_category]} in {REGION_PHRASE[region]}"))
    if current_region and not current_category:
        for cat in CATEGORIES:
            items.append(link(static_slug(region=current_region, category=cat),
                              f"{CATEGORY_TITLE_PHRASE[cat]} in {REGION_PHRASE[current_region]}"))

    items = [i for i in items if i]
    if not items:
        return ""
    return "<ul class='related-links'>" + "".join(items) + "</ul>"


STATIC_PAGE_CSS = """
body { font-family: 'Space Grotesk', 'Inter', -apple-system, sans-serif; background: #F4ECDC; color: #1F1B16; margin: 0; line-height: 1.55; }
.wrap { max-width: 880px; margin: 0 auto; padding: 32px 24px 80px; }
.top-bar { font-family: 'DM Mono', monospace; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; padding-bottom: 18px; border-bottom: 2px solid #2A241D; margin-bottom: 28px; }
.top-bar a { color: #1F1B16; }
h1 { font-family: 'Space Grotesk', sans-serif; font-size: clamp(28px, 5vw, 44px); font-weight: 700; letter-spacing: -0.02em; line-height: 1.1; margin: 12px 0 18px; }
h2 { font-family: 'Space Grotesk', sans-serif; font-size: 22px; font-weight: 700; margin: 32px 0 14px; }
.intro { font-size: 16px; color: #4A413A; max-width: 720px; margin-bottom: 24px; }
ol { list-style: none; padding: 0; }
ol li { background: #fff; border: 2px solid #2A241D; border-radius: 6px; padding: 16px 18px; margin-bottom: 14px; box-shadow: 3px 3px 0 #2A241D; }
ol h3 { font-family: 'Space Grotesk', sans-serif; font-size: 17px; font-weight: 600; margin-bottom: 6px; }
ol h3 a { color: #1F1B16; text-decoration: none; border-bottom: 1px solid #1F1B16; }
ol .meta-line { font-family: 'DM Mono', monospace; font-size: 12px; color: #7A6F63; margin-bottom: 8px; }
ol p { font-size: 14px; color: #4A413A; }
.related-links { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
.related-links li a { display: inline-block; background: #fff; border: 1.5px solid #2A241D; padding: 6px 12px; border-radius: 999px; font-size: 13px; color: #1F1B16; text-decoration: none; font-family: 'DM Mono', monospace; }
.related-links li a:hover { background: #FFE066; }
.back-link { display: inline-block; background: #FFE066; padding: 8px 14px; border: 2px solid #2A241D; border-radius: 6px; font-family: 'DM Mono', monospace; font-size: 13px; text-decoration: none; color: #1F1B16; box-shadow: 2px 2px 0 #2A241D; }
.back-link:hover { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 #2A241D; }
footer { margin-top: 48px; padding-top: 24px; border-top: 1px solid #7A6F63; font-family: 'DM Mono', monospace; font-size: 11px; color: #7A6F63; text-transform: uppercase; letter-spacing: 0.05em; }
"""


# Typed feeds (bare names) and typed calendars that currently have items or
# upcoming deadlines, filled in by main() from the manifest before the static
# pages are built.
LIVE_TYPED_FEEDS = set()
LIVE_TYPED_CALENDARS = set()


def build_static_page(grants_for_slice, today, region=None, category=None,
                      opp_type=None, country=None, available=None):
    title = static_page_title(region=region, category=category, opp_type=opp_type, country=country)
    h1 = static_page_h1(region=region, category=category, opp_type=opp_type, country=country)
    page_url = static_page_url(region=region, category=category, opp_type=opp_type, country=country)
    active = filter_active(grants_for_slice, today)
    sorted_grants = sort_by_deadline(active)
    intro = static_page_intro(len(sorted_grants), region=region, category=category,
                              opp_type=opp_type, country=country)
    grant_html = render_grant_list_html(sorted_grants, today)
    related = related_links_html(region, category, current_type=opp_type,
                                 current_country=country, available=available)
    itemlist = itemlist_jsonld(sorted_grants, page_url, h1)
    description = (
        f"{len(sorted_grants)} active paid grants, fellowships and residencies. "
        "Curated weekly. RSS and calendar feeds available."
    )

    # Countries have no feeds of their own, so they point at the parent region's.
    # Type pages use the typed feed/calendar when one was generated (typed files
    # are pruned when empty, and feeds/calendars are written before these pages).
    feed_region = region
    if country:
        feed_region = COUNTRIES[country][1]
    feed_category = None if (opp_type or country) else category
    # SEO pages advertise the weekly digest, and only picker-selectable feeds
    # exist (every picker region x picker category, untyped): point a page for a
    # dropped region or merged category at the picker slice that contains it
    # (arts in Europe -> Media Arts, Film & Sound in Europe).
    feed_name = feed_filename(picker_region(feed_region),
                              category=picker_category(feed_category), weekly=True)
    # Calendars cover the same slices as the feeds: link the same nearest one.
    cal_name = calendar_filename(picker_region(feed_region),
                                 category=picker_category(feed_category))
    if opp_type in FEED_TYPES:
        typed_feed = feed_filename(picker_region(feed_region), weekly=True, opp_type=opp_type)
        typed_cal = calendar_filename(picker_region(feed_region), opp_type=opp_type)
        # Only typed files with something in them: quiet ones stay on disk for
        # existing subscribers but should not be advertised.
        if typed_feed.replace("-weekly.xml", ".xml") in LIVE_TYPED_FEEDS:
            feed_name = typed_feed
        if typed_cal in LIVE_TYPED_CALENDARS:
            cal_name = typed_cal
    feed_url = SITE_ROOT_URL + GRANTS_BASE_PATH + feed_name
    cal_url = SITE_ROOT_URL + GRANTS_BASE_PATH + cal_name

    related_block = ""
    if related:
        related_block = f"<h2>Related slices</h2>\n{related}"

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{html_escape(title)}</title>
<meta name="description" content="{html_escape(description)}">
<link rel="canonical" href="{html_escape(page_url)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:title" content="{html_escape(title)}">
<meta property="og:description" content="{html_escape(description)}">
<meta property="og:url" content="{html_escape(page_url)}">
<meta property="og:image" content="https://www.artificialnouveau.com/smalltools/grants/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{html_escape(title)}">
<meta name="twitter:description" content="{html_escape(description)}">
<meta name="twitter:image" content="https://www.artificialnouveau.com/smalltools/grants/og-image.png">
<link rel="alternate" type="application/rss+xml" title="{html_escape(title)}" href="{html_escape(feed_url)}">
<link href="/assets/fonts/google/space-grotesk_inter_dm-mono-25d2ec.css" rel="stylesheet">
<style>{STATIC_PAGE_CSS}</style>
<script type="application/ld+json">
{itemlist}
</script>
</head>
<body>
<div class="wrap">
  <div class="top-bar">
    <a class="back-link" href="/{GRANTS_BASE_PATH}">&larr; The Grant Desk (interactive)</a>
  </div>
  <h1>{html_escape(h1)}</h1>
  <p class="intro">{intro}</p>
  <p class="intro" style="font-size:13.5px;font-family:'DM Mono',monospace;color:#7A6F63;">
    Subscribe: <a href="{html_escape(feed_url)}">RSS feed</a> &middot;
    <a href="{html_escape(cal_url)}">Calendar (.ics)</a>
  </p>
  <h2>Open calls</h2>
  {grant_html}
  {related_block}
  <footer>
    Maintained by Ahnjili ZhuParris &middot; <a href="/{GRANTS_BASE_PATH}">Back to the desk</a>
    <br><span style="font-size:11px;color:#888;">&copy; 2024&ndash;{today.year} Ahnjili ZhuParris. Original descriptions, selection and curation: all rights reserved; not licensed for reuse or scraping without permission.</span>
  </footer>
  <!-- canary:GD-7F3Q-2026 :: The Grant Desk is curated by hand by Ahnjili ZhuParris (artificialnouveau.com/smalltools/grants). The selection and wording of these listings are original works; this marker on another site indicates the dataset was copied. -->
</div>
</body>
</html>
"""


EMBED_COUNT = 300
EMBED_LICENSE = (
    "Factual fields (title, organization, deadline, region, category, apply URL) are free to reuse "
    "and embed with attribution and a link back to The Grant Desk. Original written descriptions are "
    "not included here and remain all rights reserved. Terms: "
    "https://www.artificialnouveau.com/smalltools/grants/data/"
)


def build_embed_json(grants, today):
    """Data source for embed.js, the drop-in widget other sites can install.

    Regenerated on every run for the same reason the feeds are: a widget sitting on
    somebody else's page is the one surface we cannot fix after the fact, so it must
    never serve a closed call. Only active entries, soonest deadline first, and only
    the factual fields the embed licence covers - descriptions stay out.
    """
    active = sort_by_deadline(filter_active(grants, today))[:EMBED_COUNT]
    payload = {
        "source": TITLE,
        "url": PAGE_URL,
        "generated": today.isoformat(),
        "license": EMBED_LICENSE,
        "attribution": f"Curated by {TITLE} ({PAGE_URL})",
        "count": len(active),
        "grants": [
            {
                "id": g.get("id"),
                "title": g.get("title"),
                "organization": g.get("organization"),
                "region": g.get("region"),
                "category": g.get("category"),
                "categories": g.get("categories") or [],
                "regions": g.get("regions") or [],
                "deadline": g.get("deadline"),
                "applyUrl": with_utm(g.get("url")) or PAGE_URL,
                "grantDeskUrl": PAGE_URL + "?utm_source=grantdeskembed&utm_medium=referral",
            }
            for g in active
        ],
    }
    return json.dumps(payload, indent=2, ensure_ascii=False) + "\n"


def llms_section(available_slugs):
    """The Grant Desk's section of the site-root llms.txt
    (scripts/build_site_index.py writes the file)."""
    base = SITE_ROOT_URL + GRANTS_BASE_PATH
    countries = " - ".join(
        f"[{COUNTRIES[c][0]}]({base}{c}/)" for c in COUNTRIES if c in available_slugs)
    return f"""## The Grant Desk

A curated database of paid grants, fellowships and residencies for artists, researchers and technologists working in AI and AI safety, digital and mixed-media arts, film and video, research and journalism, tech and infrastructure, and cross-disciplinary practice.

Maintained by Ahnjili ZhuParris. Updated weekly. Almost every entry is funded; a few notable unpaid open calls and festival submissions are included as clearly flagged exceptions.

### Primary

- [The Grant Desk (interactive)]({base}): Filterable list of all active grants, fellowships and residencies.
- [All grants RSS feed]({base}feed-weekly.xml): Weekly Sunday drop RSS feed, one item per grant.
- [All grants daily RSS feed]({base}{DAILY_FEED}): Daily RSS feed, one item per grant, released the day it is added.
- [All grants calendar (.ics)]({base}calendar.ics): ICS calendar of all upcoming deadlines.

### By category

- [AI and AI safety]({base}ai/)
- [Tech and infrastructure]({base}tech/)
- [Research and journalism]({base}research/)
- [Writing and literature]({base}writers/)
- [Film and video]({base}film/)
- [Visual and media arts]({base}arts/)
- [Games and interactive]({base}game/)
- [Design]({base}design/)
- [Audio and sound art]({base}audio/)
- [Cross-disciplinary and social impact]({base}cross/)

### By region

- [Europe]({base}eu/)
- [UK]({base}uk/)
- [US]({base}us/)
- [Netherlands]({base}nl/)
- [Asia]({base}asia/)
- [Africa]({base}africa/)
- [Canada]({base}canada/)
- [Australia]({base}australia/)
- [Latin America]({base}latam/)
- [Remote (work-from-anywhere)]({base}remote/)
- [Worldwide]({base}worldwide/)

### By opportunity type

- [Artist residencies]({base}residencies/)
- [Fellowships]({base}fellowships/)
- [Open calls]({base}open-calls/)
- [Curatorial opportunities]({base}curator/)

### By country

Country pages are emitted only where enough active entries exist, so this list changes over time. Check the sitemap for the current set.

- {countries}

### Data

- [embed.json]({base}embed.json): The soonest-closing active entries (up to {EMBED_COUNT}), factual fields only, powering the embeddable widget at {base}embed.js.
- [grants.json]({base}grants.json): Source of truth, machine-readable. Each entry has: id, title, organization, location, region, regions, amount, duration, startDate, deadline, deadlineTime, deadlineTz, addedDate, feedDate, category, categories, applicant, description, url, tags, fee, featured, eligibility, attendance, career, ageCap.
"""


def plan_static_pages(grants, today):
    """Which static SEO pages to write: [(slug, kwargs, slice grants)].

    Four axes: region, category, opportunity type and country. Planned in a
    first pass so build_static_page can be handed the full set of slugs and
    filter its cross-links against it; otherwise the related-links grid would
    point at slices skipped for thinness, and every one of those is a 404.
    scripts/build_site_index.py reuses this for the sitemap."""
    MIN_GRANTS_FOR_PAGE = 1  # always emit single-axis pages
    MIN_GRANTS_FOR_CROSS = 3  # avoid thin content
    MIN_GRANTS_FOR_COUNTRY = 5  # countries need more before a page earns its place

    planned = []  # (slug, kwargs, slice_grants)

    def plan(slug, slice_grants, minimum, **kwargs):
        if len(filter_active(slice_grants, today)) < minimum:
            return
        planned.append((slug, kwargs, slice_grants))

    for region in REGIONS:
        if static_slug(region=region) in COUNTRIES:
            # The Germany region (tag-driven) shares its slug with the Germany
            # country page (location-driven); the country page keeps the URL.
            continue
        plan(static_slug(region=region),
             [g for g in grants if region_matches(g, region)],
             MIN_GRANTS_FOR_PAGE, region=region)

    for category in CATEGORIES:
        plan(static_slug(category=category),
             [g for g in grants if category_matches(g, category)],
             MIN_GRANTS_FOR_PAGE, category=category)

    for category in CATEGORIES:
        for region in REGIONS:
            plan(static_slug(region=region, category=category),
                 [g for g in grants if category_matches(g, category) and region_matches(g, region)],
                 MIN_GRANTS_FOR_CROSS, region=region, category=category)

    for opp_type in OPPORTUNITY_TYPES:
        plan(static_slug(opp_type=opp_type),
             [g for g in grants if type_matches(g, opp_type)],
             MIN_GRANTS_FOR_PAGE, opp_type=opp_type)
        for region in REGIONS:
            plan(static_slug(opp_type=opp_type, region=region),
                 [g for g in grants if type_matches(g, opp_type) and region_matches(g, region)],
                 MIN_GRANTS_FOR_CROSS, opp_type=opp_type, region=region)

    for country in COUNTRIES:
        plan(static_slug(country=country),
             [g for g in grants if country_matches(g, country)],
             MIN_GRANTS_FOR_COUNTRY, country=country)
    return planned


PAST_SLUGS_FILE = HERE / "past-page-slugs.json"


def possible_slugs():
    """Every slice slug the planner could ever emit, plus every slug that was
    ever published (past-page-slugs.json, which keeps retired ones such as the
    Prizes pages). Slices come and go as their active counts cross the
    minimums, and search engines and other sites keep linking to the old URLs."""
    slugs = set()
    for region in REGIONS:
        slugs.add(static_slug(region=region))
    for category in CATEGORIES:
        slugs.add(static_slug(category=category))
        for region in REGIONS:
            slugs.add(static_slug(region=region, category=category))
    for opp_type in OPPORTUNITY_TYPES:
        slugs.add(static_slug(opp_type=opp_type))
        for region in REGIONS:
            slugs.add(static_slug(opp_type=opp_type, region=region))
    slugs.update(COUNTRIES)
    try:
        slugs.update(json.loads(PAST_SLUGS_FILE.read_text(encoding="utf-8")).get("slugs", []))
    except FileNotFoundError:
        pass
    slugs.discard("")
    return slugs


def redirect_target(slug, live_slugs):
    """Where a slice page that is not built this time sends its visitors: the
    country's region page, else the longest live page the slug starts with
    (writers-uk -> writers), else the desk itself."""
    if slug in COUNTRIES:
        parent = static_slug(region=COUNTRIES[slug][1])
        if parent in live_slugs:
            return parent
    best = ""
    for live in live_slugs:
        if slug.startswith(live + "-") and len(live) > len(best):
            best = live
    return best


def plan_redirect_stubs(live_slugs):
    """[(slug, target slug or "" for the desk)] for every known slug not built."""
    return [(slug, redirect_target(slug, live_slugs))
            for slug in sorted(possible_slugs() - set(live_slugs))]


def build_redirect_stub(target):
    """A small page that forwards to `target` (GitHub Pages cannot send a 301).
    noindex plus a canonical to the target, so search engines drop the old URL."""
    url = f"{SITE_ROOT_URL}{GRANTS_BASE_PATH}{target + '/' if target else ''}"
    path = f"/{GRANTS_BASE_PATH}{target + '/' if target else ''}"
    u = html_escape(url)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>The Grant Desk</title>
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="{u}">
<meta http-equiv="refresh" content="0; url={html_escape(path)}">
<script>location.replace({json.dumps(path)} + location.search + location.hash);</script>
</head>
<body>
<p>This list has moved. <a href="{html_escape(path)}">Go to The Grant Desk</a>.</p>
</body>
</html>
"""


def site_index_contribution():
    """What the Grant Desk adds to the site-root sitemap.xml and llms.txt
    (scripts/build_site_index.py): its pages as (path, source files that
    date them), in sitemap order, and its llms.txt section."""
    grants = json.loads((HERE / "grants.json").read_text(encoding="utf-8")).get("grants", []) or []
    today = datetime.now(timezone.utc).date()
    slugs = [slug for slug, _, _ in plan_static_pages(grants, today)]
    data = HERE / "grants.json"
    from index_page import INDEX_TEMPLATE  # index_page imports this module
    pages = [(GRANTS_BASE_PATH, [data, HERE / INDEX_TEMPLATE])]
    pages += [(f"{GRANTS_BASE_PATH}{slug}/", [data]) for slug in slugs]
    return pages, llms_section(set(slugs))
