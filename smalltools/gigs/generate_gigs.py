#!/usr/bin/env python3
"""Generate the RSS feed and deadline calendar for The Gig Desk from gigs.json.

Outputs, next to this file:
- feed.xml       one item per gig added in the last FEED_DAYS days that is still open
- calendar.ics   one all-day event per open gig with a deadline

Also checks gigs.json: unknown field values and duplicate ids fail the run
before anything is written.

Run manually after editing gigs.json:
    python3 smalltools/gigs/generate_gigs.py

Stdlib only. The page (index.html) reads gigs.json directly at runtime, so it
needs no generation step.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # smalltools/, for _desk_common
from _desk_common import GIG_DESK_UTM_SOURCE, ics_escape, ics_fold, ics_stamp, parse_date, rfc822  # noqa: E402
from _desk_common import with_utm as _with_utm  # noqa: E402

HERE = Path(__file__).parent
PAGE_URL = "https://www.artificialnouveau.com/smalltools/gigs/"
TITLE = "The Gig Desk"
DESCRIPTION = (
    "Paid roles in art and technology that are not grants: teaching, facilitation, "
    "contract work, commissions, research posts and jobs in AI, tech and digital and media arts."
)

# Mirrored in index.html (GIG_TYPES, HOURS, REGIONS): keep the two in step.
GIG_TYPES = {
    "teaching": "Teaching",
    "facilitation": "Facilitation",
    "contract": "Contract",
    "commission": "Commission",
    "research": "Research post",
    "job": "Job",
}
HOURS = {"full-time", "part-time", "freelance", "unknown"}
ATTENDANCE = {"onsite", "hybrid", "remote", "unknown"}
REGIONS = {"EU", "US", "UK", "NL", "Switzerland", "Asia", "Africa", "Canada",
           "Australia", "LatAm", "Remote", "Worldwide"}

# How long a new gig stays in the feed. Gigs close fast, so a month is plenty.
FEED_DAYS = 30
# Calendar events stay this long after the deadline so a subscribed calendar
# does not lose yesterday's entry mid-week.
CAL_LINGER_DAYS = 7


def with_utm(url):
    return _with_utm(url, GIG_DESK_UTM_SOURCE)


def validate(gigs):
    """Return a list of problems; empty when the data is fine."""
    problems, seen = [], set()
    for i, g in enumerate(gigs):
        gid = g.get("id")
        where = gid or f"entry {i + 1}"
        if not gid or not re.fullmatch(r"[a-z0-9][a-z0-9-]*", gid):
            problems.append(f"{where}: id must be lowercase letters, digits and hyphens")
        elif gid in seen:
            problems.append(f"{where}: duplicate id")
        seen.add(gid)
        for field in ("title", "organization", "pay", "description"):
            if not str(g.get(field) or "").strip():
                problems.append(f"{where}: {field} is required")
        if not str(g.get("url") or "").startswith(("http://", "https://")):
            problems.append(f"{where}: url must be an http(s) link")
        if g.get("gigType") not in GIG_TYPES:
            problems.append(f"{where}: gigType must be one of {sorted(GIG_TYPES)}")
        if g.get("hours") not in HOURS:
            problems.append(f"{where}: hours must be one of {sorted(HOURS)}")
        if g.get("attendance") not in ATTENDANCE:
            problems.append(f"{where}: attendance must be one of {sorted(ATTENDANCE)}")
        if g.get("region") not in REGIONS:
            problems.append(f"{where}: region must be one of {sorted(REGIONS)}")
        if not parse_date(g.get("addedDate")):
            problems.append(f"{where}: addedDate must be YYYY-MM-DD")
        if g.get("deadline") is not None and not parse_date(g.get("deadline")):
            problems.append(f"{where}: deadline must be YYYY-MM-DD or null (rolling)")
    return problems


def is_open(g, today):
    d = parse_date(g.get("deadline"))
    return d is None or d >= today


def deadline_text(g):
    d = parse_date(g.get("deadline"))
    if not d:
        return "Rolling, open until filled"
    text = f"{d.day} {d:%b %Y}"
    if g.get("deadlineTime"):
        text += f", {g['deadlineTime']}" + (f" ({g['deadlineTz']})" if g.get("deadlineTz") else "")
    return text


def build_feed(gigs, today):
    now = datetime.now(timezone.utc)
    floor = today - timedelta(days=FEED_DAYS)
    fresh = [g for g in gigs
             if is_open(g, today) and floor < parse_date(g["addedDate"]) <= today]
    fresh.sort(key=lambda g: (g["addedDate"], g["id"]), reverse=True)
    items = []
    newest = None
    for g in fresh:
        added = parse_date(g["addedDate"])
        # Noon UTC on the day it was added, never in the future.
        pub = min(datetime(added.year, added.month, added.day, 12, tzinfo=timezone.utc), now)
        newest = max(newest or pub, pub)
        d = parse_date(g.get("deadline"))
        closes = f"closes {d.day} {d:%b}" if d else "rolling"
        link = escape(with_utm(g["url"]))
        lines = [f"<strong>{escape(str(g['organization']))}</strong>",
                 f"Type: {escape(GIG_TYPES[g['gigType']])}"
                 + (f", {escape(g['hours'])}" if g["hours"] != "unknown" else ""),
                 f"Deadline: {escape(deadline_text(g))}",
                 f"Pay: {escape(str(g['pay']))}"]
        if g.get("location"):
            lines.append(f"Where: {escape(str(g['location']))}")
        body = (f"<p>{'<br>'.join(lines)}</p><p>{escape(str(g['description']))}</p>"
                f'<p><a href="{link}">Apply on the organiser\'s site</a></p>')
        items.append(
            "  <item>\n"
            f"    <title>{escape(GIG_TYPES[g['gigType']])}: {escape(str(g['title']))} ({closes})</title>\n"
            f"    <link>{link}</link>\n"
            f'    <guid isPermaLink="false">{escape(PAGE_URL + "#" + g["id"])}</guid>\n'
            f"    <pubDate>{rfc822(pub)}</pubDate>\n"
            f"    <category>{escape(GIG_TYPES[g['gigType']])}</category>\n"
            f"    <category>{escape(str(g['region']))}</category>\n"
            f"    <description><![CDATA[{body}]]></description>\n"
            "  </item>\n"
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n'
        "<channel>\n"
        f"  <title>{escape(TITLE)}</title>\n"
        f"  <link>{escape(PAGE_URL)}</link>\n"
        f"  <description>{escape(DESCRIPTION)}</description>\n"
        "  <language>en</language>\n"
        "  <ttl>720</ttl>\n"
        # The newest item's pubDate (midnight UTC today when the feed is empty),
        # so an unchanged feed regenerates byte for byte.
        f"  <lastBuildDate>{rfc822(newest or today)}</lastBuildDate>\n"
        f'  <atom:link href="{escape(PAGE_URL)}feed.xml" rel="self" type="application/rss+xml"/>\n'
        + "".join(items)
        + "</channel>\n</rss>\n"
    ), len(items)


def build_calendar(gigs, today):
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//artificialnouveau//The Gig Desk//EN",
             "CALSCALE:GREGORIAN", "METHOD:PUBLISH", f"X-WR-CALNAME:{TITLE} deadlines"]
    count = 0
    for g in sorted(gigs, key=lambda g: (g.get("deadline") or "", g["id"])):
        d = parse_date(g.get("deadline"))
        if not d or d < today - timedelta(days=CAL_LINGER_DAYS):
            continue
        count += 1
        desc = f"{g['organization']}\nPay: {g['pay']}\nDeadline: {deadline_text(g)}\n{with_utm(g['url'])}"
        lines += ["BEGIN:VEVENT", f"UID:{g['id']}@gigs.artificialnouveau.com", f"DTSTAMP:{ics_stamp(parse_date(g['addedDate']))}",
                  f"DTSTART;VALUE=DATE:{d:%Y%m%d}", f"DTEND;VALUE=DATE:{d + timedelta(days=1):%Y%m%d}",
                  f"SUMMARY:{ics_escape('Deadline: ' + g['title'])}",
                  f"DESCRIPTION:{ics_escape(desc)}", f"URL:{with_utm(g['url'])}",
                  "TRANSP:TRANSPARENT", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "\r\n".join(ics_fold(l) for l in lines) + "\r\n", count


def main():
    data = json.loads((HERE / "gigs.json").read_text(encoding="utf-8"))
    gigs = data.get("gigs") or []
    problems = validate(gigs)
    if problems:
        print("gigs.json has problems, nothing written:")
        for p in problems:
            print("  " + p)
        return 1
    today = datetime.now(timezone.utc).date()
    feed, n_items = build_feed(gigs, today)
    (HERE / "feed.xml").write_text(feed, encoding="utf-8")
    cal, n_events = build_calendar(gigs, today)
    (HERE / "calendar.ics").write_bytes(cal.encode("utf-8"))
    n_open = sum(is_open(g, today) for g in gigs)
    print(f"{len(gigs)} gigs ({n_open} open). Wrote feed.xml ({n_items} items) "
          f"and calendar.ics ({n_events} events).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
