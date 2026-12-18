"""Command line interface: the cmd_* handlers and the argparse entry point (main)."""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np


# Load .env file if present
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass  # dotenv is optional; env vars still work

from .deps import _import_clip, _import_sentence_transformers
from .sources import extract_video_id, fetch_metadata, resolve_source
from .transcribe import chunk_transcript, fetch_transcripts
from .vision import QA_PROMPT, annotate_keyframes, embed_keyframes, extract_keyframes, fuse_chunks_with_vision
from .store import VectorStore, embed_texts
from .timefmt import _fmt, _fmt_srt


def _derive_project_name(sources):
    """Derive a folder name from the source(s)."""
    names = []
    for source in sources:
        s = source.strip()
        if s.startswith("@"):
            names.append(s[1:])
        elif os.path.isfile(s):
            names.append(Path(s).stem)
        else:
            vid = extract_video_id(s)
            if vid:
                names.append(vid)
            else:
                m = re.search(r'list=([a-zA-Z0-9_-]+)', s)
                if m:
                    names.append(m.group(1)[:20])
                else:
                    m = re.search(r'@([\w.-]+)', s)
                    if m:
                        names.append(m.group(1))
                    else:
                        names.append("index")
    return "_".join(names)[:80] if names else "index"


def _make_serializable(obj):
    """Convert numpy arrays to lists for JSON serialization."""
    if isinstance(obj, np.ndarray):
        return obj.tolist()
    if isinstance(obj, list):
        return [_make_serializable(item) for item in obj]
    if isinstance(obj, dict):
        return {k: _make_serializable(v) for k, v in obj.items()}
    return obj


def cmd_index(args):
    video_ids = []
    for source in args.source:
        print(f"Resolving source: {source}")
        ids = resolve_source(source, api_key=args.api_key,
                             max_results=args.max_videos)
        for vid in ids:
            if vid not in video_ids:
                video_ids.append(vid)
    if not video_ids:
        print("No video IDs found.")
        return
    print(f"Found {len(video_ids)} video(s).\n")

    # Auto-derive output folder
    if args.db_path == "./embedclipfarm_db":
        project_name = _derive_project_name(args.source)
        project_dir = os.path.join(".", project_name)
        db_path = os.path.join(project_dir, "db")
    else:
        project_dir = os.path.dirname(args.db_path) or "."
        db_path = args.db_path

    os.makedirs(project_dir, exist_ok=True)

    store = VectorStore(db_path=db_path)

    # Incremental indexing: skip already-indexed videos
    new_ids = []
    skipped = 0
    for vid in video_ids:
        if store.has_video(vid):
            skipped += 1
        else:
            new_ids.append(vid)
    if skipped:
        print(f"Skipping {skipped} already-indexed video(s).")
    if not new_ids:
        print("All videos already indexed. Nothing to do.")
        print(f"Output folder: {project_dir}/")
        return
    video_ids = new_ids
    print(f"Indexing {len(video_ids)} new video(s).\n")

    # Metadata
    print("Fetching metadata...")
    metadata = fetch_metadata(video_ids, api_key=args.api_key)

    # Transcripts
    print("\nFetching transcripts...")
    transcripts = fetch_transcripts(video_ids, use_whisper=args.whisper,
                                     whisper_model_name=args.whisper_model,
                                     cookies_browser=args.cookies_from_browser,
                                     speaker_id=args.speaker_id,
                                     punctuate=not args.no_punctuate)

    # Text embeddings
    print("\nLoading text embedding model...")
    SentenceTransformer = _import_sentence_transformers()
    text_model = SentenceTransformer("all-MiniLM-L6-v2")

    # Vision annotation (collect descriptions per video for fusing)
    vision_descs = {}  # {video_id: [{start, end, text}, ...]}
    if args.vision:
        provider = args.vision
        if provider == "gemini":
            vision_key = args.vision_key or os.environ.get("GEMINI_API_KEY")
            key_name = "GEMINI_API_KEY"
        elif provider == "claude":
            vision_key = args.vision_key or os.environ.get("ANTHROPIC_API_KEY")
            key_name = "ANTHROPIC_API_KEY"
        else:
            vision_key = None
            key_name = ""

        if not vision_key:
            print(f"\n{provider.capitalize()} API key required. Set {key_name} in .env or use --vision-key.")
        else:
            # Use QA prompt if --vision-qa flag is set
            prompt = args.vision_prompt
            if args.vision_qa and not args.vision_prompt:
                prompt = QA_PROMPT

            print(f"\nExtracting keyframes and annotating with {provider.capitalize()}...")
            for vid in video_ids:
                frames = extract_keyframes(vid, interval=args.frame_interval,
                                            max_frames=args.max_frames,
                                            cookies_browser=args.cookies_from_browser)
                if frames:
                    meta = metadata.get(vid, {})
                    print(f"  [{provider}] {vid} — {len(frames)} frames — {meta.get('title', '')[:40]}")
                    descriptions = annotate_keyframes(frames, provider, vision_key, prompt=prompt)
                    vision_descs[vid] = [
                        {"start": f["timestamp"], "end": f["timestamp"] + args.frame_interval, "text": d}
                        for f, d in zip(frames, descriptions)
                    ]

    # Index transcripts (with optional fusion)
    print("\nIndexing transcripts...")
    for vid in video_ids:
        meta = metadata.get(vid, {})
        store.add_metadata(vid, meta)

        if vid in transcripts:
            chunks = chunk_transcript(transcripts[vid], chunk_seconds=args.chunk_seconds)
            if chunks:
                # Fuse with vision descriptions if available
                if vid in vision_descs:
                    chunks = fuse_chunks_with_vision(chunks, vision_descs[vid], args.frame_interval)
                    print(f"  [fused] {vid}: {len(chunks)} fused chunks (transcript + vision)")
                else:
                    for c in chunks:
                        c["type"] = "text"

                texts = [c["text"] for c in chunks]
                embeddings = embed_texts(texts, text_model)
                store.add_text_chunks(vid, chunks, embeddings)
                if vid not in vision_descs:
                    print(f"  [indexed] {vid}: {len(chunks)} text chunks"
                          f" — {meta.get('title', '')[:50]}")

                if args.show_transcripts:
                    for c in chunks:
                        print(f"    [{_fmt(c['start'])} → {_fmt(c['end'])}] {c['text'][:200]}")
        else:
            # Index vision-only descriptions if no transcript
            if vid in vision_descs:
                descs = vision_descs[vid]
                chunks = [{"start": d["start"], "end": d["end"], "text": d["text"], "type": args.vision} for d in descs]
                texts = [d["text"] for d in descs]
                embeddings = embed_texts(texts, text_model)
                store.add_text_chunks(vid, chunks, embeddings)
                print(f"  [indexed] {vid}: {len(descs)} {args.vision} descriptions (no transcript)")
            else:
                print(f"  [skipped] {vid}: no transcript or vision data")

    # Always save transcripts
    transcript_dir = os.path.join(project_dir, "transcripts")
    os.makedirs(transcript_dir, exist_ok=True)
    saved = 0
    for vid in video_ids:
        if vid not in transcripts:
            continue
        meta = metadata.get(vid, {})
        title = meta.get("title", vid)
        safe = re.sub(r'[^\w\s-]', '', title)[:60].strip().replace(' ', '_')
        filepath = os.path.join(transcript_dir, f"{safe}_{vid}.txt")
        segs = transcripts[vid]
        with open(filepath, "w") as f:
            f.write(f"# {title}\n")
            f.write(f"# https://youtube.com/watch?v={vid}\n\n")
            for s in segs:
                f.write(f"[{_fmt(s['start'])}] {s['text']}\n")
        saved += 1
    print(f"\n{saved} transcript(s) saved to {transcript_dir}/")

    # CLIP keyframes (separate visual collection)
    if args.clip:
        print("\nLoading CLIP model...")
        open_clip = _import_clip()
        import torch
        clip_model, _, preprocess = open_clip.create_model_and_transforms(
            "ViT-B-32", pretrained="laion2b_s34b_b79k"
        )
        clip_model.eval()
        tokenizer = open_clip.get_tokenizer("ViT-B-32")

        print("\nExtracting and embedding keyframes with CLIP...")
        for vid in video_ids:
            frames = extract_keyframes(vid, interval=args.frame_interval,
                                        max_frames=args.max_frames,
                                        cookies_browser=args.cookies_from_browser)
            if frames:
                embeddings = embed_keyframes(frames, clip_model, preprocess, tokenizer)
                store.add_visual_frames(vid, frames, embeddings)
                print(f"  [indexed] {vid}: {len(frames)} CLIP visual frames")

    text_count = store.text_collection.count()
    visual_count = store.visual_collection.count()

    # Auto-export index.json
    index_path = os.path.join(project_dir, "index.json")
    data = _make_serializable(store.export_all())
    with open(index_path, "w") as f:
        json.dump(data, f)
    index_mb = os.path.getsize(index_path) / 1048576

    print(f"\nDone! Indexed {len(video_ids)} videos,"
          f" {text_count} text chunks, {visual_count} visual frames.")
    print(f"\nOutput folder: {project_dir}/")
    print(f"  index.json     ({index_mb:.1f} MB) — load in web UI to search")
    print(f"  transcripts/   — raw transcript text files")
    print(f"  db/            — ChromaDB vector database")
    print(f"\nTo search: python embedclipfarm.py search \"your query\" --db-path {db_path}")
    print(f"Web UI:    open index.html → load {index_path}")


def _find_db_path(db_path):
    """Auto-find a database. Prefers project subfolders over the default."""
    dbs = sorted(Path(".").glob("*/db/chroma.sqlite3"))
    if len(dbs) == 1:
        found = str(dbs[0].parent)
        print(f"Auto-detected database: {found}")
        return found
    elif len(dbs) > 1:
        for d in dbs:
            if str(d.parent) == db_path or db_path in str(d.parent):
                return str(d.parent)
        print("Multiple databases found. Specify one with --db-path:")
        for d in dbs:
            print(f"  --db-path {d.parent}")
        sys.exit(1)

    if os.path.exists(db_path):
        return db_path

    print(f"No database found. Run 'index' first or specify --db-path.")
    sys.exit(1)


def _find_clips_dir(explicit_dir):
    """Auto-detect the clips directory inside a project subfolder."""
    if explicit_dir != "./clips":
        return explicit_dir
    dbs = sorted(Path(".").glob("*/db/chroma.sqlite3"))
    if len(dbs) == 1:
        return str(dbs[0].parent.parent / "clips")
    return explicit_dir


def cmd_search_and_clip(args):
    """Search and optionally download matching clips."""
    args.db_path = _find_db_path(args.db_path)
    store = VectorStore(db_path=args.db_path)

    SentenceTransformer = _import_sentence_transformers()
    text_model = SentenceTransformer("all-MiniLM-L6-v2")
    query_emb = text_model.encode([args.query], normalize_embeddings=True).tolist()[0]

    # Build filter
    where = None
    if hasattr(args, 'filter_video') and args.filter_video:
        where = {"video_id": args.filter_video}
    elif hasattr(args, 'filter_type') and args.filter_type:
        where = {"type": args.filter_type}

    results = store.search_text(query_emb, top_k=args.top_k, where=where)

    # Filter by minimum score
    min_score = getattr(args, 'min_score', 0)
    if min_score:
        results = [r for r in results if r["score"] >= min_score]

    print(f"\n{'='*60}")
    print(f"TEXT SEARCH: \"{args.query}\"")
    print(f"{'='*60}")

    clips_to_download = []
    for i, r in enumerate(results):
        meta = r["metadata"]
        vid_meta = store.get_metadata(meta["video_id"])
        title = vid_meta.get("title", meta["video_id"])
        start = meta.get("start", 0)
        end = meta.get("end", 0)
        source_type = meta.get("type", "text")
        print(f"\n  [{i+1}] [{r['score']:.3f}] [{source_type}] {title}")
        print(f"         Video: https://youtube.com/watch?v={meta['video_id']}&t={int(start)}s")
        print(f"         Time:  {_fmt(start)} → {_fmt(end)}")
        print(f"         Text:  {r['text'][:150]}...")
        print(f"         Clip:  python embedclipfarm.py clip {meta['video_id']} --start {start:.0f} --end {end:.0f}")
        clips_to_download.append((meta["video_id"], start, end, title))

    # SRT export
    if hasattr(args, 'srt') and args.srt:
        _export_srt(results, store, args.srt)

    # Compile video
    if hasattr(args, 'compile') and args.compile:
        _compile_clips(clips_to_download, args.compile, getattr(args, 'cookies_from_browser', None))

    # Download clips
    if args.download:
        out_dir = _find_clips_dir(args.download) if args.download == "./clips" else args.download
        os.makedirs(out_dir, exist_ok=True)
        print(f"\n{'='*60}")
        print(f"Downloading {len(clips_to_download)} clip(s) to {out_dir}/...")
        print(f"{'='*60}")
        for vid, start, end, title in clips_to_download:
            actual_start = max(0, start - 2)
            actual_end = end + 2
            safe_title = re.sub(r'[^\w\s-]', '', title)[:40].strip().replace(' ', '_')
            filename = f"{safe_title}_{int(start)}s-{int(end)}s.mp4"
            output_path = os.path.join(out_dir, filename)
            url = f"https://www.youtube.com/watch?v={vid}"

            print(f"\n  Downloading: {title} [{_fmt(start)} → {_fmt(end)}]")
            cmd = [
                "yt-dlp", "--remote-components", "ejs:github",
                "-f", "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
                "--download-sections", f"*{actual_start}-{actual_end}",
                "--force-keyframes-at-cuts",
                "-o", output_path,
                url,
            ]
            if getattr(args, 'cookies_from_browser', None):
                cmd.insert(1, f"--cookies-from-browser={args.cookies_from_browser}")
            subprocess.run(cmd, capture_output=True)
            if os.path.exists(output_path):
                size = os.path.getsize(output_path) / 1048576
                print(f"  Saved: {output_path} ({size:.1f} MB)")
            else:
                print(f"  Failed to download clip")

        print(f"\nDone! Clips saved to {out_dir}/")


def _export_srt(results, store, output_path):
    """Export search results as SRT subtitle file."""
    with open(output_path, "w") as f:
        for i, r in enumerate(results):
            meta = r["metadata"]
            start = meta.get("start", 0)
            end = meta.get("end", start + 30)
            f.write(f"{i+1}\n")
            f.write(f"{_fmt_srt(start)} --> {_fmt_srt(end)}\n")
            f.write(f"{r['text'][:200]}\n\n")
    print(f"\nSRT exported to {output_path}")


def _compile_clips(clips, output_path, cookies_browser=None):
    """Download all clips and stitch them into one video."""
    with tempfile.TemporaryDirectory() as tmpdir:
        clip_files = []
        for i, (vid, start, end, title) in enumerate(clips):
            actual_start = max(0, start - 1)
            actual_end = end + 1
            clip_path = os.path.join(tmpdir, f"clip_{i:03d}.mp4")
            url = f"https://www.youtube.com/watch?v={vid}"
            cmd = [
                "yt-dlp", "--remote-components", "ejs:github",
                "-f", "bestvideo[ext=mp4][height<=720]+bestaudio[ext=m4a]/best[ext=mp4]/best",
                "--download-sections", f"*{actual_start}-{actual_end}",
                "--force-keyframes-at-cuts",
                "-o", clip_path,
                url,
            ]
            if cookies_browser:
                cmd.insert(1, f"--cookies-from-browser={cookies_browser}")

            print(f"  [{i+1}/{len(clips)}] Downloading: {title[:40]} [{_fmt(start)} → {_fmt(end)}]")
            subprocess.run(cmd, capture_output=True)
            if os.path.exists(clip_path):
                clip_files.append(clip_path)

        if not clip_files:
            print("  No clips downloaded. Compilation skipped.")
            return

        # Write ffmpeg concat list
        list_path = os.path.join(tmpdir, "concat.txt")
        with open(list_path, "w") as f:
            for cf in clip_files:
                f.write(f"file '{cf}'\n")

        print(f"  Stitching {len(clip_files)} clips...")
        subprocess.run(
            ["ffmpeg", "-f", "concat", "-safe", "0", "-i", list_path,
             "-c", "copy", output_path],
            capture_output=True,
        )

        if os.path.exists(output_path):
            size = os.path.getsize(output_path) / 1048576
            print(f"\nCompilation saved: {output_path} ({size:.1f} MB)")
        else:
            print(f"\nCompilation failed.")


def cmd_clip(args):
    """Download a specific clip from a YouTube video."""
    video_id = extract_video_id(args.video) or args.video
    start = args.start
    end = args.end
    padding = args.padding

    actual_start = max(0, start - padding)
    actual_end = end + padding

    url = f"https://www.youtube.com/watch?v={video_id}"
    out_dir = _find_clips_dir(args.output_dir)
    os.makedirs(out_dir, exist_ok=True)

    filename = f"{video_id}_{int(start)}s-{int(end)}s.mp4"
    output_path = os.path.join(out_dir, filename)

    print(f"Downloading clip: {video_id} [{_fmt(actual_start)} → {_fmt(actual_end)}]")

    cmd = [
        "yt-dlp", "--remote-components", "ejs:github",
        "-f", "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
        "--download-sections", f"*{actual_start}-{actual_end}",
        "--force-keyframes-at-cuts",
        "-o", output_path,
        url,
    ]
    if args.cookies_from_browser:
        cmd.insert(1, f"--cookies-from-browser={args.cookies_from_browser}")

    result = subprocess.run(cmd, capture_output=False)

    if result.returncode == 0 and os.path.exists(output_path):
        size_mb = os.path.getsize(output_path) / 1048576
        print(f"\nSaved: {output_path} ({size_mb:.1f} MB)")
    else:
        print(f"\nDownload failed. Try adding --cookies-from-browser chrome")


def cmd_export(args):
    args.db_path = _find_db_path(args.db_path)
    store = VectorStore(db_path=args.db_path)
    data = _make_serializable(store.export_all())
    with open(args.output, "w") as f:
        json.dump(data, f)

    text_count = len(data["text_chunks"]["ids"])
    visual_count = len(data["visual_frames"]["ids"])
    video_count = len(data["videos"])
    size_mb = os.path.getsize(args.output) / 1048576

    print(f"Exported {video_count} videos, {text_count} text chunks,"
          f" {visual_count} visual frames")
    print(f"Output: {args.output} ({size_mb:.1f} MB)")


def cmd_transcripts(args):
    args.db_path = _find_db_path(args.db_path)
    store = VectorStore(db_path=args.db_path)
    data = store.text_collection.get(include=["documents", "metadatas"])
    all_metadata = store.get_all_metadata()

    videos = {}
    for i, meta in enumerate(data["metadatas"]):
        vid = meta["video_id"]
        if args.video and vid != args.video:
            continue
        if vid not in videos:
            videos[vid] = []
        videos[vid].append({
            "start": meta.get("start", 0),
            "end": meta.get("end", 0),
            "text": data["documents"][i],
        })

    if not videos:
        print("No transcripts found." if not args.video else f"No transcript for: {args.video}")
        return

    for vid in videos:
        videos[vid].sort(key=lambda c: c["start"])

    if args.save:
        os.makedirs(args.save, exist_ok=True)
        for vid, chunks in videos.items():
            vid_meta = all_metadata.get(vid, {})
            title = vid_meta.get("title", vid)
            safe_name = re.sub(r'[^\w\s-]', '', title)[:60].strip().replace(' ', '_')
            filepath = os.path.join(args.save, f"{safe_name}_{vid}.txt")
            with open(filepath, "w") as f:
                f.write(f"# {title}\n# https://youtube.com/watch?v={vid}\n\n")
                for chunk in chunks:
                    f.write(f"[{_fmt(chunk['start'])} → {_fmt(chunk['end'])}]\n{chunk['text']}\n\n")
            print(f"  Saved: {filepath}")
        print(f"\n{len(videos)} transcript(s) saved to {args.save}/")
        return

    for vid, chunks in videos.items():
        vid_meta = all_metadata.get(vid, {})
        title = vid_meta.get("title", vid)
        print(f"\n{'='*60}\n{title}\nhttps://youtube.com/watch?v={vid}\n{'='*60}")
        for chunk in chunks:
            print(f"\n[{_fmt(chunk['start'])} → {_fmt(chunk['end'])}]\n{chunk['text']}")
    print(f"\n{len(videos)} video(s), {sum(len(c) for c in videos.values())} chunks total.")


def cmd_shell(args):
    """Interactive search shell; loads model once."""
    args.db_path = _find_db_path(args.db_path)
    store = VectorStore(db_path=args.db_path)

    print("Loading embedding model...")
    SentenceTransformer = _import_sentence_transformers()
    text_model = SentenceTransformer("all-MiniLM-L6-v2")

    text_count = store.text_collection.count()
    print(f"Ready! {text_count} chunks indexed. Type a query, or 'quit' to exit.\n")

    while True:
        try:
            query = input("search> ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nBye!")
            break
        if not query or query.lower() in ("quit", "exit", "q"):
            break

        query_emb = text_model.encode([query], normalize_embeddings=True).tolist()[0]
        results = store.search_text(query_emb, top_k=args.top_k)

        for i, r in enumerate(results):
            meta = r["metadata"]
            vid_meta = store.get_metadata(meta["video_id"])
            title = vid_meta.get("title", meta["video_id"])
            start = meta.get("start", 0)
            end = meta.get("end", 0)
            src = meta.get("type", "text")
            print(f"\n  [{i+1}] [{r['score']:.3f}] [{src}] {title}")
            print(f"       https://youtube.com/watch?v={meta['video_id']}&t={int(start)}s")
            print(f"       {_fmt(start)} → {_fmt(end)}: {r['text'][:120]}...")
        print()


def cmd_merge(args):
    """Merge multiple project indexes into one."""
    output_dir = args.output
    os.makedirs(output_dir, exist_ok=True)
    out_db = os.path.join(output_dir, "db")
    out_store = VectorStore(db_path=out_db)

    total_videos = 0
    total_chunks = 0

    for source_dir in args.sources:
        db_dir = os.path.join(source_dir, "db")
        if not os.path.exists(db_dir):
            db_dir = source_dir  # maybe they passed the db path directly
        if not os.path.exists(os.path.join(db_dir, "chroma.sqlite3")):
            print(f"  Skipping {source_dir} — no database found")
            continue

        src_store = VectorStore(db_path=db_dir)
        src_data = src_store.export_all()

        # Merge metadata
        for vid, meta in src_data["videos"].items():
            out_store.add_metadata(vid, meta)
            total_videos += 1

        # Merge text chunks
        tc = src_data["text_chunks"]
        if tc["ids"]:
            out_store.text_collection.upsert(
                ids=tc["ids"],
                documents=tc["documents"],
                embeddings=[e if isinstance(e, list) else e.tolist() for e in tc["embeddings"]],
                metadatas=tc["metadatas"],
            )
            total_chunks += len(tc["ids"])

        # Merge visual frames
        vc = src_data["visual_frames"]
        if vc["ids"]:
            out_store.visual_collection.upsert(
                ids=vc["ids"],
                documents=vc["documents"],
                embeddings=[e if isinstance(e, list) else e.tolist() for e in vc["embeddings"]],
                metadatas=vc["metadatas"],
            )

        print(f"  Merged: {source_dir} ({len(src_data['videos'])} videos, {len(tc['ids'])} chunks)")

    # Auto-export
    index_path = os.path.join(output_dir, "index.json")
    data = _make_serializable(out_store.export_all())
    with open(index_path, "w") as f:
        json.dump(data, f)

    print(f"\nMerged {total_videos} videos, {total_chunks} chunks into {output_dir}/")
    print(f"  index.json + db/ ready.")


def cmd_serve(args):
    """Run a local server that serves the web UI and handles clip downloads."""
    from http.server import HTTPServer, SimpleHTTPRequestHandler
    from urllib.parse import urlparse, parse_qs

    port = args.port
    # Serve the tool folder (where index.html lives), one level above this package
    serve_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    class ClipHandler(SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=serve_dir, **kw)

        def do_GET(self):
            parsed = urlparse(self.path)
            if parsed.path == "/api/clip":
                self.handle_clip(parse_qs(parsed.query))
            elif parsed.path == "/api/status":
                self.send_json({"status": "ok"})
            else:
                super().do_GET()

        def handle_clip(self, params):
            video_id = params.get("video", [None])[0]
            start = params.get("start", [None])[0]
            end = params.get("end", [None])[0]
            if not video_id or start is None or end is None:
                self.send_json({"error": "Missing video, start, or end"}, 400)
                return

            start_f, end_f = float(start), float(end)
            actual_start = max(0, start_f - 2)
            actual_end = end_f + 2
            url = f"https://www.youtube.com/watch?v={video_id}"

            with tempfile.TemporaryDirectory() as tmpdir:
                output_path = os.path.join(tmpdir, f"{video_id}_{int(start_f)}s-{int(end_f)}s.mp4")
                cmd = [
                    "yt-dlp", "--remote-components", "ejs:github",
                    "-f", "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
                    "--download-sections", f"*{actual_start}-{actual_end}",
                    "--force-keyframes-at-cuts", "-o", output_path, url,
                ]
                if args.cookies_from_browser:
                    cmd.insert(1, f"--cookies-from-browser={args.cookies_from_browser}")

                print(f"  Downloading clip: {video_id} [{_fmt(start_f)} → {_fmt(end_f)}]")
                subprocess.run(cmd, capture_output=True)

                if not os.path.exists(output_path):
                    self.send_json({"error": "Download failed"}, 500)
                    return

                file_size = os.path.getsize(output_path)
                filename = f"{video_id}_{int(start_f)}s-{int(end_f)}s.mp4"
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
                self.send_header("Content-Length", str(file_size))
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                with open(output_path, "rb") as f:
                    self.wfile.write(f.read())
                print(f"  Sent: {filename} ({file_size / 1048576:.1f} MB)")

        def send_json(self, data, status=200):
            body = json.dumps(data).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, fmt, *a):
            if "/api/" in (a[0] if a else ""):
                super().log_message(fmt, *a)

    server = HTTPServer(("127.0.0.1", port), ClipHandler)
    print(f"\nEmbedClipFarm server running at http://localhost:{port}")
    print(f"Press Ctrl+C to stop.\n")

    import webbrowser
    webbrowser.open(f"http://localhost:{port}/index.html")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
        server.server_close()


def main():
    parser = argparse.ArgumentParser(
        description="EmbedClipFarm — Semantic search over YouTube content",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    sub = parser.add_subparsers(dest="command")

    # --- index ---
    idx = sub.add_parser("index", help="Index YouTube videos")
    idx.add_argument("source", nargs="+",
        help="YouTube URLs, @handles, playlist URLs, or files (txt/csv/json)")
    idx.add_argument("--api-key", default=os.environ.get("YOUTUBE_API_KEY"),
        help="YouTube Data API key (or YOUTUBE_API_KEY in .env)")
    idx.add_argument("--db-path", default="./embedclipfarm_db",
        help="Custom output path (default: auto-derived from source)")
    idx.add_argument("--chunk-seconds", type=int, default=30,
        help="Transcript chunk size in seconds (default: 30)")
    idx.add_argument("--max-videos", type=int, default=200,
        help="Max videos from playlist/channel (default: 200)")
    idx.add_argument("--clip", action="store_true",
        help="CLIP keyframe embeddings (local, no API)")
    idx.add_argument("--frame-interval", type=int, default=30,
        help="Seconds between keyframes (default: 30)")
    idx.add_argument("--max-frames", type=int, default=20,
        help="Max keyframes per video (default: 20)")
    idx.add_argument("--whisper", action="store_true",
        help="Whisper for videos without captions")
    idx.add_argument("--whisper-model", default="base",
        choices=["tiny", "base", "small", "medium", "large-v3"],
        help="Whisper model size (default: base)")
    idx.add_argument("--speaker-id", action="store_true",
        help="Speaker diarization (requires pyannote-audio + HF_TOKEN)")
    idx.add_argument("--no-punctuate", action="store_true",
        help="Disable automatic punctuation restoration")
    idx.add_argument("--vision", default=None, choices=["gemini", "claude"],
        help="Annotate keyframes with vision API (descriptions fused with transcripts)")
    idx.add_argument("--vision-key", default=None,
        help="API key for vision (or GEMINI_API_KEY / ANTHROPIC_API_KEY in .env)")
    idx.add_argument("--vision-prompt", default=None,
        help="Custom prompt for vision annotation")
    idx.add_argument("--vision-qa", action="store_true",
        help="Use Q&A-style prompt (objects, text, people, setting, action)")
    idx.add_argument("--cookies-from-browser", default=None,
        help="Browser cookies for age-restricted videos (chrome/firefox/safari)")
    idx.add_argument("--show-transcripts", action="store_true",
        help="Print transcripts during indexing")

    # --- search ---
    srch = sub.add_parser("search", help="Search indexed videos")
    srch.add_argument("query", help="Search query")
    srch.add_argument("--mode", default="text", choices=["text", "visual", "both"],
        help="Search mode (default: text)")
    srch.add_argument("--top-k", type=int, default=10,
        help="Number of results (default: 10)")
    srch.add_argument("--db-path", default="./embedclipfarm_db",
        help="ChromaDB path (auto-detected)")
    srch.add_argument("--download", default=None, metavar="DIR",
        help="Download all matching clips to directory")
    srch.add_argument("--srt", default=None, metavar="FILE",
        help="Export results as SRT subtitle file")
    srch.add_argument("--compile", default=None, metavar="FILE",
        help="Stitch all matching clips into one video")
    srch.add_argument("--filter-video", default=None,
        help="Filter results to a specific video ID")
    srch.add_argument("--filter-type", default=None,
        choices=["text", "fused", "gemini", "claude", "whisper"],
        help="Filter results by source type")
    srch.add_argument("--min-score", type=float, default=0,
        help="Minimum similarity score (default: 0)")
    srch.add_argument("--cookies-from-browser", default=None,
        help="Browser cookies for clip downloads")

    # --- shell ---
    sh = sub.add_parser("shell", help="Interactive search (loads model once)")
    sh.add_argument("--top-k", type=int, default=10,
        help="Results per query (default: 10)")
    sh.add_argument("--db-path", default="./embedclipfarm_db",
        help="ChromaDB path (auto-detected)")

    # --- merge ---
    mg = sub.add_parser("merge", help="Merge multiple project indexes")
    mg.add_argument("sources", nargs="+",
        help="Project directories to merge (e.g. ./channel1 ./channel2)")
    mg.add_argument("--output", required=True,
        help="Output directory for merged index")

    # --- clip ---
    cl = sub.add_parser("clip", help="Download a specific clip from YouTube")
    cl.add_argument("video", help="YouTube video URL or ID")
    cl.add_argument("--start", type=float, required=True, help="Start time in seconds")
    cl.add_argument("--end", type=float, required=True, help="End time in seconds")
    cl.add_argument("--padding", type=float, default=2,
        help="Seconds of padding (default: 2)")
    cl.add_argument("--output-dir", default="./clips",
        help="Output directory (default: ./clips)")
    cl.add_argument("--cookies-from-browser", default=None,
        help="Browser cookies for age-restricted videos")

    # --- export ---
    exp = sub.add_parser("export", help="Export index as JSON for web UI")
    exp.add_argument("--output", default="embedclipfarm_index.json",
        help="Output file")
    exp.add_argument("--db-path", default="./embedclipfarm_db",
        help="ChromaDB path (auto-detected)")

    # --- transcripts ---
    tr = sub.add_parser("transcripts", help="View or save transcripts")
    tr.add_argument("--video", default=None,
        help="Specific video ID (default: all)")
    tr.add_argument("--save", default=None,
        help="Save as .txt files to directory")
    tr.add_argument("--db-path", default="./embedclipfarm_db",
        help="ChromaDB path (auto-detected)")

    # --- serve ---
    sv = sub.add_parser("serve", help="Local server for web UI clip downloads")
    sv.add_argument("--port", type=int, default=8899,
        help="Port (default: 8899)")
    sv.add_argument("--cookies-from-browser", default=None,
        help="Browser cookies for clip downloads")

    args = parser.parse_args()

    if not args.command:
        parser.print_help()
        return

    commands = {
        "index": cmd_index,
        "search": cmd_search_and_clip,
        "shell": cmd_shell,
        "merge": cmd_merge,
        "clip": cmd_clip,
        "export": cmd_export,
        "transcripts": cmd_transcripts,
        "serve": cmd_serve,
    }
    commands[args.command](args)


if __name__ == "__main__":
    main()
