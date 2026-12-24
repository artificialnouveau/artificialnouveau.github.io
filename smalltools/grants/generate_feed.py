#!/usr/bin/env python3
"""Build The Grant Desk from grants.json: feeds, calendars, pages.

Outputs, all next to this file and none of them committed:
- feed-weekly.xml and feed-[cat-<category>]-[<region>]-[<type>]-weekly.xml:
  the weekly Sunday drops for the slices the subscribe picker offers (feeds.py)
- feed-daily.xml: every grant, released the day it is added (feeds.py)
- calendar*.ics: deadline calendars for the same slices (ics.py)
- <slice>/index.html static SEO pages and embed.json (seo_pages.py)
- index.html, rendered from _index.src.html (index_page.py)
- feeds-manifest.json: which typed feeds and calendars exist, for the pickers

Committed state it reads and, on a recording run, updates:
feed-drop-ledger.json (released drops) and published.json (typed slices ever
published). taxonomy.json holds the categories, regions and type rules.

Run manually (before `jekyll serve` too):
    python3 smalltools/grants/generate_feed.py

.github/workflows/jekyll.yml runs it on every Pages deploy with
GRANT_DESK_READONLY=1 (records nothing). No external dependencies, only stdlib.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # smalltools/, for _desk_common
import feeds
from _desk_common import deadline_moment, parse_date
from feeds import (DAILY_FEED, DAILY_MAX_DAYS, DROP_LEDGER, HERE, PUBLISHED_STATE,
                   build_daily_feed, build_weekly_feed, daily_entry, drop_window, feed_filename,
                   in_added_era, ledger_entry, local_ledger_is_stale, needs_recording)
from ics import build_calendar, cal_events, calendar_filename
from index_page import INDEX_TEMPLATE, inject_into_main_index
from seo_pages import (LIVE_TYPED_CALENDARS, LIVE_TYPED_FEEDS, build_embed_json,
                       build_static_page, build_redirect_stub, plan_redirect_stubs,
                       plan_static_pages)
from taxonomy import CAL_PICKER_REGIONS, FEED_TYPES, PICKER_CATEGORIES, PICKER_REGIONS, filter_grants


def main():
    src = HERE / "grants.json"
    data = json.loads(src.read_text(encoding="utf-8"))
    grants = data.get("grants", []) or []
    # UTC, matching the drop stamps and the 06:00 UTC workflow: a local run just
    # after midnight CET on a Sunday must not publish that Sunday's drop early.
    today = datetime.now(timezone.utc).date()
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
    if not feeds.READONLY and local_ledger_is_stale():
        feeds.READONLY = True
        print("WARNING: origin/master has newer drop-ledger commits than this checkout. "
              "Running read-only (no drop recorded, nothing re-sent). Pull, then run again.")
    # Ids of grants that no longer exist can never be sent again: drop them so
    # the ledger does not grow forever.
    all_ids = {g["id"] for g in grants if g.get("id")}
    new_ledger = {}
    published_path = HERE / PUBLISHED_STATE
    published_state = (json.loads(published_path.read_text(encoding="utf-8"))
                       if published_path.exists() else {"feeds": [], "calendars": []})
    published_feeds = set(published_state["feeds"])
    published_cals = set(published_state["calendars"])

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
        published = wname in published_feeds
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
                if not feeds.READONLY and needs_recording(entry, last_released):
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
        (HERE / wname).write_text(xml, encoding="utf-8")
        written.append((wname, len(filtered)))
        if opp_type:
            published_feeds.add(wname)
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

    # Only picker-selectable feeds are built (4 Nov 2026).

    # The unfiltered daily feed, with its own ledger entry (see DAILY_FEED).
    d_entry, d_seed = daily_entry(ledger.get(DAILY_FEED))
    daily_xml = build_daily_feed(feed_grants, today, d_entry, by_id, seed=d_seed)
    new_ledger[DAILY_FEED] = d_entry
    (HERE / DAILY_FEED).write_text(daily_xml, encoding="utf-8")

    for entry in new_ledger.values():
        entry["sent"] = [i for i in entry["sent"] if i in all_ids]
        slots = entry["days"] if "days" in entry else entry["weeks"]
        for m in list(slots):
            slots[m] = [i for i in slots[m] if i in all_ids]
    if feeds.READONLY:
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
        if opp_type and not cal_events(sliced, today) and name not in published_cals:
            return
        (HERE / name).write_text(
            build_calendar(grants, today, region=region, category=category, opp_type=opp_type),
            encoding="utf-8",
        )
        cals_written.append(name)
        if opp_type:
            published_cals.add(name)
        if opp_type and upcoming:
            typed_cal_manifest.append(name)
        if not upcoming:
            empty_cals.append(name)

    # Only the calendar picker's combinations, the same slices as the RSS
    # feeds.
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

    # Remember every typed slice published so far (see PUBLISHED_STATE). Only
    # names this run can still generate are kept, so retired slices drop out.
    if not feeds.READONLY:
        possible_feeds = {feed_filename(r, category=c, weekly=True, opp_type=t)
                          for t in FEED_TYPES for c in [None] + PICKER_CATEGORIES
                          for r in region_options}
        possible_cals = {calendar_filename(r, category=c, opp_type=t)
                         for t in FEED_TYPES for c in [None] + PICKER_CATEGORIES
                         for r in [None] + CAL_PICKER_REGIONS}
        new_state = {"feeds": sorted(published_feeds & possible_feeds),
                     "calendars": sorted(published_cals & possible_cals)}
        if new_state != published_state:
            published_path.write_text(
                "{\n" + ",\n".join(f"{json.dumps(k)}: [\n  "
                                    + ",\n  ".join(json.dumps(n) for n in v) + "\n]"
                                    for k, v in new_state.items()) + "\n}\n",
                encoding="utf-8")
            print(f"Updated {PUBLISHED_STATE}.")

    print(f"Wrote {len(written)} weekly-digest RSS feeds (one Sunday drop per week):")
    for wname, count in written:
        print(f"  {wname}: {count} added-era grants in slice")
    print(f"Wrote {DAILY_FEED}: {daily_xml.count('<item>')} items over the last "
          f"{DAILY_MAX_DAYS} days (grants go out the day they are added).")
    print(f"Wrote feeds-manifest.json listing {len(typed_manifest)} type-filtered feeds "
          f"(empty type combinations pruned).")
    print(f"Wrote {len(cals_written)} calendars: {', '.join(cals_written)}")

    # --- Static SEO landing pages ---
    planned = plan_static_pages(grants, today)
    available_slugs = {slug for slug, _, _ in planned}
    static_paths_written = []
    for slug, kwargs, slice_grants in planned:
        out_dir = HERE / slug
        out_dir.mkdir(exist_ok=True)
        html = build_static_page(slice_grants, today, available=available_slugs, **kwargs)
        (out_dir / "index.html").write_text(html, encoding="utf-8")
        static_paths_written.append(slug)

    print(f"Wrote {len(static_paths_written)} static SEO pages: {', '.join(static_paths_written)}")

    # Slices not built this time (too few active calls, or retired like Prizes)
    # still have inbound links; forward them instead of serving a 404.
    stubs = plan_redirect_stubs(available_slugs)
    for slug, target in stubs:
        out_dir = HERE / slug
        out_dir.mkdir(exist_ok=True)
        (out_dir / "index.html").write_text(build_redirect_stub(target), encoding="utf-8")
    print(f"Wrote {len(stubs)} redirect pages for slices not built: "
          + ", ".join(f"{s}->{t or 'desk'}" for s, t in stubs))

    # --- embed.json (data source for the embed.js widget) ---
    embed_path = HERE / "embed.json"
    embed_path.write_text(build_embed_json(grants, today), encoding="utf-8")
    print(f"Wrote embed.json ({embed_path})")

    # --- Inject JSON-LD into main index.html ---
    inject_into_main_index(grants, today)
    print(f"Rendered smalltools/grants/index.html from {INDEX_TEMPLATE}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
