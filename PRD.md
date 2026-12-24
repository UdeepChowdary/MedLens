# Product Requirements Document (PRD)

## Project: MedLens
**Tagline:** Scan. Understand. Verify.  
**System Classification:** AI-Powered Pharmaceutical Composition Verification & Clinical Intelligence Platform  
**Document Status:** Approved & Production-Ready  
**Version:** 2.0.0  
**Target Environments:** Web & Mobile Responsive (Next.js 16 + React 19 / Python FastAPI)  
**Author:** MedLens Engineering Team  

---

## 1. Executive Summary & Vision

### 1.1 Product Vision
**MedLens** is an intelligent, image-first pharmaceutical verification and patient education platform. It allows patients, chronic disease caregivers, healthcare students, and consumers to photograph or upload medicine packaging (tablet blister packs, capsule strips, bottle labels, or suspension cartons) and immediately obtain a deterministic, scientifically verified, and understandable analysis of its active pharmaceutical ingredients (APIs), excipients, indications, contraindications, and therapeutic equivalents.

### 1.2 Core Philosophy
> **"Do not treat the generative language model as the source of truth. Treat it as a clinical synthesis and reasoning layer operating strictly on top of deterministic image extraction, active salt normalization, and grounded pharmacopeial retrieval."**

MedLens operates strictly as an **educational, informational, and verification platform**, never as an automated prescribing authority or diagnostic engine. Every active chemical salt, therapeutic dose, and contraindication is grounded against canonical pharmacopeial datasets (such as the *Indian Pharmacopoeia (IP)*, *British Pharmacopoeia (BP)*, *United States Pharmacopeia (USP)*, *openFDA*, and *PubChem*).

```
   ┌────────────────────────────────────────────────────────────────────────┐
   │                        MEDLENS PROCESSING PARADIGM                     │
   └────────────────────────────────────────────────────────────────────────┘
     [Camera / Image Intake]
                │
                ▼
     [1. Image Diagnostics]   ──▶ Rejects blurry, tilted, or occluded photos
                │
                ▼
     [2. Deterministic OCR]   ──▶ Extracts raw text tokens & spatial layout
                │
                ▼
     [3. Salt Normalization]  ──▶ Maps trade aliases to canonical INN entities
                │
                ▼
     [4. Monograph Grounding] ──▶ Queries openFDA, PubChem & Pharmacopoeia
                │
                ▼
     [5. Constrained AI]      ──▶ Synthesizes structured clinical breakdown (Temp 0.0)
                │
                ▼
     [6. Personalization]     ──▶ Cross-checks patient profile for contraindications
                │
                ▼
     [7. Structured UI Cards] ──▶ Delivers verifiable, transparent report with audit trail
```

---

## 2. Problem Statement & Market Opportunity

### 2.1 The Clinical & Consumer Problem
1. **Information Density & Cryptic Packaging:** Medicine packaging is filled with dense abbreviations (*I.P.*, *B.P.*, *U.S.P.*, *q.s.*, *w/v*), complex chemical nomenclature (*Paracetamol* vs *Acetaminophen*), and inactive excipients (*Microcrystalline Cellulose*, *Titanium Dioxide IP*).
2. **Active vs. Inactive Confusion:** Over 70% of non-expert patients cannot identify which ingredient delivers the therapeutic effect and which ingredients are binders, preservatives, or colorants.
3. **Dangerous Accidental Overdoses (Brand Duplication):** In India and global generic drug markets, the same active molecule is sold under hundreds of proprietary brand names (e.g., *Dolo 650*, *Calpol 650*, *Crocin 650*, *Pacimol 650* all contain Paracetamol 650 mg). Patients frequently take two different brands concurrently, leading to toxic liver injury (hepatotoxicity).
4. **Counterfeit & Mislabeled Medicines:** Substandard, spurious, or incorrectly packaged medicines cause severe clinical complications due to a lack of immediate composition verification tools.
5. **General AI Hallucination:** Mainstream generic LLMs (ChatGPT, Gemini, Claude) generate conversational, unvalidated prose when asked about medicines, frequently hallucinating strengths, dosages, or contraindications without a deterministic evidence trail.

### 2.2 Competitive Advantage Matrix

| Feature Dimension | Generic LLMs (ChatGPT / Claude) | Health Portals (WebMD, 1mg, Practo) | MedLens Verification Engine |
| :--- | :--- | :--- | :--- |
| **Primary Input** | Unstructured text prompts or generic image upload | Manual keyword search by brand name | **Image-First:** Real-time camera or blister pack photo upload |
| **Extraction Engine** | End-to-end black-box generative text | Static relational database queries | **Deterministic Multi-Stage:** OpenCV $\rightarrow$ PaddleOCR/Tesseract $\rightarrow$ INN Normalizer |
| **Salt Identification** | Probabilistic (prone to hallucinating dosages) | Requires exact brand spelling | **Fuzzy INN Matching & Alias Resolution** (e.g., *APAP* $\rightarrow$ *Paracetamol*) |
| **Verification Depth** | Unreferenced text summary | Product listing / Commercial catalog | **Monograph-Grounded:** Cross-referenced with openFDA, PubChem & IP |
| **Brand Comparison** | Subjective, conversational advice | Commercial cross-selling | **Pharmacological Equivalence Matching** (Active Salts, Strengths, Forms) |
| **Personalized Safety** | Requires manual medical history re-prompting | Static warnings | **Patient-Specific Contraindication & Drug-Drug Interaction Alerts** |
| **Explainability** | Black box | Static articles | **Transparent Evidence Trail** with multidimensional confidence scores |

---

## 3. User Personas & Target Audiences

### 3.1 Persona Profiles

```
┌────────────────────────────────────────────────────────────────────────┐
│ Persona A: Chronic Disease Caregiver (Meera, 44)                       │
├────────────────────────────────────────────────────────────────────────┤
│ Context: Manages daily medication for elderly hypertensive parents.    │
│ Pain Point: Local chemist provides generic substitutes with unfamiliar │
│             brand names; terrified of giving the wrong medicine.       │
│ Goal: Snap the strip and immediately verify active salt equivalency.   │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│ Persona B: Informed Patient with Allergies (Rahul, 29)                 │
├────────────────────────────────────────────────────────────────────────┤
│ Context: Prescribed combination cold medicine; has severe NSAID ulcer. │
│ Pain Point: Does not know if the combination tablet contains aspirin   │
│             or ibuprofen under a complex brand name.                   │
│ Goal: Instant allergy and contraindication alert against user profile. │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│ Persona C: Medical / Pharmacy Student (Ananya, 22)                     │
├────────────────────────────────────────────────────────────────────────┤
│ Context: Studying pharmaceutical formulations and clinical monographs. │
│ Pain Point: Needs fast reference on active salt ratios, pharmacopeial  │
│             monographs, and excipient functional categories.           │
│ Goal: Structured breakdowns of OTC and prescription formulations.      │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Product Goals & Key Performance Indicators (KPIs)

### 4.1 Product Objectives
* Provide an instantaneous, zero-confusion verification tool for real-world medicine packaging.
* Eliminate accidental multi-brand duplicate dosing through accurate active salt identification.
* Enable patient safety checks by flagging personalized contraindications and drug interactions.

### 4.2 Measurable Technical KPIs
1. **End-to-End Processing Latency:** $\le 3.5\text{ seconds}$ from image upload to structured report generation on standard 4G/broadband connections.
2. **OCR Text Accuracy:** Character Error Rate (CER) $\le 4.5\%$ on clear packaging photographs.
3. **Active Salt Extraction Precision:** $\ge 96.0\%$ precision on canonical top-100 Indian pharmaceutical formulations.
4. **Image Rejection Precision:** $100\%$ detection of unusable, out-of-focus images ($\sigma_{\text{Laplacian}}^2 < 100.0$) preventing false extractions.
5. **Zero Generative Hallucinations:** $0\%$ hallucination of non-existent active salts by constraining generative models strictly to extracted tokens and verified database monographs.

---

## 5. Functional Requirements (FR)

### FR-1: Image Capture & Quality Diagnostics
* **FR-1.1:** The system shall allow users to capture an image directly using the device camera (WebRTC / HTML5 MediaDevices API with rear camera ideal `1920x1080`, multi-camera switching, Android torch toggle, and iOS `visibilitychange` recovery) or upload existing image files (`.jpg`, `.jpeg`, `.png`, `.webp`, maximum size $15\text{ MB}$). Before upload, client-side optimization (`imageOptimizer.ts`) performs EXIF-aware decoding, optional blister guide-frame cropping, and bounded `<= 1600px` JPEG resizing (skipping tiny `<= 350 KB` samples).
* **FR-1.2:** The system shall perform server-side image quality diagnostics:
  * Enforce a $25\text{ MP}$ pre-decode pixel cap, check magic byte MIME signatures, and validate minimum resolution ($300 \times 300\text{ px}$).
  * Compute blur variance using the Laplacian operator ($\sigma_L^2$). If $\sigma_L^2 < 100.0$, the system shall reject the image with `ERR_IMAGE_BLURRY`.
  * Calculate image SHA-256 digest and optionally process asynchronously (`POST /api/v1/analyses?async_mode=true`) with real-time progress via `/status` and SSE `/stream`.
* **FR-1.3:** Multimodal Manual Medicine Search Fallback:
  * The system shall provide an intuitive manual text lookup fallback (`POST /api/v1/analyses/text`) on the scan page for instances where medicine blister strips have been cut by a pharmacy, torn, half-consumed, or missing printed text panels.
  * The text intake shall resolve brand trade names (e.g., *Zerodol-SP*, *Telma 40*, *Augmentin 625 Duo*, *Dolo 650*) and generic chemical salts into their multi-ingredient active compositions via `ProductIngredient` relations.
  * The generated report shall conform identically to the optical analysis schema (`AnalysisResponse`), eliminating OCR errors with an assigned optical confidence of $1.0$ while performing canonical INN normalization, boxed warning extraction, and personalized safety cross-checks.

### FR-2: Optical Character Recognition (OCR) Engine
* **FR-2.1:** The system shall dispatch preprocessed images through a configurable OCR pipeline defaulting to lightweight **Tesseract-OCR** (`OCR_PRIMARY_ENGINE=tesseract`, `OCR_ENABLE_PADDLE=false`, `OMP_THREAD_LIMIT=1`) with sparse `--psm 11` multi-pass merging and automatic `1024px` grayscale downscaled retry on subprocess timeout in 512MB cloud containers, with optional **PaddleOCR** support when explicitly enabled (`OCR_ENABLE_PADDLE=true`).
* **FR-2.2:** The OCR engine shall extract raw text lines along with token confidence scores ($0.0 - 1.0$) and execution provenance (`ocr_metadata`).
* **FR-2.3:** The OCR post-processor shall reconstruct multi-line composition panels and support inline user correction (`PATCH /api/v1/analyses/{id}/confirm`) via `SaltConfirmationBar` without re-uploading images.

### FR-3: Active Salt, Dosage & Strip Metadata Extraction
* **FR-3.1:** The system shall extract active pharmaceutical ingredients (APIs), strengths, units of measurement (`mg`, `mcg`, `g`, `ml`, `IU`, `w/v`, `w/w`), and pharmacopeial standards (`IP`, `BP`, `USP`), while excluding batch/lot codes and net-weight labels from strength parsing.
* **FR-3.2:** The system shall extract packaging **Batch/Lot (`B.No.`)**, **Expiry Date (`EXP`)**, conservative `is_expired` warnings, and **Indian Schedule H / H1 / X / G** regulatory flags (cross-checked against `INDIAN_PHARMACOPOEIA_REGISTRY`), rendering them as `"OCR Detected — Verify on Physical Strip"` badges.
* **FR-3.3:** The system shall support multi-ingredient combination formulations (e.g., *Amoxicillin 500 mg + Potassium Clavulanate 125 mg*).

### FR-4: INN Normalization & Pharmacopeial Grounding
* **FR-4.1:** The system shall normalize trade aliases, common abbreviations, and phonetic misspellings into standardized International Nonproprietary Names (INN) using normalized Levenshtein distance:
  $$\text{Similarity}(s_1, s_2) = 1.0 - \frac{\text{Levenshtein}(s_1, s_2)}{\max(|s_1|, |s_2|)}$$
  (e.g., mapping `"Acetaminophen"`, `"APAP"`, `"Paracetamolum"` to canonical `"Paracetamol"`).
* **FR-4.2:** The system shall cross-reference normalized active salts against trusted clinical reference databases:
  * **openFDA API:** Approved indications, warnings, boxed warnings, mechanism of action.
  * **PubChem:** Compound Identification (CID), IUPAC chemical structure, molecular weight.
  * **Indian Pharmacopoeia (IP) Monographs:** Regional standards, recommended OTC dosages, and storage conditions.
* **FR-4.3:** Commercial brand lookups shall scale to large catalogs (10k–250k+ rows) via PostgreSQL `pg_trgm` trigram indexing (`ix_products_brand_trgm`) and offline bulk CSV ingestion (`backend/scripts/import_catalog.py` with `is_curated=False` to keep RAG memory bounded).

### FR-5: Clinical Verification Report Generation
* **FR-5.1:** The system shall compile a structured verification report containing:
  * Detected Medicine Name and Manufacturer.
  * Active Ingredients Table (Salt Name, Strength, Unit, Therapeutic Role).
  * Excipients & Additives breakdown.
  * Primary Medical Indications ("What this medicine treats").
  * Safe Usage Guidelines & Standard Administration Times (e.g., "Take after meals").
  * Common & Serious Side Effects.
  * Multidimensional Confidence Score ($0 - 100\%$) indicating extraction and verification certainty.
* **FR-5.2:** Every report shall display a permanent, unambiguous educational medical disclaimer.
* **FR-5.3:** The report UI shall simplify verbose regulatory FDA/IUPAC strings into concise patient-friendly bullet points (`clinicalSimplifier.ts`, with an optional **Show Full Technical Label** toggle), render structured headings/lists (`StructuredText.tsx`), provide an inline **BYOK Gemini Key** prompt inside Q&A (`AIStreamingConsultant.tsx`), and support direct client-side **`.pdf` download** (`jsPDF` in `reportExport.ts`).

### FR-6: Therapeutic Brand Comparison & Substitution
* **FR-6.1:** The system shall provide a "Compare by Disease / Indication" module.
* **FR-6.2:** Users shall be able to select a clinical condition (e.g., *Fever & Pain*, *Acid Reflux*, *Bacterial Infection*, *Hypertension*) or input two commercial brands to compare:
  * Active Salt Equivalence (identical vs. differing therapeutic molecules).
  * Strength / Dosage Match.
  * Price vs. Generic Savings Estimation.
  * Manufacturer Quality Standards.

### FR-7: Patient Profile, 1-Click Daily Medications & Personalized Contraindication Engine
* **FR-7.1:** The system shall allow users to maintain a health profile (synced to Firestore when signed in) containing:
  * Age, gender, pregnancy/lactation status.
  * Pre-existing medical conditions (e.g., *Chronic Kidney Disease*, *Hypertension*, *Type 2 Diabetes*, *Gastric Ulcers*).
  * Known drug allergies (e.g., *Penicillin*, *Sulfa drugs*, *NSAIDs*).
  * Current daily medications, including **1-click "Add to My Daily Medications"** toggles on `results/[id]` and `history` (with self-deduplication via `filterOtherDailyMedications` so scanning a current med never fires false self-duplicate warnings).
* **FR-7.2:** During each packaging analysis, the system shall execute real-time personalized safety checks:
  * **Drug-Condition Alerts:** Warning if the scanned active salt is contraindicated for the patient's recorded conditions (e.g., *Ibuprofen* contraindicated in active peptic ulcer disease).
  * **Drug-Drug Interaction Warnings:** Flagging adverse interactions with currently active medications (e.g., *Sildenafil* + *Nitrates*, or *Warfarin* + *Aspirin*).
  * **Severity Tiering:** Categorized into `CRITICAL (Red)`, `MODERATE (Yellow)`, and `INFO (Blue)`.

### FR-8: User Authentication, Guest Session Isolation, History & Privacy Purge
* **FR-8.1:** The system shall support Firebase Authentication (`Google OAuth 2.0` / Email) with server-side JWT revocation (`POST /api/v1/auth/revoke` + `TokenRevocationStore` + `check_revoked=True`), and isolate unauthenticated guest browsers via cryptographically random `sess_<uuid>` tokens (`ALLOW_DEFAULT_SESSION_FALLBACK=false` in production) rotated on logout.
* **FR-8.2:** The system shall maintain an auditable, session-scoped scan history (`GET /api/v1/analyses`) with timestamp, extracted composition, and verification status.
* **FR-8.3:** Users shall have full autonomy to delete individual scans (`DELETE /api/v1/analyses/{id}`), wipe all owned analyses and feedback (`DELETE /api/v1/account/data`), rely on automatic anonymous scan expiry (`ANONYMOUS_SCAN_TTL_DAYS=7`), and export/print reports.

### FR-9: Streaming Clinical AI Responses (Kalvium Week 2 Milestone)
* **FR-9.1:** The system shall provide word-by-word streaming responses for the Live Clinical AI Consultant via Server-Sent Events (SSE: `POST /api/v1/personalize/chat/stream`).
* **FR-9.2:** The frontend shall consume streaming chunks using `ReadableStream` and `TextDecoder("utf-8")`, rendering an animated typing cursor (`▋`) and updating state reactively via `useState`.
* **FR-9.3:** The backend shall stream chunked tokens using Gemini's streaming SDK with automatic fallback to deterministic pharmacopeial monographs during offline evaluation.

### FR-10: Autonomous Clinical AI Tool Calling (Kalvium Week 3 Milestone)
* **FR-10.1:** The system shall expose executable local database tools (`search_medicine_database`, `check_drug_interaction`, `get_monograph_safety`) to Gemini via `types.FunctionDeclaration` schemas (`POST /api/v1/personalize/agent/query`).
* **FR-10.2:** The AI agent shall autonomously intercept inquiries concerning combination safety (e.g. *Dolo 650 + Combiflam*), execute the tools against the SQL catalog, detect duplicate therapies and clinical contraindications, and synthesize answers strictly grounded in tool outputs.
* **FR-10.3:** Every tool execution shall generate an auditable `ToolCallTrace` badge rendered on the frontend report page.

### FR-11: Hybrid BM25 + Clinical Monograph RAG & Vector Embeddings (Kalvium Week 4 Milestone)
* **FR-11.1:** The system shall maintain an in-memory + SQL-persisted (`monograph_embeddings`) store of authoritative clinical monographs chunked into semantic passages (`backend/app/services/rag/vector_store.py`) paired with pure-Python Okapi `BM25Index` and bidirectional `CLINICAL_SYNONYMS` expansion (`"hepatic injury"` <-> `"liver toxicity"`).
* **FR-11.2:** The system shall score passages via hybrid retrieval (`0.6 * cosine + 0.4 * normalized_bm25 * coverage` in 512d offline mode, or cached 768d Gemini `text-embedding-004` with automatic 512d fallback).
* **FR-11.3:** The AI engine shall synthesize clinical answers grounded strictly in retrieved passages, outputting inline citations (`[Source 1]`, `[Source 2]`) via `POST /api/v1/personalize/rag/query` (`aquery_rag`).

---

## 6. User Stories & Acceptance Criteria (Gherkin Format)

### User Story 1: Blurry Packaging Detection
```gherkin
Scenario: User uploads an out-of-focus medicine package photograph
  Given the user is on the MedLens scan dashboard
  When the user uploads an image with Laplacian variance less than 100.0
  Then the system immediately rejects the upload without calling the OCR engine
  And displays an alert: "Packaging image is too blurry (Variance: 42.1 < 100). Please hold steady and recapture."
```

### User Story 2: Active Salt & Strength Extraction
```gherkin
Scenario: User scans a blister strip of Dolo 650
  Given a clear image of a "Dolo 650" tablet packaging is uploaded
  When the verification pipeline processes the image
  Then the system identifies "Paracetamol" as the active pharmaceutical salt
  And extracts the strength as "650 mg" with pharmacopeial standard "IP"
  And separates "Starch" and "PVP K30" into inactive excipients
  And calculates an overall verification confidence score >= 90%.
```

### User Story 3: Personalized Contraindication Alert
```gherkin
Scenario: Patient with chronic kidney disease scans an NSAID medication
  Given the logged-in user has "Chronic Kidney Disease (CKD Stage 3)" in their profile
  When the user scans a blister pack of "Combiflam" (Ibuprofen 400 mg + Paracetamol 325 mg)
  Then the system displays a prominent CRITICAL WARNING banner
  And explains: "Ibuprofen is contraindicated in renal impairment as NSAIDs decrease renal blood flow"
  And advises: "Consult your prescribing nephrologist before administering this formulation."
```

### User Story 4: Damaged / Cut Blister Strip Fallback
```gherkin
Scenario: Patient has a half-consumed blister strip with cut-off text labels
  Given the patient has an unreadable, cut-off tablet strip but knows the trade name "Zerodol-SP"
  When the patient switches to the "Search / Type Medicine" tab on the scan page and submits "Zerodol-SP"
  Then the system resolves all 3 active chemical salts (Aceclofenac 100 mg, Paracetamol 325 mg, Serratiopeptidase 15 mg)
  And evaluates contraindications against the user's recorded health profile
  And generates the complete clinical report with 100% extraction fidelity.
```

### User Story 5: Scan Feedback & Pharmacist Audit Logging (MongoDB NoSQL CRUD)
```gherkin
Scenario: Pharmacist submits clinical verification feedback on a blister pack scan
  Given a completed verification report for "Augmentin 625 Duo"
  When the user or pharmacist submits feedback with rating 5, category "accuracy", and observation notes
  Then the system creates a new NoSQL document in the MongoDB "scan_feedback" collection (CREATE)
  And allows retrieving (READ), updating review status to "verified" (UPDATE), or removing the feedback (DELETE)
  And returns proper HTTP status codes (201 Created, 200 OK, 204 No Content).
```

---

## 7. Non-Functional Requirements (NFR)

| ID | Category | Requirement Specification | Measurement Metric |
| :--- | :--- | :--- | :--- |
| **NFR-1** | **Performance** | API response time for complete scan pipeline shall not exceed $3.5\text{ s}$ under normal load ($p95 \le 4.2\text{ s}$). | Server processing duration timer |
| **NFR-2** | **Availability** | The system web interface and REST API shall achieve $99.5\%$ uptime during academic and production hosting. | Uptime monitoring probe |
| **NFR-3** | **Security & Privacy** | Images uploaded for analysis shall be processed in-memory with a 25MP decompression-bomb pixel cap; no PHI is shared with public third-party models. Enforces strict Firebase JWT verification + `POST /api/v1/auth/revoke` revocation, per-browser `sess_<uuid>` guest isolation (`ALLOW_DEFAULT_SESSION_FALLBACK=false` in prod), `ANONYMOUS_SCAN_TTL_DAYS=7`, anchored CORS allowlists, sliding-window rate limiting (`429`), session-isolated `sessionStorage` BYOK key handling, PII-scrubbed optional Sentry telemetry, and caller data purge (`DELETE /api/v1/account/data`). | TLS 1.3 transit, SHA-256 hashes, `401`/`403`/`429` enforcement, `scrub_sentry_event` |
| **NFR-4** | **Usability & Accessibility** | Mobile-first responsive PWA supporting widths from $320\text{ px}$ to $2560\text{ px}$, preserving WCAG 2.1 AA pinch-to-zoom accessibility (no `maximumScale` / `userScalable=false` locks), `>= 44px` hit targets, and `>= 4.5:1` contrast across light, high-contrast, and dark-contrast themes. | Automated `@axe-core/playwright` WCAG 2.1 AA CI gate (`e2e-playwright`) |
| **NFR-5** | **Scalability & Persistence** | Stateless API architecture supporting PostgreSQL 16 (production with Alembic `001`–`003` + `pg_advisory_lock`) and SQLite (local/CI), dual SQL/MongoDB feedback persistence (`FEEDBACK_STORAGE_BACKEND`), optional Redis state, and `/api/v1/health/ready` readiness probes. | CI `postgres-migrations` zero-drift check & `/health/ready` probe |
| **NFR-6** | **Extensibility** | Pluggable OCR interface allowing seamless swapping between Tesseract (512MB prod default) and optional PaddleOCR (`OCR_ENABLE_PADDLE`) without breaking service contracts. | Unified `BaseOCREngine` abstract base class |
| **NFR-7** | **Memory Efficiency** | Backend peak memory consumption during high-resolution phone image processing shall remain strictly below 300MB to fit within 512MB RAM cloud tiers. | Container cgroup memory monitoring |
| **NFR-8** | **Audit Transparency** | All incoming HTTP requests shall pass through custom audit middleware attaching execution timing (`X-Process-Time-Ms`) and security headers. | Response header inspection |

---

## 8. Medical Safety & Legal Compliance Guardrails

1. **Mandatory Educational Disclaimer:**
   Every page, report, and export must prominently display:
   > *"MedLens is an AI-assisted pharmaceutical verification tool designed for educational and informational purposes only. It is NOT a substitute for professional medical advice, diagnosis, or prescription from a licensed healthcare provider."*
2. **Scheduled Drug Handling:**
   For formulations containing Schedule H, H1, or X controlled substances (e.g., *Alprazolam*, *Codeine*, *Tramadol*), the system shall flag a bold warning: *"Warning: This medication is a controlled scheduled drug. Dispense and consume strictly under registered medical prescription."*
3. **No Automated Prescribing:**
   The platform strictly rejects queries asking for prescription changes, dosage alterations, or therapeutic substitutions without doctor consultation.

---

## 9. Out of Scope & Future Roadmap

### 9.1 Out of Scope for Version 2.0
* Physical pill shape/color computer vision identification (tablet debossing/imprint recognition).
* Barcode / 2D DataMatrix scanning for supply-chain batch traceability.
* Direct e-pharmacy checkout or commercial affiliate purchasing links.

### 9.2 Future Roadmap (Version 3.0+)
* **Multilingual Vernacular Audio:** Voice readout of dosage and side effects in regional languages (Hindi, Telugu, Tamil, Bengali, Spanish).
* **Doctor Prescription OCR Matching:** Upload both doctor's prescription slip and medicine strip to verify accurate dispensing by pharmacists.
* **Pediatric & Geriatric Dose Adjusters:** Automatic renal/weight-adjusted dose verification calculator.

---

## 10. Kalvium Project Assessor Rubric Mapping

MedLens satisfies all 14 mandatory competencies defined in the Kalvium academic evaluation framework:

1. **Prompt Engineering (AI App Eng):** Clinical pharmacologist system persona framing with strict temperature control ($0.2$) in `personalization_service.py`.
2. **Structured Outputs (AI App Eng):** Enforced JSON response schemas parsed into validated Pydantic models (`PersonalizeResponse`).
3. **HTTP Status Codes Used Correctly (Backend & System Design):** REST standard adherence across endpoints (`200 OK`, `201 Created`, `202 Accepted`, `204 No Content`, `400 Bad Request`, `404 Not Found`, `422 Unprocessable`).
4. **Middleware (Backend & System Design):** Custom HTTP application middleware measuring request duration (`X-Process-Time-Ms`) and setting security headers in `main.py`.
5. **Server-Side Error Handling (Backend & System Design):** Centralized `MedLensException` domain hierarchy with global exception handlers and sanitized JSON envelopes.
6. **Git Workflow (Engineering Practices):** Conventional commit history (`feat`, `fix`), branching strategy, and PR review readiness.
7. **JavaScript — async/await (Frontend):** Modern async/await patterns for non-blocking network I/O in `api.ts`.
8. **JavaScript — Event Loop (Frontend):** Demonstration and yielding utility (`yieldToEventLoop`) managing Microtasks vs Macrotasks in `js-concepts.ts`.
9. **JavaScript — Hoisting (Frontend):** Implementation and documentation of function declaration hoisting vs `var` and `let`/`const` Temporal Dead Zone in `js-concepts.ts`.
10. **JavaScript — Promises vs Callbacks (Frontend):** Custom promisification utility (`promisifyFileReader`) eliminating callback nesting in `js-concepts.ts`.
11. **React Component Composition (Frontend):** Modular compound UI structure (`DashboardLayout`, `UploadZone`, `FloatingA11yToolbar`).
12. **CRUD Operations (Mongo) (NoSQL):** Complete asynchronous MongoDB collection CRUD operations (`insert_one`, `find`, `update_one`, `delete_one`) via `mongodb.py` and `/api/v1/feedback`.
13. **Relational Schema Design with PK/FK (SQL):** Primary Key and Foreign Key constraints with 1:N and N:M relational tables in SQLAlchemy models.
14. **SQL JOINs (SQL):** Multi-table SQL `JOIN` and `OUTERJOIN` queries across products, compositions, and clinical aliases.

---

## 11. Kalvium Placement Plan Milestone Matrix

| Placement Milestone | Target Dates | Core Deliverable | Technical Implementation | Status |
|:---|:---:|:---|:---|:---:|
| **Week 1** | 17 Nov – 21 Nov | **Structured AI Outputs** | `response_mime_type="application/json"` + Pydantic validation (`personalization_service.py`) | ✅ Completed |
| **Week 2** | 24 Nov – 28 Nov | **Streaming AI Responses** | Server-Sent Events (SSE: `POST /api/v1/personalize/chat/stream`) + `ReadableStream` (`AIStreamingConsultant.tsx`) | ✅ Completed |
| **Week 3** | 1 Dec – 5 Dec | **Function Calling / Tool Use** | Gemini Tool Calling (`POST /api/v1/personalize/agent/query`) querying `search_medicine_database` & `check_drug_interaction` | ✅ Completed |
| **Week 4** | 8 Dec – 12 Dec | **RAG — Embeddings & Vector Retrieval** | Hybrid Okapi `BM25Index` + `CLINICAL_SYNONYMS` + dual-space Cosine Vector Store (`monograph_embeddings`, `POST /api/v1/personalize/rag/query`) | ✅ Completed |
| **10/10 Hardening** | Current | **Async Jobs, Security, A11y & CI** | Async SSE scans + `PATCH /confirm`, `POST /auth/revoke` + `DELETE /account/data`, `sess_<uuid>`, EXP/Batch/Schedule-H badges, `imageOptimizer.ts`, 1-click daily meds, `/health/ready`, Sentry scrubber, Alembic `001`–`003`, Vitest (`22`), Pytest (`247` hermetic + `4` OCR), Playwright+Axe (`6`) | ✅ Verified |


