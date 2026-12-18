"""Transcripts: YouTube captions, yt-dlp subtitles, Whisper transcription, speaker diarization and chunking."""

import json
import os
import subprocess
import tempfile
from pathlib import Path

from .deps import _import_transcript_api, _import_whisper


def _punctuate_segments(segments):
    """Add punctuation to transcript segments."""
    try:
        from deepmultilingualpunctuation import PunctuationModel
    except ImportError:
        print("    [punctuate] Install: pip install deepmultilingualpunctuation")
        return segments

    print("    [punctuate] Loading punctuation model...")
    model = PunctuationModel()

    for seg in segments:
        text = seg["text"].strip()
        if text and not text[-1] in ".!?,;:":
            try:
                seg["text"] = model.restore_punctuation(text)
            except Exception:
                pass
    print("    [punctuate] Done.")
    return segments


def fetch_transcripts(video_ids, use_whisper=False, whisper_model_name="base",
                      cookies_browser=None, speaker_id=False, punctuate=True):
    """Fetch transcripts. Tries yt-dlp first, then API, then Whisper."""
    transcripts = {}
    failed = []

    for vid in video_ids:
        segments = _fetch_transcript_ytdlp(vid, cookies_browser=cookies_browser)
        if segments:
            transcripts[vid] = segments
            print(f"  [yt-dlp] {vid}: {len(segments)} segments")
            continue

        try:
            TranscriptApi = _import_transcript_api()
            segs = TranscriptApi.get_transcript(vid)
            transcripts[vid] = [
                {"start": s["start"], "duration": s["duration"], "text": s["text"]}
                for s in segs
            ]
            print(f"  [transcript-api] {vid}: {len(segs)} segments")
        except Exception:
            failed.append(vid)
            print(f"  [transcript] {vid}: no captions via yt-dlp or API")

    if use_whisper and failed:
        print(f"\nRunning Whisper on {len(failed)} video(s) without captions...")
        WhisperModel = _import_whisper()
        model = WhisperModel(whisper_model_name, device="cpu", compute_type="int8")

        for vid in failed:
            try:
                segments = _whisper_transcribe(vid, model,
                                               cookies_browser=cookies_browser,
                                               speaker_id=speaker_id)
                if segments:
                    transcripts[vid] = segments
                    print(f"  [whisper] {vid}: {len(segments)} segments")
                else:
                    print(f"  [whisper] {vid}: transcription failed")
            except Exception as e:
                print(f"  [whisper] {vid}: error - {e}")

    if punctuate and transcripts:
        print("\nAdding punctuation...")
        for vid, segments in transcripts.items():
            transcripts[vid] = _punctuate_segments(segments)

    return transcripts


def _fetch_transcript_ytdlp(video_id, cookies_browser=None):
    """Fetch transcript using yt-dlp."""
    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            url = f"https://www.youtube.com/watch?v={video_id}"
            out_path = os.path.join(tmpdir, "sub")
            cmd = ["yt-dlp", "--remote-components", "ejs:github",
                   "--write-auto-sub", "--sub-lang", "en",
                   "--sub-format", "json3", "--skip-download",
                   "-o", out_path, url]
            if cookies_browser:
                cmd.insert(1, f"--cookies-from-browser={cookies_browser}")
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)

            sub_file = None
            for f in Path(tmpdir).glob("*.json3"):
                sub_file = f
                break
            if not sub_file or not sub_file.exists():
                return None

            with open(sub_file) as f:
                data = json.load(f)

            segments = []
            for event in data.get("events", []):
                if "segs" not in event:
                    continue
                text = "".join(s.get("utf8", "") for s in event["segs"]).strip()
                if not text:
                    continue
                segments.append({
                    "start": event.get("tStartMs", 0) / 1000,
                    "duration": event.get("dDurationMs", 0) / 1000,
                    "text": text,
                })
            return segments if segments else None
    except Exception:
        return None


def _diarize(audio_path):
    """Run speaker diarization."""
    try:
        from pyannote.audio import Pipeline
        pipeline = Pipeline.from_pretrained("pyannote/speaker-diarization-3.1",
                                             use_auth_token=os.environ.get("HF_TOKEN"))
        diarization = pipeline(audio_path)
        speaker_map = {}
        for turn, _, speaker in diarization.itertracks(yield_label=True):
            speaker_map[(turn.start, turn.end)] = speaker
        return speaker_map
    except ImportError:
        print("    [speakers] Install pyannote-audio for speaker ID: pip install pyannote-audio")
        print("    [speakers] Also set HF_TOKEN in .env (required by pyannote)")
        return {}


def _get_speaker(seg_start, seg_end, speaker_map):
    """Find the dominant speaker for a segment."""
    best_speaker = None
    best_overlap = 0
    for (start, end), speaker in speaker_map.items():
        overlap = max(0, min(seg_end, end) - max(seg_start, start))
        if overlap > best_overlap:
            best_overlap = overlap
            best_speaker = speaker
    return best_speaker


def _whisper_transcribe(video_id, model, cookies_browser=None, speaker_id=False):
    """Download audio via yt-dlp and transcribe with Whisper."""
    with tempfile.TemporaryDirectory() as tmpdir:
        audio_path = os.path.join(tmpdir, "audio.wav")
        url = f"https://www.youtube.com/watch?v={video_id}"
        cmd = ["yt-dlp", "--remote-components", "ejs:github",
               "-x", "--audio-format", "wav",
               "--postprocessor-args", "-ac 1 -ar 16000",
               "-o", audio_path, url]
        if cookies_browser:
            cmd.insert(1, f"--cookies-from-browser={cookies_browser}")
        result = subprocess.run(cmd, capture_output=True, text=True)

        if not os.path.exists(audio_path):
            for f in Path(tmpdir).glob("audio.*"):
                audio_path = str(f)
                break
        if not os.path.exists(audio_path):
            return None

        speaker_map = {}
        if speaker_id:
            try:
                speaker_map = _diarize(audio_path)
                print(f"    [speakers] found {len(set(speaker_map.values()))} speaker(s)")
            except Exception as e:
                print(f"    [speakers] diarization failed: {e}")

        segments_iter, _ = model.transcribe(audio_path, beam_size=5)
        segments = []
        for seg in segments_iter:
            text = seg.text.strip()
            if speaker_map:
                speaker = _get_speaker(seg.start, seg.end, speaker_map)
                if speaker:
                    text = f"[{speaker}] {text}"
            segments.append({
                "start": seg.start,
                "duration": seg.end - seg.start,
                "text": text,
            })
        return segments


# ---------------------------------------------------------------------------
# Text chunking & embedding
# ---------------------------------------------------------------------------

def chunk_transcript(segments, chunk_seconds=30):
    """Group transcript segments into ~N-second chunks."""
    chunks = []
    current_texts = []
    current_start = None
    current_end = 0

    for seg in segments:
        if current_start is None:
            current_start = seg["start"]
        current_texts.append(seg["text"])
        current_end = seg["start"] + seg["duration"]

        if current_end - current_start >= chunk_seconds:
            chunks.append({
                "start": current_start,
                "end": current_end,
                "text": " ".join(current_texts),
            })
            current_texts = []
            current_start = None

    if current_texts:
        chunks.append({
            "start": current_start,
            "end": current_end,
            "text": " ".join(current_texts),
        })

    return chunks
