"""ICS deadline calendars of The Grant Desk, one per picker slice."""
from __future__ import annotations

from datetime import timedelta

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # smalltools/, for _desk_common
from _desk_common import deadline_moment, ics_escape, ics_fold, ics_stamp, parse_date
from feeds import DESCRIPTION, TITLE, added_date, lead_text, with_utm
from taxonomy import OPPORTUNITY_TYPE_TITLE_PHRASE, REGION_LABELS, SYNDICATION_LABELS, filter_grants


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


def cal_events(grants, today):
    """Grants that appear on a calendar: dated, closed no longer than CAL_LINGER_DAYS ago."""
    out = []
    for g in grants:
        d = parse_date(g.get("deadline"))
        if d and (today - d).days <= CAL_LINGER_DAYS:
            out.append(g)
    return out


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
            # The day the grant joined the desk, not the build time, so an
            # unchanged calendar rebuilds byte for byte.
            f"DTSTAMP:{ics_stamp(added_date(grant) or deadline)}",
            # A deadline is a reminder, not a meeting: never mark the subscriber
            # busy (free/busy lookups and booking tools would block the slot).
            "TRANSP:TRANSPARENT",
        ]
        # Always an all-day event on the deadline date; a stated closing time
        # goes in the description only.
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
    return "\r\n".join(ics_fold(line) for line in lines) + "\r\n"
