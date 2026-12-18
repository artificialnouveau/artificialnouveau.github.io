#!/usr/bin/env python3
"""Weekly grants bot for The Grant Desk.

Searches Bluesky's public API for posts under a curated hashtag list, follows
each post's external link to the actual grant page (resolving shorteners),
asks Claude Haiku 4.5 to extract a structured grant entry, and inserts
high-confidence candidates with future deadlines at the top of grants.json.

Outputs a PR body to /tmp/pr_body.md and emits has_candidates / count to
GITHUB_OUTPUT so the workflow can decide whether to open a draft PR.

Run locally:
    ANTHROPIC_API_KEY=sk-... python3 smalltools/grants/grants_bot.py
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse

import feedparser
import requests
from anthropic import Anthropic, APIError

from taxonomy import CATEGORIES, PRIMARY_REGIONS

HERE = Path(__file__).parent
GRANTS_FILE = HERE / "grants.json"
STATE_FILE = HERE / ".bot_state.json"
PR_BODY_FILE = Path("/tmp/pr_body.md")

BLUESKY_SEARCH = "https://api.bsky.app/xrpc/app.bsky.feed.searchPosts"
USER_AGENT = "GrantsBot/1.0 (+https://www.artificialnouveau.com/smalltools/grants/)"

HASHTAGS = [
    "opencall",
    "artistsopportunities",
    "residency",
    "fellowship",
    "grants",
    "funding",
    "call4artists",
    "artgrant",
]

# RSS feeds to scan each run. Add (feed_url, category_hint, source_label) tuples.
# Verify a feed actually exists before adding (curl -sIL <url> -o /dev/null -w '%{http_code} %{content_type}\n').
RSS_FEEDS: list[tuple[str, str, str]] = [
    (
        "https://hyperallergic.com/tag/opportunities/rss/",
        "arts",
        "Hyperallergic Opportunities",
    ),
    # Examples to verify and add:
    # ("https://example.com/feed.xml", "tech", "Example Source"),
]

LOOKBACK_DAYS = 14
MAX_POSTS_PER_TAG = 50
MAX_PROCESSED_HISTORY = 1000
CONFIDENCE_THRESHOLD = 0.7
PAGE_FETCH_TIMEOUT_S = 20
PAGE_TEXT_MAX_CHARS = 12000
INTER_CALL_SLEEP_S = 0.5

MODEL = "claude-haiku-4-5"

EXTRACTION_PROMPT = """You are extracting grant entries for The Grant Desk. The desk is for PAID open calls (cash component required) for individuals, small teams, or nonprofits, with FUTURE deadlines.

You will receive: a Bluesky post, any embedded links, and a category hint.

REJECT (return {"reject": "<reason>"}) if:
- Deadline is past or you cannot determine a deadline
- The opportunity is solely in-kind (free studio, housing, mentorship without cash)
- It's a scholarship, internship, job, or paid call for a thesis/dissertation
- The post is general commentary, not a specific call
- Information is too vague to verify (no url, no org name)
- The applicant must pay a fee TO participate (paid program, not a grant)

OTHERWISE return JSON matching this schema strictly:
{
  "title": "string (the grant name, no extra commentary)",
  "organization": "string",
  "location": "string",
  "region": @REGIONS@,
  "category": @CATEGORIES@,
  "amount": "string (include currency symbol)",
  "deadline": "YYYY-MM-DD",
  "url": "string (the canonical apply page, NOT the bsky.app post URL)",
  "description": "string (2-4 sentence summary in plain English)",
  "eligibility": "open"|"residents"|"nationals"|"unknown",
  "attendance": "remote"|"hybrid"|"onsite"|"unknown",
  "career": "any"|"emerging"|"established"|"unknown",
  "ageCap": integer or null,
  "confidence": 0.0-1.0
}

Field notes:
- eligibility: "open" = anyone worldwide may apply; "residents" = restricted by where you live (country, region or city); "nationals" = citizenship/nationality requirement. Use "unknown" if the call does not state it.
- attendance: "remote" = can be done from home; "hybrid" = mix of online and in-person; "onsite" = requires being there (e.g. in-person residency). Use "unknown" if unclear.
- career: "any" only if the call says all career stages are welcome; "emerging"/"established" if it targets one. Use "unknown" if not stated.
- ageCap: the maximum applicant age if the call has one (e.g. 35 for an under-35 call), otherwise null. A minimum age like 18+ is NOT a cap.

Set confidence below 0.7 if any field is uncertain. Return ONLY the JSON object. No prose, no code fences, no commentary."""
# The region and category enums come from taxonomy.json.
EXTRACTION_PROMPT = (EXTRACTION_PROMPT
                     .replace("@REGIONS@", "|".join(f'"{r}"' for r in PRIMARY_REGIONS))
                     .replace("@CATEGORIES@", "|".join(f'"{c}"' for c in CATEGORIES)))


# --- Bluesky -------------------------------------------------------------- #


def search_bluesky(query: str, limit: int = MAX_POSTS_PER_TAG) -> list:
    params = {"q": query, "limit": limit, "sort": "latest"}
    try:
        r = requests.get(
            BLUESKY_SEARCH,
            params=params,
            timeout=20,
            headers={"User-Agent": USER_AGENT},
        )
        r.raise_for_status()
        return r.json().get("posts", [])
    except (requests.RequestException, ValueError) as e:
        print(f"[search] {query!r} failed: {e}", file=sys.stderr)
        return []


def is_bsky_url(u: str) -> bool:
    return "bsky.app" in u or "bsky.social" in u


def extract_post_links(post: dict) -> list[str]:
    """Pull external URLs from embed, facets, and raw text — skipping bsky.app."""
    urls: list[str] = []
    record = post.get("record") or {}

    embed = record.get("embed") or {}
    if embed.get("$type") == "app.bsky.embed.external":
        ext = embed.get("external") or {}
        if ext.get("uri"):
            urls.append(ext["uri"])

    for facet in record.get("facets") or []:
        for feature in facet.get("features") or []:
            uri = feature.get("uri")
            if uri:
                urls.append(uri)

    text = record.get("text", "")
    for m in re.finditer(r"https?://\S+", text):
        urls.append(m.group(0).rstrip(").,;:!?\"'"))

    seen: set[str] = set()
    out: list[str] = []
    for u in urls:
        if u and u not in seen and not is_bsky_url(u):
            seen.add(u)
            out.append(u)
    return out


def post_uri_to_url(uri: str, handle: str) -> str:
    m = re.search(r"app\.bsky\.feed\.post/(.+)$", uri or "")
    if not m:
        return uri or ""
    return f"https://bsky.app/profile/{handle}/post/{m.group(1)}"


# --- Page fetch ----------------------------------------------------------- #


def resolve_redirects(url: str) -> str:
    try:
        r = requests.head(
            url,
            timeout=10,
            allow_redirects=True,
            headers={"User-Agent": USER_AGENT},
        )
        if r.status_code < 400 and r.url:
            return r.url
    except requests.RequestException:
        pass
    return url


def fetch_page_text(url: str) -> str:
    try:
        r = requests.get(
            url,
            timeout=PAGE_FETCH_TIMEOUT_S,
            headers={"User-Agent": USER_AGENT},
        )
        r.raise_for_status()
    except requests.RequestException as e:
        return f"[Could not fetch page: {e}]"
    text = r.text
    text = re.sub(r"<script[^>]*>.*?</script>", " ", text, flags=re.DOTALL | re.I)
    text = re.sub(r"<style[^>]*>.*?</style>", " ", text, flags=re.DOTALL | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:PAGE_TEXT_MAX_CHARS]


# --- Claude --------------------------------------------------------------- #


def call_claude_json(client: Anthropic, system_prompt: str, user_content: str) -> dict | None:
    """Generic single-turn call that expects a JSON object back.

    The system prompt is cached (ephemeral) so repeated calls in one run reuse
    the prefix. Returns the parsed dict, or None on API error / non-JSON reply.
    Also used by recheck_grants.py.
    """
    try:
        response = client.messages.create(
            model=MODEL,
            max_tokens=1024,
            system=[
                {
                    "type": "text",
                    "text": system_prompt,
                    "cache_control": {"type": "ephemeral"},
                }
            ],
            messages=[{"role": "user", "content": user_content}],
        )
    except APIError as e:
        print(f"[claude] API error: {e}", file=sys.stderr)
        return None

    text = ""
    for block in response.content:
        if getattr(block, "type", None) == "text":
            text = block.text
            break
    if not text:
        return None

    m = re.search(r"\{.*\}", text, re.DOTALL)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except json.JSONDecodeError:
        return None


def call_claude(
    client: Anthropic,
    post_text: str,
    link_url: str,
    page_text: str,
    category_hint: str,
) -> dict | None:
    user_content = (
        f"BLUESKY POST TEXT:\n{post_text}\n\n"
        f"LINKED URL: {link_url}\n\n"
        f"CATEGORY HINT: {category_hint}\n\n"
        f"LINKED PAGE CONTENT (truncated):\n{page_text}"
    )
    return call_claude_json(client, EXTRACTION_PROMPT, user_content)


# --- Helpers -------------------------------------------------------------- #


def load_state() -> dict:
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text())
        except json.JSONDecodeError:
            pass
    return {"processed_uris": []}


def save_state(state: dict) -> None:
    state["processed_uris"] = state.get("processed_uris", [])[-MAX_PROCESSED_HISTORY:]
    state["processed_guids"] = state.get("processed_guids", [])[-MAX_PROCESSED_HISTORY:]
    STATE_FILE.write_text(json.dumps(state, indent=2) + "\n")


def slugify(s: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")
    return slug[:60] or "untitled"


CATEGORY_TAGS = {
    "ai": ["fellowship", "AI", "research"],
    "tech": ["grant", "tech"],
    "research": ["grant", "research"],
    "film": ["grant", "film"],
    "arts": ["grant", "art"],
    "cross": ["grant", "cross-disciplinary"],
}


def category_to_tags(category: str) -> list[str]:
    return CATEGORY_TAGS.get(category, ["grant"])


CATEGORY_HINT_FOR_TAG = {
    "opencall": "arts",
    "artistsopportunities": "arts",
    "residency": "arts",
    "fellowship": "research",
    "grants": "cross",
    "funding": "cross",
    "call4artists": "arts",
    "artgrant": "arts",
}


def category_hint_for(query: str) -> str:
    return CATEGORY_HINT_FOR_TAG.get(query, "cross")


def parse_iso_date(s: str | None) -> date | None:
    try:
        return datetime.strptime(s or "", "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return None


def set_output(name: str, value: str) -> None:
    out_path = os.environ.get("GITHUB_OUTPUT")
    if not out_path:
        return
    with open(out_path, "a") as f:
        f.write(f"{name}={value}\n")


def _enum_or_unknown(value, allowed: set[str]) -> str:
    v = str(value or "").strip().lower()
    return v if v in allowed else "unknown"


def _age_cap_or_none(value) -> int | None:
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    return n if 20 <= n <= 45 else None


# From taxonomy.json. Switzerland, Germany and China-HK-Taiwan are tag-driven
# sub-regions, never a primary region.
ALLOWED_REGIONS = set(PRIMARY_REGIONS)
ALLOWED_CATEGORIES = set(CATEGORIES)


def _enum_or_default(value, allowed: set[str], default: str) -> str:
    return value if value in allowed else default


def atomic_write(path: Path, text: str) -> None:
    """Write via a temp file + rename so a killed run never leaves a truncated file."""
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def build_candidate(
    extracted: dict | None,
    today: date,
    fallback_url: str,
    source_label: str,
    source_url: str,
    category_hint: str,
    existing_ids: set[str],
    existing_urls: set[str],
) -> dict | None:
    """Validate Claude's extraction and shape it into a desk-ready entry.

    Returns the candidate dict (with `entry`, `confidence`, etc.) if the
    extraction passes confidence + future-deadline + non-duplicate checks,
    otherwise None. Mutates `existing_ids` / `existing_urls` on accept so
    later candidates in the same run dedupe against it.
    """
    if not extracted or "reject" in extracted:
        return None

    try:
        confidence = float(extracted.get("confidence", 0) or 0)
    except (TypeError, ValueError):
        confidence = 0.0
    if confidence < CONFIDENCE_THRESHOLD:
        return None

    deadline_str = extracted.get("deadline")
    deadline_date = parse_iso_date(deadline_str)
    if not deadline_date or deadline_date < today:
        return None

    # Scraped pages reach the model, so treat its output as untrusted: only accept
    # an http(s) URL on the linked page's own host, else keep the link we followed.
    grant_url = str(extracted.get("url") or "").strip()
    if (urlparse(grant_url).scheme not in ("http", "https")
            or urlparse(grant_url).hostname != urlparse(fallback_url).hostname):
        grant_url = fallback_url.strip()
    if urlparse(grant_url).scheme not in ("http", "https"):
        return None
    if grant_url.rstrip("/") in existing_urls:
        return None

    region = _enum_or_default(extracted.get("region"), ALLOWED_REGIONS, "Worldwide")
    category = _enum_or_default(extracted.get("category"), ALLOWED_CATEGORIES, "cross")

    base_id = slugify(extracted.get("title") or "untitled")
    grant_id = base_id
    counter = 2
    while grant_id in existing_ids:
        grant_id = f"{base_id}-{counter}"
        counter += 1

    entry = {
        "id": grant_id,
        "title": str(extracted.get("title") or "Untitled")[:160],
        "organization": str(extracted.get("organization") or "")[:160],
        "location": str(extracted.get("location") or "")[:300],
        "region": region,
        "amount": str(extracted.get("amount") or "")[:400],
        "duration": "Per project",
        "startDate": None,
        "deadline": deadline_date.isoformat(),
        "addedDate": today.isoformat(),
        "category": category,
        "applicant": "individuals",
        "description": str(extracted.get("description") or "")[:2000],
        "url": grant_url,
        "tags": category_to_tags(category),
        "fee": False,
        "featured": False,
        "eligibility": _enum_or_unknown(extracted.get("eligibility"), {"open", "residents", "nationals"}),
        "attendance": _enum_or_unknown(extracted.get("attendance"), {"remote", "hybrid", "onsite"}),
        "career": _enum_or_unknown(extracted.get("career"), {"any", "emerging", "established"}),
        "ageCap": _age_cap_or_none(extracted.get("ageCap")),
    }

    existing_ids.add(grant_id)
    existing_urls.add(grant_url.rstrip("/"))

    return {
        "entry": entry,
        "confidence": confidence,
        "category_hint": category_hint,
        "source_label": source_label,
        "source_url": source_url,
    }


# --- Main ----------------------------------------------------------------- #


def main() -> int:
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        print("ERROR: ANTHROPIC_API_KEY not set", file=sys.stderr)
        return 1

    state = load_state()
    # Dicts as insertion-ordered sets: save_state keeps the LAST entries, so the
    # order must be oldest-to-newest (a sorted list would drop the newest).
    processed_uris: dict[str, None] = dict.fromkeys(state.get("processed_uris", []))
    processed_guids: dict[str, None] = dict.fromkeys(state.get("processed_guids", []))

    grants_data = json.loads(GRANTS_FILE.read_text())
    existing_ids: set[str] = {g["id"] for g in grants_data.get("grants", [])}
    existing_urls: set[str] = {
        (g.get("url") or "").rstrip("/") for g in grants_data.get("grants", [])
    }

    client = Anthropic(api_key=api_key)

    today = date.today()
    cutoff = today - timedelta(days=LOOKBACK_DAYS)
    candidates: list[dict] = []
    seen_post_uris: set[str] = set()
    seen_link_urls: set[str] = set()

    for tag in HASHTAGS:
        print(f"[search] #{tag}")
        posts = search_bluesky(f"#{tag}")
        for post in posts:
            uri = post.get("uri") or ""
            if not uri or uri in processed_uris or uri in seen_post_uris:
                continue
            seen_post_uris.add(uri)

            indexed = post.get("indexedAt") or ""
            try:
                post_date = datetime.fromisoformat(
                    indexed.replace("Z", "+00:00")
                ).date()
            except (TypeError, ValueError):
                continue
            if post_date < cutoff:
                continue

            urls = extract_post_links(post)
            if not urls:
                continue
            link_url = resolve_redirects(urls[0])
            normalised = link_url.rstrip("/")
            if normalised in existing_urls or link_url in seen_link_urls:
                processed_uris[uri] = None
                continue
            seen_link_urls.add(link_url)

            print(f"  → {link_url}")
            page_text = fetch_page_text(link_url)

            post_text = (post.get("record") or {}).get("text", "")
            handle = (post.get("author") or {}).get("handle", "")
            extracted = call_claude(
                client, post_text, link_url, page_text, category_hint_for(tag)
            )
            time.sleep(INTER_CALL_SLEEP_S)
            if extracted is None:
                # API error or unreadable reply: leave the post unprocessed so
                # next week's run retries it (a dead key must not mark a week done).
                continue

            cand = build_candidate(
                extracted,
                today,
                fallback_url=link_url,
                source_label="Bluesky",
                source_url=post_uri_to_url(uri, handle),
                category_hint=category_hint_for(tag),
                existing_ids=existing_ids,
                existing_urls=existing_urls,
            )
            if cand:
                candidates.append(cand)
            processed_uris[uri] = None

    # --- RSS feeds -------------------------------------------------------- #

    for feed_url, hint, label in RSS_FEEDS:
        print(f"[rss] {label}")
        try:
            feed = feedparser.parse(feed_url)
        except Exception as e:
            print(f"[rss] {label} parse failed: {e}", file=sys.stderr)
            continue

        for entry_obj in feed.entries[:50]:
            guid = (
                entry_obj.get("id")
                or entry_obj.get("guid")
                or entry_obj.get("link")
                or ""
            )
            if not guid or guid in processed_guids:
                continue

            published = entry_obj.get("published_parsed") or entry_obj.get(
                "updated_parsed"
            )
            if published:
                try:
                    pub_date = date(
                        published.tm_year, published.tm_mon, published.tm_mday
                    )
                    if pub_date < cutoff:
                        processed_guids[guid] = None
                        continue
                except (TypeError, ValueError):
                    pass

            link_url = (entry_obj.get("link") or "").strip()
            if not link_url:
                processed_guids[guid] = None
                continue
            link_url = resolve_redirects(link_url)
            normalised = link_url.rstrip("/")
            if normalised in existing_urls or link_url in seen_link_urls:
                processed_guids[guid] = None
                continue
            seen_link_urls.add(link_url)

            print(f"  → {link_url}")
            page_text = fetch_page_text(link_url)

            entry_text = (
                (entry_obj.get("title") or "")
                + "\n\n"
                + (entry_obj.get("summary") or entry_obj.get("description") or "")
            )[:2000]

            extracted = call_claude(client, entry_text, link_url, page_text, hint)
            time.sleep(INTER_CALL_SLEEP_S)
            if extracted is None:
                continue  # retried next run, as for Bluesky posts

            cand = build_candidate(
                extracted,
                today,
                fallback_url=link_url,
                source_label=f"RSS: {label}",
                source_url=link_url,
                category_hint=hint,
                existing_ids=existing_ids,
                existing_urls=existing_urls,
            )
            if cand:
                candidates.append(cand)
            processed_guids[guid] = None

    state["processed_uris"] = list(processed_uris)
    state["processed_guids"] = list(processed_guids)
    save_state(state)

    set_output("has_candidates", "true" if candidates else "false")
    set_output("count", str(len(candidates)))

    if not candidates:
        print("No new candidates this run.")
        return 0

    grants_data["grants"] = [c["entry"] for c in candidates] + grants_data.get(
        "grants", []
    )
    grants_data["lastUpdated"] = today.isoformat()
    atomic_write(GRANTS_FILE, json.dumps(grants_data, indent=2, ensure_ascii=False) + "\n")

    by_source: dict[str, int] = {}
    for c in candidates:
        by_source[c["source_label"]] = by_source.get(c["source_label"], 0) + 1
    breakdown = ", ".join(f"{n} from {label}" for label, n in by_source.items())

    body_lines = [
        f"# Grants bot - {today.isoformat()}",
        "",
        f"Found **{len(candidates)}** candidate grant(s) ({breakdown}) in the last {LOOKBACK_DAYS} days.",
        "",
        "Review the diff in `smalltools/grants/grants.json`. Delete any rows you don't want, then mark this PR ready to merge. The branch deletes itself on merge.",
        "",
        "---",
        "",
    ]
    for c in candidates:
        e = c["entry"]
        body_lines.extend(
            [
                f"### {e['title']}",
                f"- **Organisation:** {e['organization']}",
                f"- **Region / Location:** {e['region']} - {e['location']}",
                f"- **Amount:** {e['amount']}",
                f"- **Deadline:** {e['deadline']}",
                f"- **Confidence:** {c['confidence']:.2f} - Category hint: {c['category_hint']}",
                f"- **Description:** {e['description']}",
                f"- **Apply URL:** {e['url']}",
                f"- **Source:** {c['source_label']} ({c['source_url']})",
                "",
            ]
        )
    body = "\n".join(body_lines)
    PR_BODY_FILE.write_text(body)

    # Also dump to stdout so the candidates appear in workflow logs even when
    # the push step is skipped or fails (e.g. when GH_PAT isn't set).
    print("\n========== PR BODY ==========\n")
    print(body)
    print("\n========== END PR BODY ==========\n")

    print(f"Wrote {len(candidates)} candidate(s) to grants.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
