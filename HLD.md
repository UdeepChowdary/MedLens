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
$$\text{Packaging Image} \xrightarrow{\text{OpenCV}} \text{Quality Verified} \xrightarrow{\text{PaddleOCR}} \text{Spatial Tokens} \xrightarrow{\text{INN Normalizer}} \text{Canonical Salts} \xrightarrow{\text{openFDA / IP}} \text{Monograph RAG} \xrightarrow{\text{Constrained LLM}} \text{Clinical Report}$$

The Large Language Model (Google Gemini) is **never used as a factual knowledge repository**. It acts exclusively as an explanation, translation, and structured formatting agent operating on top of verified medical monograph records.

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 MEDLENS MACRO-SYSTEM TOPOLOGY                               │
└─────────────────────────────────────────────────────────────────────────────────────────────┘

       [ CLIENT APPLICATION TIER ]
         Next.js 16 (App Router) + React 19 + Tailwind CSS + Lucide Icons + Firebase Auth
                                       │
                                       │ HTTPS / TLS 1.3 (RESTful API & Multipart Form Data)
                                       ▼
       [ API GATEWAY & ORCHESTRATION TIER ]
         FastAPI (Python 3.11/3.12) Async ASGI Engine + Custom Audit Middleware + CORS + Pydantic v2
                                       │
         ┌─────────────────────────────┼─────────────────────────────┐
         ▼                             ▼                             ▼
   [ Vision & OCR ]           [ Verification Pipeline ]     [ Clinical Personalization ]
   • OpenCV Diagnostics       • 3-Tier INN Normalizer       • Patient Profile Matcher
   • Laplacian Blur ($\sigma^2$)  • openFDA & PubChem Fetcher   • Allergy / CKD / Ulcer Alerts
   • Tesseract / PaddleOCR    • Indian Pharmacopoeia RAG    • Drug-Drug Interaction Check
         │                             │                             │
         └─────────────────────────────┼─────────────────────────────┘
                                       │
                                       ▼
       [ DUAL-PERSISTENCE DATA STORAGE TIER ]
       ├── Relational (SQL): SQLAlchemy 2.0 (AsyncIO) ──▶ SQLite / PostgreSQL (Monographs & Drugs)
       └── NoSQL (Mongo): Motor AsyncIO Collection ──▶ MongoDB 6.0+ (Scan Feedback & Telemetry)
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
│ 1. Presentation Tier               │ Next.js 16, React 19,             │ • Responsive UI / UX Dashboard │
│    (Frontend)                      │ Tailwind CSS, Firebase Client SDK,│ • WebRTC camera frame capture │
│                                    │ HTML5 Canvas API                  │ • Client-side image validation│
│                                    │                                   │ • Interactive report cards    │
├────────────────────────────────────┼───────────────────────────────────┼───────────────────────────────┤
│ 2. API Ingress & Gateway           │ FastAPI, Starlette,               │ • Routing & URL dispatching   │
│    (Backend Router)                │ Pydantic v2, CORS Middleware      │ • Payload schema validation   │
│                                    │                                   │ • Multipart file ingestion    │
│                                    │                                   │ • Centralized error handling  │
├────────────────────────────────────┼───────────────────────────────────┼───────────────────────────────┤
│ 3. Image Preprocessing & OCR       │ OpenCV (cv2), NumPy,              │ • Laplacian blur detection    │
│    Subsystem                       │ PaddleOCR, Pytesseract            │ • Adaptive binarization (Otsu)│
│                                    │                                   │ • Perspective deskewing       │
│                                    │                                   │ • Spatial text line clustering│
├────────────────────────────────────┼───────────────────────────────────┼───────────────────────────────┤
│ 4. Pharmaceutical Verification     │ Python Regex, Levenshtein Distance│ • Salt vs. Excipient parsing  │
│    & Normalization Engine          │ openFDA REST API, PubChem REST,   │ • Alias-to-INN mapping        │
│                                    │ Indian Pharmacopoeia SQLite Monos │ • Monograph cross-referencing │
│                                    │                                   │ • Multi-factor confidence math│
├────────────────────────────────────┼───────────────────────────────────┼───────────────────────────────┤
│ 5. Clinical AI Engineering &       │ Google Gemini 2.5 Flash SDK,      │ • Structured JSON generation  │
│    Safety Evaluation Tier          │ Pydantic v2 Models, SSE Stream,   │ • SSE word-by-word streaming  │
│    (Weeks 1 - 4 Milestones)        │ Function Calling Declarations,    │ • Autonomous DB tool calling  │
│                                    │ In-Memory Cosine Vector Store     │ • RAG vector search & citations
├────────────────────────────────────┼───────────────────────────────────┼───────────────────────────────┤
│ 6. Persistence & Storage Tier      │ SQLAlchemy 2.0 Async,             │ • Analysis history logs       │
│                                    │ aiosqlite / asyncpg, Firebase Auth│ • Monograph knowledge base    │
│                                    │                                   │ • User profile records        │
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
    Browser->>Browser: Client-side resolution check & preview
    Browser->>Gateway: POST /api/v1/analyses/scan (multipart/form-data)
    
    Gateway->>Preprocessor: Evaluate image clarity & variance
    alt Laplacian variance < 100.0 (Blurry Image)
        Preprocessor-->>Gateway: Raise ImageTooBlurryException
        Gateway-->>Browser: 422 Unprocessable Entity (ERR_IMAGE_BLURRY)
        Browser-->>User: Display alert: "Image blurry. Recapture with steady focus."
    else Image is clear
        Preprocessor-->>Gateway: Normalized grayscale & deskewed image array
        
        Gateway->>OCR: Extract raw text tokens & bounding boxes
        OCR-->>Gateway: Extracted lines: ["Dolo 650", "Paracetamol IP 650mg", "Microcrystalline Cellulose"]
        
        Gateway->>Normalizer: Extract chemical entities & parse salt strength
        Normalizer-->>Gateway: Active: {name: "Paracetamol", strength: "650", unit: "mg", standard: "IP"}
        Normalizer-->>Gateway: Inactive: ["Microcrystalline Cellulose", "Starch"]
        
        Gateway->>RAG: Retrieve canonical monograph for "Paracetamol"
        RAG-->>Gateway: Returns indications, max daily dose (4000mg), warnings, liver toxicity guidelines
        
        Gateway->>LLM: Synthesize structured clinical summary (Temp 0.0, Grounded in Monograph)
        LLM-->>Gateway: Structured JSON {indications, usage, warnings, precautions}
        
        Gateway->>Gateway: Compute multidimensional confidence score
        Gateway->>DB: Asynchronously commit analysis record & salts
        DB-->>Gateway: Transaction committed (analysis_id: 104)
        
        Gateway-->>Browser: 200 OK (Full Verification Report JSON payload)
        Browser-->>User: Render interactive clinical report with safety badges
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
    Browser->>Gateway: POST /api/v1/personalization/analyze {profile, detected_salts}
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

```mermaid
erDiagram
    ANALYSES ||--o{ ANALYSIS_SALTS : contains
    ANALYSES ||--o{ ANALYSIS_EXCIPIENTS : identifies
    MONOGRAPHS ||--o{ ANALYSIS_SALTS : grounds
    USER_PROFILES ||--o{ USER_CONDITIONS : has
    USER_PROFILES ||--o{ USER_ALLERGIES : reports
    USER_PROFILES ||--o{ USER_MEDICATIONS : takes
    ANALYSES }o--|| USER_PROFILES : belongs_to

    ANALYSES {
        int id PK
        string user_id FK
        string image_path
        string image_hash
        string detected_brand_name
        string manufacturer
        float confidence_score
        string status
        text raw_ocr_text
        text clinical_summary
        datetime created_at
    }

    ANALYSIS_SALTS {
        int id PK
        int analysis_id FK
        string salt_name
        string canonical_inn
        float strength_value
        string strength_unit
        string pharmacopeial_standard
        string therapeutic_category
        float confidence
    }

    MONOGRAPHS {
        int id PK
        string salt_name UK
        string cas_number
        int pubchem_cid
        text indications
        text contraindications
        text dosage_guidelines
        text side_effects
        string source_standard
    }

    USER_PROFILES {
        string user_id PK
        string email
        int age
        string gender
        boolean is_pregnant
        boolean is_lactating
        datetime updated_at
    }
```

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
* **Backend Tier (Render Containerized Docker):**
  * Containerized FastAPI application running under Uvicorn ASGI server on port 10000.
  * System dependencies provisioned via Dockerfile (`libgl1`, `libglib2.0-0`, `tesseract-ocr`, `tesseract-ocr-eng`).
  * Optimized for 512MB RAM container ceiling: lightweight Tesseract-OCR default (~30MB), image downscaling capped at 1600px with float32 arrays, and post-OCR explicit garbage collection.
  * Public URL: `https://medlens-backend-5iv4.onrender.com`.
  * Anchored CORS policy configured from `settings.CORS_ORIGINS` (exact origins plus anchored subdomain patterns such as `https://*.vercel.app` and `https://*.onrender.com`; never bare `*` or `.*`).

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
2. **Authentication, Session Isolation & Non-Blocking AI Execution:**
   * Strict Firebase ID token verification via `firebase_admin.auth.verify_id_token` with zero unsigned JWT fallback on verification failure or in `production`. Session ownership boundaries isolate `/api/v1/analyses`, `/api/v1/personalize`, and MongoDB `/api/v1/feedback` across callers, while users can delete private scans via `DELETE /api/v1/analyses/{id}`.
   * All Gemini streaming, tool-calling, personalization, and RAG endpoints execute asynchronously via `client.aio` or `asyncio.to_thread` offloading so the FastAPI event loop never blocks, and RAG retrieval maintains dual-space (512d offline + lazily cached 768d `text-embedding-004`) vectors with automatic 512d full-corpus fallback.
3. **Ephemeral Image Storage, Decompression-Bomb Guard & Input Sanitization:**
   * Uploaded packaging photos are processed in memory buffer streams with immediate lifecycle cleanup post-analysis to prevent medical data accumulation.
   * Strict filetype verification checking magic byte headers (`image/jpeg`, `image/png`, `image/webp`) plus a $25\text{ MP}$ (`25,000,000` pixel) pre-decode cap preventing decompression bombs from exhausting Render's 512MB RAM ceiling, and maximum upload payload enforced at $15\text{ MB}$.
4. **CORS Lockdown, Security Headers, Rate Limiting & Error Hygiene:**
   * `CORSMiddleware` enforces exact `settings.CORS_ORIGINS` entries and anchored subdomain regexes only, wrapping all responses (including 500s).
   * Audit middleware attaches `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=()`, `X-XSS-Protection: 0`, and production `Strict-Transport-Security`, alongside sanitized `ERR_INTERNAL_SERVER_ERROR` 500 responses.
   * Bounded in-memory `SlidingWindowRateLimiter` protects `/analyses`, `/personalize/*`, and `/feedback` write routes (`429 ERR_RATE_LIMIT_EXCEEDED` with `Retry-After` and `X-RateLimit-*` headers). All network transit enforced over TLS 1.3.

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
