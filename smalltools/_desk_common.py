"""Helpers shared by The Grant Desk (smalltools/grants) and The Gig Desk
(smalltools/gigs) scripts. Stdlib only.

The leading underscore keeps Jekyll from publishing this file. Scripts in the
desk folders import it after putting smalltools/ on sys.path.
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote_plus

GRANT_DESK_UTM_SOURCE = "artificialnouveaugrantdesk"
GIG_DESK_UTM_SOURCE = "artificialnouveaugigdesk"

_HTTP_RE = re.compile(r"https?://", re.I)


def with_utm(url, source):
    """Return an http(s) URL tagged with our UTM attribution only.

    Any utm_* params already on the URL are dropped so only ours shows. Every
    other byte is kept as it was: the query is edited as raw &-separated pieces,
    never decoded and re-encoded, so %20 stays %20, a bare ?flag stays bare and
    the #fragment (even an empty one) is untouched. Falsy and non-http values
    are returned unchanged; the scheme check ignores case. withUtm() in
    /assets/js/with-utm.js is the same algorithm, so the site and the feeds
    emit identical links."""
    if not url or not isinstance(url, str) or not _HTTP_RE.match(url):
        return url
    base, hash_sep, fragment = url.partition("#")
    path, _, query = base.partition("?")
    kept = [p for p in query.split("&")
            if p and not unquote_plus(p.split("=", 1)[0]).lower().startswith("utm_")]
    kept += [f"utm_source={source}", "utm_medium=referral"]
    return f"{path}?{'&'.join(kept)}" + (f"#{fragment}" if hash_sep else "")


def parse_date(value):
    """A YYYY-MM-DD string as a date, else None."""
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return None


def rfc822(d):
    """RFC 822 timestamp for RSS. A naive datetime or a date counts as UTC."""
    if isinstance(d, datetime):
        dt = d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    else:
        dt = datetime.combine(d, datetime.min.time(), tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")


def ics_escape(value):
    """Escape a TEXT value for an iCalendar content line (RFC 5545 3.3.11)."""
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


def ics_fold(line):
    """Fold a content line at 75 octets (RFC 5545 3.1). Continuation lines
    start with one space, which counts toward their 75, and a UTF-8 character
    is never split."""
    raw = line.encode("utf-8")
    out = []
    while len(raw) > 75:
        cut = 75
        while cut > 0 and (raw[cut] & 0xC0) == 0x80:
            cut -= 1
        out.append(raw[:cut].decode("utf-8"))
        raw = b" " + raw[cut:]
    out.append(raw.decode("utf-8"))
    return "\r\n".join(out)


def ics_stamp(d):
    """DTSTAMP value (UTC basic format) for a date or datetime."""
    if not isinstance(d, datetime):
        d = datetime.combine(d, datetime.min.time(), tzinfo=timezone.utc)
    return d.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def deadline_moment(grant):
    """(aware datetime, label like '17:00 CET') when an entry states a deadline
    time and IANA zone (deadlineTime/deadlineTz), else None."""
    d = parse_date(grant.get("deadline"))
    t, tz = grant.get("deadlineTime"), grant.get("deadlineTz")
    if not (d and t and tz):
        return None
    # Strict HH:MM, 00:00-23:59, exactly what deadlineMoment() in the desk page accepts.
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
    # One labelling rule, shared with deadlineMoment() in the desk page: letter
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


def atomic_write(path: Path, text: str) -> None:
    """Write via a temp file + rename so a killed run never leaves a truncated file."""
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def load_state(path: Path, default: dict) -> dict:
    """A bot's JSON state file, or a copy of ``default`` when it is missing or unreadable."""
    if path.exists():
        try:
            return json.loads(path.read_text())
        except json.JSONDecodeError:
            pass
    return json.loads(json.dumps(default))


def set_output(name: str, value: str) -> None:
    """Set a GitHub Actions step output; a no-op outside Actions."""
    out_path = os.environ.get("GITHUB_OUTPUT")
    if not out_path:
        return
    with open(out_path, "a") as f:
        f.write(f"{name}={value}\n")
