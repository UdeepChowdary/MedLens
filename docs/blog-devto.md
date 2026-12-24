---
title: "Why I Stopped Asking LLMs to Read Medicine Strips (and Built a Deterministic OCR Pipeline Instead)"
published: false
tags: fastapi, nextjs, opensource, ai
---

Give a general-purpose vision LLM a photo of a shiny, curved blister foil and ask: *"What medicine is this and what's the dosage?"*

Sometimes it nails it.

Sometimes it reads a reflection as a digit, confuses a brand name with an active chemical salt, or confidently invents a dosage it couldn't actually see.

In normal apps, a 5% hallucination rate is annoying. In medication safety, **a confident wrong answer is worse than no answer at all.**

That's why I built **[MedLens](https://github.com/UdeepChowdary/MedLens)** — an open-source, verification-first medicine strip scanner that flips the usual AI pattern on its head:

> **Computer vision and deterministic rules extract and verify facts first. AI only explains verified data.**

You can try it in 10 seconds with no account and no API key via the Guest Demo: **[med-lens-drab.vercel.app](https://med-lens-drab.vercel.app)**.

---

## The Real-World Problem: Blister Foils Are Hostile to OCR (and LLMs)

If you've ever looked at the back of an Indian retail medicine strip (*Dolo 650*, *Combiflam*, *Pan 40*, *Augmentin 625 Duo*), you know the challenges:
- **Curved, metallic foil** creates harsh specular glare under phone flash.
- **Micro-printed text** wraps over blister pockets and gets sliced off when strips are cut in half.
- **Accidental double-dosing** is surprisingly easy — patients take *Dolo 650* (Paracetamol 650 mg) alongside *Combiflam* (Ibuprofen 400 mg + Paracetamol 325 mg), unknowingly taking **975 mg of Paracetamol** in a single dose.
- **Regional naming differences** mean the exact same molecule appears as *Paracetamol IP*, *Acetaminophen USP*, or *APAP* depending on the label.

Sending that messy image straight to an LLM hides uncertainty behind smooth, confident prose.

---

## What We Built Instead: A Verification-First Pipeline

### 1. Reject bad photos before OCR even runs
Instead of trying to squeeze text out of a blurry shot, MedLens runs an OpenCV intake gate:
- Caps image dimensions (25 MP decompression-bomb guard) and payload size (15 MB).
- Computes **Laplacian variance** — if `σ² < 100`, the photo is rejected immediately with actionable camera guidance (diffuse ambient light, no flash).
- Applies deskewing and **CLAHE** contrast enhancement to tame metallic foil glare.

### 2. Run deterministic OCR + rule-based extraction
On 512 MB free-tier containers (Render), heavy deep-learning OCR stacks can OOM on cold start. MedLens defaults to **Tesseract-OCR** with two production tricks that made a massive difference:
- `OMP_THREAD_LIMIT=1` to stop OpenMP thread thrashing in CPU-throttled containers.
- Automatic **1024 px grayscale downscale retry** on timeout, instead of failing the scan.

(PaddleOCR 3.x is still supported behind an opt-in `OCR_ENABLE_PADDLE` flag for bigger hosts.)

From there, rule-based pharmacopeial extractors pull `BRAND`, `INGREDIENT`, `STRENGTH`, `BATCH`, `EXP` (with expired-strip warnings), and regulatory schedules (`Schedule H` / `H1`).

### 3. Normalize brands to canonical INN salts
A 3-tier normalization engine maps trade names and regional pharmacopeia variants to canonical **International Nonproprietary Names (INN)** while preserving exact chemical salt forms (e.g., *Pantoprazole Sodium* vs. *Pantoprazole*).

When someone compares two medicines side-by-side, duplicate-therapy math is **100% deterministic**:
- Multiset matching on canonical active ingredients
- Exact single-dose strength summation (e.g., `650 mg + 325 mg = 975 mg Paracetamol`)
- Inactive excipient allergen checks

### 4. Make "I don't know" a first-class state
Every scan resolves to one of four explicit states:
- `VERIFIED` — high OCR clarity (`≥ 0.85`), confirmed INN identity, exact strength + unit, backed by monographs
- `PARTIALLY_VERIFIED` — active ingredient confirmed, secondary attribute unconfirmed
- `NEEDS_CONFIRMATION` — ambiguous candidates; user confirms inline (`PATCH /api/v1/analyses/{id}/confirm`) without re-uploading
- `UNABLE_TO_VERIFY` — degraded/blurry/unprinted foil; refuses to guess

And for cut or half-used strips where the label is physically gone, users fall back to **manual brand/salt search** directly on the scan screen.

### 5. Enforce section-level clinical provenance
Generic homepage URLs are banned. Every warning and interaction links directly to a section-level record in **PubChem**, **DailyMed (US FDA SPL)**, the **WHO Model List of Essential Medicines**, or **IPC/CDSCO**.

Where *does* Gemini fit in? **Only optionally (BYOK)** — to turn already-verified monograph text into readable explanations and SSE streaming Q&A. Standard verification works completely without an API key.

---

## Keeping Free-Tier Hosting Snappy

A few small choices kept cold starts and search fast on Render + PostgreSQL:
- **`DEFER_STARTUP_INIT=true`:** `/api/v1/health` responds right away during cold wakes while DB initialization finishes in the background.
- **PostgreSQL `pg_trgm` GIN index:** Fast fuzzy brand lookups (`10k–250k+` catalog ready) via Alembic migration `006`, while keeping the in-memory hybrid BM25 + cosine RAG store bounded to curated records (`Product.is_curated`).
- **Slim Docker build:** Separated `requirements-prod.txt` from dev/optional ML deps and run everything as a non-root container (`UID 1001`).

---

## Try It & Contribute

- **Live Demo (no sign-up / Guest Demo):** https://med-lens-drab.vercel.app
- **GitHub (MIT):** https://github.com/UdeepChowdary/MedLens
- **API Docs (Swagger):** https://medlens-backend-5iv4.onrender.com/docs

We just merged our first external open-source PR (`docs/DATASET_GUIDELINES.md` contributor walkthrough!) and still have beginner-friendly `good first issue` tickets open — adding real blister-foil samples, keyboard shortcut hints, PDF QR codes, and repo cleanup.

*Disclaimer: MedLens is an informational open-source tool, not medical advice. Always consult a qualified doctor or pharmacist before starting, changing, or stopping any medication.*

If you're building AI features in healthcare (or any high-stakes domain), I'd love to hear how you handle hallucination vs. honest abstention!
