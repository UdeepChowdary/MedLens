<div align="center">

```
╔═══════════════════════════════════════════════════════════════════════════════════════════╗
║                                                                                           ║
║   ███╗   ███╗███████╗██████╗ ██╗     ███████╗███╗   ██╗███████╗                           ║
║   ████╗ ████║██╔════╝██╔══██╗██║     ██╔════╝████╗  ██║██╔════╝     [ C L I N I C A L ]   ║
║   ██╔████╔██║█████╗  ██║  ██║██║     █████╗  ██╔██╗ ██║███████╗     V E R I F Y           ║
║   ██║╚██╔╝██║██╔══╝  ██║  ██║██║     ██╔══╝  ██║╚██╗██║╚════██║     E N G I N E           ║
║   ██║ ╚═╝ ██║███████╗██████╔╝███████╗███████╗██║ ╚████║███████║                           ║
║   ╚═╝     ╚═╝╚══════╝╚═════╝ ╚══════╝╚══════╝╚═╝  ╚═══╝╚══════╝                           ║
║                                                                                           ║
║          VERIFICATION-FIRST MEDICINE COMPOSITION ANALYZER & PHARMACEUTICAL AI             ║
╚═══════════════════════════════════════════════════════════════════════════════════════════╝
```

### *Transforming Micro-Printed Packaging Foils into Structured, Authoritative Medical Truth*

**Zero-Mock Ground Truth • Deterministic INN Normalization • Section-Level Clinical Provenance • Anti-Hallucination Safety**

<br/>

[![Next.js 16](https://img.shields.io/badge/Next.js-16.3-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-NoSQL_CRUD-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Vercel Production](https://img.shields.io/badge/Vercel-Live_App-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://med-lens-drab.vercel.app)
[![Render Backend](https://img.shields.io/badge/Render-API_Live-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://medlens-backend-5iv4.onrender.com)
[![Kalvium Rubric](https://img.shields.io/badge/Kalvium-14%2F14_Mandatory_Concepts-blueviolet?style=for-the-badge)](docs/Kalvium_Viva_Preparation_Guide.md)
[![Tests Passing](https://img.shields.io/badge/Tests-247%20Backend%20%7C%2022%20Vitest-brightgreen?style=for-the-badge&logo=pytest&logoColor=white)](backend/tests/)
[![Dataset Status](https://img.shields.io/badge/Dataset-37%20Raw%20%2B%2018%20Eval%20Samples-purple?style=for-the-badge)](backend/data/raw/)
[![Capstone Progress](https://img.shields.io/badge/Capstone%20Milestones-98.4%25%20Complete%20(62%2F63)-orange?style=for-the-badge)](docs/MedLens_Capstone_Progress_Tracker.xlsx)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](./LICENSE)

<br/>

<p align="center">
  <b>MedLens</b> is an image-first clinical verification engine designed to decode curved, metallic, and micro-printed pharmaceutical packaging. By combining spatial computer vision, pharmacopeial sequence extraction, canonical International Nonproprietary Name (INN) normalization, and deep section-level monograph evidence, MedLens eliminates AI hallucination and alerts patients to life-threatening duplicate active ingredient overdoses.
</p>

</div>

---

## 📑 Table of Contents

- [Executive Summary & Engineering Philosophy](#-executive-summary--engineering-philosophy)
- [The Clinical Problem We Solve](#-the-clinical-problem-we-solve)
- [System Architecture & Dataflow](#-system-architecture--dataflow)
- [Authentic Indian Packaging Dataset (Batch 1 & 2)](#-authentic-indian-packaging-dataset)
- [Multimodal Manual Medicine Search Fallback](#-multimodal-manual-medicine-search-fallback)
- [Deep Clinical Monograph Provenance (ML-013)](#-deep-clinical-monograph-provenance)
- [Core Verification & Safety Model](#-core-verification--safety-model)
  - [Explicit Verification States](#explicit-verification-states)
  - [Multidimensional Confidence Scoring](#multidimensional-confidence-scoring)
  - [Deterministic Brand Comparison & Duplicate Therapy Alerts](#deterministic-brand-comparison--duplicate-therapy-alerts)
- [Tech Stack](#-tech-stack)
- [Repository Structure](#-repository-structure)
- [Quick Start Guide](#-quick-start-guide)
  - [Prerequisites](#prerequisites)
  - [Backend Setup & Seeding](#1-backend-setup--seeding-fastapi)
  - [Frontend Setup & Launch](#2-frontend-setup--launch-nextjs-16)
- [API Reference (REST v1)](#-api-reference-rest-v1)
- [Testing & Quality Assurance (247+ Backend & 22 Frontend Tests)](#️-testing--quality-assurance)
- [Known Limitations & Clinical Boundaries](#-known-limitations--clinical-boundaries)
- [Live Demonstration Walkthrough](#-live-demonstration-walkthrough)
- [Medical Disclaimer & License](#-medical-disclaimer--license)

---

## 💡 Executive Summary & Engineering Philosophy

Modern health consumers and healthcare workers regularly struggle to verify active medications from blister packaging foils, cardboard cartons, and prescription syrup bottles. General-purpose Large Language Models (LLMs) frequently **hallucinate chemical salts, confuse trade brands with actives, and invent dosages**.

MedLens operates on five uncompromising engineering principles:

1. **Zero-Mock Policy:** Real user uploads and evaluation benchmarks never silently fall back to mock data. If deep-learning OCR dependencies are unavailable, the system transparently issues an actionable `HTTP 503 Service Unavailable` with remediation hints.
2. **Deterministic Information Extraction:** Medicine dosages, strengths, and units ($\text{mg}$, $\text{mcg}$, $\% \text{w/v}$, $\text{IU}$) are parsed through rule-grounded pharmacopeial sequence extractors, strictly preventing generative hallucination.
3. **Canonical INN Salt Normalization:** Brand names (*e.g., Dolo 650, Calpol 500, Crocin*) and regional pharmacopeia variants (*e.g., Paracetamol IP, Acetaminophen USP, APAP*) are systematically mapped to canonical International Nonproprietary Names while preserving exact chemical salt forms (*e.g., Pantoprazole Sodium Sesquihydrate*).
4. **Section-Level Provenance:** Generic landing page URLs are strictly forbidden. Every medical claim, contraindication, purpose, and interaction links directly to deep, section-level records in **PubChem**, **DailyMed (US FDA Structured Product Labels)**, the **WHO Model List of Essential Medicines**, or the **Indian Pharmacopoeia Commission (IPC)**.
5. **Honest Negative Proof:** When packaging text is degraded, blurred, or unprinted, MedLens reports explicit uncertainty (`UNABLE_TO_VERIFY` or `NEEDS_CONFIRMATION`) rather than guessing.

---

## 🚨 The Clinical Problem We Solve

| Challenge | Real-World Impact | MedLens Solution |
| :--- | :--- | :--- |
| **Illegible Packaging Typography** | Micro-printed text on curved, metallic, reflective blister foils makes vital chemical strengths unreadable to patients. | Preprocessing pipeline with Laplacian blur rejection ($\sigma^2 \ge 100$), deskewing, and CLAHE contrast enhancement followed by DBNet spatial text detection. |
| **Accidental Double-Dosing** | Patients simultaneously take *Dolo 650* and *Combiflam*, unaware that Combiflam contains $325\text{ mg}$ Paracetamol alongside Ibuprofen. | Deterministic active ingredient alignment and **Duplicate Therapy Warning** calculating total single-dose accumulation and hepatotoxicity risks. |
| **Salt Form Confusion** | Different salt variants (*e.g., Metformin HCl vs. Free Base, Amlodipine Besylate vs. Maleate*) alter bio-availability and molecular weight. | Strict token classification preserving both the active therapeutic moiety and its bound counter-ion/salt form. |
| **Excipient Allergen Hazards** | Patients with lactose intolerance, celiac disease, or dye allergies react to unlisted binders (tartrazine, parabens, aspartame). | Structured inactive excipient profiling with automated common-allergen detection flags. |

---

## 🏛️ System Architecture & Dataflow

```mermaid
flowchart TD
    subgraph Intake ["1. Multimodal Intake (Dual Modality)"]
        A1["📷 Packaging Photo + Client Optimizer<br/>(imageOptimizer.ts <=1600px / LiveCamera)"] --> B["OpenCV Preprocessor<br/>(25MP Pixel Cap + 15MB Guard)"]
        B --> B1{"Laplacian Variance<br/>σ² ≥ 100?"}
        B1 -- "No (Blurry)" --> B2["❌ Immediate Intake Rejection<br/>(Actionable Camera Guidance Prompt)"]
        B1 -- "Yes (Clear)" --> B3["Deskew & CLAHE Contrast Normalization"]
        
        A2["🔍 Manual Medicine Search Fallback<br/>(For cut, torn, or half-used strips)"] --> E
    end

    subgraph Vision ["2. Spatial OCR & Token Extraction"]
        B3 --> C["Spatial OCR Dispatcher<br/>(Async SSE ?async_mode=true + Zero-Mock)"]
        C --> C1["Default (512MB Prod): Tesseract-OCR<br/>(OCR_PRIMARY_ENGINE=tesseract)"]
        C --> C2["Optional: Baidu PaddleOCR 3.x<br/>(Gated via OCR_ENABLE_PADDLE)"]
        C1 --> D["Spatial Token Extractor<br/>(Rule Baseline + EXP / B.No. / Schedule H/H1)"]
        C2 --> D
        D --> D1["Extracted Spans:<br/>BRAND, INGREDIENT, STRENGTH, BATCH, EXP, SCHEDULE"]
    end

    subgraph Normalization ["3. INN Normalization & Knowledge Grounding"]
        D1 --> E["INN Normalization Engine<br/>(RapidFuzz Candidate Index + Salt Graph)"]
        E --> F[("Relational Clinical KB & Telemetry<br/>PostgreSQL 16 / SQLite (14 SQL Tables) + Alembic 001-003")]
        F <--> G["Hybrid BM25 + Synonym RAG & Authorities<br/>• PubChem • DailyMed FDA • WHO EML • IPC/CDSCO"]
    end

    subgraph Verification ["4. Multidimensional Confidence & Re-Verification"]
        F --> H["Multidimensional Confidence Engine"]
        H --> H1["Discrete Dimension Scores:<br/>• Optical Quality • Extraction Quality<br/>• Identity Confidence • Evidence Coverage"]
        H1 --> H2{"Confidence & Inline Edit"}
        H2 --> I1["🟢 VERIFIED"]
        H2 --> I2["🟡 PARTIALLY_VERIFIED<br/>(PATCH /analyses/{id}/confirm)"]
        H2 --> I3["🟠 NEEDS_CONFIRMATION<br/>(Inline Salt Chip Editor)"]
        H2 --> I4["🔴 UNABLE_TO_VERIFY"]
    end

    subgraph Client ["5. Verification UI & Daily Regimen Safety"]
        I1 & I2 & I3 & I4 --> J["📱 MedLens Web Client (Next.js 16 + React 19 + PWA)<br/>• Strip Badges (EXP / B.No. / Schedule H/H1)<br/>• 1-Click Daily Medications & Duplicate Alerts<br/>• Per-Browser sess_<uuid> Isolation & Printable Report"]
    end
```

---



---

## 🔍 Multimodal Manual Medicine Search Fallback

In real-world clinical usage, patients frequently consume half of a blister pack, or pharmacists cut a 10-tablet strip into smaller unit-dose portions. In these instances, the micro-printed trade name or active composition panel is physically sliced off, making optical OCR recognition impossible.

MedLens provides an integrated **Manual Medicine Safety Search** fallback directly on the scan interface:

1. **Brand & Salt Grounding:** Users type any brand name (*e.g., Zerodol-SP, Telma 40, Augmentin 625 Duo, Dolo 650, Pan 40*) or generic chemical salt (*e.g., Metformin, Pantoprazole*).
2. **Multi-Salt Resolution:** The engine queries `Product` catalog models and traverses `ProductIngredient` relations, automatically resolving multi-salt compositions (such as *Zerodol-SP* &rarr; *Aceclofenac 100 mg + Paracetamol 325 mg + Serratiopeptidase 15 mg*).
3. **Canonical INN Normalization:** Routes through the 3-tier canonical INN registry with fuzzy matching and alias indexing.
4. **Clinical Monograph & Safety Evidence:** Retrieves section-level contraindications, boxed warnings, and drug-drug interactions with an assigned optical clarity score of $1.0$ (eliminating OCR error).
5. **Interactive 1-Click Suggestions:** The UI provides pre-populated quick selection pills for common retail medicines to enable instantaneous zero-typing testing.

## 📊 Authentic Indian Packaging Dataset

MedLens features an authentic, physically procured dataset of genuine retail pharmacy medicines sold across India. All synthetic illustrations have been formally audited and superseded (`[ML-014]`):

<div align="center">

| Medicine Brand | Manufacturer | Dosage Form | Primary Active Formulation & Strength | Photos Procured |
| :--- | :--- | :--- | :--- | :---: |
| **Dolo 650** | Micro Labs Ltd | Tablet | Paracetamol IP $650\text{ mg}$ | Front + Back Foil |
| **Combiflam** | Sanofi India Ltd | Tablet | Ibuprofen IP $400\text{ mg}$ + Paracetamol IP $325\text{ mg}$ | Front + Back Foil |
| **Pan 40** | Alkem Laboratories | Tablet | Pantoprazole Sodium IP eq. to Pantoprazole $40\text{ mg}$ | Front + Back Foil |
| **Pan-D** | Alkem Laboratories | Capsule (SR) | Pantoprazole $40\text{ mg}$ (EC) + Domperidone $30\text{ mg}$ (SR) | Back Foil |
| **Cetirizine 10mg** | Cipla / Bioconic | Tablet | Cetirizine Dihydrochloride IP $10\text{ mg}$ | Front + Back Foil |
| **Augmentin 625 Duo** | GlaxoSmithKline | Tablet | Amoxicillin $500\text{ mg}$ + Clavulanic Acid $125\text{ mg}$ | Genuine Strip Foil |
| **Azithral 500** | Alembic Pharma | Tablet | Azithromycin IP eq. to Azithromycin $500\text{ mg}$ | Front + Back Foil |
| **Benadryl Cough Formula**| Johnson & Johnson | Syrup | Diphenhydramine $14.08\text{ mg}$ + $\text{NH}_4\text{Cl}$ + Sodium Citrate | Front + Back Bottle |
| **Ecosprin 75** | USV Pvt Ltd | Tablet (EC) | Aspirin / Acetylsalicylic Acid IP $75\text{ mg}$ | Front + Back Foil |
| **Glycomet 500** | USV Pvt Ltd | Tablet | Metformin Hydrochloride IP $500\text{ mg}$ | Front + Back Foil |
| **Montair 10** | Cipla Ltd | Tablet | Montelukast Sodium IP eq. to Montelukast $10\text{ mg}$ | Front + Back Foil |
| **Omez 20** | Dr. Reddy's Labs | Capsule | Omeprazole IP $20\text{ mg}$ | Genuine Blister Foil |

</div>

- **Raw Packaging Archive:** 37 curated packaging asset files in [`backend/data/raw/`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/data/raw/) alongside **18 annotated real-photo evaluation samples** in [`backend/data/eval/samples_ground_truth.json`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/data/eval/samples_ground_truth.json) (paired with `frontend/public/samples/`) and 21 validated [`PackagingAnnotationDoc`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/schemas/dataset.py) annotations in [`backend/data/annotations/`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/data/annotations/) (119 ground-truth bounding boxes).
- **Entity Label Distribution:** `SALT_FORM` (28), `INGREDIENT` (20), `STRENGTH` (20), `BRAND` (16), `DOSAGE_FORM` (13), `STRENGTH_BASIS` (12), `COMPOSITION_HEADER` (6), `RELEASE_TYPE` (2), `ROUTE` (1), `PRODUCT_NAME` (1).
- **Human Verification Rate:** **100.0%** verified with cryptographic SHA-256 duplicate image rejection.
- **Leakage-Free Splits:** Partitioned strictly by product family: **Train (15 images, 8 families)**, **Val (3 images, 2 families)**, **Test (3 images, 1 family)** in [`backend/data/splits/`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/data/splits/). Zero family leakage verified.

---

## 🔬 Deep Clinical Monograph Provenance

Per milestone `[ML-013]`, generic homepage URLs have been completely eliminated. Every clinical claim and interaction links directly to a verifiable section-level record:

```
┌───────────────────────────────────────────────────────────────────────────────────────────┐
│                                 MEDLENS CLINICAL EVIDENCE MAP                             │
├──────────────────────────┬─────────────────────────────────────┬──────────────────────────┤
│ Active Chemical Entity   │ Authoritative Regulatory Body       │ Verified Monograph Link  │
├──────────────────────────┼─────────────────────────────────────┼──────────────────────────┤
│ Paracetamol / APAP       │ PubChem Compound CID 1983           │ Safety & Hazards Section │
│                          │ WHO Essential Medicines 23rd List   │ Registry Item 18         │
│                          │ DailyMed (US FDA Structured Label)  │ SPL Section 1 (NDC Label)│
│                          │ Indian Pharmacopoeia Commission     │ Paracetamol Tablets IP   │
├──────────────────────────┼─────────────────────────────────────┼──────────────────────────┤
│ Ibuprofen                │ PubChem Compound CID 3672           │ Warnings & Precaution    │
│                          │ DailyMed FDA SPL                    │ Section 5 (Warnings)     │
├──────────────────────────┼─────────────────────────────────────┼──────────────────────────┤
│ Amoxicillin + Clavulanate│ DailyMed FDA Augmentin              │ Section 12.4 (Synergy)   │
│                          │ PubChem Compound CID 33613          │ Contraindications        │
├──────────────────────────┼─────────────────────────────────────┼──────────────────────────┤
│ Metformin HCl            │ PubChem Compound CID 4091           │ Lactic Acidosis Warning  │
│                          │ DailyMed Glucophage Label           │ Section 4 (Renal eGFR)   │
├──────────────────────────┼─────────────────────────────────────┼──────────────────────────┤
│ Pantoprazole + Domperidone│ CDSCO Approved FDC Formulations    │ Fixed-Dose Combination   │
│                          │ PubChem Compound CID 4679 / 3151    │ Pharmacology & Kinetics  │
└──────────────────────────┴─────────────────────────────────────┴──────────────────────────┘
```

---

## 🧪 Core Verification & Safety Model

### Explicit Verification States

MedLens never makes binary guesses. Every scanned product resolves to one of four transparent states:

```
┌────────────────────────┬─────────────────────────────────────────────────────────────────┐
│ State                  │ Clinical Criteria & Operational Action                          │
├────────────────────────┼─────────────────────────────────────────────────────────────────┤
│ 🟢 VERIFIED            │ High OCR clarity (≥0.85), confirmed INN identity, exact         │
│                        │ strength + unit detected, grounded in verified monographs.       │
├────────────────────────┼─────────────────────────────────────────────────────────────────┤
│ 🟡 PARTIALLY_VERIFIED  │ Active ingredient confirmed, but minor attribute (such as       │
│                        │ extended release kinetics or excipient profile) unconfirmed.    │
├────────────────────────┼─────────────────────────────────────────────────────────────────┤
│ 🟠 NEEDS_CONFIRMATION  │ Meaningful ambiguity exists (e.g. multiple salt candidates      │
│                        │ detected on degraded foil). User prompted with options.         │
├────────────────────────┼─────────────────────────────────────────────────────────────────┤
│ 🔴 UNABLE_TO_VERIFY    │ Packaging degraded, blurry, or missing active composition.      │
│                        │ Strictly prevents synthetic fact invention or guessing.          │
└────────────────────────┴─────────────────────────────────────────────────────────────────┘
```

### Multidimensional Confidence Scoring

Rather than presenting a misleading single percentage, MedLens breaks confidence down into four calibrated axes:
1. **Optical Quality Score ($0.0 - 1.0$):** Mean character-level recognition confidence reported by the deep-learning OCR model.
2. **Extraction Quality Score ($0.0 - 1.0$):** Presence of composition headers (`Each film coated tablet contains:`), exact numeric strengths, and standard pharmacopeial units.
3. **Identity Match Score ($0.0 - 1.0$):** String distance and alias graph confidence resolving trade names to canonical INN entities.
4. **Evidence Coverage Score ($0.0 - 1.0$):** Proportion of extracted therapeutic claims backed by section-level regulatory monographs.

### Deterministic Brand Comparison & Duplicate Therapy Alerts

When comparing two medications (e.g. *Dolo 650* vs. *Combiflam*), MedLens executes four deterministic checks:
1. **Active Salt Match:** Multiset equality check against canonical INN identities.
2. **Dosage Strength Delta:** Mathematical delta ($\Delta = 650\text{ mg} - 325\text{ mg} = +325\text{ mg}$ Paracetamol, $+400\text{ mg}$ Ibuprofen).
3. **Excipient Variance:** Cross-checks binders against recognized allergens (tartrazine, parabens, lactose, aspartame).
4. **Duplicate Active Ingredient Alert:** When two medications contain overlapping active moieties, MedLens triggers a high-visibility clinical alert calculating single co-administration totals to prevent toxic overdoses (e.g., exceeding $4,000\text{ mg/day}$ Paracetamol).

---

## 🛠️ Tech Stack

### Frontend Application Layer
- **Framework:** [Next.js 16.3](https://nextjs.org/) (App Router, Turbopack)
- **UI Library:** [React 19](https://react.dev/)
- **Language:** [TypeScript 5](https://www.typescriptlang.org/) (Strict type checks)
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com/) with clinical semantic tokens
- **Smooth Interaction:** [Lenis](https://lenis.darkroom.engineering/) (`lenis ^1.3`)
- **Camera Capture:** HTML5 WebRTC `MediaDevices.getUserMedia` API with canvas frame buffer capture

### Backend Orchestration & ML Layer
- **Framework:** [FastAPI](https://fastapi.tiangolo.com/) (Async ASGI)
- **Runtime:** Python 3.11+ (CI tested on Python 3.13; Docker `python:3.11-slim` non-root `medlens` UID `1001`)
- **Application Server:** [Uvicorn](https://www.uvicorn.org/) with high-concurrency event loop
- **Data Validation & Settings:** [Pydantic v2](https://docs.pydantic.dev/) + `pydantic-settings` (`OCR_ENABLE_PADDLE`, `ALLOW_DEFAULT_SESSION_FALLBACK`, `FEEDBACK_STORAGE_BACKEND`, `SENTRY_DSN`)
- **Computer Vision Preprocessor:** OpenCV (`cv2`) & NumPy (25MP decompression-bomb cap, Laplacian blur gate)
- **Production Default OCR:** Google Tesseract-OCR (`OCR_PRIMARY_ENGINE=tesseract`, `OCR_ENABLE_PADDLE=false` on 512MB Render)
- **Optional Deep-Learning OCR:** Baidu PaddleOCR 3.x (DBNet + SVTR, lazily gated by `OCR_ENABLE_PADDLE`)
- **Hybrid Offline RAG:** `ClinicalVectorStore` (512d hash + 768d Gemini `text-embedding-004` + Okapi `BM25Index` + bidirectional `CLINICAL_SYNONYMS`)
- **Persistence & Rate Limiting:** SQLAlchemy 2.0 Async + Alembic (`001`–`003` with PostgreSQL `pg_advisory_lock`), SQL/MongoDB feedback (`FEEDBACK_STORAGE_BACKEND`), optional Redis rate limiter & UID token revocation store, optional PII-scrubbed Sentry SDK (`sentry-sdk[fastapi]`)
- **Automated Testing:** Pytest (`33` backend test modules, `ocr_real` & `postgres` markers) + Vitest (`7` files) + Playwright & `@axe-core/playwright` (`4` E2E specs)

---

## 📂 Repository Structure

```
MedLens/
├── .github/workflows/ci.yml              # Multi-job CI (pytest, ocr_real, postgres:16, Vitest, Playwright+Axe, Docker)
├── render.yaml                           # Render Blueprint (PostgreSQL + production FastAPI Docker config)
├── backend/                              # FastAPI Python Backend
│   ├── app/
│   │   ├── api/v1/                       # Versioned REST API endpoints
│   │   │   ├── endpoints/
│   │   │   │   ├── health.py             # /health liveness & /health/ready readiness probes
│   │   │   │   ├── auth.py               # POST /auth/revoke Firebase JWT revocation
│   │   │   │   ├── account.py            # DELETE /account/data privacy & session purge
│   │   │   │   ├── analyses.py           # Sync/async scan, SSE /stream, /status, PATCH /confirm, DELETE
│   │   │   │   ├── products.py           # Catalog search & composition detail
│   │   │   │   ├── comparisons.py        # Deterministic dual-product comparison
│   │   │   │   ├── interactions.py       # Multi-drug interaction check
│   │   │   │   ├── personalization.py    # Structured AI, SSE chat, agent tool-calling & RAG
│   │   │   │   └── feedback.py           # SQL/MongoDB feedback CRUD (FEEDBACK_STORAGE_BACKEND)
│   │   │   └── api.py                    # API router aggregation
│   │   ├── core/                         # Settings, auth/revocation, errors, rate limit, logging/Sentry
│   │   ├── database/                     # Async SQLAlchemy session, SQL/Mongo feedback, idempotent seeder
│   │   ├── models/                       # SQLAlchemy 2.0 ORM entities (14 relational tables)
│   │   ├── repositories/                 # Product, Ingredient, Interaction & Audit repositories
│   │   ├── schemas/                      # Pydantic v2 data contracts (+ strip metadata & confirm schemas)
│   │   ├── services/                     # Business logic services
│   │   │   ├── ocr/                      # Tesseract (prod default) & optional PaddleOCR adapters
│   │   │   ├── preprocessor.py           # OpenCV 25MP cap, blur check & contrast normalization
│   │   │   ├── normalization/            # INN salt normalization & alias graphs
│   │   │   ├── extraction/               # Rule baseline (+ EXP / B.No. / Schedule H/H1 extraction)
│   │   │   ├── comparison/               # Deterministic comparison engine
│   │   │   ├── rag/                      # ClinicalVectorStore (512d/768d) + BM25Index + CLINICAL_SYNONYMS
│   │   │   ├── clinical_agent_service.py # Autonomous database tool-calling agent
│   │   │   ├── analysis_service.py       # End-to-end pipeline + reverify_analysis()
│   │   │   └── confidence.py             # Multidimensional scoring engine
│   │   └── main.py                       # FastAPI app, security headers, CORS, optional Sentry
│   ├── migrations/                       # Alembic migrations (001, 002, 003) + pg_advisory_lock
│   ├── data/                             # Authentic Indian packaging ground truth & eval manifest
│   │   ├── raw/                          # 37 packaging archive files
│   │   ├── annotations/                  # 21 validated JSON ground truth annotations
│   │   ├── eval/samples_ground_truth.json# 18 evaluation ground-truth sample entries
│   │   ├── splits/                       # Zero-leakage train, val, and test splits
│   │   └── reports/                      # Automated quality & distribution reports
│   ├── tools/                            # Dataset & OCR benchmark CLI utilities (CER + token recall gates)
│   ├── tests/                            # 33 pytest modules (247 hermetic + 4 ocr_real + postgres gate)
│   ├── Dockerfile                        # Non-root (UID 1001) production container with Tesseract
│   ├── alembic.ini                       # Alembic configuration
│   ├── requirements.txt                  # Pinned runtime Python dependencies (+ optional sentry-sdk)
│   ├── requirements-dev.txt              # Test/dev Python dependencies (pytest, pytest-asyncio, httpx)
│   └── pyproject.toml                    # Pytest markers (ocr_real, postgres, slow) & config
├── frontend/                             # Next.js 16 Web Client & PWA
│   ├── app/                              # Next.js App Router pages
│   │   ├── dashboard/                    # Core application screens
│   │   │   ├── scan/page.tsx             # Packaging dropzone, camera, async SSE job progress
│   │   │   ├── results/[id]/page.tsx     # Report, SaltConfirmationBar, badges, 1-click daily meds
│   │   │   ├── compare/page.tsx          # Medicine comparison & duplicate alerts
│   │   │   ├── profile/page.tsx          # Health profile, BYOK sessionStorage key, account purge
│   │   │   └── history/page.tsx          # Auditable scan history + 1-click daily med toggle
│   │   ├── globals.css                   # Clinical design system + WCAG AA high-contrast tokens
│   │   ├── layout.tsx                    # Root HTML layout & fonts
│   │   └── page.tsx                      # Landing page
│   ├── components/                       # Modular UI components (LiveCamera, UploadZone, SaltConfirmationBar, etc.)
│   ├── lib/                              # API client (sess_<uuid>, timeouts), imageOptimizer, medications
│   ├── public/                           # PWA sw.js, sw-version.js & 19 sample assets
│   ├── __tests__/                        # Vitest suites (7 files, 22 tests)
│   ├── e2e/                              # Playwright E2E + Axe WCAG 2.1 AA specs (4 files, 6 tests)
│   ├── Dockerfile                        # Non-root Node 20 Alpine production container
│   ├── package.json                      # Frontend dependencies & test scripts
│   └── tsconfig.json                     # Strict TypeScript configuration
├── docs/                                 # Engineering specifications & audit reports
│   ├── capstone_demo_script.md           # Live evaluator demonstration script
│   └── MedLens_Capstone_Progress_Tracker.xlsx # Master Capstone progress spreadsheet
├── LICENSE                               # MIT License
└── README.md                             # Root documentation & architecture reference
```

---

## 🚀 Quick Start Guide

### Prerequisites
- **Python:** 3.11 or higher
- **Node.js:** v18.17+ (v20+ LTS recommended)
- **Package Managers:** `pip` (Python) and `npm` (Node)
- **Git**

---

### 1. Backend Setup & Seeding (FastAPI)

1. Open a terminal and navigate to `backend`:
   ```bash
   cd backend
   ```

2. Create and activate a Python virtual environment:
   ```bash
   # Windows (PowerShell)
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1

   # Linux / macOS
   python3 -m venv .venv
   source .venv/bin/activate
   ```

3. Install pinned dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Initialize and seed the clinical database (idempotent, loads 40+ deep monographs):
   ```bash
   python -c "import sys; sys.path.insert(0, '.'); import asyncio; from app.database.seed import main; asyncio.run(main())"
   ```

5. Run the automated test suite:
   ```bash
   python -m pytest tests/ -m "not ocr_real and not postgres" -q --tb=short
   ```
   *(Expected output: 247 passed, 5 deselected in ~80s; add `-m ocr_real` when Tesseract/PaddleOCR is installed, or `-m postgres` against PostgreSQL)*

6. Launch the FastAPI development server:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
   - **API Root:** [http://localhost:8000](http://localhost:8000)
   - **Interactive Swagger UI:** [http://localhost:8000/docs](http://localhost:8000/docs)
   - **OpenAPI Specification:** [http://localhost:8000/api/v1/openapi.json](http://localhost:8000/api/v1/openapi.json)

---

### 2. Frontend Setup & Launch (Next.js 16)

1. Open a second terminal and navigate to `frontend`:
   ```bash
   cd frontend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Execute linting checks:
   ```bash
   npm run lint
   ```
   *(Expected output: 0 errors)*

4. Start the Turbopack development server:
   ```bash
   npm run dev
   ```

5. Open your browser and navigate to:
   ```
   http://localhost:3000
   ```

6. To compile an optimized production build:
   ```bash
   npm run build
   npm run start
   ```

---

## 📡 API Reference (REST v1)

All endpoints are strictly typed with Pydantic v2 schemas and prefixed under `/api/v1`:

| Method | Endpoint | Description | Request Body | Success Status |
| :--- | :--- | :--- | :--- | :---: |
| `GET` | `/api/v1/health` | Fast service health probe & database connectivity (`SELECT 1`). | None | `200 OK` |
| `GET` | `/api/v1/health/ready` | Deep readiness probe (DB seeding, OCR engines, RAG vector store, optional Redis). | None | `200 OK` / `503` |
| `POST` | `/api/v1/auth/revoke` | Revokes active Firebase ID tokens for the verified caller UID (`status: "revoked"`). | `Authorization: Bearer <jwt>` | `200 OK` |
| `DELETE` | `/api/v1/account/data` | Deletes all caller-owned analyses & feedback and revokes verified Firebase JWTs. | `X-Session-ID` or `Bearer` | `200 OK` |
| `POST` | `/api/v1/analyses` | Uploads packaging image (`?async_mode=true` returns background job status immediately). | `multipart/form-data` (`file`) | `200 OK` / `202 Accepted` |
| `POST` | `/api/v1/analyses/text` | Fallback text search for damaged/cut blister packs; resolves multi-salt compositions. | JSON (`{"query": "Zerodol-SP"}`) | `201 Created` |
| `GET` | `/api/v1/analyses` | Lists caller-owned scan history summaries (`X-Session-ID` / Firebase UID scoped). | Query `limit` | `200 OK` |
| `GET` | `/api/v1/analyses/{id}` | Retrieves full report, confidence breakdown, strip metadata (`batch_number`, `expiry_date`, `regulatory_schedule`, `is_expired`), and citations. | None | `200 OK` |
| `GET` | `/api/v1/analyses/{id}/status` | Polls async scan job stage, progress percentage, and error details. | None | `200 OK` |
| `GET` | `/api/v1/analyses/{id}/stream` | Streams live async scan pipeline stage updates via Server-Sent Events (`text/event-stream`). | None | `200 OK (SSE)` |
| `PATCH` | `/api/v1/analyses/{id}/confirm` | Re-grounds inline edited salt names/strengths without re-uploading (`AnalysisConfirmRequest`). | JSON (`AnalysisConfirmRequest`) | `200 OK` |
| `DELETE` | `/api/v1/analyses/{id}` | Deletes a caller-owned scan analysis and its cascaded child records (session-scoped). | None | `204 No Content` |
| `GET` | `/api/v1/products/search?q=...` | Searches normalized products catalog by brand or canonical active ingredient (SQL JOIN). | Query Param `q` | `200 OK` |
| `GET` | `/api/v1/products/{id}` | Retrieves detailed product monograph, formulation composition, and dosage route. | None | `200 OK` |
| `POST` | `/api/v1/comparisons` | Computes deterministic dual-product comparison, active deltas, and duplicate therapy risks. | JSON (`product_a_id`, `product_b_id`) | `200 OK` |
| `POST` | `/api/v1/personalize` | Personalized clinical safety evaluation with Gemini AI (Prompt engineering + Structured outputs). | JSON (`user_allergies`, `user_conditions`) | `200 OK` |
| `POST` | `/api/v1/personalize/verify-key`| Live validation of user-supplied Gemini API key against candidate models. | JSON (`gemini_api_key`) | `200 OK` |
| `POST` | `/api/v1/personalize/chat/stream`| **Week 2 Milestone: Streaming responses**. Word-by-word AI consultation via Server-Sent Events (SSE). | JSON (`ChatStreamRequest`) | `200 OK (text/event-stream)` |
| `POST` | `/api/v1/personalize/agent/query`| **Week 3 Milestone: Function Calling / Tool Use**. Autonomous clinical AI agent calling database tools. | JSON (`AgentQueryRequest`) | `200 OK` |
| `POST` | `/api/v1/personalize/rag/query`  | **Week 4 Milestone: RAG Vector Retrieval**. Hybrid BM25 + Cosine RAG (`512d`/`768d`) + clinical synonym expansion over monographs. | JSON (`RAGQueryRequest`) | `200 OK` |
| `POST` | `/api/v1/feedback` | **SQL / MongoDB Feedback (`FEEDBACK_STORAGE_BACKEND`)**: Creates user scan feedback document (**C**RUD). | JSON (`FeedbackCreate`) | `201 Created` |
| `GET` | `/api/v1/feedback` | Queries caller-owned feedback records with filtering/pagination (C**R**UD). | Query Params (`category`, `skip`, `limit`) | `200 OK` |
| `GET` | `/api/v1/feedback/{id}` | Retrieves single caller-owned feedback document by ID (C**R**UD). | None | `200 OK` |
| `PUT` | `/api/v1/feedback/{id}` | Updates fields of caller-owned feedback document (CR**U**D). | JSON (`FeedbackUpdate`) | `200 OK` |
| `DELETE` | `/api/v1/feedback/{id}` | Deletes caller-owned feedback document (CRU**D**). | None | `204 No Content` |

---

## 🎓 Kalvium Academic & Viva Competencies (14/14 Mandatory Concepts)

MedLens fulfills 100% of the **Kalvium Project Assessor** mandatory concepts:

| Mandatory Concept | Domain | Implementation in MedLens | Source File |
|---|---|---|---|
| **Prompt engineering** (0.2 pts) | AI App Eng | Clinical pharmacologist system persona, multi-variable context framing, and temperature 0.2 constraint | [`backend/app/services/personalization_service.py`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/services/personalization_service.py) |
| **Structured outputs** (0.2 pts) | AI App Eng | Native JSON generation (`response_mime_type="application/json"`) validated with Pydantic schemas | [`backend/app/services/personalization_service.py`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/services/personalization_service.py) |
| **HTTP status codes used correctly** (0.2 pts) | Backend & System Design | `200 OK`, `201 Created`, `202 Accepted`, `204 No Content`, `400 Bad Request`, `404 Not Found`, `422 Unprocessable` | [`backend/app/api/v1/endpoints/analyses.py`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/api/v1/endpoints/analyses.py) |
| **Middleware** (0.2 pts) | Backend & System Design | Custom `@app.middleware("http")` execution timer (`X-Process-Time-Ms`), audit headers, and `CORSMiddleware` | [`backend/app/main.py`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/main.py) |
| **Server-side error handling** (0.2 pts) | Backend & System Design | Centralized domain hierarchy (`MedLensException`), custom exception handlers, sanitized responses | [`backend/app/core/errors.py`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/core/errors.py) |
| **Git workflow** (0.3 pts) | Engineering Practices | Atomic semantic commits (`feat`, `fix`, `refactor`), feature branches, and pull-request history | [Repository Git Log](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens) |
| **JavaScript — async/await** (0.1 pts) | Frontend | Non-blocking async/await fetch wrappers, analysis polling, and upload pipelines | [`frontend/lib/api.ts`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/frontend/lib/api.ts) |
| **JavaScript — Event loop** (0.1 pts) | Frontend | Call Stack vs Microtask Queue (`queueMicrotask`) vs Macrotask Queue (`setTimeout`), UI thread yielding | [`frontend/lib/js-concepts.ts`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/frontend/lib/js-concepts.ts) |
| **JavaScript — Hoisting** (0.1 pts) | Frontend | Complete demonstration of function declaration hoisting vs `var` (undefined) vs `let`/`const` (TDZ) | [`frontend/lib/js-concepts.ts`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/frontend/lib/js-concepts.ts) |
| **JavaScript — Promises vs callbacks** (0.1 pts) | Frontend | Promisification utility (`promisifyFileReader`) replacing legacy callback-based `FileReader.onload` | [`frontend/lib/js-concepts.ts`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/frontend/lib/js-concepts.ts) |
| **React component composition** (0.2 pts) | Frontend | Modular component containment (`DashboardLayout`, `UploadZone`, `FloatingA11yToolbar`, `EvidenceDrawer`) | [`frontend/app/dashboard/scan/page.tsx`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/frontend/app/dashboard/scan/page.tsx) |
| **CRUD operations (Mongo)** (0.2 pts) | NoSQL (Mongo) | Async collection adapter for `scan_feedback` supporting all 4 CRUD actions (`insert_one`, `find`, `update_one`, `delete_one`) | [`backend/app/database/mongodb.py`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/database/mongodb.py) |
| **Relational schema design with PK/FK** (0.2 pts) | SQL (Postgres) | Relational database schema with Primary Keys, Foreign Keys, 1:N and N:M join tables | [`backend/app/models/product.py`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/models/product.py) |
| **SQL JOINs** (0.2 pts) | SQL (Postgres) | Inner and outer joins across `products`, `product_ingredients`, `ingredients`, and `ingredient_aliases` | [`backend/app/repositories/product_repository.py`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/backend/app/repositories/product_repository.py) |

### 🚀 Kalvium Weekly Placement Milestones Tracking

| Milestone | Target Window | Deliverable | MedLens Implementation | Status |
|:---|:---:|:---|:---|:---:|
| **Week 1** | 17 Nov – 21 Nov | **Structured AI Outputs** | `response_mime_type="application/json"` + strict Pydantic parsing | ✅ Verified & Live |
| **Week 2** | 24 Nov – 28 Nov | **Streaming Responses** | Server-Sent Events (`POST /api/v1/personalize/chat/stream`) + typing indicator | ✅ Verified & Live |
| **Week 3** | 1 Dec – 5 Dec | **Function Calling / Tool Use** | Gemini Autonomous Tool Calling (`POST /api/v1/personalize/agent/query`) querying database tools | ✅ Verified & Live |
| **Week 4** | 8 Dec – 12 Dec | **RAG Vector Retrieval** | In-Memory Cosine Vector Store (<2MB RAM) + Dual-Mode Embeddings (`POST /api/v1/personalize/rag/query`) + Source Citation Grounding | ✅ Verified & Live |

---

## 🛡️ Testing & Quality Assurance

MedLens enforces multi-layer automated testing across **33 backend test modules** (`backend/tests/`), **7 frontend Vitest suites** (`frontend/__tests__/`), **4 Playwright E2E + Axe WCAG 2.1 AA specs** (`frontend/e2e/`), and CI validation gates (`.github/workflows/ci.yml`):

| Gate / Layer | Command | Latest Verified Scope & Result |
| :--- | :--- | :--- |
| **Backend Hermetic Suite** | `cd backend && python -u -m pytest tests/ -m "not ocr_real and not postgres" -q --tb=short` | **`247 passed, 5 deselected`** in `80.62s` (auth/revocation, async SSE jobs, `PATCH /confirm`, hybrid BM25+synonym RAG, rule extractor EXP/Batch/Schedule-H, rate limits, security headers, Sentry PII scrubbing) |
| **Backend Real OCR Gate** | `cd backend && python -u -m pytest tests/test_ocr_real_eval.py -m ocr_real -v` | **4 real-photo / abstention tests** (runs with Tesseract / PaddleOCR in CI `backend-tests`) |
| **PostgreSQL Migration Gate** | `cd backend && alembic upgrade head && python -m pytest tests/test_migrations_postgres.py -m postgres -v` | Validates `001`–`003` upgrades + `command.check` zero-drift + seeded CRUD on `postgres:16` in CI (skips cleanly on SQLite) |
| **Frontend Unit & Component** | `cd frontend && npm test` | **`7 files passed, 22 tests passed`** (session isolation, timeout/offline handling, canvas resize, `LiveCamera`, `SaltConfirmationBar`, `ProductOverview`, `HistoryPage`) |
| **Frontend Lint & Build** | `cd frontend && npm run lint && npm run build` | ESLint **`0` errors**; Next.js 16 Turbopack **`16/16` routes** built + PWA SW stamped |
| **Playwright E2E + Axe** | `cd frontend && npx playwright test --list` / CI `npm run test:e2e` | **`6 tests in 4 files`** discovered (`auth-privacy`, `scan-abort`, `results-compare-history`, `a11y-visual`); live Chromium execution runs in CI with `playwright install --with-deps chromium` |

---

## ⚠️ Known Limitations & Clinical Boundaries

1. **Physical Specular Reflection:** Metallic blister packaging reflects direct camera flash. Users are instructed to take photos under diffuse ambient lighting. Images with Laplacian variance $\sigma^2 < 100$ are rejected at intake.
2. **Back vs. Front Packaging Utility:** Over $95\%$ of clinical active ingredient data on blister packs is printed on the flat back foil. The front pocket cavities are largely unprinted and are utilized in MedLens primarily as negative validation controls to prevent hallucination.
3. **Chemical Equivalence vs. Bioequivalence:** MedLens detects active pharmaceutical ingredients and strength equivalence ($\text{mg}$ matches). However, **clinical bioequivalence is never asserted** without published in-vivo pharmacokinetic bioavailability study data.
4. **Informational Boundary:** MedLens is an assistive computational intelligence tool. It does not replace licensed medical practitioners or clinical pharmacists.

---

## 🎬 Live Demonstration Walkthrough

For evaluators and clinical reviewers, see the complete step-by-step demonstration walkthrough in [`docs/capstone_demo_script.md`](file:///c:/Users/udeep/OneDrive/Desktop/kalvium/projectFiles/MedLens/docs/capstone_demo_script.md):

- **Scenario 1:** High-confidence scan of authentic Augmentin 625 Duo / Dolo 650 strip.
- **Scenario 2:** Blur rejection and honest uncertainty handling on unprinted foil.
- **Scenario 3:** Side-by-side comparison of Dolo 650 vs. Combiflam with life-saving duplicate therapy alert.
- **Scenario 4:** Verifying deep section-level citations to PubChem, DailyMed, and WHO EML.
- **Acceptance Checklist:** Direct rubric alignment with Capstone evaluation criteria.

---

## ⚖️ Medical Disclaimer & License

> [!IMPORTANT]
> **MEDLENS DOES NOT PROVIDE MEDICAL ADVICE OR CLINICAL DIAGNOSES.**  
> MedLens is an informational assistive technology for decoding and verifying medicine packaging typography. Always consult a qualified physician or licensed pharmacist before initiating, altering, or stopping any medication. In case of an adverse event or suspected accidental overdose, immediately contact your local emergency services or national poison control helpline.

This project is open-source and distributed under the [MIT License](LICENSE).
