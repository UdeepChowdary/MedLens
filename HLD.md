# High-Level Design (HLD) Document

## Project: MedLens
**Tagline:** Scan. Understand. Verify.  
**System Classification:** Enterprise Architectural Blueprint & System Topology  
**Document Status:** Approved & Production-Ready  
**Version:** 2.0.0  
**Target Environments:** Vercel (Frontend) + Render / Docker (Backend) + SQLite / PostgreSQL / MongoDB  
**Author:** MedLens Engineering Architecture Team  

---

## 1. System Overview & Architectural Vision

### 1.1 Architectural Purpose
The primary objective of the **MedLens High-Level Design (HLD)** is to define the macro-level system architecture, component boundaries, inter-service communications, data topologies, and deployment infrastructure of the MedLens platform.

### 1.2 Architectural Philosophy: Decoupled Deterministic Verification
MedLens decouples raw perception and knowledge grounding from generative language models:
$$\text{Packaging Image} \xrightarrow{\text{Client + OpenCV}} \text{Quality Verified} \xrightarrow{\text{Tesseract / PaddleOCR}} \text{Spatial Tokens} \xrightarrow{\text{INN Normalizer}} \text{Canonical Salts} \xrightarrow{\text{openFDA / IP}} \text{Hybrid BM25+Vector RAG} \xrightarrow{\text{Constrained LLM}} \text{Clinical Report}$$

The Large Language Model (Google Gemini) is **never used as a factual knowledge repository**. It acts exclusively as an explanation, translation, and structured formatting agent operating on top of verified medical monograph records.

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 MEDLENS MACRO-SYSTEM TOPOLOGY                               │
└─────────────────────────────────────────────────────────────────────────────────────────────┘

       [ CLIENT APPLICATION TIER ]
         Next.js 16 (App Router, PWA) + React 19 + Firebase Auth + Client imageOptimizer (<=1600px)
         Per-browser sess_<uuid> + SaltConfirmationBar + Simplified Safety Labels + jsPDF Report Export
                                       │
                                       │ HTTPS / TLS 1.3 (REST, Multipart & SSE /stream)
                                       ▼
       [ API GATEWAY & ORCHESTRATION TIER ]
         FastAPI (Async ASGI, DEFER_STARTUP_INIT) + Audit/Security Headers + Rate Limiter
                                       │
         ┌─────────────────────────────┼─────────────────────────────┐
         ▼                             ▼                             ▼
   [ Vision & OCR ]           [ Verification Pipeline ]     [ Clinical Personalization ]
   • OpenCV 25MP/Blur Check   • 3-Tier INN Normalizer       • Patient Profile Matcher
   • Tesseract (OMP=1, retry) • pg_trgm Brand Lookup (SQL)  • Hybrid BM25 + Cosine RAG
   • PaddleOCR (Optional)     • Inline PATCH /confirm       • Tool Calling & BYOK Chat
         │                             │                             │
         └─────────────────────────────┼─────────────────────────────┘
                                       │
                                       ▼
       [ PERSISTENCE & STORAGE TIER (Alembic 001-006 + Optional MongoDB/Redis) ]
       ├── Relational (SQL): SQLAlchemy 2.0 (AsyncIO) ──▶ PostgreSQL 16 (pg_trgm) / SQLite (14 ORM Tables)
       ├── Offline Bulk Catalog: `backend/scripts/import_catalog.py` (`is_curated=False` keeps RAG bounded)
       ├── Feedback Storage: SQL (`feedback_records`) OR MongoDB (`scan_feedback` via FEEDBACK_STORAGE_BACKEND)
       └── Ephemeral State: Redis / Bounded In-Memory Rate Limits & UID Token Revocation Store
```

---

## 2. Architectural Patterns & Styles

1. **Modular Monolith Architecture (Backend):**
   * Designed as a highly cohesive, loosely coupled modular monolith in FastAPI. This eliminates network serialization overhead during the high-speed multi-stage scan pipeline while maintaining strict clean-architecture layer boundaries (`api` $\rightarrow$ `services` $\rightarrow$ `models` $\rightarrow$ `core`).
2. **Pipes and Filters Pipeline Pattern:**
   * The core scan flow executes as a sequential pipeline of deterministic filters:
     $$\text{Image Preprocess Filter} \rightarrow \text{OCR Extraction Filter} \rightarrow \text{Salt Parsing Filter} \rightarrow \text{Monograph Grounding Filter} \rightarrow \text{Personalization Filter} \rightarrow \text{Confidence Scorer}$$
3. **Repository Pattern with Async ORM:**
   * Business logic never executes raw database queries. All persistence operates through asynchronous SQLAlchemy sessions (`async_sessionmaker`), providing database engine portability between local development (`aiosqlite`) and production cloud databases (`asyncpg` / PostgreSQL).
4. **Retrieval-Augmented Generation (RAG) Pattern:**
   * Generative explanations are strictly constrained by injecting pre-fetched pharmacopeial monograph text and official openFDA labels directly into the prompt context with temperature set to $0.0$.

---

## 3. Subsystem Breakdown & Component Responsibilities

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                          SUBSYSTEM ARCHITECTURE                                        │
├────────────────────────────────────┬───────────────────────────────────┬───────────────────────────────┤
│ Tier / Subsystem                   │ Core Technologies                 │ Primary Responsibilities      │
├────────────────────────────────────┼───────────────────────────────────┼───────────────────────────────┤
| 1. Presentation Tier               | Next.js 16, React 19, PWA,        │ • Responsive UI & WCAG 2.1 AA  │
|    (Frontend)                      | Firebase Client SDK,              │ • Client image resize/crop     │
|                                    | `imageOptimizer.ts` (Canvas API)  │ • Salt confirmation chip editor│
|                                    |                                   │ • 1-Click Daily Meds safety UI │
| 2. API Ingress & Gateway           | FastAPI, Starlette, Pydantic v2,  │ • Async SSE /stream & REST v1  │
|    (Backend Router)                | SlidingWindow/Redis Rate Limiter, │ • Session/UID auth & `/revoke` │
|                                    | Optional Sentry PII Scrubber      │ • `/health` & `/health/ready`  │
| 3. Image Preprocessing & OCR       | OpenCV (cv2), NumPy,              │ • 25MP cap & Laplacian blur    │
|    Subsystem                       | Pytesseract (prod default),       │ • CLAHE / perspective deskew   │
|                                    | PaddleOCR (gated `OCR_ENABLE_PADDLE`) │ • Spatial text clustering  │
| 4. Pharmaceutical Verification     | `rule_baseline.py`, RapidFuzz,    │ • Salts, strengths, excipients │
|    & Normalization Engine          | openFDA REST, PubChem, IPC Reg,   │ • Batch, Expiry & Schedule H/H1│
|                                    | `reverify_analysis` (`PATCH /confirm`) │ • Multi-factor confidence math│
| 5. Clinical AI Engineering &       | Google Gemini 2.5 Flash SDK,      │ • Structured JSON & SSE chat   │
|    Safety Evaluation Tier          | Function Calling Declarations,    │ • Autonomous DB tool calling   │
|    (Weeks 1 - 4 Milestones)        | Hybrid BM25 + 512d/768d Vector RAG│ • Synonym-expanded RAG search  │
| 6. Persistence & Storage Tier      | SQLAlchemy 2.0 Async + Alembic,   │ • 14 relational SQL tables     │
|                                    | PostgreSQL 16 / SQLite,           │ • SQL/Mongo feedback fallback  │
|                                    | Optional Motor/MongoDB & Redis    │ • `DELETE /api/v1/account/data`│
└────────────────────────────────────┴───────────────────────────────────┴───────────────────────────────┘
```

---

## 4. End-to-End System Sequence & Data Flows

### 4.1 Packaging Scan & Verification Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as Patient / User
    participant Browser as Next.js 16 Web Client
    participant Gateway as FastAPI API Gateway
    participant Preprocessor as Image Quality Engine
    participant OCR as PaddleOCR / Tesseract
    participant Normalizer as INN Normalizer
    participant RAG as Pharmacopoeia / openFDA DB
    participant LLM as Google Gemini AI Engine
    participant DB as SQLite / PostgreSQL Database

    User->>Browser: Snap photo or upload blister pack image
    Browser->>Browser: imageOptimizer.ts resize/crop (<=1600px JPEG)
    Browser->>Gateway: POST /api/v1/analyses?async_mode=true (multipart/form-data + X-Session-ID)
    Gateway-->>Browser: 202 Accepted {analysis_id, status: "received", stage: "received", progress_pct: 5}
    Browser->>Gateway: GET /api/v1/analyses/{id}/stream (SSE progress events)
    
    Gateway->>Preprocessor: Evaluate 25MP cap & Laplacian variance
    alt Laplacian variance < 100.0 (Blurry Image)
        Preprocessor-->>Gateway: Raise ImageTooBlurryException
        Gateway-->>Browser: SSE stage: "failed" (or 422 ERR_IMAGE_BLURRY in sync mode)
        Browser-->>User: Display alert: "Image blurry. Recapture with steady focus."
    else Image is clear
        Preprocessor-->>Gateway: Normalized grayscale & deskewed image array
        
        Gateway->>OCR: Extract raw text tokens & bounding boxes
        OCR-->>Gateway: Extracted lines: ["Dolo 650", "Paracetamol IP 650mg", "B.No...", "EXP..."]
        
        Gateway->>Normalizer: Extract salts, batch, expiry, Schedule H/H1 & parse strengths
        Normalizer-->>Gateway: Active: {name: "Paracetamol", strength: "650", unit: "mg"} + Strip Metadata
        
        Gateway->>RAG: Retrieve canonical monograph & clinical evidence
        RAG-->>Gateway: Returns indications, max daily dose (4000mg), warnings, liver toxicity guidelines
        
        Gateway->>LLM: Synthesize structured clinical summary (when optional AI explanation requested)
        LLM-->>Gateway: Structured JSON {indications, usage, warnings, precautions}
        
        Gateway->>Gateway: Compute multidimensional confidence score
        Gateway->>DB: Asynchronously commit analysis & extracted_entities
        DB-->>Gateway: Transaction committed (UUID analysis_id)
        
        Gateway-->>Browser: SSE stage: "completed" -> GET /api/v1/analyses/{id} (200 OK AnalysisResponse)
        Browser-->>User: Render report (+ optional inline PATCH /confirm salt chip edit)
    end
```

### 4.2 Personalized Contraindication Analysis Sequence

```mermaid
sequenceDiagram
    autonumber
    actor User as Patient
    participant Browser as Frontend Web Client
    participant Gateway as FastAPI Router
    participant Engine as Personalization Engine
    participant LLM as Google Gemini Engine

    User->>Browser: Open Scanned Result -> Click "Personalized Consultation"
    Browser->>Gateway: POST /api/v1/personalize {profile, detected_salts}
    Gateway->>Engine: Match patient conditions & current meds with detected salts
    Engine->>LLM: Prompt with patient profile + verified active salts + clinical rules
    LLM-->>Engine: Structured safety assessment (Critical / Moderate / Safe)
    Engine-->>Gateway: Return personalized evaluation payload
    Gateway-->>Browser: 200 OK JSON response
    Browser-->>User: Display personalized warning cards (e.g., "Contraindicated with your Peptic Ulcer")
```

### 4.3 Manual Medicine Search Intake Sequence (Damaged / Cut Strip Fallback)

```mermaid
sequenceDiagram
    autonumber
    actor User as Patient / User
    participant Browser as Next.js 16 Web Client
    participant Gateway as FastAPI API Gateway
    participant Service as AnalysisPipelineService
    participant Repo as Product / Ingredient Repository
    participant RAG as Clinical Monograph DB
    participant DB as SQLite / PostgreSQL Database

    User->>Browser: Select "Search / Type Medicine" tab -> Enter "Zerodol-SP"
    Browser->>Gateway: POST /api/v1/analyses/text {"query": "Zerodol-SP"}
    Gateway->>Service: process_text(text_query="Zerodol-SP")
    Service->>Repo: Query Product catalog & ProductIngredient multi-salt composition
    Repo-->>Service: Resolved actives: Aceclofenac, Paracetamol, Serratiopeptidase
    Service->>RAG: Ground monographs, indications & contraindications
    Service->>Service: Compute confidence (optical_quality: 1.0, extraction_quality: 1.0)
    Service->>DB: Persist Analysis & ExtractedEntity records
    DB-->>Service: Persisted with analysis_id
    Service-->>Gateway: AnalysisResponse
    Gateway-->>Browser: 201 Created {"analysis_id": "...", "status": "completed"}
    Browser-->>User: Route to /dashboard/results/[id] and render full safety report
```

---

## 5. Data Architecture & Entity-Relationship Model

All relational entities are managed by SQLAlchemy 2.0 Async ORM and versioned through Alembic migrations (`001_initial_relational_schema.py`, `002_sync_schema_with_models.py`, `003_scale_telemetry_embeddings.py`, using PostgreSQL `pg_advisory_lock` for safe concurrent startup):

```mermaid
erDiagram
    ANALYSES ||--o{ EXTRACTED_ENTITIES : contains
    ANALYSES ||--o{ ANALYSIS_SOURCES : cites
    SOURCES ||--o{ ANALYSIS_SOURCES : referenced_by
    PRODUCTS ||--o{ PRODUCT_INGREDIENTS : composed_of
    INGREDIENTS ||--o{ PRODUCT_INGREDIENTS : active_in
    INGREDIENTS ||--o{ INGREDIENT_ALIASES : known_as
    INGREDIENTS ||--o{ CLINICAL_INFORMATION : documented_in
    INGREDIENTS ||--o{ MONOGRAPH_EMBEDDINGS : indexed_in
    INGREDIENTS ||--o{ DRUG_INTERACTIONS : interacts_with

    ANALYSES {
        string id PK "UUID"
        string session_id "Owner UID or anon:sess_*"
        string status
        string image_sha256
        int processing_time_ms
        float confidence_aggregate
        text report_json
        datetime created_at
    }

    EXTRACTED_ENTITIES {
        int id PK
        string analysis_id FK
        string entity_type
        string raw_text
        string normalized_candidate
        float confidence
    }

    PRODUCTS {
        string id PK
        string brand_name
        string normalized_brand_name
        string dosage_form
        string manufacturer
        string country_code
    }

    INGREDIENTS {
        string id PK
        string canonical_name UK
        string chemical_class
    }

    FEEDBACK_RECORDS {
        string id PK
        string session_id
        string analysis_id
        int rating
        string category
        string status
        datetime created_at
    }

    MONOGRAPH_EMBEDDINGS {
        string id PK
        string ingredient_id FK
        string section
        string content_hash UK
        text embedding_json
    }
```

Additional supporting tables in `Base.metadata`: `ingredient_aliases`, `product_ingredients`, `clinical_information`, `drug_interactions`, `sources`, `analysis_sources`, `external_reference_cache`, and `model_versions` (14 relational tables total).

---

## 6. External System Integrations & Third-Party APIs

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              EXTERNAL INTEGRATION TOPOLOGY                             │
└────────────────────────────────────────────────────────────────────────────────────────┘

 [ MedLens Backend ]
        │
        ├── 1. openFDA Drug Labeling API (https://api.fda.gov/drug/label.json)
        │      • Query: ?search=openfda.substance_name:"paracetamol"
        │      • Ingestion: Official clinical indications, boxed warnings, adverse reactions.
        │
        ├── 2. PubChem PUG REST API (https://pubchem.ncbi.nlm.nih.gov/rest/pug)
        │      • Query: /compound/name/paracetamol/cids/JSON
        │      • Ingestion: Chemical compound identity, CID, IUPAC nomenclature, 2D structure.
        │
        ├── 3. Google Gemini 2.5 Flash / 1.5 Flash API
        │      • Purpose: High-speed, constrained clinical summarization & personalized reasoning.
        │      • Configuration: Temperature 0.0, strict JSON schema output validation.
        │
        └── 4. Firebase Authentication (Google Identity Platform)
               • Client Protocol: Google OAuth 2.0 & Firebase Auth REST tokens.
               • Scope: Stateless user identity token validation (`Bearer <jwt>`).
```

---

## 7. Cloud Deployment & Infrastructure Topology

### 7.1 Production Dual-Cloud Architecture
* **Frontend Tier (Vercel):**
  * Next.js 16 App Router hosted on Vercel's global Edge network.
  * Auto-deploys via GitHub CI/CD from branch `main`.
  * Public URL: `https://med-lens-drab.vercel.app`.
  * Environment configuration: `NEXT_PUBLIC_API_URL` set to `https://medlens-backend-5iv4.onrender.com/api/v1`.
* **Backend Tier (Render Containerized Docker via `render.yaml`):**
  * Non-root containerized FastAPI application (`backend/Dockerfile`, UID `1001`, default `PORT=8000` or platform-injected `$PORT`) running under Uvicorn ASGI server alongside managed PostgreSQL (`medlens-db`).
  * System dependencies provisioned via `backend/Dockerfile` (`libgl1`, `libglib2.0-0`, `tesseract-ocr`, `tesseract-ocr-eng`) installing from slim `backend/requirements-prod.txt` (`OMP_THREAD_LIMIT=1`).
  * Optimized for 512MB RAM container ceiling (`render.yaml`): `OCR_PRIMARY_ENGINE=tesseract`, `OCR_ENABLE_PADDLE=false` (avoids heavy `torch`/`paddleocr` loading), `FEEDBACK_STORAGE_BACKEND=sql`, `RUN_MIGRATIONS_ON_STARTUP=true`, `DEFER_STARTUP_INIT=true` (so `/api/v1/health` responds immediately during cold wakes while DB init finishes in background), `LOG_FORMAT=json`, and `ALLOW_DEFAULT_SESSION_FALLBACK=false`.
  * Public URL: `https://medlens-backend-5iv4.onrender.com` with `/api/v1/health` liveness and `/api/v1/health/ready` readiness probes.
  * Anchored CORS policy configured from `settings.CORS_ORIGINS` (exact origins plus anchored subdomain patterns such as `https://*.vercel.app` and `https://*.onrender.com`; never bare `*` or `.*`).
  * Verified continuously by `.github/workflows/ci.yml` (`backend-tests` with `ocr_real`, `postgres-migrations` against `postgres:16`, `frontend-checks`, `e2e-playwright` + Axe WCAG 2.1 AA, and `docker-validation`).

```
  [ End User Mobile / Browser ]
                │
                ├────────────────────────────────────────┐
                │ HTTPS (Web App Traffic)                │ HTTPS (API Scans / Health)
                ▼                                        ▼
  [ Vercel Edge Global CDN ]               [ Render Container (512MB RAM) ]
  Next.js 16 App Router                   FastAPI ASGI Application
  • Dashboard, Camera UI                   • Preprocessing & Tesseract OCR Pipeline
  • Firebase Auth Client                   • INN Normalizer & openFDA RAG
  • Result Presentation                   • PostgreSQL / SQLite + MongoDB (Motor)
```

---

## 8. Security, Privacy & Zero-Trust Architecture

1. **Zero Secret Leakage & Client Key Privacy:**
   * No API keys (Google Gemini, Firebase Private Keys, Database Passwords) are committed to Git. All backend secrets are loaded through `pydantic-settings` via runtime environment variables, and client-side BYOK Gemini keys are stored exclusively in browser `sessionStorage` (cleared on logout) rather than persistent `localStorage`.
2. **Authentication, Session Isolation, Revocation & Non-Blocking AI Execution:**
   * Strict Firebase ID token verification via `firebase_admin.auth.verify_id_token(..., check_revoked=True)` and standalone Google X.509 public-cert verification with `TokenRevocationStore` (`POST /api/v1/auth/revoke` + auto-revocation on `DELETE /api/v1/account/data`) and zero unsigned JWT fallback in `production`.
   * Browser clients initialize per-browser `sess_<uuid>` tokens (`localStorage`, `sessionStorage`, `SameSite=Lax` cookie, and in-memory fallback) with rotation on logout; production sets `ALLOW_DEFAULT_SESSION_FALLBACK=false` and isolates anonymous tokens under `anon:<token>`, while `DELETE /api/v1/analyses/{id}` and `DELETE /api/v1/account/data` enforce strict ownership.
   * All Gemini streaming, tool-calling, personalization, and RAG endpoints execute asynchronously (`client.aio` / `asyncio.to_thread`), and RAG retrieval combines `BM25Index` + bidirectional `CLINICAL_SYNONYMS` with dual-space (512d offline + lazily cached 768d) cosine similarity.
3. **Ephemeral Image Storage, Decompression-Bomb Guard & Telemetry Hygiene:**
   * Uploaded packaging photos are processed in memory buffer streams with immediate lifecycle cleanup post-analysis; optional Sentry telemetry (`SENTRY_DSN`) scrubs `Authorization`, `X-Session-ID`, `X-Gemini-API-Key`, cookies, and API query params via `scrub_sentry_event`.
   * Strict filetype verification checking magic byte headers (`image/jpeg`, `image/png`, `image/webp`) plus a $25\text{ MP}$ (`25,000,000` pixel) pre-decode cap preventing decompression bombs from exhausting Render's 512MB RAM ceiling, and maximum upload payload enforced at $15\text{ MB}$.
4. **CORS Lockdown, Security Headers, Rate Limiting & Error Hygiene:**
   * `CORSMiddleware` enforces exact `settings.CORS_ORIGINS` entries and anchored subdomain regexes only, wrapping all responses (including 500s).
   * Audit middleware attaches `X-Request-ID`, `X-Process-Time-Ms`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=()`, `X-XSS-Protection: 0`, and production `Strict-Transport-Security`, alongside sanitized `ERR_INTERNAL_SERVER_ERROR` 500 responses and coarse `/health/ready` error states.
   * Bounded in-memory or Redis `SlidingWindowRateLimiter` protects `/analyses`, `/personalize/*`, `/feedback`, and read routes (`429 ERR_RATE_LIMIT_EXCEEDED` with `Retry-After` and `X-RateLimit-*` headers). All network transit enforced over TLS 1.3.

---

## 9. Fault Tolerance & Graceful Degradation Matrix

| Failure Mode | Root Cause | Graceful Degradation Strategy |
| :--- | :--- | :--- |
| **PaddleOCR Engine Timeout** | High container CPU contention | Automatically falls back to **Tesseract OCR Engine** to extract text. |
| **openFDA External API Downtime** | openFDA rate limit or network outage | Falls back to internal **Indian Pharmacopoeia SQLite Monograph Knowledge Base** pre-seeded locally. |
| **Gemini AI API Network Failure** | Upstream Google API outage | Returns deterministic structured verification report directly from extracted monographs without generative explanation. |
| **Camera WebRTC Hardware Inaccessible** | Browser permission denied | Client interface immediately switches to drag-and-drop file upload picker with sample packaging gallery. |

---

## 10. Kalvium Academic & Viva Competencies Architecture Mapping

The architecture directly addresses all 14 mandatory concepts evaluated by the Kalvium Project Assessor:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        KALVIUM 14 MANDATORY COMPETENCIES MAP                           │
└────────────────────────────────────────────────────────────────────────────────────────┘

  [ AI APPLICATION ENGINEERING (0.4 pts) ]
  • Prompt Engineering: Clinical pharmacologist persona framing in personalization_service.py
  • Structured Outputs: Google Gemini JSON mode (types.GenerateContentConfig) with Pydantic validation
  • Streaming Responses (Week 2): SSE word-by-word streaming (/api/v1/personalize/chat/stream) via ReadableStream
  • Function Calling / Tool Use (Week 3): Dynamic database tools (search_medicine_database, check_drug_interaction) dispatched via types.FunctionDeclaration (/api/v1/personalize/agent/query)
  • RAG Embeddings & Vector Search (Week 4): In-memory Cosine Vector Store over IPC/FDA monographs with citation grounding (/api/v1/personalize/rag/query)

  [ BACKEND & SYSTEM DESIGN (0.6 pts) ]
  • HTTP Status Codes: Standard REST semantics (200, 201, 202, 204, 400, 404, 422) across endpoints
  • Custom Middleware: @app.middleware("http") request latency timer (X-Process-Time-Ms) & security headers
  • Server-Side Error Handling: MedLensException hierarchy with sanitized JSON error envelopes

  [ ENGINEERING PRACTICES (0.3 pts) ]
  • Git Workflow: Conventional commit messages, isolated development branches, and auditable PR history

  [ FRONTEND JAVASCRIPT & REACT (0.5 pts) ]
  • JS async/await: Asynchronous API orchestration across upload, search, and polling pipelines
  • JS Event Loop: Call Stack vs Microtask Queue vs Macrotask Queue, main-thread yielding (js-concepts.ts)
  • JS Hoisting: Function declaration hoisting vs var (undefined) vs let/const (TDZ)
  • JS Promises vs Callbacks: Promisification utility (promisifyFileReader) replacing legacy FileReader.onload
  • React Component Composition: Modular UI hierarchy (DashboardLayout, UploadZone, FloatingA11yToolbar)

  [ PERSISTENCE & DATA STORAGE (0.6 pts) ]
  • NoSQL CRUD (Mongo): Motor async collection adapter for scan_feedback with all 4 CRUD actions
  • Relational Schema (Postgres): Primary Keys, Foreign Keys, 1:N and N:M relational integrity
  • SQL JOINs: Multi-table inner/outer joins across products, compositions, and clinical aliases
```
