"""Vision: keyframe extraction, CLIP embeddings, Gemini/Claude scene annotation and fusion with transcript chunks."""

import json
import os
import subprocess
import tempfile
from pathlib import Path

from .deps import _import_pil
from .timefmt import _fmt


def extract_keyframes(video_id, interval=30, max_frames=20, cookies_browser=None):
    """Extract keyframes from a YouTube video via yt-dlp streaming + ffmpeg."""
    frames = []
    Image = _import_pil()

    with tempfile.TemporaryDirectory() as tmpdir:
        url = f"https://www.youtube.com/watch?v={video_id}"
        cmd = ["yt-dlp", "--remote-components", "ejs:github", "-f", "best[height<=720]", "-g", url]
        if cookies_browser:
            cmd.insert(1, f"--cookies-from-browser={cookies_browser}")
        result = subprocess.run(cmd, capture_output=True, text=True)
        stream_url = result.stdout.strip().split("\n")[0]
        if not stream_url:
            print(f"  [keyframes] {video_id}: could not get stream URL")
            return []

        pattern = os.path.join(tmpdir, "frame_%04d.jpg")
        subprocess.run(
            ["ffmpeg", "-i", stream_url,
             "-vf", f"fps=1/{interval}",
             "-frames:v", str(max_frames),
             "-q:v", "2",
             pattern],
            capture_output=True, text=True
        )

        for fpath in sorted(Path(tmpdir).glob("frame_*.jpg")):
            idx = int(fpath.stem.split("_")[1]) - 1
            timestamp = idx * interval
            img = Image.open(fpath).convert("RGB")
            frames.append({"timestamp": timestamp, "image": img, "path": str(fpath)})

        print(f"  [keyframes] {video_id}: {len(frames)} frames extracted")

    return frames


def embed_keyframes(frames, clip_model, preprocess, tokenizer):
    """Embed keyframe images using CLIP."""
    import torch
    embeddings = []
    for frame in frames:
        img_tensor = preprocess(frame["image"]).unsqueeze(0)
        with torch.no_grad():
            emb = clip_model.encode_image(img_tensor)
            emb = emb / emb.norm(dim=-1, keepdim=True)
            embeddings.append(emb.squeeze().cpu().numpy().tolist())
    return embeddings


# ---------------------------------------------------------------------------
# Vision API scene annotation (Gemini / Claude)
# ---------------------------------------------------------------------------

SCENE_PROMPT = (
    "Describe this video frame in detail for search indexing. "
    "Include: what's happening, who/what is visible, the setting, "
    "any text on screen, emotions, actions, and visual style. "
    "Be specific and descriptive in 2-3 sentences."
)

QA_PROMPT = (
    "Answer each question about this video frame concisely:\n"
    "1. OBJECTS: What objects, items, and props are visible?\n"
    "2. TEXT: What text, titles, captions, or graphics appear on screen?\n"
    "3. PEOPLE: Describe any people — appearance, clothing, actions, expressions.\n"
    "4. SETTING: What is the location or environment?\n"
    "5. ACTION: What is happening in this moment?\n"
    "Format each answer on its own line starting with the label."
)


def _frame_to_base64(frame):
    """Convert a PIL image to base64 JPEG."""
    import base64
    import io
    buf = io.BytesIO()
    frame["image"].save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode()


def annotate_keyframes(frames, provider, api_key, prompt=None):
    """Annotate keyframes using the specified vision API provider."""
    use_prompt = prompt or SCENE_PROMPT
    if provider == "gemini":
        return _annotate_gemini(frames, api_key, use_prompt)
    elif provider == "claude":
        return _annotate_claude(frames, api_key, use_prompt)
    else:
        raise ValueError(f"Unknown vision provider: {provider}")


def _annotate_gemini(frames, api_key, prompt):
    """Use Gemini to generate descriptions of keyframes."""
    import urllib.request

    descriptions = []
    for frame in frames:
        img_b64 = _frame_to_base64(frame)
        payload = {
            "contents": [{
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": "image/jpeg", "data": img_b64}},
                ]
            }]
        }
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={api_key}"

        try:
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode(),
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read())
            text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            descriptions.append(text)
            print(f"    [{_fmt(frame['timestamp'])}] {text[:100]}...")
        except Exception as e:
            descriptions.append(f"Video frame at {_fmt(frame['timestamp'])}")
            print(f"    [{_fmt(frame['timestamp'])}] Gemini error: {e}")

    return descriptions


def _annotate_claude(frames, api_key, prompt):
    """Use Claude to generate descriptions of keyframes."""
    import urllib.request

    descriptions = []
    for frame in frames:
        img_b64 = _frame_to_base64(frame)
        payload = {
            "model": "claude-sonnet-4-20250514",
            "max_tokens": 300,
            "messages": [{
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": "image/jpeg",
                            "data": img_b64,
                        },
                    },
                    {"type": "text", "text": prompt},
                ],
            }],
        }
        url = "https://api.anthropic.com/v1/messages"

        try:
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode(),
                headers={
                    "Content-Type": "application/json",
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                },
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read())
            text = data["content"][0]["text"].strip()
            descriptions.append(text)
            print(f"    [{_fmt(frame['timestamp'])}] {text[:100]}...")
        except Exception as e:
            descriptions.append(f"Video frame at {_fmt(frame['timestamp'])}")
            print(f"    [{_fmt(frame['timestamp'])}] Claude error: {e}")

    return descriptions


# ---------------------------------------------------------------------------
# Fused chunks (transcript + vision at same timestamp)
# ---------------------------------------------------------------------------

def fuse_chunks_with_vision(chunks, vision_descriptions, frame_interval):
    """Merge transcript chunks with vision descriptions at overlapping timestamps."""
    fused = []
    for chunk in chunks:
        # Find vision descriptions that overlap with this chunk's time range
        visual_parts = []
        for desc in vision_descriptions:
            if desc["end"] > chunk["start"] and desc["start"] < chunk["end"]:
                visual_parts.append(desc["text"])

        if visual_parts:
            fused_text = (
                f"TRANSCRIPT: {chunk['text']}\n"
                f"VISUAL: {' '.join(visual_parts)}"
            )
        else:
            fused_text = chunk["text"]

        fused.append({
            "start": chunk["start"],
            "end": chunk["end"],
            "text": fused_text,
            "type": "fused" if visual_parts else "text",
        })

    return fused


# ---------------------------------------------------------------------------
# ChromaDB storage
# ---------------------------------------------------------------------------
