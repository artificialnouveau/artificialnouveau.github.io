#!/usr/bin/env python3
"""
Classify NT2 exam exercises into categories (Advies geven, Klacht, ...) and
store the result as a "category" field in exercise_transcripts.json.

The web pages (index.html, nt2-oefenen.html) read that field; they no longer
classify in the browser. extract_transcripts.py calls add_categories() before
writing the JSON. To re-classify the existing JSON without re-running OCR:

    python3 classify_exercises.py

Category labels for the UI live in core/exam.js (EXAM_CATEGORY_LABELS); keep
the keys in sync when adding a category here.
"""

import json
from pathlib import Path

# Order matters: the first category with a matching keyword wins.
# Exercises without a match get "overig".
EXAM_CATEGORIES = {
    "voorstel": {"label": "Voorstel doen", "keywords": ["voorstel","stel voor","doe een voorstel","bedenk een","verzin een"]},
    "advies": {"label": "Advies geven", "keywords": ["advies","adviezen","adviseer","raad aan","wat zou je","geef advies","geef uw","tip","overtuig","aanraden"]},
    "mening": {"label": "Mening geven", "keywords": ["mening","wat vind","wat denk","vindt u","eens of oneens","voor- en nadelen","liever","voorkeur","beter vind","ervaring","ervaringen"]},
    "beschrijven": {"label": "Beschrijven", "keywords": ["beschrijf","vertel over","leg uit","uitleggen","vertel wat","vertel hoe","vertel uw","vertel je","vertelt u","vertellen","vertel de","vertel het","hoe het werkt","hoe u","hoe je","wat u daar","wat er is gebeurd","wat er niet","hoe uw dag","hoe uw","heeft gedaan"]},
    "klacht": {"label": "Klacht / Probleem", "keywords": ["klacht","klagen","niet tevreden","probleem","kapot","fout","stuk","defect","vervelend","te laat"]},
    "verzoek": {"label": "Verzoek / Vragen", "keywords": ["verzoek","vraag of","wilt u","zou u kunnen","vraag aan","vraagt u","bel","belt u","schrijf een","schrijf een e-mail","mail","brief","stelt u een vraag","wachten","moet nog"]},
    "informatie": {"label": "Informatie", "keywords": ["informatie","informeer","uitleg geven","aanmeld","formulier","invullen","bericht","mededeling","website","openingstijden","gesloten","werkzaamheden"]},
    "reageren": {"label": "Reageren", "keywords": ["reageer","reactie","antwoord","zeg tegen","spreek","wat zeg"]},
    "argumenteren": {"label": "Argumenteren", "keywords": ["noem","redenen","reden","argument","waarom","onderbouw","twee"]},
    "bedanken": {"label": "Bedanken / Excuses", "keywords": ["bedank","felicit","excus","sorry","verontschuldig"]},
    "afspraken": {"label": "Afspraken / Plannen", "keywords": ["afspra","plan","organiseer","reserv","bestel","regel","uitnodig","afzeg","opzeg","verzet","themadag","bijeenkomst"]},
    "samenwerken": {"label": "Samenwerken", "keywords": ["samenwerk","overleg","bespreek","collega","samen"]},
    "kopen": {"label": "Kopen / Bestellen", "keywords": ["kopen","koop","bestellen","betaal","winkel","verkop"]},
    "helpen": {"label": "Hulp bieden", "keywords": ["help","bied aan","aanbied","vrijwillig"]},
    "instructie": {"label": "Instructie geven", "keywords": ["instructie","stap voor stap","hoe het kluisje","hoe u het best","geleerd hoe","opdracht","taak","taken","stagiaire","nieuwe medewerker","start een nieuwe"]},
    "stage": {"label": "Stage / Verslag", "keywords": ["stage","stageverslag","praktijkdag","praktijkopdracht","stagebegeleid","opleiding tot","loopt stage"]},
    "vacature": {"label": "Vacature / Sollicitatie", "keywords": ["vacature","zoekt een","gezocht","sollicit","aannemen","werknemer"]},
    "overig": {"label": "Overig", "keywords": []},
}


def classify_exercise(question_text):
    if not question_text:
        return "overig"
    lower = question_text.lower()
    for key, cat in EXAM_CATEGORIES.items():
        if key == "overig":
            continue
        for kw in cat["keywords"]:
            if kw in lower:
                return key
    return "overig"


def add_categories(data):
    """Add a "category" field to every exercise in {type: {set: {ex: {...}}}}."""
    for sets in data.values():
        for exercises in sets.values():
            for ex in exercises.values():
                ex["category"] = classify_exercise(ex.get("question", ""))
    return data


def main():
    path = Path(__file__).parent / "exercise_transcripts.json"
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    add_categories(data)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    counts = {}
    for sets in data.values():
        for exercises in sets.values():
            for ex in exercises.values():
                counts[ex["category"]] = counts.get(ex["category"], 0) + 1
    print("Categorised:", ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))


if __name__ == "__main__":
    main()
