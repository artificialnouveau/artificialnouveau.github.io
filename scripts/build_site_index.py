#!/usr/bin/env python3
"""Write the site-root sitemap.xml, robots.txt and llms.txt.

Run by .github/workflows/jekyll.yml before the Jekyll build (after the Grant
Desk generator); the three files are gitignored. Run it locally the same way:

    python3 scripts/build_site_index.py

Pages are discovered rather than listed: every top-level section with an
indexable index page, every gallery post, every indexable smalltools page,
plus the Grant Desk's own pages, which smalltools/grants contributes
(site_index_contribution). A page's <lastmod> is the date of the last commit
that touched its source file (a post falls back to its filename date), so it
only moves when the page does. That needs the full git history: the Pages
workflow checks out with fetch-depth 0.

Stdlib only.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path
from xml.sax.saxutils import escape

REPO = Path(__file__).resolve().parent.parent
SITE_ROOT_URL = "https://www.artificialnouveau.com/"

sys.path.insert(0, str(REPO / "smalltools" / "grants"))
from generate_feed import site_index_contribution  # noqa: E402

# Root-level directories that are never their own indexable page: build output,
# asset stores, source trees, and smalltools (enumerated separately below).
SKIP_DIRS = {
    "_site", "_includes", "_layouts", "_posts", "assets", "demo",
    "smalltools", "workshops", "artnoudrones", "voice_mixer", "scripts",
}

_HEAD_RE = re.compile(r"<head\b.*?</head>", re.S | re.I)
_ROBOTS_NOINDEX_RE = re.compile(r"<meta[^>]+name=[\"']robots[\"'][^>]*noindex", re.I)
_META_REFRESH_RE = re.compile(r"<meta[^>]+http-equiv=[\"']refresh[\"']", re.I)
_FRONTMATTER_RE = re.compile(r"\A---\s*\n(.*?)\n---\s*\n", re.S)
_POST_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})-(.+)$")


def front_matter(text):
    m = _FRONTMATTER_RE.match(text)
    return m.group(1) if m else ""


def is_indexable_page(path):
    """False for pages that opt out of indexing (a robots noindex meta tag, or
    Jekyll ``indexing: false`` front matter, which _includes/head.html renders
    as noindex) and for redirect stubs (meta refresh). The meta checks are
    scoped to <head>: some pages carry those strings in inline JavaScript that
    writes markup for another document."""
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False
    if re.search(r"^\s*indexing:\s*false\s*$", front_matter(text), re.M | re.I):
        return False
    head_match = _HEAD_RE.search(text)
    head = head_match.group(0) if head_match else text[:4000]
    return not (_ROBOTS_NOINDEX_RE.search(head) or _META_REFRESH_RE.search(head))


def index_file(directory):
    for name in ("index.html", "index.md"):
        if (directory / name).exists():
            return directory / name
    return None


def site_pages():
    """Top-level section pages (/gallery/, /press/, /talks/, ...)."""
    out = []
    for child in sorted(REPO.iterdir()):
        if not child.is_dir() or child.name.startswith(".") or child.name in SKIP_DIRS:
            continue
        idx = index_file(child)
        if idx and is_indexable_page(idx):
            out.append((f"{child.name}/", [idx]))
    return out


def post_pages():
    """Gallery entries from _posts: permalink /gallery/:title/ (_config.yml)."""
    out = []
    posts = REPO / "_posts"
    if not posts.exists():
        return out
    for post in sorted(posts.iterdir()):
        m = _POST_RE.match(post.stem)
        if post.suffix.lower() not in (".md", ".markdown", ".html") or not m:
            continue
        if is_indexable_page(post):
            out.append((f"gallery/{m.group(2)}/", [post]))
    return out


def smalltools_pages():
    out = []
    smalltools = REPO / "smalltools"
    for child in sorted(smalltools.iterdir()) if smalltools.exists() else []:
        if not child.is_dir() or child.name == "grants":
            continue
        idx = index_file(child)
        if idx and is_indexable_page(idx):
            out.append((f"smalltools/{child.name}/", [idx]))
    return out


def last_commit_dates(paths):
    """{repo-relative path: YYYY-MM-DD of the last commit touching it}, from
    one git log over all of them. Empty when git is unavailable."""
    rel = sorted({str(p.relative_to(REPO)) for p in paths})
    try:
        if subprocess.run(["git", "rev-parse", "--is-shallow-repository"], cwd=REPO,
                          capture_output=True, text=True).stdout.strip() == "true":
            print("WARNING: shallow clone; lastmod dates may be too recent "
                  "(check out with fetch-depth: 0).")
        log = subprocess.run(
            ["git", "log", "--format=%x00%cs", "--name-only", "--", *rel],
            cwd=REPO, capture_output=True, text=True, check=True, timeout=300,
        ).stdout
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"Note: no git history ({exc}); lastmod falls back to post dates.")
        return {}
    dates, current = {}, None
    for line in log.splitlines():
        if line.startswith("\0"):
            current = line[1:]
        elif line and current:
            dates.setdefault(line, current)
    return dates


def lastmod(sources, dates):
    found = [dates[str(p.relative_to(REPO))] for p in sources
             if str(p.relative_to(REPO)) in dates]
    if found:
        return max(found)
    for p in sources:
        m = _POST_RE.match(p.stem)
        if m:
            return m.group(1)
    return None


def build_sitemap(pages, dates):
    seen, rows = set(), []
    for path, sources in pages:
        url = SITE_ROOT_URL + path
        if url in seen:
            continue
        seen.add(url)
        mod = lastmod(sources, dates)
        rows.append(f"  <url><loc>{escape(url)}</loc>"
                    + (f"<lastmod>{mod}</lastmod>" if mod else "") + "</url>")
    return "\n".join(['<?xml version="1.0" encoding="UTF-8"?>',
                      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
                      *rows, "</urlset>\n"])


def build_robots_txt():
    # Intentionally permissive: noindex on the page, never Disallow here (see CLAUDE.md).
    return f"User-agent: *\nAllow: /\n\nSitemap: {SITE_ROOT_URL}sitemap.xml\n"


def title_and_summary(path):
    """(title, one-line summary) from a page's front matter or <title>."""
    text = path.read_text(encoding="utf-8", errors="replace")
    fm = front_matter(text)

    def field(name):
        m = re.search(rf"^{name}:\s*(.+?)\s*$", fm, re.M)
        return m.group(1).strip().strip("\"'") if m else ""
    title = field("title")
    if not title:
        m = re.search(r"<title>([^<]*)</title>", text, re.I)
        title = m.group(1).strip() if m else path.parent.name
    # House style has no em dashes; page titles like "Tool — Name" read as "Tool: Name".
    return (re.sub(r"\s*\u2014\s*", ": ", title),
            re.sub(r"\s*\u2014\s*", ", ", field("excerpt") or field("description")))


SECTION_BLURBS = {
    "portfolio/": "Selected projects in one place.",
    "gallery/": "Every project, installation, performance, workshop and interview, one page each.",
    "publications/": "Peer-reviewed papers and other writing.",
    "talks/": "Talks, panels and lectures.",
    "press/": "Press coverage and interviews.",
    "cv/": "Curriculum vitae.",
}


def build_llms_txt(sections, posts, tools, grants_section):
    def link(path, label, note=""):
        return f"- [{label}]({SITE_ROOT_URL}{path})" + (f": {note}" if note else "")

    by_path = {p: srcs for p, srcs in sections}
    lines = [
        "# Ahnjili ZhuParris",
        "",
        "Ahnjili ZhuParris, PhD, is a computational artist, AI engineer and media researcher. "
        "Her work spans voice cloning, machine listening, deepfakes and synthetic media, "
        "drones and surveillance, and critical and satirical takes on AI, shown as "
        "installations, performances, video essays, tools and research.",
        "",
        f"- [Home]({SITE_ROOT_URL})",
        "",
        "## Portfolio and gallery",
        "",
    ]
    for p in ("portfolio/", "gallery/"):
        if p in by_path:
            lines.append(link(p, p.strip("/").capitalize(), SECTION_BLURBS[p]))
    for path, sources in posts:
        title, summary = title_and_summary(sources[0])
        lines.append(link(path, title, summary))
    lines += ["", "## Publications", ""]
    if "publications/" in by_path:
        lines.append(link("publications/", "Publications", SECTION_BLURBS["publications/"]))
    lines += ["", "## Talks and press", ""]
    for p in ("talks/", "press/"):
        if p in by_path:
            lines.append(link(p, p.strip("/").capitalize(), SECTION_BLURBS[p]))
    other = [(p, s) for p, s in sections
             if p not in SECTION_BLURBS]
    if "cv/" in by_path or other:
        lines += ["", "## More", ""]
        if "cv/" in by_path:
            lines.append(link("cv/", "CV", SECTION_BLURBS["cv/"]))
        for path, sources in other:
            lines.append(link(path, title_and_summary(sources[0])[0]))
    lines += ["", "## Tools", "", link("smalltools/", "Small tools",
                                        "Small web tools and experiments.")]
    for path, sources in tools:
        lines.append(link(path, title_and_summary(sources[0])[0]))
    lines.append(link("smalltools/grants/", "The Grant Desk", "see the section below."))
    lines += ["", grants_section.rstrip("\n"), ""]
    return "\n".join(lines)


def main():
    sections, posts, tools = site_pages(), post_pages(), smalltools_pages()
    grant_pages, grants_section = site_index_contribution()
    root_index = index_file(REPO)
    smalltools_index = index_file(REPO / "smalltools")
    pages = ([("", [root_index] if root_index else [])] + sections + posts
             + [("smalltools/", [smalltools_index] if smalltools_index else [])]
             + tools + grant_pages)
    dates = last_commit_dates([p for _, srcs in pages for p in srcs])
    (REPO / "sitemap.xml").write_text(build_sitemap(pages, dates), encoding="utf-8")
    (REPO / "robots.txt").write_text(build_robots_txt(), encoding="utf-8")
    (REPO / "llms.txt").write_text(build_llms_txt(sections, posts, tools, grants_section),
                                   encoding="utf-8")
    print(f"Wrote sitemap.xml ({len(pages)} URLs), robots.txt and llms.txt at {REPO}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
