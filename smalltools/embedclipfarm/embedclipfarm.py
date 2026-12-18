#!/usr/bin/env python3
"""
EmbedClipFarm: semantic search over YouTube content.

Commands:
  index       Index YouTube videos (transcripts + optional vision/whisper)
  search      Search indexed videos by meaning
  shell       Interactive search (loads model once)
  merge       Merge multiple project indexes into one
  clip        Download a specific video clip
  export      Export index as JSON for web UI
  transcripts View or save transcripts
  serve       Local server for web UI clip downloads

The implementation lives in the clipfarm/ package next to this file:
  sources.py     YouTube URLs, playlists, channels, metadata (API or yt-dlp)
  transcribe.py  captions, yt-dlp subtitles, Whisper, diarization, chunking
  vision.py      keyframes, CLIP embeddings, Gemini/Claude annotation
  store.py       text embeddings and the ChromaDB VectorStore
  cli.py         cmd_* handlers and the argparse entry point
"""

import os
import sys

# Make the clipfarm package importable however this script is launched.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from clipfarm.cli import main  # noqa: E402

if __name__ == "__main__":
    main()
