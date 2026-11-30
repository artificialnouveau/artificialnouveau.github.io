# The Gig Desk

A small sibling of The Grant Desk (`../grants/`) for paid roles in art and technology that are not grants: teaching, facilitation, contract work, commissions, research posts and jobs. Started 30 November 2026.

The page is marked `noindex, nofollow` and is not linked from the smalltools index while it is a prototype. Remove the robots meta tag in `index.html` when it is ready to go public.

## Files

| File | What it is |
|---|---|
| `gigs.json` | Source of truth. Edit by hand. |
| `index.html` | The page. Reads `gigs.json` in the browser, so new entries show up as soon as the file is deployed. |
| `generate_gigs.py` | Checks `gigs.json` and writes `feed.xml` and `calendar.ics`. Stdlib only. |
| `feed.xml`, `calendar.ics` | Generated. Do not edit by hand. |

## Adding a gig

1. Add an object to the `gigs` array in `gigs.json` (see the fields below).
2. Run `python3 generate_gigs.py`. It refuses to write anything if an entry has a missing or unknown value, and says which.
3. Commit `gigs.json`, `feed.xml` and `calendar.ics`, then push.

No workflow regenerates this desk. The page hides closed gigs by itself, but the feed and calendar only change when the generator is run.

## Fields

- `id`: lowercase letters, digits and hyphens; unique.
- `addedDate`: `YYYY-MM-DD`, the day the entry was added. A gig stays in the feed for 30 days from this date while it is open.
- `title`, `organization`, `description`, `url`: required. `url` should be the employer's own posting.
- `gigType`: `teaching`, `facilitation`, `contract`, `commission`, `research` or `job`.
- `hours`: `full-time`, `part-time`, `freelance` or `unknown`.
- `attendance`: `onsite`, `hybrid`, `remote` or `unknown`.
- `region`: `EU`, `US`, `UK`, `NL`, `Switzerland`, `Asia`, `Africa`, `Canada`, `Australia`, `LatAm`, `Remote` or `Worldwide`.
- `location`: free text.
- `pay`: required. The posting's own wording, or "Paid; figure not stated" when it clearly pays but gives no number. Unpaid roles do not belong here.
- `duration`: free text, or `null`.
- `deadline`: `YYYY-MM-DD`, or `null` for rolling roles. Optional `deadlineTime` (`HH:MM`) and `deadlineTz` (IANA zone) are shown next to it.
- `categories`, `tags`: arrays, used by the search box.
- `source`: where the gig was found (a job board, an announcement).

The type, hours and region lists exist in both `generate_gigs.py` and `index.html`; change them in both.

## Rules

- Paid roles only, with the pay stated or clearly promised.
- An art, AI, tech or media angle. Generic arts administration is out.
- Grants, fellowships with stipends, residencies and prizes belong on The Grant Desk, not here.
- Research and teaching roles (postdocs, research fellows and assistants, lecturers) go on BOTH desks: add the entry here and to `../grants/grants.json`, with the same `id`, and set `source` to "Also on The Grant Desk". Every other kind of job lives only here; the Grant Desk's non-research, non-teaching job entries were removed on 30 November 2026.
- Outbound links are tagged `utm_source=artificialnouveaugigdesk`.
