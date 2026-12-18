"""YouTube sources: URL/ID parsing, playlists, channels and video metadata (YouTube Data API or yt-dlp)."""

import json
import os
import re
import subprocess
import sys

from .deps import _import_youtube_api


VIDEO_ID_RE = re.compile(r'(?:v=|youtu\.be/|/shorts/|/embed/|/live/)([a-zA-Z0-9_-]{11})')
BARE_ID_RE = re.compile(r'^[a-zA-Z0-9_-]{11}$')
PLAYLIST_RE = re.compile(r'list=([a-zA-Z0-9_-]+)')
CHANNEL_RE = re.compile(r'youtube\.com/(?:@([\w.-]+)|channel/([\w-]+))')


def extract_video_id(text):
    text = text.strip()
    m = VIDEO_ID_RE.search(text)
    if m:
        return m.group(1)
    if BARE_ID_RE.match(text):
        return text
    return None


def resolve_source(source, api_key=None, max_results=200):
    """Resolve a source string into a list of video IDs."""
    # File with URLs/IDs (txt, csv, json)
    if os.path.isfile(source):
        ext = source.lower().rsplit(".", 1)[-1] if "." in source else ""
        ids = []

        if ext == "json":
            with open(source) as f:
                data = json.load(f)
            items = data if isinstance(data, list) else data.get("videos", data.get("urls", []))
            for item in items:
                text = item if isinstance(item, str) else (
                    item.get("url") or item.get("id") or item.get("video_id") or "")
                vid = extract_video_id(str(text))
                if vid and vid not in ids:
                    ids.append(vid)
        elif ext == "csv":
            with open(source) as f:
                for line in f:
                    for cell in line.split(","):
                        vid = extract_video_id(cell.strip().strip('"').strip("'"))
                        if vid and vid not in ids:
                            ids.append(vid)
        else:
            with open(source) as f:
                for line in f:
                    vid = extract_video_id(line.strip())
                    if vid and vid not in ids:
                        ids.append(vid)

        print(f"  Loaded {len(ids)} video(s) from {source}")
        return ids

    # Single video
    vid = extract_video_id(source)
    if vid:
        return [vid]

    # Playlist
    pm = PLAYLIST_RE.search(source)
    if pm:
        return _fetch_playlist(pm.group(1), api_key, max_results)

    # Channel
    cm = CHANNEL_RE.search(source)
    if cm:
        handle = cm.group(1)
        channel_id = cm.group(2)
        return _fetch_channel(handle=handle, channel_id=channel_id,
                              api_key=api_key, max_results=max_results)

    # Maybe it's a bare channel handle
    if source.startswith("@"):
        return _fetch_channel(handle=source[1:], api_key=api_key, max_results=max_results)

    print(f"Could not parse source: {source}")
    return []


def _fetch_playlist(playlist_id, api_key, max_results):
    if not api_key:
        print("YouTube Data API key required for playlist indexing. Set YOUTUBE_API_KEY in .env or use --api-key.")
        sys.exit(1)
    build = _import_youtube_api()
    yt = build("youtube", "v3", developerKey=api_key)
    ids = []
    token = None
    while len(ids) < max_results:
        resp = yt.playlistItems().list(
            part="contentDetails",
            playlistId=playlist_id,
            maxResults=min(50, max_results - len(ids)),
            pageToken=token,
        ).execute()
        for item in resp.get("items", []):
            vid = item["contentDetails"]["videoId"]
            if vid not in ids:
                ids.append(vid)
        token = resp.get("nextPageToken")
        if not token:
            break
    return ids


def _fetch_channel(handle=None, channel_id=None, api_key=None, max_results=200):
    if not api_key:
        print("YouTube Data API key required for channel indexing. Set YOUTUBE_API_KEY in .env or use --api-key.")
        sys.exit(1)
    build = _import_youtube_api()
    yt = build("youtube", "v3", developerKey=api_key)

    if handle and not channel_id:
        resp = yt.search().list(
            part="snippet", q=handle, type="channel", maxResults=1
        ).execute()
        items = resp.get("items", [])
        if not items:
            print(f"Channel @{handle} not found.")
            return []
        channel_id = items[0]["snippet"]["channelId"]

    resp = yt.channels().list(part="contentDetails", id=channel_id).execute()
    items = resp.get("items", [])
    if not items:
        print(f"Channel {channel_id} not found.")
        return []
    uploads_id = items[0]["contentDetails"]["relatedPlaylists"]["uploads"]
    return _fetch_playlist(uploads_id, api_key, max_results)


def fetch_metadata(video_ids, api_key=None):
    """Fetch video metadata. Uses API if key provided, else yt-dlp."""
    metadata = {}
    if api_key:
        build = _import_youtube_api()
        yt = build("youtube", "v3", developerKey=api_key)
        for i in range(0, len(video_ids), 50):
            batch = video_ids[i:i+50]
            resp = yt.videos().list(
                part="snippet,contentDetails",
                id=",".join(batch),
            ).execute()
            for item in resp.get("items", []):
                vid = item["id"]
                snip = item["snippet"]
                metadata[vid] = {
                    "title": snip.get("title", ""),
                    "description": snip.get("description", ""),
                    "channel": snip.get("channelTitle", ""),
                    "tags": snip.get("tags", []),
                    "published": snip.get("publishedAt", ""),
                    "thumbnail": snip.get("thumbnails", {}).get("high", {}).get("url", ""),
                }
    else:
        for vid in video_ids:
            meta = _fetch_metadata_ytdlp(vid)
            metadata[vid] = meta if meta else {
                "title": vid,
                "description": "",
                "channel": "",
                "tags": [],
                "published": "",
                "thumbnail": f"https://img.youtube.com/vi/{vid}/hqdefault.jpg",
            }
    return metadata


def _fetch_metadata_ytdlp(video_id):
    """Fetch video metadata using yt-dlp (no API key needed)."""
    try:
        url = f"https://www.youtube.com/watch?v={video_id}"
        result = subprocess.run(
            ["yt-dlp", "--remote-components", "ejs:github", "--dump-json", "--skip-download", url],
            capture_output=True, text=True, timeout=30,
        )
        if result.returncode != 0:
            return None
        import json as _json
        data = _json.loads(result.stdout)
        return {
            "title": data.get("title", video_id),
            "description": data.get("description", ""),
            "channel": data.get("channel", data.get("uploader", "")),
            "tags": data.get("tags", []),
            "published": data.get("upload_date", ""),
            "thumbnail": data.get("thumbnail", f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"),
        }
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Transcript
# ---------------------------------------------------------------------------
