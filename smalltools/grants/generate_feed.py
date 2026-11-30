#!/usr/bin/env python3
"""Generate the weekly RSS feeds and the deadline calendars,
from grants.json for The Grant Desk.

Outputs:
- feed-weekly.xml and feed-[cat-<category>]-[<region>]-[<type>]-weekly.xml:
  the combinations the subscribe picker offers
- feed-daily.xml            (every grant, released daily; see DAILY_FEED)
- calendar*.ics             (all grants with a deadline, per slice)

The filtered RSS output is all weekly digests; the per-grant daily feeds were
retired on 6 September 2026 and their files deleted. The one unfiltered daily
feed came back on 30 November 2026.

Run manually:
    python3 smalltools/grants/generate_feed.py

Wired into .github/workflows/jekyll.yml so feeds regenerate on every
Pages deploy. No external dependencies, only stdlib.
"""
from __future__ import annotations

import json
import os
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote_plus, urlsplit, urlunsplit
from xml.sax.saxutils import escape

HERE = Path(__file__).parent
PAGE_URL = "https://www.artificialnouveau.com/smalltools/grants/"
TITLE = "The Grant Desk"

# Attribution appended to outbound grant links so funders can see referral traffic came
# from The Grant Desk. Applied to clickable/actionable links only, not to GUIDs or
# JSON-LD structured-data URLs (those stay canonical).
def with_utm(url):
    """Return an http(s) URL tagged with our UTM attribution only. Any pre-existing utm_*
    params on the URL are stripped first so only ours shows. Existing non-utm query params
    and #fragments are preserved byte for byte: the query is edited as raw &-separated
    pieces, never decoded and re-encoded, so %20 stays %20 and a bare ?flag stays bare.
    Falsy/non-http values are returned unchanged. Mirrors withUtm() in index.html."""
    if not url or not (url.startswith("http://") or url.startswith("https://")):
        return url
    parts = urlsplit(url)
    kept = [p for p in parts.query.split("&")
            if p and not unquote_plus(p.split("=", 1)[0]).lower().startswith("utm_")]
    kept += ["utm_source=artificialnouveaugrantdesk", "utm_medium=referral"]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, "&".join(kept), parts.fragment))

DESCRIPTION = (
    "Paid open calls, fellowships and residencies in AI, tech, research, and digital and mixed-media arts, "
    "sorted into the right pile. Updated as new calls land on the desk."
)

REGIONS = ["EU", "US", "UK", "NL", "Switzerland", "Asia", "China-HK-Taiwan", "Africa", "Canada", "Australia", "LatAm", "Remote", "Worldwide"]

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
FEED_REGIONS_EXCLUDED = {"Switzerland", "China-HK-Taiwan", "Africa", "Canada", "LatAm", "Australia"}

# Remote and Worldwide overlapped by 29 percent (12 shared calls) and read as the
# same promise to a subscriber, so the pickers offer them as ONE box backed by one
# real combined slice, exactly like CATEGORY_GROUPS below. Syndication only: the
# website's region filter and the static SEO pages still carry each region on its
# own, and both members keep their own calendars as compatibility aliases for
# anyone who subscribed before the merge. No member-only feed is built any more
# (4 Nov 2026); the orphan sweep removed them.
REGION_GROUPS = {
    "remote-worldwide": ["Remote", "Worldwide"],
}
REGION_LABELS = {"EU": "Europe", "NL": "Netherlands", "remote-worldwide": "Remote & Worldwide", "China-HK-Taiwan": "China, Hong Kong & Taiwan"}
_GROUPED_REGION_MEMBERS = {m for ms in REGION_GROUPS.values() for m in ms}
SYNDICATION_REGIONS = REGIONS + list(REGION_GROUPS)
PICKER_REGIONS = [
    r for r in SYNDICATION_REGIONS
    if r not in FEED_REGIONS_EXCLUDED and r not in _GROUPED_REGION_MEMBERS
]
# The calendar picker offers exactly the RSS picker's slices (5 Nov 2026):
# the Africa, Canada, Australia and Latin America calendars, the bare
# Remote/Worldwide/Switzerland/China-HK-Taiwan calendars and the single-category
# ones were retired. Until CAL_RETIRE_UNTIL a retired calendar is still served,
# with no events, so subscribers' copies clear out instead of freezing with old
# deadlines; from that date the stale-calendar sweep deletes it.
CAL_PICKER_REGIONS = PICKER_REGIONS
CAL_RETIRE_UNTIL = date(2026, 12, 5)
# "curator" was a category until 19 Nov 2026; it is now an opportunity type
# (see OPPORTUNITY_TYPES), because curating is a kind of call, not a discipline.
CATEGORIES = ["ai", "tech", "research", "writers", "film", "arts", "game", "design", "audio", "cross"]

# Two of the subscribe-picker checkboxes bundle a pair of categories under one
# label. Without a real combined slice, one ticked box produced TWO feed URLs
# (one per member), which is not what "one option, one feed" should mean. These
# groups get their own feeds and calendars so each checkbox maps to exactly one
# file. They are syndication-only: static SEO pages stay on the canonical
# single categories so the group slugs never become indexable duplicate pages.
CATEGORY_GROUPS = {
    "media-arts": ["film", "arts", "audio"],
    "ai-tech-research": ["ai", "tech", "research"],
    # Design and Game Design are too small to stand alone (57 and 14) but pair
    # naturally, and together they clear the bar for their own stream.
    "design-games": ["design", "game"],
}
SYNDICATION_CATEGORIES = CATEGORIES + list(CATEGORY_GROUPS)

# What the subscribe picker actually offers as tickboxes: the grouped slugs plus
# the singles no group absorbed. Overlap reporting must use THIS list, not
# SYNDICATION_CATEGORIES, or it reports group-vs-member containment that no user
# can ever tick (ai-tech always contains all of ai).
_GROUPED_MEMBERS = {m for ms in CATEGORY_GROUPS.values() for m in ms}
# Categories the picker deliberately does not offer despite being ungrouped.
# Being ungrouped is not the same as being offered; without this the derivation
# below hands every loose single a checkbox automatically.
#   design-games - 40% of it sits inside the media group; too thin to earn a row.
# Group slugs are filtered here too, not just loose singles.
PICKER_EXCLUDED = {"design-games"}
PICKER_CATEGORIES = [
    c for c in SYNDICATION_CATEGORIES
    if c not in _GROUPED_MEMBERS and c not in PICKER_EXCLUDED
]
CATEGORY_LABELS = {
    "ai": "AI & Safety",
    "tech": "Tech & Infrastructure",
    "research": "Research & Journalism",
    "writers": "Writers",
    "film": "Film & Video",
    "arts": "Visual & Media Arts",
    "game": "Game Design",
    "design": "Design",
    "audio": "Audio, Sound & Music",
    "cross": "Cross-disciplinary & Social Impact",
    "media-arts": "Media Arts, Film & Sound",
    "ai-tech-research": "AI, Tech & Research",
    "design-games": "Design & Games",
}


def parse_date(value):
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return None


def rfc822(d):
    if isinstance(d, datetime):
        dt = d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    else:
        dt = datetime.combine(d, datetime.min.time(), tzinfo=timezone.utc)
    return dt.strftime("%a, %d %b %Y %H:%M:%S +0000")


def deadline_label(deadline, today):
    if not deadline:
        return "Rolling / undated"
    formatted = deadline.strftime("%d %b %Y")
    if (deadline - today).days < 0:
        return f"Closed {formatted}"
    return formatted


def picker_region(region):
    """Nearest region the feed picker offers (Switzerland sits in Europe,
    China-HK-Taiwan in Asia, Remote and Worldwide in the merged box)."""
    if region is None or region in PICKER_REGIONS:
        return region
    for group, members in REGION_GROUPS.items():
        if region in members:
            return group
    # Africa, Canada, Latin America and Australia have no feed of their own:
    # their pages offer the all-grants feed.
    return {"Switzerland": "EU", "China-HK-Taiwan": "Asia"}.get(region)


def picker_category(category):
    """Nearest category the feed picker offers: a merged single maps to its group;
    an unoffered one (design, game) falls back to all categories."""
    if category is None or category in PICKER_CATEGORIES:
        return category
    for group, members in CATEGORY_GROUPS.items():
        if category in members and group in PICKER_CATEGORIES:
            return group
    return None


def feed_filename(region, category=None, weekly=False, opp_type=None):
    """Fixed slot order: feed [cat-<category>] [region] [type] [weekly].

    The order is a contract with the subscribe picker's JS, which assembles the
    same slots client-side. No type slug collides with a region slug, so the
    flat name stays unambiguous."""
    parts = ["feed"]
    if category:
        parts.append("cat")
        parts.append(category)
    if region:
        parts.append(region.lower())
    if opp_type:
        parts.append(opp_type)
    if weekly:
        parts.append("weekly")
    return "-".join(parts) + ".xml"


def feed_title_desc(region, category=None, opp_type=None):
    """Title and description of a weekly feed (the only kind built)."""
    suffix = []
    if opp_type:
        suffix.append(OPPORTUNITY_TYPE_TITLE_PHRASE.get(opp_type, opp_type))
    if category:
        suffix.append(SYNDICATION_LABELS.get(category, category))
    if region:
        suffix.append(REGION_LABELS.get(region, region))
    suffix.append("weekly digest")
    title = f"{TITLE} - {', '.join(suffix)}"
    desc = f"{DESCRIPTION} Filtered to: {', '.join(suffix)}."
    desc += (
        " Released weekly: each Sunday's drop carries one entry per grant added "
        "in the week before it (Sunday to Saturday). A call that closes before "
        "its drop goes out is not sent; the website lists those."
    )
    return title, desc


def region_matches(grant, region):
    """True when a grant belongs to a region view. Switzerland is a tag-driven
    sub-region: Swiss grants keep ``region: "EU"`` (so they stay in the EU feeds,
    pages and filter) and additionally populate the Switzerland views via their
    ``switzerland`` tag. China-HK-Taiwan works the same way under Asia, driven
    by the ``china``, ``hong-kong`` and ``taiwan`` tags (a grant hosted
    elsewhere, e.g. an NL-funded Hong Kong residency, also surfaces here via
    its tag).

    A grant may also carry an optional ``regions`` list to appear in several
    views at once. The singular ``region`` remains the canonical primary and is
    what the card chip and feed category show; ``regions`` only widens which
    views the grant is surfaced in.

    ``region`` may also be a REGION_GROUPS slug (``remote-worldwide``), which
    matches when the grant belongs to any member. Groups exist for syndication
    only; nothing in grants.json ever carries a group slug.

    A region label can be earned three different ways, and all three are valid:
      1. HOST      - where the funding organisation sits (Stimuleringsfonds: NL)
      2. ELIGIBILITY - where applicants may be based (Stimuleringsfonds: NL too,
         since it requires establishment in the Kingdom of the Netherlands and a
         KvK registration; verified against the scheme pages, July 2026)
      3. CONTAINMENT - the primary sits inside a wider view (NL is in the EU)

    Do NOT award ``Worldwide`` for international ACTIVITY. A call whose funded
    work happens abroad but whose applicants must be local (Creative Australia's
    International Engagement Fund, Canada Council's Arts Across Canada and
    Abroad) is not open worldwide, and tagging it so makes the Worldwide view
    return calls the applicant is ineligible for."""
    members = REGION_GROUPS.get(region)
    if members:
        return any(region_matches(grant, m) for m in members)
    if grant.get("region") == region:
        return True
    if region in (grant.get("regions") or []):
        return True
    # Containment: the Netherlands is part of the Europe view (since 2 Nov 2026),
    # whether NL is the primary region or one of regions[]. Mirrors grantRegions()
    # in index.html; check_rules_match_site() fails a strict run if they drift.
    if region == "EU" and "NL" in [grant.get("region")] + list(grant.get("regions") or []):
        return True
    if region == "Switzerland" and "switzerland" in (grant.get("tags") or []):
        return True
    return region == "China-HK-Taiwan" and bool(
        {"china", "hong-kong", "taiwan"} & set(grant.get("tags") or [])
    )


def category_matches(grant, category):
    """True when a grant belongs to a category view. Mirrors ``region_matches``:
    the singular ``category`` is canonical (it drives the feed ``<category>`` and
    the card chip) and an optional ``categories`` list only widens which views
    surface the grant, for calls that genuinely sit in two disciplines."""
    members = CATEGORY_GROUPS.get(category)
    if members:
        return any(category_matches(grant, m) for m in members)
    if grant.get("category") == category:
        return True
    return category in (grant.get("categories") or [])


# Syndication-only widening (4 Nov 2026): the Writers feed and calendar became
# "Journalism & Writers" and also carry journalism-tagged calls, most of which
# are filed under "research". Slug and URLs stay "writers" so subscriptions
# keep working; the website's own category filter and SEO pages are unchanged.
SYNDICATION_LABELS = {**CATEGORY_LABELS, "writers": "Journalism & Writers"}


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


# How many past drops a feed file carries (5 Nov 2026, her call: 4). Drops are
# uncapped (~46 grants a week in the main feed), so 26 weeks would have grown
# feed-weekly.xml to ~1,200 items; readers re-download the whole file on every
# check but only show new items. Four weeks still covers any reader that checks
# at least once a month.
MAX_WEEKS = 4
# How far back the ledger keeps each feed's released weeks (``sent`` is never
# pruned). Kept independent of MAX_WEEKS so the history window can be widened
# again later without losing the frozen legacy weeks.
LEDGER_WEEKS = 28
# Window the overlap note counts over: a stable sample, independent of how many
# weeks the feed files happen to show.
OVERLAP_WEEKS = 26
# Weeks before this Monday are never emitted again. Until the WEEKLY_BY_ADDED_SINCE
# switch, queued future weeks used up MAX_WEEKS slots, so most feeds stopped well
# short of 26 weeks; freeing those slots must not bring months-old items back.
HISTORY_FLOOR = date(2026, 6, 22)

# Ledger of released drops per feed: {feed filename: {monday: [grant ids]}}.
# Legacy weeks (before WEEKLY_BY_ADDED_SINCE) were frozen once on 4 Nov 2026;
# every run then records the most recently released added-era drop. Released
# weeks replay from here, so data edits (deadline, region, category, type tags,
# a late-merged PR with an old addedDate) can never slip an item into a drop
# that already went out: such grants go into the next unreleased drop instead.
# Never regenerate it from scratch. The daily publish workflow commits it.
DROP_LEDGER = "feed-drop-ledger.json"


def week_start(d):
    """Monday of the ISO week containing ``d``."""
    return d - timedelta(days=d.weekday())


# Singular/plural nouns for the weekly digest count phrase, keyed by the feed's
# opportunity type. The default covers the untyped feeds.
WEEKLY_NOUNS = {
    None: ("grant", "grants"),
    "grants": ("grant", "grants"),
    "residencies": ("residency", "residencies"),
    "fellowships": ("fellowship", "fellowships"),
    "open-calls": ("open call", "open calls"),
}


# Weeks ending on or after this date are released as a "Sunday drop": one item
# per grant, all published together when the week completes. Earlier weeks keep
# the single digest item so existing subscribers' guids stay stable and readers
# are not flooded with months of new-looking items at the switch.
WEEKLY_DROP_SINCE = date(2026, 9, 6)

# From this Sunday on, drops are uncapped and keyed on addedDate: each Sunday
# carries every grant added Sunday-Saturday of the week before it (added_week). The earlier design (a
# 5/day release drip feeding a 10-15 item cap, soonest deadlines first) took in
# ~35-40 grants a week but let only 10-15 out, so grants queued until their
# deadline forced them through and every drop item closed within 7 days.
# Grants added before this week (the queued backlog) are deliberately never
# released into drops from this date on; they stay on the site and calendars.
# Earlier drops keep the old logic so their guids stay put.
# The same Sunday also starts the strict deadline rule (see open_for_drop).
WEEKLY_BY_ADDED_SINCE = date(2026, 11, 8)


# From this Sunday on, each drop is grouped by opportunity type: items run
# Grants, Residencies, Fellowships, then anything untyped, by deadline
# within each group, and every title starts with its type ("Residency: ...").
# Feeds filtered to one type keep plain titles, since the group says nothing.
# Readers sort by pubDate, so items in a grouped drop are stamped one second
# apart (the first item at the recorded release moment, each later one a
# second earlier); readers showing newest first then keep the group order.
# Drops before this date keep their published order and titles.
DROP_GROUPED_SINCE = date(2026, 11, 15)
# Display order of the groups. Shared with feed_group() below.
DROP_GROUP_ORDER = ["grants", "residencies", "fellowships", None]
DROP_GROUP_LABELS = {"grants": "Grant", "residencies": "Residency",
                     "fellowships": "Fellowship", None: "Open call"}


def feed_group(g):
    """The one group a grant is listed under in a grouped drop. Many grants
    match several types (a residency with a stipend also reads as a grant), so
    the most specific type wins: residency, then fellowship, grant."""
    for t in ("residencies", "fellowships", "grants"):
        if type_matches(g, t):
            return t
    return None


def added_date(g):
    return parse_date(g.get("addedDate") or g.get("feedDate"))


# Added-era drops cover Sunday to Saturday: the grants bot runs Sundays at
# 09:00 UTC, after that Sunday's 06:00 drop, so a Sunday addition goes into the
# NEXT drop instead of one already published.
def added_week(d):
    """Monday-keyed week whose Sunday drop carries a grant that joined on ``d``."""
    return week_start(d + timedelta(days=1))


# Added-era drops are released from 06:00 UTC on Sunday. Each drop's pubDate is
# the moment the publish run recorded it (kept in the ledger's "stamps"), not a
# fixed 06:00: cron runs start late, and readers that only take items newer than
# their last poll could otherwise skip a drop stamped before it was visible.
# drop_stamp() is the fallback for drops recorded without a stamp (seeded ones).
DROP_HOUR_UTC = 6


def drop_stamp(sunday):
    if sunday >= WEEKLY_BY_ADDED_SINCE:
        return datetime(sunday.year, sunday.month, sunday.day, DROP_HOUR_UTC, tzinfo=timezone.utc)
    return sunday


def drop_released(sunday, today):
    """True once the drop for ``sunday`` may be published (never with a future pubDate)."""
    if sunday > today:
        return False
    now = datetime.now(timezone.utc)
    if sunday == today == now.date() and isinstance(drop_stamp(sunday), datetime):
        return now >= drop_stamp(sunday)
    return True


def in_added_era(g):
    """True when a grant is released by addedDate: it joined in the window of the
    first added-era drop (from the Sunday before it, 1 Nov 2026, after that day's
    06:00 legacy drop) or later."""
    a = added_date(g)
    return bool(a) and added_week(a) >= week_start(WEEKLY_BY_ADDED_SINCE)


def open_for_drop(g, sunday):
    """True when grant ``g`` may go out in the drop on ``sunday``.

    From WEEKLY_BY_ADDED_SINCE a grant must still be open after the drop Sunday
    (one closing that day would arrive on its closing day), and a stated closing
    time counts: a call closing Monday 00:30 CET is closed by Sunday 23:30 UTC.
    Earlier drops keep the old date-only >= rule so their items stay put."""
    deadline = parse_date(g.get("deadline"))
    if deadline is None:
        return True
    if sunday < WEEKLY_BY_ADDED_SINCE:
        return deadline >= sunday
    moment = deadline_moment(g)
    if moment:
        deadline = moment[0].astimezone(timezone.utc).date()
    return deadline > sunday


def open_at(g, now):
    """True when grant ``g`` is still accepting applications at ``now`` (aware UTC):
    before its stated closing moment, else on or before its deadline date."""
    deadline = parse_date(g.get("deadline"))
    if deadline is None:
        return True
    moment = deadline_moment(g)
    if moment:
        return moment[0] > now
    return deadline >= now.date()


def drop_window(today):
    """(open_monday, last_released): the earliest drop not yet out, and the one
    released just before it. Only that latest released week may still be
    recorded; any other released week is closed, and a grant computed into it
    goes into the open drop instead."""
    open_monday = week_start(today)
    if drop_released(open_monday + timedelta(days=6), today):
        open_monday += timedelta(days=7)
    return open_monday, open_monday - timedelta(days=7)


def needs_recording(entry, last_released):
    """True when the latest released added-era drop is not yet in this feed's ledger."""
    return (last_released + timedelta(days=6) >= WEEKLY_BY_ADDED_SINCE
            and last_released.isoformat() not in entry["weeks"])


def bucket_date(g):
    """Monday of the week whose Sunday drop carries an added-era grant."""
    return added_week(added_date(g))


# Marker present in every generated static SEO page; the stale-page sweep only
# ever deletes directories whose page carries it.
STATIC_PAGE_MARKER = "canary:GD-7F3Q"


def weekly_grant_parts(g, today):
    """(escaped title, escaped UTM href, detail bits) for one grant's line in a
    weekly feed."""
    gtitle = escape(str(g.get("title", "Untitled")))
    gurl = escape(with_utm(g.get("url")) or PAGE_URL)
    bits = []
    org = g.get("organization")
    if org:
        bits.append(escape(str(org)))
    bits.append(f"deadline {escape(deadline_label(parse_date(g.get('deadline')), today))}")
    amount = g.get("amount")
    if amount:
        bits.append(escape(str(amount)))
    return gtitle, gurl, bits


def weekly_count_phrase(count, category, opp_type):
    """'2 new AI, Tech & Research grants' style phrase naming the feed's slice."""
    singular, plural = WEEKLY_NOUNS.get(opp_type, ("grant", "grants"))
    noun = singular if count == 1 else plural
    return f"{SYNDICATION_LABELS.get(category, category)} {noun}" if category else noun


def drop_title(g, gtitle, sunday):
    """Added-era item title with the deadline appended, for renderers (Slack)
    that show little more than the title."""
    if sunday < WEEKLY_BY_ADDED_SINCE:
        return gtitle
    d = parse_date(g.get("deadline"))
    if not d:
        return gtitle if "rolling" in gtitle.lower() else f"{gtitle} (rolling)"
    when = f"{d.day} {d:%b}" + (f" {d.year}" if d.year != sunday.year else "")
    return f"{gtitle} (closes {when})"


def drop_categories(g, sunday):
    """Added-era <category> elements: categories, regions and types, so readers
    can filter or tag. Legacy items stay exactly as published."""
    if sunday < WEEKLY_BY_ADDED_SINCE:
        return ""
    labels = []
    # The canonical category first: a categories[] list only widens the views,
    # and often leaves the primary out.
    for c in [g.get("category")] + list(g.get("categories") or []):
        if c:
            labels.append(CATEGORY_LABELS.get(c, str(c)))
    for r in [g.get("region")] + list(g.get("regions") or []):
        if r:
            labels.append(REGION_LABELS.get(r, str(r)))
    for t in FEED_TYPES:
        if type_matches(g, t):
            labels.append(WEEKLY_NOUNS[t][0].capitalize())
    seen = []
    for label in labels:
        if label not in seen:
            seen.append(label)
    return "".join(f"    <category>{escape(label)}</category>\n" for label in seen)


def drop_body(g, sunday, gurl, bits):
    """Item description. Added-era drops get one fact per line, a short lead
    and an explicit apply link; earlier drops keep their published one-liner."""
    if sunday < WEEKLY_BY_ADDED_SINCE:
        return f"<p>{' &middot; '.join(bits)}</p>"
    d = parse_date(g.get("deadline"))
    moment = deadline_moment(g)
    if d:
        when = f"{d.day} {d:%b %Y}" + (f", {moment[1]}" if moment else "")
    else:
        when = "Rolling, apply any time"
    lines = []
    if g.get("organization"):
        lines.append(f"<strong>{escape(str(g['organization']))}</strong>")
    lines.append(f"Deadline: {escape(when)}")
    if g.get("amount"):
        lines.append(f"Award: {escape(str(g['amount']))}")
    parts = [f"<p>{'<br>'.join(lines)}</p>"]
    lead = lead_text(g.get("description"), 300)
    if lead:
        parts.append(f"<p>{escape(lead)}</p>")
    parts.append(f'<p><a href="{gurl}">Apply on the organiser\'s site</a></p>')
    return "".join(parts)


def build_weekly_drop_items(monday, grants_in_week, today, slug, stamp=None, opp_type=None):
    """One week as a Sunday drop: one item per grant, no header item.

    Plain-text renderers such as Slack's RSS app truncate every item at a fixed
    length, so a single digest item only ever shows its first entry or two
    there. Splitting the week into per-grant items keeps the weekly cadence
    (nothing is emitted until the week has ended) while every grant arrives
    complete: title, link, organization, deadline and full amount. The drops
    carry no "N new grants - week of ..." header item: readers rendered its
    deliberately empty description as an odd trailing "()" line.
    """
    sunday = monday + timedelta(days=6)
    if not drop_released(sunday, today):
        # The week is still running; hold it back so subscribers get one
        # Sunday batch instead of a daily trickle.
        return ""
    open_at_stamp = [
        g for g in grants_in_week
        if open_for_drop(g, sunday)
    ]
    if not open_at_stamp:
        return ""
    base = stamp or drop_stamp(sunday)
    grouped = sunday >= DROP_GROUPED_SINCE

    def order(x):
        # Ties on deadline break on id: the recording run sees grants.json order and
        # every later run the ledger's sorted ids, so without the id the items of a
        # recorded drop would reshuffle (and commit) on the next run.
        key = (parse_date(x.get("deadline")) or date.max, str(x.get("id") or ""))
        if grouped:
            return (DROP_GROUP_ORDER.index(feed_group(x)),) + key
        return key

    items = []
    for pos, g in enumerate(sorted(open_at_stamp, key=order)):
        pub = rfc822(base - timedelta(seconds=pos)) if grouped else rfc822(base)
        # No visible URL line here: unlike the digest era, the grant's link is
        # the item's own <link>, which every renderer (Slack included) puts on
        # the title.
        # Label against the drop's own Sunday: a frozen item must not rewrite
        # itself to "deadline Closed" as the deadline later passes.
        gtitle, gurl, bits = weekly_grant_parts(g, sunday)
        key = g.get("id") or g.get("url") or str(g.get("title", "Untitled"))
        guid = f"{PAGE_URL}{slug}#week-{monday.isoformat()}-{key}"
        body = drop_body(g, sunday, gurl, bits)
        prefix = (f"{DROP_GROUP_LABELS[feed_group(g)]}: "
                  if grouped and opp_type is None else "")
        items.append(
            "  <item>\n"
            f"    <title>{prefix}{drop_title(g, gtitle, sunday)}</title>\n"
            f"    <link>{gurl}</link>\n"
            f'    <guid isPermaLink="false">{escape(guid)}</guid>\n'
            f"    <pubDate>{pub}</pubDate>\n"
            + drop_categories(g, sunday) +
            f"    <description><![CDATA[{body}]]></description>\n"
            "  </item>\n"
        )
    return "".join(items)


def build_weekly_item(monday, grants_in_week, today, slug, category=None, opp_type=None,
                      stamp=None):
    """One digest <item> covering a single week's releases.

    Weeks from WEEKLY_DROP_SINCE on are delegated to build_weekly_drop_items
    (one item per grant). Earlier weeks keep this single digest item, frozen so
    existing subscribers' guids stay stable.
    """
    sunday = monday + timedelta(days=6)
    if sunday >= WEEKLY_DROP_SINCE:
        return build_weekly_drop_items(monday, grants_in_week, today, slug, stamp=stamp,
                                       opp_type=opp_type)
    label = monday.strftime("%d %b %Y")

    # pubDate must not sit in the future or readers may hide the item: for the
    # current, still-running week stamp it today rather than at Sunday.
    stamp = sunday if sunday <= today else today

    # Skip grants already closed when this digest publishes. Filter against the
    # item's own stamp, not today: past weeks regenerate daily, and a today-based
    # filter would slowly empty archived items as their deadlines pass.
    open_at_stamp = [
        g for g in grants_in_week
        if (lambda d: d is None or d >= stamp)(parse_date(g.get("deadline")))
    ]
    if not open_at_stamp:
        return ""
    count = len(open_at_stamp)
    # Name the slice in the count phrase ("2 new AI, Tech & Research grants")
    # so a digest forwarded out of context still says what it covers.
    what = weekly_count_phrase(count, category, opp_type)
    title = f"{count} new {what} - week of {label}"

    rows = []
    for g in sorted(open_at_stamp, key=lambda x: (parse_date(x.get("deadline")) or date.max)):
        # The bare-URL line under the title serves plain-text renderers that
        # strip anchor tags; the href keeps the UTM tag.
        gtitle, gurl, bits = weekly_grant_parts(g, stamp)
        plain_url = escape(g.get("url") or PAGE_URL)
        rows.append(
            f'<li><a href="{gurl}"><strong>{gtitle}</strong></a><br>'
            f'<a href="{gurl}">{plain_url}</a><br>'
            f'{" &middot; ".join(bits)}</li>'
        )

    # The title already says "N new X - week of ...": start straight with the
    # listing so truncating renderers (Slack) spend their budget on grants.
    # No site footer: the only links in the feed are the grants' own.
    body = "<ul>\n" + "\n".join(rows) + "\n</ul>"

    # The guid MUST include the feed's own filename. Every weekly feed emits an
    # item per calendar week, so a guid keyed on the week alone would collide
    # across feeds: a reader subscribed to two weekly digests would treat two
    # DIFFERENT roundups as the same item and silently drop one of them.
    guid = f"{PAGE_URL}{slug}#week-{monday.isoformat()}"
    return (
        "  <item>\n"
        f"    <title>{escape(title)}</title>\n"
        f'    <guid isPermaLink="false">{escape(guid)}</guid>\n'
        f"    <pubDate>{rfc822(stamp)}</pubDate>\n"
        f"    <description><![CDATA[{body}]]></description>\n"
        "  </item>\n"
    )


# Deploy builds (jekyll.yml) regenerate feeds but cannot commit, so whatever
# they record would be lost. With GRANT_DESK_READONLY=1 a build never releases
# a drop the committed ledger has not recorded: that drop waits for the daily
# publish run, which records and commits it, then triggers the deploy.
READONLY = os.environ.get("GRANT_DESK_READONLY") == "1"


def local_ledger_is_stale():
    """True when this is a local (non-CI) run and origin/master has ledger
    changes this checkout lacks. Recording from a stale ledger would treat last
    week's already-sent grants as new and send them again under new guids, so
    such a run must not record anything. Best effort: if git or the network is
    unavailable, it says so and returns False."""
    if os.environ.get("GITHUB_ACTIONS") == "true":
        return False
    import subprocess
    repo = HERE.parent.parent
    try:
        subprocess.run(["git", "fetch", "--quiet", "origin", "master"], cwd=repo,
                       timeout=30, check=True, capture_output=True)
        out = subprocess.run(
            ["git", "rev-list", "--count", "HEAD..origin/master", "--",
             str(HERE / DROP_LEDGER)],
            cwd=repo, timeout=30, check=True, capture_output=True, text=True,
        ).stdout.strip()
    except Exception as exc:  # no git, offline, no remote
        print(f"Note: could not compare the drop ledger with origin ({exc}); recording anyway.")
        return False
    return out not in ("", "0")


def ledger_entry(raw):
    """Normalise a ledger entry to {"weeks": {monday: [ids]}, "sent": [ids]},
    plus "stamps": {monday: ISO UTC time the drop was recorded} once any drop has
    one. Entries written before the round-3 fixes (4 Nov 2026) were the bare
    weeks mapping."""
    if raw is None:
        return None
    if "weeks" not in raw:
        raw = {"weeks": raw, "sent": []}
    weeks = {m: list(ids) for m, ids in raw["weeks"].items()}
    sent = set(raw.get("sent") or [])
    for ids in weeks.values():
        sent.update(ids)
    entry = {"weeks": weeks, "sent": sorted(sent)}
    if raw.get("stamps"):
        entry["stamps"] = dict(raw["stamps"])
    return entry


def build_weekly_feed(grants, region, today, category=None, opp_type=None,
                      entry=None, by_id=None, seed=False):
    """Weekly digest feed: the slice's grants grouped into one Sunday drop per week.

    ``entry`` is this feed's ledger entry, updated in place: ``weeks`` holds the
    released drops (replayed verbatim) and ``sent`` every grant id that has ever
    gone out in this feed. ``sent`` is never pruned, so a long-lived grant whose
    week has aged out of ``weeks`` is not mistaken for new and sent again.
    ``seed`` marks a slice the ledger has never seen: its added-era history is
    laid out by addedDate and recorded, instead of dumped into one drop.

    Returns (xml, pending) where pending is True when a grant is still on its
    way to a future drop."""
    title, desc = feed_title_desc(region, category, opp_type=opp_type)
    filename = feed_filename(region, category=category, weekly=True, opp_type=opp_type)
    feed_url = PAGE_URL + filename
    by_id = by_id if by_id is not None else {g["id"]: g for g in grants if g.get("id")}
    if entry is None:
        entry, seed = {"weeks": {}, "sent": []}, True
    weeks_l = entry["weeks"]
    sent = set(entry["sent"])

    # Released weeks replay the ledger. by_id holds only feed-eligible grants,
    # so "feed": false still removes an item from a published drop.
    buckets = {}
    for monday_iso, ids in weeks_l.items():
        week = [by_id[i] for i in ids if i in by_id]
        if week:
            buckets[date.fromisoformat(monday_iso)] = week

    open_monday, last_released = drop_window(today)
    recording = needs_recording(entry, last_released)
    first_open = last_released if recording else open_monday
    for g in grants:
        if not in_added_era(g) or g.get("id") in sent:
            continue
        b = bucket_date(g)
        if not seed and b < first_open:
            b = first_open
        buckets.setdefault(b, []).append(g)

    def record(monday, now=None):
        """Freeze one released week. With ``now`` (the late-safe recording of
        the latest drop), a grant must also still be open at that moment: a
        drop recorded on Monday after a failed Sunday run must not send a call
        that closed overnight."""
        sunday = monday + timedelta(days=6)
        ids = sorted(
            g["id"] for g in buckets.get(monday, [])
            if g.get("id") and open_for_drop(g, sunday)
            and (now is None or open_at(g, now))
        )
        weeks_l[monday.isoformat()] = ids
        sent.update(ids)
        # Render exactly what was recorded, in this run as in every later one.
        buckets[monday] = [g for g in buckets.get(monday, []) if g.get("id") in ids]

    # Read-only runs (deploy builds, bot PR branches) record nothing: whatever
    # they wrote would never be committed, so it could not stay consistent.
    if READONLY:
        pass
    elif seed:
        for monday in sorted(buckets):
            if (monday + timedelta(days=6) >= WEEKLY_BY_ADDED_SINCE
                    and drop_released(monday + timedelta(days=6), today)):
                record(monday)
    elif recording:
        record(last_released, now=datetime.now(timezone.utc))
        # Freeze the real release moment as this drop's pubDate.
        entry.setdefault("stamps", {})[last_released.isoformat()] = (
            datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    entry["sent"] = sorted(sent)
    # Keep the replayable weeks to what a feed can still show; ``sent`` stays.
    horizon = open_monday - timedelta(weeks=LEDGER_WEEKS)
    for monday_iso in [m for m in weeks_l if date.fromisoformat(m) < horizon]:
        del weeks_l[monday_iso]
        entry.get("stamps", {}).pop(monday_iso, None)
    if "stamps" in entry and not entry["stamps"]:
        del entry["stamps"]

    def released(w):
        # A read-only run never publishes an added-era drop the committed ledger
        # has not recorded (this covers both the week awaiting its recording and
        # every week of a slice being seeded): it waits for the daily publish run.
        sunday = w + timedelta(days=6)
        if READONLY and sunday >= WEEKLY_BY_ADDED_SINCE and w.isoformat() not in weeks_l:
            return False
        return drop_released(sunday, today)

    pending = any(
        not released(w) and any(open_for_drop(g, w + timedelta(days=6))
                                for g in gs)
        for w, gs in buckets.items()
    )
    # Count only released drops toward MAX_WEEKS: held future weeks must not
    # push published history out of the window.
    # Weeks that render empty (everything closed before the drop) must not take
    # a MAX_WEEKS slot, or the oldest items flicker in and out between runs.
    weeks = sorted(
        (w for w in buckets
         if w >= HISTORY_FLOOR and released(w)
         and any(open_for_drop(g, w + timedelta(days=6))
                 for g in buckets[w])),
        reverse=True,
    )[:MAX_WEEKS]
    stamps = {m: datetime.strptime(v, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
              for m, v in (entry.get("stamps") or {}).items()}
    items = "".join(
        build_weekly_item(w, buckets[w], today, filename, category=category, opp_type=opp_type,
                          stamp=stamps.get(w.isoformat()))
        for w in weeks
    )
    build_date = rfc822(datetime.now(timezone.utc))

    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" '
        'xmlns:sy="http://purl.org/rss/1.0/modules/syndication/">\n'
        "<channel>\n"
        f"  <title>{escape(title)}</title>\n"
        f"  <link>{escape(PAGE_URL)}</link>\n"
        f"  <description>{escape(desc)}</description>\n"
        "  <language>en</language>\n"
        "  <ttl>1440</ttl>\n"
        "  <sy:updatePeriod>weekly</sy:updatePeriod>\n"
        "  <sy:updateFrequency>1</sy:updateFrequency>\n"
        f"  <lastBuildDate>{build_date}</lastBuildDate>\n"
        f'  <atom:link href="{escape(feed_url)}" rel="self" type="application/rss+xml"/>\n'
        + items
        + "</channel>\n"
        "</rss>\n"
    )
    return xml, pending


_BUILD_DATE_LINE = re.compile(r"  <lastBuildDate>[^<]*</lastBuildDate>\n")


def write_feed_if_changed(path, xml):
    """Write a feed only when something other than its lastBuildDate changed.
    Without this every run rewrote ~150 files for the timestamp alone: noisy
    commits, more bot push races, and readers re-downloading unchanged feeds.
    An untouched file keeps the lastBuildDate of its last real change, which is
    what the element means. Returns True when the file was written."""
    if path.exists():
        old = path.read_text(encoding="utf-8")
        if _BUILD_DATE_LINE.sub("", old) == _BUILD_DATE_LINE.sub("", xml):
            return False
    path.write_text(xml, encoding="utf-8")
    return True


# The one daily feed (30 Nov 2026): everything, unfiltered, for readers who do
# not want to wait for Sunday. A grant goes out on the day it was added: every
# recording run (a local run after adding grants, or the daily publish
# workflow) releases the feed-eligible grants added up to today that this feed
# has not sent yet, each filed under its own addedDate, so a day's drop only
# ever holds what was added that day. A grant committed without a generator
# run is released by the next morning's publish, still under the day it was
# added. One added so long ago that its day has left the DAILY_MAX_DAYS window
# (a late-merged PR with an old addedDate) is marked sent without appearing.
# It is independent of the weekly feeds: a grant appears here and, the Sunday
# after, in the weekly drops.
DAILY_FEED = "feed-daily.xml"
# How many days of drops the file carries. Additions run at roughly 8 a day, so
# two weeks is ~120 items; the weekly feeds are there for monthly readers.
DAILY_MAX_DAYS = 14
# How long the ledger keeps each day's ids (``sent`` is never pruned).
DAILY_LEDGER_DAYS = 60


def daily_stamp(day):
    """Fallback pubDate for an item recorded without a stamp (seeded ones)."""
    return datetime(day.year, day.month, day.day, DROP_HOUR_UTC, tzinfo=timezone.utc)


def daily_entry(raw):
    """Normalise the daily feed's ledger entry: {"days": {addedDate: [ids]},
    "sent": [ids], "stamps": {id: ISO UTC time the item was released}}.
    Returns (entry, seed); seed is True when the ledger has never seen the feed."""
    if raw is None:
        return {"days": {}, "sent": [], "stamps": {}}, True
    return {
        "days": {d: list(ids) for d, ids in (raw.get("days") or {}).items()},
        "sent": list(raw.get("sent") or []),
        "stamps": dict(raw.get("stamps") or {}),
    }, False


def build_daily_feed(grants, today, entry, by_id, seed=False):
    """The unfiltered daily feed. ``entry`` (see daily_entry) is updated in place.

    Seeding (the first run ever) lays the last DAILY_MAX_DAYS days out by
    addedDate without stamps, so a new subscriber does not start on an empty
    feed; everything older is marked sent so it never floods in later."""
    now = datetime.now(timezone.utc)
    days_l = entry["days"]
    stamps = entry["stamps"]
    sent = set(entry["sent"])
    floor = today - timedelta(days=DAILY_MAX_DAYS)

    if not READONLY:  # deploy builds replay the committed ledger, nothing more
        stamp_now = now.strftime("%Y-%m-%dT%H:%M:%SZ")
        for g in grants:
            gid, day = g.get("id"), added_date(g)
            if not gid or gid in sent or not day or day > today:
                continue
            # Closed calls are skipped but stay unsent: an extended deadline
            # can still bring one out, as long as its day is in the window.
            if not seed and not (open_for_drop(g, today) and open_at(g, now)):
                continue
            sent.add(gid)
            if day > floor and (not seed or open_for_drop(g, day)):
                days_l.setdefault(day.isoformat(), []).append(gid)
                if not seed:
                    # The real release moment is the pubDate (see DROP_HOUR_UTC).
                    stamps[gid] = stamp_now
        for ids in days_l.values():
            ids.sort()
    entry["sent"] = sorted(sent)
    horizon = today - timedelta(days=DAILY_LEDGER_DAYS)
    for day_iso in [d for d in days_l if date.fromisoformat(d) < horizon]:
        del days_l[day_iso]
    live = {i for ids in days_l.values() for i in ids}
    for gid in [i for i in stamps if i not in live]:
        del stamps[gid]
    if not stamps:
        del entry["stamps"]

    def order(g):
        return (DROP_GROUP_ORDER.index(feed_group(g)),
                parse_date(g.get("deadline")) or date.max, str(g.get("id") or ""))

    items = []
    for day_iso in sorted(days_l, reverse=True):
        day = date.fromisoformat(day_iso)
        if day <= floor:
            continue
        # by_id holds only feed-eligible grants, so "feed": false (or deleting
        # the grant) still removes an item that already went out.
        batch = sorted((by_id[i] for i in days_l[day_iso] if i in by_id), key=order)
        seen = {}  # release moment -> items so far, to keep group order per release
        for g in batch:
            raw = stamps.get(g["id"])
            base = (datetime.strptime(raw, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
                    if raw else min(daily_stamp(day), now))
            pos = seen[base] = seen.get(base, -1) + 1
            # Same item shape as the grouped Sunday drops: type-prefixed title,
            # deadline in the title, facts labelled against the item's own day
            # so a frozen item never rewrites itself as the deadline passes.
            gtitle, gurl, bits = weekly_grant_parts(g, day)
            guid = f"{PAGE_URL}{DAILY_FEED}#day-{day_iso}-{g['id']}"
            items.append(
                "  <item>\n"
                f"    <title>{DROP_GROUP_LABELS[feed_group(g)]}: {drop_title(g, gtitle, day)}</title>\n"
                f"    <link>{gurl}</link>\n"
                f'    <guid isPermaLink="false">{escape(guid)}</guid>\n'
                f"    <pubDate>{rfc822(base - timedelta(seconds=pos))}</pubDate>\n"
                + drop_categories(g, day) +
                f"    <description><![CDATA[{drop_body(g, day, gurl, bits)}]]></description>\n"
                "  </item>\n"
            )

    desc = (DESCRIPTION.split(" Updated")[0] + " Released daily: one entry per grant, on the "
            "day it is added, across every category, region and type.")
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" '
        'xmlns:sy="http://purl.org/rss/1.0/modules/syndication/">\n'
        "<channel>\n"
        f"  <title>{escape(TITLE)}: daily</title>\n"
        f"  <link>{escape(PAGE_URL)}</link>\n"
        f"  <description>{escape(desc)}</description>\n"
        "  <language>en</language>\n"
        "  <ttl>360</ttl>\n"
        "  <sy:updatePeriod>daily</sy:updatePeriod>\n"
        "  <sy:updateFrequency>1</sy:updateFrequency>\n"
        f"  <lastBuildDate>{rfc822(now)}</lastBuildDate>\n"
        f'  <atom:link href="{escape(PAGE_URL + DAILY_FEED)}" rel="self" type="application/rss+xml"/>\n'
        + "".join(items)
        + "</channel>\n"
        "</rss>\n"
    )


def ics_escape(value):
    if not value:
        return ""
    return (
        str(value)
        .replace("\\", "\\\\")
        .replace(",", "\\,")
        .replace(";", "\\;")
        .replace("\n", "\\n")
        .replace("\r", "")
    )


def fold_line(line):
    if len(line.encode("utf-8")) <= 75:
        return line
    out = []
    current = ""
    for ch in line:
        candidate = current + ch
        if len(candidate.encode("utf-8")) > 75:
            out.append(current)
            current = " " + ch
        else:
            current = candidate
    out.append(current)
    return "\r\n".join(out)


def calendar_filename(region, category=None, opp_type=None):
    """Same slot order as feed_filename: calendar [cat-<category>] [region] [type]."""
    parts = ["calendar"]
    if category:
        parts.append("cat")
        parts.append(category)
    if region:
        parts.append(region.lower())
    if opp_type:
        parts.append(opp_type)
    if len(parts) == 1:
        return "calendar.ics"
    return "-".join(parts) + ".ics"


# Closed deadlines stay on calendars this long (was 60 days: most of
# calendar.ics was past events, 1.2 MB). The picker's coverage note says the same.
CAL_LINGER_DAYS = 14
# Event descriptions carry a lead, not the full write-up (avg 1,240 chars).
CAL_DESC_MAX = 400


def deadline_moment(grant):
    """(aware datetime, label like '17:00 CET') when the grant states a deadline
    time and IANA zone (deadlineTime/deadlineTz), else None."""
    d = parse_date(grant.get("deadline"))
    t, tz = grant.get("deadlineTime"), grant.get("deadlineTz")
    if not (d and t and tz):
        return None
    # Strict HH:MM, 00:00-23:59, exactly what deadlineMoment() in index.html accepts.
    tm = re.fullmatch(r"([01]\d|2[0-3]):([0-5]\d)", str(t))
    if not tm:
        return None
    hh, mm = int(tm.group(1)), int(tm.group(2))
    tz = str(tz)
    try:
        from zoneinfo import ZoneInfo
        moment = datetime(d.year, d.month, d.day, hh, mm, tzinfo=ZoneInfo(tz))
    except Exception:  # unknown zone
        return None
    if moment.replace(fold=1).utcoffset() != moment.utcoffset():
        # A wall time skipped or repeated by a DST change names no single
        # instant (and the site's JS would pick another one): unreadable.
        return None
    # One labelling rule, shared with deadlineMoment() in index.html: letter
    # abbreviations only for European, American and Australian zones (the ones
    # browsers can name too), "<City> time" elsewhere.
    abbr = moment.tzname() or tz
    if tz == "Etc/GMT+12":
        abbr = "AoE"
    elif tz.startswith("Etc/GMT") and len(tz) > 7:
        # POSIX sign is inverted: Etc/GMT-5 is UTC+5.
        off = tz[7:]
        abbr = "UTC" + ("+" if off.startswith("-") else "-") + off[1:]
    elif tz.startswith("Etc/") or tz == "UTC":
        abbr = "UTC"
    elif abbr.startswith(("+", "-")) or not tz.startswith(("Europe/", "America/", "Australia/")):
        abbr = tz.split("/")[-1].replace("_", " ") + " time"
    return moment, f"{hh:02d}:{mm:02d} {abbr}"


def cal_events(grants, today):
    """Grants that appear on a calendar: dated, closed no longer than CAL_LINGER_DAYS ago."""
    out = []
    for g in grants:
        d = parse_date(g.get("deadline"))
        if d and (today - d).days <= CAL_LINGER_DAYS:
            out.append(g)
    return out


def lead_text(text, limit=CAL_DESC_MAX):
    """First sentences of ``text`` up to ``limit`` characters."""
    text = " ".join(str(text or "").split())
    if len(text) <= limit:
        return text
    cut = text[:limit]
    stop = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
    return (cut[:stop + 1] if stop > limit // 3 else cut.rsplit(" ", 1)[0] + "...")


# The one component an event-less calendar carries (RFC 5545 forbids none).
EMPTY_CALENDAR_COMPONENT = [
    "BEGIN:VTIMEZONE",
    "TZID:UTC",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0000",
    "TZOFFSETTO:+0000",
    "TZNAME:UTC",
    "END:STANDARD",
    "END:VTIMEZONE",
]


def build_calendar(grants, today, region=None, category=None, opp_type=None):
    now_stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    suffix_parts = []
    if opp_type:
        suffix_parts.append(OPPORTUNITY_TYPE_TITLE_PHRASE.get(opp_type, opp_type))
    if category:
        suffix_parts.append(SYNDICATION_LABELS.get(category, category))
    if region:
        suffix_parts.append(REGION_LABELS.get(region, region))
    name_suffix = f" - {', '.join(suffix_parts)}" if suffix_parts else ""
    desc_suffix = f" Filtered to: {', '.join(suffix_parts)}." if suffix_parts else ""
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//The Grant Desk//Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"NAME:{ics_escape(TITLE + ' deadlines' + name_suffix)}",
        f"X-WR-CALNAME:{ics_escape(TITLE + ' deadlines' + name_suffix)}",
        f"X-WR-CALDESC:{ics_escape(DESCRIPTION + desc_suffix)}",
        "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
        "X-PUBLISHED-TTL:PT12H",
    ]
    grants = filter_grants(grants, region, category=category, opp_type=opp_type)
    for grant in cal_events(grants, today):
        deadline = parse_date(grant.get("deadline"))
        end = deadline + timedelta(days=1)
        moment = deadline_moment(grant)
        title = grant.get("title", "Untitled")
        url = grant.get("url") or ""
        guid = grant.get("id") or url or title
        uid = f"{guid}@artificialnouveau.github.io"
        apply_url = with_utm(url)

        org = grant.get("organization", "")
        location = grant.get("location", "")
        amount = grant.get("amount", "")
        duration = grant.get("duration", "")

        desc_parts = []
        if moment:
            desc_parts.append(f"Closes {deadline.strftime('%d %b %Y')} at {moment[1]}.")
        if grant.get("description"):
            desc_parts.append(lead_text(grant["description"]))
        meta_bits = []
        if org:
            meta_bits.append(f"Organisation: {org}")
        if location:
            meta_bits.append(f"Location: {location}")
        if amount:
            meta_bits.append(f"Award: {amount}")
        if duration:
            meta_bits.append(f"Duration: {duration}")
        if meta_bits:
            desc_parts.append("\n".join(meta_bits))
        if url:
            desc_parts.append(f"More: {apply_url}")
        desc = "\n\n".join(desc_parts)

        event = [
            "BEGIN:VEVENT",
            f"UID:{uid}",
            f"DTSTAMP:{now_stamp}",
            # A deadline is a reminder, not a meeting: never mark the subscriber
            # busy (free/busy lookups and booking tools would block the slot).
            "TRANSP:TRANSPARENT",
        ]
        if moment:
            # A stated time and zone becomes a timed event (in UTC, so no
            # VTIMEZONE is needed) ending at the deadline, so every subscriber
            # sees it in their own time zone.
            close = moment[0].astimezone(timezone.utc)
            event += [
                f"DTSTART:{(close - timedelta(minutes=30)).strftime('%Y%m%dT%H%M%SZ')}",
                f"DTEND:{close.strftime('%Y%m%dT%H%M%SZ')}",
                f"SUMMARY:{ics_escape(f'Deadline {moment[1]}: ' + title)}",
            ]
        else:
            event += [
                f"DTSTART;VALUE=DATE:{deadline.strftime('%Y%m%d')}",
                f"DTEND;VALUE=DATE:{end.strftime('%Y%m%d')}",
                f"SUMMARY:{ics_escape('Deadline: ' + title)}",
            ]
        event += [
            f"DESCRIPTION:{ics_escape(desc)}",
        ]
        if url:
            event.append(f"URL:{apply_url}")
        if location:
            event.append(f"LOCATION:{ics_escape(location)}")
        event.append("END:VEVENT")
        lines.extend(event)

    if not any(line == "BEGIN:VEVENT" for line in lines):
        # RFC 5545 needs at least one component. A quiet calendar carries a bare
        # UTC time zone rather than a placeholder event subscribers would see.
        lines += EMPTY_CALENDAR_COMPONENT
    lines.append("END:VCALENDAR")
    return "\r\n".join(fold_line(line) for line in lines) + "\r\n"


def retired_calendar():
    """A retired calendar: no events, and a name and description that point
    subscribers to the picker, so their copy empties instead of going stale."""
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//The Grant Desk//Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"NAME:{ics_escape(TITLE + ' deadlines (retired)')}",
        f"X-WR-CALNAME:{ics_escape(TITLE + ' deadlines (retired)')}",
        "X-WR-CALDESC:" + ics_escape(
            "This calendar has been retired and no longer lists deadlines. Subscribe "
            f"to a current Grant Desk calendar at {PAGE_URL} instead."),
        "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
        "X-PUBLISHED-TTL:PT12H",
    ] + EMPTY_CALENDAR_COMPONENT + ["END:VCALENDAR"]
    return "\r\n".join(fold_line(line) for line in lines) + "\r\n"


SITE_ROOT_URL = "https://www.artificialnouveau.com/"
GRANTS_BASE_PATH = "smalltools/grants/"

REGION_PHRASE = {
    "EU": "Europe",
    "US": "the US",
    "UK": "the UK",
    "NL": "the Netherlands",
    "Switzerland": "Switzerland",
    "Asia": "Asia",
    "China-HK-Taiwan": "China, Hong Kong and Taiwan",
    "Africa": "Africa",
    "Canada": "Canada",
    "Australia": "Australia",
    "LatAm": "Latin America",
    "Remote": "Remote (work-from-anywhere)",
    "Worldwide": "Worldwide",
}

REGION_TITLE_TAIL = {
    "EU": "in Europe",
    "US": "in the US",
    "UK": "in the UK",
    "NL": "in the Netherlands",
    "Switzerland": "in Switzerland",
    "Asia": "in Asia",
    "China-HK-Taiwan": "in China, Hong Kong and Taiwan",
    "Africa": "in Africa",
    "Canada": "in Canada",
    "Australia": "in Australia",
    "LatAm": "in Latin America",
    "Remote": "(Remote)",
    "Worldwide": "(Worldwide)",
}

CATEGORY_TITLE_PHRASE = {
    "ai": "AI and AI Safety",
    "tech": "Tech and Infrastructure",
    "research": "Research and Journalism",
    "writers": "Writing and Translation",
    "film": "Film and Video",
    "arts": "Visual and Media Arts",
    "game": "Game Design",
    "design": "Design",
    "audio": "Audio, Sound and Music",
    "cross": "Cross-Disciplinary and Social Impact",
}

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

# Type rules for the four feed/picker types. These MUST stay identical to the
# website's TYPE_RULES in index.html (residency, fellowship, grant), so a
# call the site labels "Grant" is in the Grants feed and calendar too, and vice
# versa. main() warns when the two drift. Each rule is (tag regex, title regex),
# searched in lowercase; tags starting "no-" (no-stipend) and the cash-award tag
# say nothing about type and are ignored. Every rule matches whole words (tags
# split on hyphens): "Funded residency", "Grantham" and "Immigrant" are not
# grants, "monaco-presidency" is not a residency, "Awarded Residency" is not a
# prize, and fully-funded / eu-funded tags say nothing. "stipend" and "fonds" match inside
# words for German and Dutch compounds (Arbeitsstipendium, Stimuleringsfonds).
FEED_TYPE_RULES = {
    "residencies": (r"(^|-)(residenc(y|ies|es?)|artist-in-residence)(-|$)", r"\bresidenc(y|ies|es?)\b"),
    "fellowships": (r"fellowship", r"fellowship"),
    "grants": (
        r"(^|-)((micro|sub|mega)?grants?|regranting|funds?|funding|subsid(y|ies)|bursar(y|ies)|stipends?|scholarships?|commissions?)(-|$)|fonds",
        r"\b((micro|sub|mega)?grants?|regranting|funds?|funding|bursar(y|ies)|subsid(y|ies)|scholarships?|support scheme)\b|stipend|fonds",
    ),
}
# The site's TYPE_RULES key for each feed type, for the drift check.
SITE_TYPE_KEYS = {"residencies": "residency", "fellowships": "fellowship",
                  "grants": "grant"}
# re.ASCII: JavaScript regexes without the u flag treat accented letters as
# non-word characters for \b, so Python must too or the two could disagree.
_FEED_TYPE_RES = {t: (re.compile(a, re.ASCII), re.compile(b, re.ASCII))
                  for t, (a, b) in FEED_TYPE_RULES.items()}

# "open-calls" is a static SEO page type only (not in the picker); it keeps its
# own exact-tag and title-phrase rule.
OPEN_CALL_TAGS = {"open-call", "exhibition", "festival"}
OPEN_CALL_TITLE_KEYS = ["open call", "submissions"]

# "curator" is a static SEO page type too. Keep both patterns identical to the
# 'curatorial' entry of TYPE_RULES in index.html.
CURATOR_TAG_RE = re.compile(r"(^|-)(curatorial|curating|curation)(-|$)", re.ASCII)
CURATOR_TITLE_RE = re.compile(r"\bcurat(ors?|orial|ing|ion)\b", re.ASCII)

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


def type_tags(grant):
    return [t for t in (str(x).lower() for x in (grant.get("tags") or []))
            if t != "cash-award" and not t.startswith("no-")]


def type_matches(grant, opp_type):
    if not opp_type:
        return True
    tags = type_tags(grant)
    title = str(grant.get("title") or "").lower()
    if opp_type == "open-calls":
        return bool(set(tags) & OPEN_CALL_TAGS) or any(k in title for k in OPEN_CALL_TITLE_KEYS)
    if opp_type == "curator":
        return any(CURATOR_TAG_RE.search(t) for t in tags) or bool(CURATOR_TITLE_RE.search(title))
    tag_re, title_re = _FEED_TYPE_RES[opp_type]
    return any(tag_re.search(t) for t in tags) or bool(title_re.search(title))


# The line in index.html's grantRegions() that puts NL grants in the Europe view
# (see region_matches). The drift check fails when it is changed on one side only.
SITE_NL_IN_EU_LINE = "if (out.includes('NL') && !out.includes('EU')) out.push('EU');"


def check_rules_match_site():
    """Warn when index.html's TYPE_RULES no longer match FEED_TYPE_RULES, or its
    NL-in-Europe region rule is gone. Returns True when they drifted."""
    try:
        html = (HERE / "index.html").read_text(encoding="utf-8")
    except OSError:
        return False
    drifted = False
    for feed_type, site_key in SITE_TYPE_KEYS.items():
        m = re.search(r"\['" + site_key + r"',\s*/(.+?)/,\s*/(.+?)/\]", html)
        if not m or (m.group(1), m.group(2)) != FEED_TYPE_RULES[feed_type]:
            drifted = True
            print(f"WARNING: index.html TYPE_RULES '{site_key}' differs from "
                  f"FEED_TYPE_RULES['{feed_type}']; site filter and feeds disagree.")
    if SITE_NL_IN_EU_LINE not in html:
        drifted = True
        print("WARNING: index.html grantRegions() no longer has the NL-in-Europe rule "
              "that region_matches() applies; site filter and feeds disagree.")
    return drifted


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


def inject_into_main_index(grants, today):
    index_path = HERE / "index.html"
    text = index_path.read_text(encoding="utf-8")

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
    overlap_block = build_overlap_note(overlap_sample(grants, today))
    text = re.sub(
        r"<!-- BEGIN_OVERLAP_NOTE -->.*?<!-- END_OVERLAP_NOTE -->",
        lambda m: overlap_block,
        text,
        flags=re.DOTALL,
    )

    index_path.write_text(text, encoding="utf-8")


# Root-level directories that are never their own indexable page: build output,
# asset stores, source trees, and the grants tree (enumerated separately below).
SITEMAP_SKIP_DIRS = {
    "_site",
    "_includes",
    "_layouts",
    "_posts",
    "assets",
    "demo",
    "smalltools",
    "workshops",
    "artnoudrones",
    "voice_mixer",
}

_HEAD_RE = re.compile(r"<head\b.*?</head>", re.S | re.I)
_ROBOTS_NOINDEX_RE = re.compile(r"<meta[^>]+name=[\"']robots[\"'][^>]*noindex", re.I)
_META_REFRESH_RE = re.compile(r"<meta[^>]+http-equiv=[\"']refresh[\"']", re.I)
_FRONTMATTER_RE = re.compile(r"\A---\s*\n(.*?)\n---\s*\n", re.S)


def is_indexable_page(path):
    """True if the file at `path` should appear in sitemap.xml.

    Excludes pages that opt out of indexing (a robots noindex meta tag, or Jekyll
    `indexing: false` frontmatter, which _includes/head.html renders as noindex)
    and redirect stubs (meta http-equiv=refresh), which have no content of their
    own and only exist to forward to their target.

    The noindex/refresh checks are scoped to <head> on purpose: some pages carry
    those strings inside inline JavaScript that writes markup for a different
    document, and a whole-file match would wrongly drop them.
    """
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False

    fm = _FRONTMATTER_RE.match(text)
    if fm and re.search(r"^\s*indexing:\s*false\s*$", fm.group(1), re.M | re.I):
        return False

    head_match = _HEAD_RE.search(text)
    head = head_match.group(0) if head_match else text[:4000]
    if _ROBOTS_NOINDEX_RE.search(head) or _META_REFRESH_RE.search(head):
        return False
    return True


def _index_file(directory):
    for name in ("index.html", "index.md"):
        candidate = directory / name
        if candidate.exists():
            return candidate
    return None


def discover_smalltools_pages(repo_root):
    smalltools = repo_root / "smalltools"
    found = []
    if not smalltools.exists():
        return found
    for child in sorted(smalltools.iterdir()):
        if not child.is_dir() or child.name == "grants":
            continue
        index = _index_file(child)
        if index and is_indexable_page(index):
            found.append(f"smalltools/{child.name}/")
    return found


def discover_site_pages(repo_root):
    """Top-level section pages (/gallery/, /press/, /talks/, ...).

    Discovered rather than hardcoded so a new section directory lands in the
    sitemap without anyone remembering to edit this list.
    """
    found = []
    for child in sorted(repo_root.iterdir()):
        if not child.is_dir() or child.name.startswith("."):
            continue
        if child.name in SITEMAP_SKIP_DIRS:
            continue
        index = _index_file(child)
        if index and is_indexable_page(index):
            found.append(f"{child.name}/")
    return found


def discover_post_pages(repo_root):
    """Gallery entries built from _posts.

    _config.yml gives posts the permalink /gallery/:title/, where :title is the
    post filename with its leading date stripped.
    """
    posts_dir = repo_root / "_posts"
    found = []
    if not posts_dir.exists():
        return found
    for post in sorted(posts_dir.iterdir()):
        if post.suffix.lower() not in (".md", ".markdown", ".html"):
            continue
        match = re.match(r"^\d{4}-\d{2}-\d{2}-(.+)$", post.stem)
        if not match:
            continue
        if not is_indexable_page(post):
            continue
        found.append(f"gallery/{match.group(1)}/")
    return found


def build_sitemap(static_paths, today, repo_root):
    lastmod = today.isoformat()
    urls = []
    urls.append(SITE_ROOT_URL)
    for path in discover_site_pages(repo_root):
        urls.append(SITE_ROOT_URL + path)
    for path in discover_post_pages(repo_root):
        urls.append(SITE_ROOT_URL + path)
    urls.append(SITE_ROOT_URL + "smalltools/")
    for path in discover_smalltools_pages(repo_root):
        urls.append(SITE_ROOT_URL + path)
    urls.append(SITE_ROOT_URL + GRANTS_BASE_PATH)
    for path in static_paths:
        urls.append(SITE_ROOT_URL + GRANTS_BASE_PATH + path + "/")

    seen = set()
    deduped = []
    for u in urls:
        if u not in seen:
            seen.add(u)
            deduped.append(u)

    body_parts = ['<?xml version="1.0" encoding="UTF-8"?>']
    body_parts.append('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    for u in deduped:
        body_parts.append(
            f"  <url><loc>{escape(u)}</loc><lastmod>{lastmod}</lastmod></url>"
        )
    body_parts.append("</urlset>\n")
    return "\n".join(body_parts)


def build_robots_txt():
    sitemap_url = SITE_ROOT_URL + "sitemap.xml"
    return (
        "User-agent: *\n"
        "Allow: /\n"
        "\n"
        f"Sitemap: {sitemap_url}\n"
    )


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


def build_llms_txt(available_slugs):
    base = SITE_ROOT_URL + GRANTS_BASE_PATH
    countries = " - ".join(
        f"[{COUNTRIES[c][0]}]({base}{c}/)" for c in COUNTRIES if c in available_slugs)
    return f"""# The Grant Desk

A curated database of paid grants, fellowships and residencies for artists, researchers and technologists working in AI and AI safety, digital and mixed-media arts, film and video, research and journalism, tech and infrastructure, and cross-disciplinary practice.

Maintained by Ahnjili ZhuParris. Updated weekly. Almost every entry is funded; a few notable unpaid open calls and festival submissions are included as clearly flagged exceptions.

## Primary

- [The Grant Desk (interactive)]({base}): Filterable list of all active grants, fellowships and residencies.
- [All grants RSS feed]({base}feed-weekly.xml): Weekly Sunday drop RSS feed, one item per grant.
- [All grants daily RSS feed]({base}{DAILY_FEED}): Daily RSS feed, one item per grant, released the day it is added.
- [All grants calendar (.ics)]({base}calendar.ics): ICS calendar of all upcoming deadlines.

## By category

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

## By region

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

## By opportunity type

- [Artist residencies]({base}residencies/)
- [Fellowships]({base}fellowships/)
- [Open calls]({base}open-calls/)
- [Curatorial opportunities]({base}curator/)

## By country

Country pages are emitted only where enough active entries exist, so this list changes over time. Check the sitemap for the current set.

- {countries}

## Data

- [embed.json]({base}embed.json): The soonest-closing active entries (up to {EMBED_COUNT}), factual fields only, powering the embeddable widget at {base}embed.js.
- [grants.json]({base}grants.json): Source of truth, machine-readable. Each entry has: id, title, organization, location, region, regions, amount, duration, startDate, deadline, deadlineTime, deadlineTz, addedDate, feedDate, category, categories, applicant, description, url, tags, fee, featured, eligibility, attendance, career, ageCap.
"""


def main():
    src = HERE / "grants.json"
    data = json.loads(src.read_text(encoding="utf-8"))
    grants = data.get("grants", []) or []
    # UTC, matching the drop stamps and the 06:00 UTC workflow: a local run just
    # after midnight CET on a Sunday must not publish that Sunday's drop early.
    today = datetime.now(timezone.utc).date()
    # GRANT_DESK_STRICT=1 (set by the publish and prune workflows) turns rule
    # drift into a failed run, before anything is written. Deploy builds stay
    # warning-only so the site never stops deploying over it.
    if check_rules_match_site() and os.environ.get("GRANT_DESK_STRICT") == "1":
        print("ERROR: fix the drift between index.html and generate_feed.py, then rerun.")
        return 1

    for g in grants:
        if (g.get("deadlineTime") or g.get("deadlineTz")) and not deadline_moment(g):
            print(f"WARNING: {g.get('id')}: deadlineTime/deadlineTz unreadable "
                  f"({g.get('deadlineTime')!r}, {g.get('deadlineTz')!r}; needs HH:MM 00:00-23:59, a "
                  "known IANA zone, and a time not skipped or repeated by a DST change); "
                  "calendar shows an all-day event.")
        elif g.get("deadlineTime") == "00:00":
            print(f"WARNING: {g.get('id')}: deadlineTime {g['deadlineTime']} is ambiguous; store "
                  "midnight as 23:59 on the last day applications are accepted.")
    # Per-grant opt-out: "feed": false keeps an entry off every RSS feed while
    # leaving it on the website, static pages and calendars. Grants added before
    # the addedDate era only ever appear through the ledger's frozen weeks.
    feed_grants = [g for g in grants if g.get("feed") is not False and in_added_era(g)]
    by_id = {g["id"]: g for g in grants if g.get("id") and g.get("feed") is not False}
    ledger_path = HERE / DROP_LEDGER
    ledger = json.loads(ledger_path.read_text(encoding="utf-8")) if ledger_path.exists() else {}
    global READONLY
    if not READONLY and local_ledger_is_stale():
        READONLY = True
        print("WARNING: origin/master has newer drop-ledger commits than this checkout. "
              "Running read-only (no drop recorded, nothing re-sent). Pull, then run again.")
    # Ids of grants that no longer exist can never be sent again: drop them so
    # the ledger does not grow forever.
    all_ids = {g["id"] for g in grants if g.get("id")}
    new_ledger = {}

    region_options = [None] + PICKER_REGIONS

    written = []  # (filename, grants in slice) for every feed file written
    typed_manifest = []

    def emit(region, category=None, opp_type=None):
        """Write the weekly-digest feed for one slice.

        Untyped slices are always written, empty or not, so the picker's default
        paths can never break. Typed slices are pruned: most of the type
        cross-product is empty, so a typed feed is only CREATED once it has an
        item or a grant on its way. Once published, though, it keeps being
        written even when it goes quiet, exactly like the calendars: a feed URL
        that starts returning 404 makes readers give up on it. The manifest
        lists only typed feeds with something in them, so the picker never
        offers a dead one.
        """
        filtered = filter_grants(feed_grants, region, category=category, opp_type=opp_type)
        wname = feed_filename(region, category=category, weekly=True, opp_type=opp_type)
        published = (HERE / wname).exists()
        # A slice the ledger has never seen starts empty and is seeded from addedDate.
        entry = ledger_entry(ledger.get(wname))
        seed = entry is None
        if seed:
            entry = {"weeks": {}, "sent": []}
        if opp_type and not filtered and not any(entry["weeks"].values()) and not published:
            # Nothing to show and nothing published. Keep the tombstone: an
            # emptied slice that refills must not re-seed and re-send. It still
            # records each released drop (as empty, keeping only the latest), so
            # a grant edited into the slice later goes into the next drop instead
            # of being recorded late into one that already went out.
            if not seed:
                _, last_released = drop_window(today)
                if not READONLY and needs_recording(entry, last_released):
                    entry["weeks"] = {last_released.isoformat(): []}
                    entry.pop("stamps", None)
                new_ledger[wname] = entry
            return
        xml, pending = build_weekly_feed(filtered, region, today, category=category,
                                         opp_type=opp_type, entry=entry, by_id=by_id, seed=seed)
        # The entry is kept even when the file is not written, so a type feed
        # that comes back never re-sends or back-dates what it already sent.
        new_ledger[wname] = entry
        live = "<item>" in xml or pending
        if opp_type and not live and not published:
            return
        write_feed_if_changed(HERE / wname, xml)
        written.append((wname, len(filtered)))
        if opp_type and live:
            # The manifest keys on the BARE slice name (no -weekly suffix): the
            # picker strips the suffix before its lookup.
            typed_manifest.append(feed_filename(region, category=category, opp_type=opp_type))

    type_options = [None] + FEED_TYPES

    # Category x Region x Type cross-product, over the categories the PICKER can
    # actually offer. TIMELINE IS DELIBERATELY NOT PART OF THIS CROSS: it
    # multiplied every slice by four for the least benefit, and "closing in the
    # next 30 days" is a question the website answers better than a feed reader
    # can. Timeline survives below as a standalone filter.
    for opp_type in type_options:
        for category in [None] + PICKER_CATEGORIES:
            for region in region_options:
                emit(region, category=category, opp_type=opp_type)

    # Only picker-selectable feeds are built (4 Nov 2026); the orphan sweep
    # below deletes anything else.

    # The unfiltered daily feed, with its own ledger entry (see DAILY_FEED).
    d_entry, d_seed = daily_entry(ledger.get(DAILY_FEED))
    daily_xml = build_daily_feed(feed_grants, today, d_entry, by_id, seed=d_seed)
    new_ledger[DAILY_FEED] = d_entry
    write_feed_if_changed(HERE / DAILY_FEED, daily_xml)

    # Orphan sweep. Narrowing the axes (or pruning an empty type slice) leaves
    # files on disk that nothing generates any more; without this they linger
    # forever, get served as stale feeds and bloat the repo. Only weekly files
    # are generated now, so this also clears the retired per-grant files.
    current = {w for w, _ in written} | {DAILY_FEED}
    orphans = sorted(
        f.name for f in HERE.glob("feed*.xml") if f.name not in current
    )
    for name in orphans:
        (HERE / name).unlink()
    for entry in new_ledger.values():
        entry["sent"] = [i for i in entry["sent"] if i in all_ids]
        slots = entry["days"] if "days" in entry else entry["weeks"]
        for m in list(slots):
            slots[m] = [i for i in slots[m] if i in all_ids]
    if READONLY:
        new_ledger = ledger  # read-only runs never change the ledger on disk
    # Retired feeds drop out of the ledger with their files. One feed per line
    # keeps bot/recheck PR merges from conflicting on a single huge line.
    if new_ledger != ledger:
        ledger_path.write_text(
            "{\n" + ",\n".join(
                json.dumps(k) + ":" + json.dumps(v, sort_keys=True, separators=(",", ":"))
                for k, v in sorted(new_ledger.items())
            ) + "\n}\n",
            encoding="utf-8",
        )
        print(f"Updated {DROP_LEDGER} ({len(new_ledger)} feeds).")
    if orphans:
        print(f"Removed {len(orphans)} stale feed file(s) no longer generated.")

    cals_written = []
    typed_cal_manifest = []

    empty_cals = []

    def emit_cal(region, category=None, opp_type=None):
        """Mirrors emit() for feeds. A typed calendar with no events is not
        created, but one that was ever published keeps being written (empty), so
        subscribers never hit a 404; Google freezes a calendar whose URL 404s.
        The manifest lists typed calendars with upcoming deadlines, plus every
        written calendar that has none, so the picker can say so."""
        sliced = filter_grants(grants, region, category=category, opp_type=opp_type)
        name = calendar_filename(region, category=category, opp_type=opp_type)
        now = datetime.now(timezone.utc)

        def still_open(g):
            m = deadline_moment(g)
            if m:
                return m[0] >= now
            d = parse_date(g.get("deadline"))
            return bool(d) and d >= today

        upcoming = any(still_open(g) for g in sliced)
        if opp_type and not cal_events(sliced, today) and not (HERE / name).exists():
            return
        (HERE / name).write_text(
            build_calendar(grants, today, region=region, category=category, opp_type=opp_type),
            encoding="utf-8",
        )
        cals_written.append(name)
        if opp_type and upcoming:
            typed_cal_manifest.append(name)
        if not upcoming:
            empty_cals.append(name)

    # Only the calendar picker's combinations, the same slices as the RSS
    # feeds. Everything else is retired (served empty, then swept) below.
    for opp_type in [None] + FEED_TYPES:
        for category in [None] + PICKER_CATEGORIES:
            for region in [None] + CAL_PICKER_REGIONS:
                emit_cal(region, category=category, opp_type=opp_type)

    # Written here, after BOTH the feed and calendar loops, so the manifest can
    # record the pruned type slices for each. The pickers read it to avoid
    # offering a combination that produced no file.
    (HERE / "feeds-manifest.json").write_text(
        json.dumps({
            "typedFeeds": sorted(typed_manifest),
            "typedCalendars": sorted(typed_cal_manifest),
            "emptyCalendars": sorted(empty_cals),
        }, separators=(",", ":")),
        encoding="utf-8",
    )

    LIVE_TYPED_FEEDS.update(typed_manifest)
    LIVE_TYPED_CALENDARS.update(typed_cal_manifest)

    stale_cals = sorted(
        f.name for f in HERE.glob("calendar*.ics") if f.name not in set(cals_written)
    )
    if today < CAL_RETIRE_UNTIL:
        for nm in stale_cals:
            (HERE / nm).write_text(retired_calendar(), encoding="utf-8")
        if stale_cals:
            print(f"Served {len(stale_cals)} retired calendar(s) empty until "
                  f"{CAL_RETIRE_UNTIL.isoformat()}.")
    else:
        for nm in stale_cals:
            (HERE / nm).unlink()
        if stale_cals:
            print(f"Removed {len(stale_cals)} stale calendar file(s) no longer generated.")

    print(f"Wrote {len(written)} weekly-digest RSS feeds (one Sunday drop per week):")
    for wname, count in written:
        print(f"  {wname}: {count} added-era grants in slice")
    print(f"Wrote {DAILY_FEED}: {daily_xml.count('<item>')} items over the last "
          f"{DAILY_MAX_DAYS} days (grants go out the day they are added).")
    print(f"Wrote feeds-manifest.json listing {len(typed_manifest)} type-filtered feeds "
          f"(empty type combinations pruned).")
    print(f"Wrote {len(cals_written)} calendars: {', '.join(cals_written)}")

    # --- Static SEO landing pages ---
    # Four axes: region, category, opportunity type (residencies/fellowships/
    # prizes/open calls) and country. Built in two passes: pass one decides which
    # slices clear their density threshold, pass two renders them. The two passes
    # exist so build_static_page can be handed the full set of slugs and filter
    # its cross-links against it - otherwise the related-links grid would point at
    # slices that were skipped for thinness, and every one of those is a 404.
    MIN_GRANTS_FOR_PAGE = 1  # always emit single-axis pages
    MIN_GRANTS_FOR_CROSS = 3  # avoid thin content
    MIN_GRANTS_FOR_COUNTRY = 5  # countries need more before a page earns its place

    planned = []  # (slug, kwargs, slice_grants)

    def plan(slug, slice_grants, minimum, **kwargs):
        if len(filter_active(slice_grants, today)) < minimum:
            return
        planned.append((slug, kwargs, slice_grants))

    for region in REGIONS:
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

    available_slugs = {slug for slug, _, _ in planned}
    static_paths_written = []
    for slug, kwargs, slice_grants in planned:
        out_dir = HERE / slug
        out_dir.mkdir(exist_ok=True)
        html = build_static_page(slice_grants, today, available=available_slugs, **kwargs)
        (out_dir / "index.html").write_text(html, encoding="utf-8")
        static_paths_written.append(slug)

    print(f"Wrote {len(static_paths_written)} static SEO pages: {', '.join(static_paths_written)}")

    # Sweep generated pages whose slice fell below its threshold. Left in place
    # they stay indexable while listing closed calls; a 404 lets search engines
    # drop them. Only directories holding nothing but a generated page go.
    swept = []
    for d in sorted(HERE.iterdir()):
        idx = d / "index.html"
        if (d.is_dir() and d.name not in available_slugs and idx.exists()
                and [p.name for p in d.iterdir()] == ["index.html"]
                and STATIC_PAGE_MARKER in idx.read_text(encoding="utf-8")):
            idx.unlink()
            d.rmdir()
            swept.append(d.name)
    if swept:
        print(f"Removed {len(swept)} stale static pages: {', '.join(swept)}")

    # --- embed.json (data source for the embed.js widget) ---
    embed_path = HERE / "embed.json"
    embed_path.write_text(build_embed_json(grants, today), encoding="utf-8")
    print(f"Wrote embed.json ({embed_path})")

    # --- Inject JSON-LD into main index.html ---
    inject_into_main_index(grants, today)
    print("Injected JSON-LD into smalltools/grants/index.html")

    # --- Sitemap, robots.txt, llms.txt at site root ---
    repo_root = HERE.parent.parent
    sitemap_xml = build_sitemap(static_paths_written, today, repo_root)
    (repo_root / "sitemap.xml").write_text(sitemap_xml, encoding="utf-8")
    (repo_root / "robots.txt").write_text(build_robots_txt(), encoding="utf-8")
    (repo_root / "llms.txt").write_text(build_llms_txt(available_slugs), encoding="utf-8")
    print(f"Wrote sitemap.xml, robots.txt, llms.txt at repo root ({repo_root})")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
