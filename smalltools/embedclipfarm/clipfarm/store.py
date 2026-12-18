"""Storage: text embeddings and the ChromaDB-backed VectorStore."""

import json

from .deps import _import_chromadb


def embed_texts(texts, model):
    """Embed a list of texts using sentence-transformers model."""
    embeddings = model.encode(texts, show_progress_bar=True, normalize_embeddings=True)
    return embeddings.tolist()


class VectorStore:
    def __init__(self, db_path="./embedclipfarm_db"):
        chromadb = _import_chromadb()
        self.client = chromadb.PersistentClient(path=db_path)
        self.text_collection = self.client.get_or_create_collection(
            name="text_chunks",
            metadata={"hnsw:space": "cosine"},
        )
        self.visual_collection = self.client.get_or_create_collection(
            name="visual_frames",
            metadata={"hnsw:space": "cosine"},
        )
        self.meta_collection = self.client.get_or_create_collection(
            name="video_metadata",
        )

    def has_video(self, video_id):
        """Check if a video is already indexed."""
        result = self.meta_collection.get(ids=[video_id])
        return len(result["ids"]) > 0

    def add_metadata(self, video_id, metadata):
        self.meta_collection.upsert(
            ids=[video_id],
            documents=[json.dumps(metadata)],
            metadatas=[{"video_id": video_id, "title": metadata.get("title", "")}],
        )

    def add_text_chunks(self, video_id, chunks, embeddings):
        ids = [f"{video_id}_t_{i}" for i in range(len(chunks))]
        docs = [c["text"] for c in chunks]
        metas = [
            {
                "video_id": video_id,
                "start": c["start"],
                "end": c["end"],
                "type": c.get("type", "text"),
            }
            for c in chunks
        ]
        self.text_collection.upsert(
            ids=ids, documents=docs, embeddings=embeddings, metadatas=metas,
        )

    def add_visual_frames(self, video_id, frames, embeddings):
        ids = [f"{video_id}_v_{i}" for i in range(len(frames))]
        docs = [f"Frame at {f['timestamp']}s" for f in frames]
        metas = [
            {
                "video_id": video_id,
                "timestamp": f["timestamp"],
                "type": "visual",
            }
            for f in frames
        ]
        self.visual_collection.upsert(
            ids=ids, documents=docs, embeddings=embeddings, metadatas=metas,
        )

    def search_text(self, query_embedding, top_k=10, where=None):
        kwargs = {
            "query_embeddings": [query_embedding],
            "n_results": top_k,
            "include": ["documents", "metadatas", "distances"],
        }
        if where:
            kwargs["where"] = where
        results = self.text_collection.query(**kwargs)
        return self._format_results(results)

    def search_visual(self, query_embedding, top_k=10):
        results = self.visual_collection.query(
            query_embeddings=[query_embedding],
            n_results=top_k,
            include=["documents", "metadatas", "distances"],
        )
        return self._format_results(results)

    def get_metadata(self, video_id):
        result = self.meta_collection.get(ids=[video_id])
        if result["documents"]:
            return json.loads(result["documents"][0])
        return {}

    def get_all_metadata(self):
        result = self.meta_collection.get()
        out = {}
        for doc_id, doc in zip(result["ids"], result["documents"]):
            out[doc_id] = json.loads(doc)
        return out

    def export_all(self):
        """Export entire DB as a dict for JSON serialization."""
        text_data = self.text_collection.get(include=["embeddings", "documents", "metadatas"])
        visual_data = self.visual_collection.get(include=["embeddings", "documents", "metadatas"])
        meta_data = self.meta_collection.get(include=["documents", "metadatas"])

        return {
            "text_chunks": {
                "ids": text_data["ids"],
                "embeddings": text_data["embeddings"],
                "documents": text_data["documents"],
                "metadatas": text_data["metadatas"],
            },
            "visual_frames": {
                "ids": visual_data["ids"],
                "embeddings": visual_data["embeddings"],
                "documents": visual_data["documents"],
                "metadatas": visual_data["metadatas"],
            },
            "videos": {
                vid: json.loads(doc)
                for vid, doc in zip(meta_data["ids"], meta_data["documents"])
            },
        }

    @staticmethod
    def _format_results(results):
        items = []
        for i in range(len(results["ids"][0])):
            items.append({
                "id": results["ids"][0][i],
                "text": results["documents"][0][i],
                "metadata": results["metadatas"][0][i],
                "distance": results["distances"][0][i],
                "score": 1 - results["distances"][0][i],
            })
        return items


# ---------------------------------------------------------------------------
# CLI commands
# ---------------------------------------------------------------------------
