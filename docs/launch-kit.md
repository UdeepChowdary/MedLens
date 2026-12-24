# MedLens Launch & Growth Kit

Everything ready to copy-paste for Tactics 6–9 (all links verified).

> Full technical blog post ready to publish on Dev.to / Hashnode: [`docs/blog-devto.md`](blog-devto.md)

---

## 1. LinkedIn Post

> I stopped trusting LLMs to read medicine strips.
>
> Give a general-purpose AI a photo of a shiny, curved blister pack and ask what's inside. Sometimes it nails it. Sometimes it confuses a brand name with a salt or guesses a dosage it can't actually read.
>
> In medicine, a confident guess is worse than no answer.
>
> So I built **MedLens** — an open-source, verification-first medicine scanner that flips the usual AI pipeline:
>
> 1. Rejects blurry photos at intake instead of guessing (OpenCV blur gate)
> 2. Reads text deterministically first (Tesseract OCR + rule-based dosage/batch/expiry extraction)
> 3. Normalizes Indian & global brands to canonical INN salts (e.g., *Dolo 650*, *Combiflam*, *Pan 40*, *Augmentin 625*)
> 4. Flags accidental duplicate therapy — like taking *Dolo 650* + *Combiflam* together (**975 mg Paracetamol** in a single dose)
> 5. Links every warning directly to PubChem, DailyMed (FDA), WHO EML, or IPC/CDSCO — never generic homepages
>
> And if the foil is unreadable? It says **`UNABLE_TO_VERIFY`**. Honestly.
>
> Fun milestone: right after opening it up with starter `good first issue` tickets, we already merged our first external open-source PR too. 🙌
>
> You can try it in 10 seconds with **no account and no API key** (just click *Continue as Guest*). Links in the first comment 👇
>
> *(Informational tool only — not medical advice.)*
>
> #OpenSource #HealthTech #AI #FastAPI #NextJS #ComputerVision #BuildInPublic

**First Comment:**
> Live demo (no sign-up): https://med-lens-drab.vercel.app
> Source code (MIT): https://github.com/UdeepChowdary/MedLens
>
> If you're looking for a `good first issue` to contribute to (dataset samples, a11y, PDF QR code, docs cleanup), the Issues tab is open!

**Tip:** Attach [`docs/social-preview.png`](social-preview.png) and open the live demo once before posting to wake up Render.

---

## 2. Hacker News (`Show HN`)

**Title:**
> Show HN: MedLens – Open-source medicine strip OCR that avoids LLM hallucination

**Body:**
> I built MedLens because general-purpose LLMs routinely hallucinate chemical salts and dosages when reading curved, shiny medicine blister foils.
>
> Instead of sending the image straight to an LLM, MedLens runs a verification-first pipeline:
> 1. OpenCV preprocessing with a Laplacian blur gate (rejects unreadable photos instead of guessing)
> 2. Tesseract-OCR (optional PaddleOCR) + rule-based extraction for ingredients, strengths, batch/expiry, and Schedule H/H1
> 3. Canonical INN normalization across brand names and regional pharmacopeia aliases (e.g. Dolo 650 / Paracetamol IP / Acetaminophen USP)
> 4. Side-by-side comparison that catches duplicate active ingredients (e.g. Dolo 650 + Combiflam = 975 mg Paracetamol)
> 5. Section-level citations linking directly to PubChem, DailyMed (FDA SPL), WHO EML, and IPC/CDSCO
>
> You can try it with no account or API key using the Guest Demo button: https://med-lens-drab.vercel.app
> Source (MIT, FastAPI + Next.js 16 + PostgreSQL): https://github.com/UdeepChowdary/MedLens
>
> Would love feedback on the OCR pipeline, edge cases on reflective strips, and the verification-state UX!

---

## 3. Reddit Posts

### `r/opensource` / `r/FastAPI` / `r/nextjs`
**Title:** I built an open-source medicine strip scanner (FastAPI + Next.js 16 + OpenCV/Tesseract) that catches duplicate active ingredients without LLM hallucination

**Body:**
> Most "scan your medicine" demos just toss an image at a vision LLM and hope it doesn't invent a dosage. On shiny, curved blister foils, LLMs frequently hallucinate salts or confuse trade names with active ingredients.
>
> I built **MedLens** (MIT licensed) to take a verification-first approach instead:
> - **Intake:** OpenCV 25 MP cap + Laplacian blur gate (`σ² ≥ 100`) + CLAHE contrast normalization — rejects blurry photos instead of guessing
> - **OCR & Extraction:** Tesseract-OCR (`OMP_THREAD_LIMIT=1` + automatic 1024 px downscale retry for 512 MB containers; optional PaddleOCR 3.x) + deterministic extraction for strength, batch, expiry, and Schedule H/H1
> - **Normalization & Compare:** Canonical INN salt mapping + deterministic duplicate-therapy detection (e.g., *Dolo 650* + *Combiflam* = **975 mg Paracetamol**)
> - **Provenance:** Section-level links to PubChem, DailyMed (FDA SPL), WHO EML, and IPC/CDSCO
> - **Stack:** FastAPI, SQLAlchemy 2.0 Async, PostgreSQL 16 (`pg_trgm` trigram index), Alembic, Next.js 16, React 19, Tailwind v4, hybrid BM25 + cosine RAG, optional Gemini BYOK
>
> Try it with no account or API key (click **Continue as Guest**): https://med-lens-drab.vercel.app
> GitHub: https://github.com/UdeepChowdary/MedLens
>
> Feedback, edge cases, and PRs are welcome (we have a few `good first issue` tickets open and just merged our first external PR!). *Informational tool only — not medical advice.*

### `r/india` / `r/developersIndia`
**Title:** I built a free, open-source tool to scan Indian medicine strips (Dolo 650, Combiflam, Pan-D, Augmentin) and catch accidental double-dosing

**Body:**
> Many people don't realize how easy it is to accidentally double-dose common OTC medicines — for example, taking **Dolo 650** and **Combiflam** together gives you **975 mg of Paracetamol** in a single dose.
>
> I built **MedLens** (open-source, MIT) specifically tested on authentic Indian retail packaging (*Dolo 650*, *Combiflam*, *Pan 40*, *Pan-D*, *Augmentin 625 Duo*, *Azithral 500*, *Ecosprin 75*, *Glycomet 500*, etc.):
> - Scans blister-foil photos using OpenCV + Tesseract (refuses to guess on blurry strips instead of hallucinating)
> - Has a **manual search fallback** for cut or half-used strips
> - Compares two medicines side-by-side to flag overlapping active ingredients and expiry/Schedule H/H1 info
> - Links every warning directly to PubChem, DailyMed (FDA), WHO EML, and IPC/CDSCO
>
> Try it free with no sign-up (**Continue as Guest**): https://med-lens-drab.vercel.app
> Source code: https://github.com/UdeepChowdary/MedLens
>
> Would really appreciate feedback on Indian brands/edge cases to add next! *(Not medical advice — always consult a doctor or pharmacist.)*

---

## 4. "Awesome" List PR Targets (Verified Repos)

Fork each repo, follow its `CONTRIBUTING.md`, place alphabetically in the right section, and open a PR:

| Target Repo | Stars | One-Line Entry |
| :--- | :---: | :--- |
| [mjhea0/awesome-fastapi](https://github.com/mjhea0/awesome-fastapi) | 11.8k | `- [MedLens](https://github.com/UdeepChowdary/MedLens) - Verification-first medicine strip OCR and duplicate-therapy checker with deterministic INN normalization and FDA/PubChem provenance.` |
| [Kludex/awesome-fastapi-projects](https://github.com/Kludex/awesome-fastapi-projects) | 1.6k | `- [MedLens](https://github.com/UdeepChowdary/MedLens) - Verification-first medicine strip OCR and duplicate-therapy checker with deterministic INN normalization and FDA/PubChem provenance.` |
| [unicodeveloper/awesome-nextjs](https://github.com/unicodeveloper/awesome-nextjs) | 11.1k | `- [MedLens](https://github.com/UdeepChowdary/MedLens) - Open-source medicine strip OCR & safety scanner built with Next.js 16 and FastAPI.` |
| [kakoni/awesome-healthcare](https://github.com/kakoni/awesome-healthcare) | 4.1k | `- [MedLens](https://github.com/UdeepChowdary/MedLens) - Open-source medicine packaging verifier with canonical INN normalization, duplicate-therapy alerts, and section-level PubChem/DailyMed citations.` |
| [kba/awesome-ocr](https://github.com/kba/awesome-ocr) | 3.1k | `- [MedLens](https://github.com/UdeepChowdary/MedLens) - OpenCV + Tesseract/PaddleOCR pipeline for curved pharmaceutical blister foils with Laplacian blur gating and rule-based dosage extraction.` |

**PR Title:** `Add MedLens`
**PR Body:** `Adds [MedLens](https://github.com/UdeepChowdary/MedLens) — an MIT-licensed, verification-first medicine strip OCR & safety scanner (live demo, CI-verified, active releases).`

---

## 5. Helpful-First Forum / Stack Overflow Reply Templates

*(Always answer the person's actual question first — only mention MedLens when it genuinely fits.)*

**For Tesseract OCR on shiny/metallic packaging or free-tier timeouts:**
> Two things that helped us most on curved blister foils: (1) reject blurry shots early with OpenCV Laplacian variance (`σ² < 100`) and apply CLAHE contrast normalization before OCR, and (2) set `OMP_THREAD_LIMIT=1` so Tesseract doesn't thrash threads inside CPU-throttled containers, with a downscaled grayscale retry on timeout. If a reference implementation helps, we open-sourced this pipeline in [MedLens](https://github.com/UdeepChowdary/MedLens).

**For avoiding LLM hallucination in healthcare/medicine apps:**
> Don't let the LLM be the source of truth for extracted dosages or salts. Run deterministic OCR/rule extraction first, normalize to canonical INN names, link every warning to section-level PubChem/DailyMed records, and treat `UNABLE_TO_VERIFY` as a valid output state. Use the LLM only to simplify already-verified monograph text. Here's how we structured it in [MedLens](https://github.com/UdeepChowdary/MedLens) (MIT) if you want an example.

---

## 6. Starter `good first issue` Tracker

- #4 — `docs: add walkthrough for contributing a new medicine packaging sample` (**Merged via PR #9!**)
- #5 — `feat(ui): add QR code link to exported PDF report` (Open)
- #6 — `chore(repo): move root PRD/HLD/LLD and presentation files into docs/` (Open)
- #7 — `dataset: add 5 annotated real blister foil samples (front + back)` (Open)
- #8 — `feat(a11y): add keyboard shortcut hints on scan & compare views` (Open)
