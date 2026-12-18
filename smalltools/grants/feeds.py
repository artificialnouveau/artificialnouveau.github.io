"""RSS feeds of The Grant Desk: the weekly Sunday drops per picker slice and
the one daily feed, replayed from and recorded into the drop ledger
(feed-drop-ledger.json). Also the shared desk constants (PAGE_URL, TITLE,
DESCRIPTION) and the UTM-tagged link helper.
"""
from __future__ import annotations

import os
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # smalltools/, for _desk_common
from _desk_common import GRANT_DESK_UTM_SOURCE, deadline_moment, parse_date, rfc822  # noqa: E402
from _desk_common import with_utm as _with_utm  # noqa: E402
from taxonomy import (CATEGORY_LABELS, FEED_TYPES, OPPORTUNITY_TYPE_TITLE_PHRASE,  # noqa: E402
                      REGION_LABELS, SYNDICATION_LABELS, type_matches)


HERE = Path(__file__).parent
PAGE_URL = "https://www.artificialnouveau.com/smalltools/grants/"
TITLE = "The Grant Desk"

# Outbound grant links carry our UTM attribution (with_utm in _desk_common).
# Applied to clickable/actionable links only, not to GUIDs or JSON-LD
# structured-data URLs (those stay canonical).
def with_utm(url):
    return _with_utm(url, GRANT_DESK_UTM_SOURCE)


DESCRIPTION = (
    "Paid open calls, fellowships and residencies in AI, tech, research, and digital and mixed-media arts, "
    "sorted into the right pile. Updated as new calls land on the desk."
)
def deadline_label(deadline, today):
    if not deadline:
        return "Rolling / undated"
    formatted = deadline.strftime("%d %b %Y")
    if (deadline - today).days < 0:
        return f"Closed {formatted}"
    return formatted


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

# Typed feeds and calendars that have ever been published. A typed slice is only
# created once it has something in it, but once published it keeps being
# written even when it goes quiet, so subscribers never hit a 404. Generated
# files are not committed, so that fact lives here; recording runs add to it
# and the daily publish workflow commits it with the ledger.
PUBLISHED_STATE = "published.json"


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
    # The newest item's pubDate, else the latest released drop: a function of
    # the data and the drop calendar, so an unchanged feed rebuilds identically.
    build_date = newest_pub_date(items) or rfc822(drop_stamp(last_released + timedelta(days=6)))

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


_PUB_DATE_RE = re.compile(r"<pubDate>([^<]+)</pubDate>")


def newest_pub_date(items_xml):
    """The latest <pubDate> in rendered items, as written, or None."""
    from email.utils import parsedate_to_datetime
    pubs = _PUB_DATE_RE.findall(items_xml)
    return max(pubs, key=parsedate_to_datetime) if pubs else None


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
        f"  <lastBuildDate>{newest_pub_date(''.join(items)) or rfc822(today)}</lastBuildDate>\n"
        f'  <atom:link href="{escape(PAGE_URL + DAILY_FEED)}" rel="self" type="application/rss+xml"/>\n'
        + "".join(items)
        + "</channel>\n"
        "</rss>\n"
    )
# Event descriptions carry a lead, not the full write-up (avg 1,240 chars).
CAL_DESC_MAX = 400


def lead_text(text, limit=CAL_DESC_MAX):
    """First sentences of ``text`` up to ``limit`` characters."""
    text = " ".join(str(text or "").split())
    if len(text) <= limit:
        return text
    cut = text[:limit]
    stop = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
    return (cut[:stop + 1] if stop > limit // 3 else cut.rsplit(" ", 1)[0] + "...")
