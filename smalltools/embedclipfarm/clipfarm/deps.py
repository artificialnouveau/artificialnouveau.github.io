"""Lazy imports: heavy libraries are only loaded when a command needs them."""


def _import_chromadb():
    import chromadb
    return chromadb

def _import_sentence_transformers():
    from sentence_transformers import SentenceTransformer
    return SentenceTransformer

def _import_transcript_api():
    from youtube_transcript_api import YouTubeTranscriptApi
    return YouTubeTranscriptApi

def _import_youtube_api():
    from googleapiclient.discovery import build
    return build

def _import_clip():
    import open_clip
    return open_clip

def _import_pil():
    from PIL import Image
    return Image

def _import_whisper():
    from faster_whisper import WhisperModel
    return WhisperModel
