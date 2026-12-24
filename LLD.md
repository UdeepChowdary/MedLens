# Low-Level Design (LLD) Document

## Project: MedLens
**Tagline:** Scan. Understand. Verify.  
**System Classification:** Micro-Level Software Engineering Specification & Class Blueprint  
**Document Status:** Approved & Production-Ready  
**Version:** 2.0.0  
**Target Runtime:** Python 3.11/3.12 (FastAPI Async) / TypeScript (Next.js 16 + React 19)  
**Author:** MedLens Software Engineering Team  

---

## 1. Introduction & Implementation Principles

### 1.1 Purpose of this Document
The **MedLens Low-Level Design (LLD)** provides a granular, class-by-class, and function-by-function technical specification. It documents exact class diagrams, mathematical equations, database DDL schemas, Pydantic validation models, OpenAPI endpoint contracts, algorithmic pseudocode, state machines, and unit testing suites.

### 1.2 Core Coding Standards & Engineering Principles
* **Type Safety & Strict Validation:** Full typing across both tiers using Python `typing` with **Pydantic v2** models on the backend and strict **TypeScript 5+** interfaces on the frontend.
* **Asynchronous Non-Blocking Execution:** All I/O operations (file ingestion, OCR invocation, external API HTTP calls with `httpx.AsyncClient`, and database queries via `SQLAlchemy.ext.asyncio`) run inside the Python `asyncio` event loop.
* **Separation of Concerns (Clean Architecture):**
  * `app.models`: Database ORM entity models.
  * `app.schemas`: Pydantic request/response validation schemas.
  * `app.services`: Pure domain business logic and algorithms.
  * `app.api.v1`: HTTP route handlers and serialization controllers.

---

## 2. Detailed Object-Oriented Class Diagrams

```mermaid
classDiagram
    class ImagePreprocessor {
        +float blur_threshold
        +int max_pixels
        +validate_and_decode(image_bytes: bytes) ImageDiagnostics
        +compute_blur_variance(image: np.ndarray) float
        +preprocess(image_bytes: bytes) PreprocessResult
    }

    class OCRDispatcher {
        -dict _engines
        -list _preference_order
        +extract_text(image: np.ndarray) OCRResult
        +prewarm() List~string~
        +get_available_engines() List~string~
    }

    class BaseOCREngine {
        <<abstract>>
        +extract(image: np.ndarray) OCRResult
    }

    class TesseractOCREngine {
        +is_available() bool
        -_run_tesseract_pass(pil_image, psm, timeout)
        -_downscale_for_retry(pil_image, max_dim=1024)
        +extract_text(image_bytes, pil_image, fallback_pil_image) OCRResult
    }

    class PaddleOCREngine {
        -PaddleOCR _ocr_instance
        +is_available() bool
        +extract(image: np.ndarray) OCRResult
    }

    class RuleBasedExtractor {
        +extract(raw_text: str) RuleExtractionResult
    }

    class AnalysisPipelineService {
        -AsyncSession session
        +process_image(image_bytes: bytes) AnalysisResponse
        +process_text(query: str) AnalysisResponse
        +reverify_analysis(record: Analysis, payload: AnalysisConfirmRequest) AnalysisResponse
    }

    class PersonalizationService {
        +evaluate_safety(req: PersonalizeRequest) PersonalizeResponse
        +stream_chat_response(req: ChatStreamRequest) AsyncGenerator
    }

    class ClinicalRAGService {
        +aquery_rag(req: RAGQueryRequest, db_session: AsyncSession) RAGQueryResponse
    }

    BaseOCREngine <|-- TesseractOCREngine
    BaseOCREngine <|-- PaddleOCREngine
    OCRDispatcher o-- BaseOCREngine : dispatches
    ImagePreprocessor ..> OCRDispatcher : feeds
    OCRDispatcher ..> RuleBasedExtractor : raw text
    RuleBasedExtractor ..> AnalysisPipelineService : salts + EXP/Batch/Schedule
    AnalysisPipelineService ..> PersonalizationService : grounded salts
    ClinicalRAGService ..> PersonalizationService : hybrid BM25+cosine context
```

---

## 3. Mathematical Formulations & Algorithmic Specifications

### 3.1 Preprocessing: Laplacian Blur Variance & Image Diagnostics
To prevent executing computationally expensive OCR models on out-of-focus photographs, the image is converted to a single-channel 8-bit grayscale matrix $I(x,y)$. The 2D discrete Laplacian operator $\nabla^2 I$ is computed using a $3 \times 3$ second-derivative kernel:
$$K_L = \begin{bmatrix} 0 & 1 & 0 \\ 1 & -4 & 1 \\ 0 & 1 & 0 \end{bmatrix}$$

The Laplacian variance $\sigma_L^2$ measures high-frequency edge transition density:
$$\sigma_L^2 = \frac{1}{M \cdot N} \sum_{x=0}^{M-1} \sum_{y=0}^{N-1} \left( \nabla^2 I(x,y) - \mu_L \right)^2, \quad \text{where } \mu_L = \frac{1}{M \cdot N}\sum_{x,y}\nabla^2 I(x,y)$$

* **Decision Boundary:**
  $$\text{Status} = \begin{cases} \text{ACCEPTED}, & \text{if } \sigma_L^2 \ge 100.0 \\ \text{REJECTED } (\texttt{ERR\_IMAGE\_BLURRY}), & \text{if } \sigma_L^2 < 100.0 \end{cases}$$

### 3.2 INN Normalization: Normalized Levenshtein Distance
Active drug salts are frequently misspelled by OCR or stylized on packaging. MedLens matches candidate tokens $s_1$ against canonical pharmacopeial dictionary entries $s_2$ using normalized edit distance:
$$\text{Sim}(s_1, s_2) = 1.0 - \frac{\text{Levenshtein}(s_1, s_2)}{\max(\text{len}(s_1), \text{len}(s_2))}$$

* If $\text{Sim}(s_1, s_2) \ge 0.85$, the candidate is mapped to the canonical International Nonproprietary Name (INN).

### 3.3 Multidimensional Confidence Scoring Formulation
The overall verification confidence score $C \in [0.0, 1.0]$ is a weighted linear combination of four decoupled verification dimensions:
$$C = w_1 C_{\text{diag}} + w_2 C_{\text{ocr}} + w_3 C_{\text{salt}} + w_4 C_{\text{mono}}$$

Where:
* $C_{\text{diag}} = \min(1.0, \sigma_L^2 / 500.0)$: Visual edge clarity score.
* $C_{\text{ocr}} = \frac{1}{K}\sum_{i=1}^K \text{conf}(t_i)$: Average token detection confidence from OCR bounding boxes.
* $C_{\text{salt}} \in \{0.5, 0.85, 1.0\}$: Salt normalization certainty (Exact match = $1.0$, Fuzzy match = $0.85$, Regex fallback = $0.5$).
* $C_{\text{mono}} \in \{0.0, 0.7, 1.0\}$: External grounding validity ($1.0$ if present in openFDA and IP, $0.7$ if in local DB only, $0.0$ if ungrounded).
* **Weights:** $w_1 = 0.15, \quad w_2 = 0.25, \quad w_3 = 0.35, \quad w_4 = 0.25$ ($\sum w_i = 1.0$).

---

## 4. Complete Database DDL & Schema Data Dictionary

Managed via SQLAlchemy 2.0 Async ORM (`app/models/`) and Alembic migrations (`001_initial_relational_schema.py`, `002_sync_schema_with_models.py`, `003_scale_telemetry_embeddings.py`, protected by PostgreSQL `pg_advisory_lock(87439201)`):

```sql
-- Master Analyses Table (UUID primary key, session/UID scoped)
CREATE TABLE analyses (
    id VARCHAR(36) PRIMARY KEY,
    session_id VARCHAR(128) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'unable_to_verify',
    image_sha256 VARCHAR(64) NOT NULL,
    processing_time_ms INTEGER NOT NULL DEFAULT 0,
    confidence_aggregate FLOAT NOT NULL DEFAULT 0.0,
    model_version VARCHAR(64) NULL,
    report_json TEXT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ix_analyses_session_id ON analyses(session_id);
CREATE INDEX ix_analyses_image_sha256 ON analyses(image_sha256);

-- Extracted OCR/Rule Entities Table
CREATE TABLE extracted_entities (
    id SERIAL PRIMARY KEY,
    analysis_id VARCHAR(36) NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
    entity_type VARCHAR(32) NOT NULL,
    raw_text VARCHAR(255) NOT NULL,
    normalized_candidate VARCHAR(255) NULL,
    confidence FLOAT NOT NULL DEFAULT 0.0
);

-- Canonical Products & Active Ingredients (14 ORM tables total)
CREATE TABLE ingredients (
    id VARCHAR(36) PRIMARY KEY,
    canonical_name VARCHAR(255) NOT NULL UNIQUE,
    chemical_class VARCHAR(255) NULL
);

CREATE TABLE products (
    id VARCHAR(36) PRIMARY KEY,
    brand_name VARCHAR(255) NOT NULL,
    manufacturer VARCHAR(255) NULL,
    dosage_form VARCHAR(100) NOT NULL,
    route VARCHAR(50) NOT NULL DEFAULT 'Oral',
    release_type VARCHAR(50) NOT NULL DEFAULT 'Immediate Release',
    country_code VARCHAR(10) NOT NULL DEFAULT 'IN',
    status VARCHAR(50) NOT NULL DEFAULT 'approved',
    is_curated BOOLEAN NOT NULL DEFAULT true
);
-- Migration 006: CREATE EXTENSION IF NOT EXISTS pg_trgm;
-- CREATE INDEX ix_products_brand_trgm ON products USING gin (brand_name gin_trgm_ops);

-- SQL Feedback Fallback (FEEDBACK_STORAGE_BACKEND=sql|auto)
CREATE TABLE feedback_records (
    id VARCHAR(36) PRIMARY KEY,
    session_id VARCHAR(128) NOT NULL,
    analysis_id VARCHAR(64) NOT NULL,
    medicine_name VARCHAR(255) NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL,
    category VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- Persistent RAG Vector Embeddings (Migration 003)
CREATE TABLE monograph_embeddings (
    id VARCHAR(36) PRIMARY KEY,
    ingredient_id VARCHAR(36) NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    medicine_name VARCHAR(255) NOT NULL,
    section VARCHAR(128) NOT NULL,
    content_hash VARCHAR(64) NOT NULL UNIQUE,
    embedding_model VARCHAR(64) NOT NULL,
    embedding_json TEXT NOT NULL
);
```

Full 14-table ORM set: `analyses`, `extracted_entities`, `analysis_sources`, `sources`, `products`, `product_ingredients`, `ingredients`, `ingredient_aliases`, `clinical_information`, `drug_interactions`, `external_reference_cache`, `feedback_records`, `model_versions`, and `monograph_embeddings`.

---

## 5. API Endpoint Specifications & OpenAPI Contracts

### 5.1 Endpoint: `POST /api/v1/analyses` (`?async_mode=true` or sync) & `PATCH /api/v1/analyses/{analysis_id}/confirm`
* **Purpose:** Upload medicine package image, execute full analysis pipeline (synchronously returning `200 OK AnalysisResponse`, or asynchronously returning `202 Accepted AnalysisCreateResponse` with SSE progress on `/analyses/{id}/stream`), and support inline salt/strength re-verification (`PATCH /confirm`).
* **Content-Type:** `multipart/form-data` (`file`: `.jpg`, `.jpeg`, `.png`, `.webp`, max $15\text{ MB}$, max $25\text{ MP}$) + `X-Session-ID` or `Authorization: Bearer <firebase_jwt>`.

#### Response Payload (`200 OK` `AnalysisResponse` on `GET /api/v1/analyses/{id}` or sync `POST`):
```json
{
  "analysis_id": "a06bd945-5057-467c-8cf4-e2d9982b8489",
  "status": "verified",
  "processing_time_ms": 940,
  "confidence": {
    "ocr_quality": 0.92,
    "extraction_quality": 0.95,
    "identity_confidence": 0.96,
    "evidence_coverage": 0.95
  },
  "product": {
    "id": "prod-dolo-650",
    "detected_name": "Dolo 650",
    "dosage_form": "Tablet",
    "manufacturer": "Micro Labs Ltd.",
    "is_verified": true,
    "batch_number": "DL650B",
    "expiry_date": "08/2027",
    "regulatory_schedule": "Schedule H",
    "is_expired": false
  },
  "batch_number": "DL650B",
  "expiry_date": "08/2027",
  "regulatory_schedule": "Schedule H",
  "is_expired": false,
  "active_ingredients": [
    {
      "canonical_name": "Paracetamol",
      "raw_label_text": "Paracetamol IP 650 mg",
      "strength": { "raw_text": "650 mg", "numeric_value": 650.0, "unit": "mg", "basis": "per tablet" },
      "role": "active",
      "confidence": 0.98
    }
  ],
  "safety_profile": {
    "purpose_summary": "Fever and mild to moderate pain relief.",
    "precautions": ["Do not exceed 4000 mg/day adult Paracetamol dose."],
    "contraindications": ["Severe active hepatic impairment."],
    "adverse_effects": ["Rare hypersensitivity rash"]
  }
}
```

### 5.2 Endpoint: `POST /api/v1/personalize`
* **Purpose:** Evaluates safety and flags contraindications against user health profile.
* **Content-Type:** `application/json`

#### Request Payload (`PersonalizeRequest`):
```json
{
  "product_name": "Combiflam",
  "active_ingredients": ["Ibuprofen", "Paracetamol"],
  "dosages": ["400 mg", "325 mg"],
  "user_allergies": ["Aspirin", "Ibuprofen"],
  "user_conditions": ["Chronic Kidney Disease (Stage 3)", "Peptic Ulcer"],
  "current_medications": ["Amlodipine 5mg", "Pantoprazole 40mg"]
}
```

#### Response Payload (`200 OK`):
```json
{
  "overall_safety_status": "CRITICAL_WARNING",
  "alerts": [
    {
      "severity": "CRITICAL",
      "category": "ALLERGY_CONTRAINDICATION",
      "title": "Severe Allergy Conflict",
      "description": "Patient has a documented allergy to Ibuprofen. Administration risks acute anaphylaxis or severe bronchospasm."
    },
    {
      "severity": "HIGH",
      "category": "DISEASE_CONTRAINDICATION",
      "title": "Renal Risk with Chronic Kidney Disease",
      "description": "NSAIDs inhibit renal prostaglandins, precipitating acute decompensation in pre-existing CKD."
    }
  ],
  "doctor_consultation_advised": true
}
```

### 5.3 Endpoint: `POST /api/v1/analyses/text`
* **Purpose:** Manual text search lookup fallback for damaged, cut, crumpled, or half-used tablet blister packs.
* **Content-Type:** `application/json`
* **Status Code:** `201 Created`

#### Request Payload (`TextAnalysisRequest`):
```json
{
  "query": "Zerodol-SP"
}
```

#### Response Payload (`201 Created`):
```json
{
  "analysis_id": "a06bd945-5057-467c-8cf4-e2d9982b8489",
  "status": "completed"
}
```

#### Internal Processing Flow:
1. Calls `AnalysisPipelineService.process_text(text_query="Zerodol-SP", analysis_id=...)`.
2. Queries `ProductRepository` and traverses `ProductIngredient` relations to resolve all active components (`Aceclofenac 100 mg`, `Paracetamol 325 mg`, `Serratiopeptidase 15 mg`).
3. Normalizes through 3-tier canonical `INNNormalizer`.
4. Attaches official monographs from `ClinicalInformation` and flags pairwise interactions via `InteractionRepository`.
5. Sets `confidence.ocr_quality = 1.0` (zero OCR distortion) and commits analysis record to database.
6. Report immediately retrievable via `GET /api/v1/analyses/{analysis_id}`.

### 5.4 Specialized Endpoint Architecture & Cross-Reference Mapping
| HTTP Verb | Path | Subsystem / Competency | Detailed Specification |
|---|---|---|---|
| `GET` | `/api/v1/health` & `/health/ready` | Liveness `SELECT 1` & deep DB/OCR/RAG/Redis readiness probe | `app/api/v1/endpoints/health.py` |
| `POST` | `/api/v1/analyses` (`?async_mode=true`) | Optical scan pipeline, spatial OCR & async job queue (`202` / `200`) | [Section 5.1](#51-endpoint-post-apiv1analyses-async_modetrue-or-sync--patch-apiv1analysesanalysis_idconfirm) |
| `GET` | `/api/v1/analyses/{id}/status` & `/stream` | Async scan stage polling & Server-Sent Events progress stream | `app/api/v1/endpoints/analyses.py` |
| `PATCH` | `/api/v1/analyses/{analysis_id}/confirm` | Inline salt/strength re-verification (`AnalysisConfirmRequest`) | `app/api/v1/endpoints/analyses.py` |
| `POST` | `/api/v1/analyses/text` | Multimodal manual text search fallback (`201 Created`) | [Section 5.3](#53-endpoint-post-apiv1analysestext) |
| `DELETE` | `/api/v1/analyses/{analysis_id}` | Session-scoped scan deletion (`204 No Content`, cascaded cleanup) | `app/api/v1/endpoints/analyses.py` |
| `POST` | `/api/v1/auth/revoke` | Firebase UID JWT revocation (`{"status": "revoked", "revoked": true}`) | `app/api/v1/endpoints/auth.py` |
| `DELETE` | `/api/v1/account/data` | Caller-owned scan & feedback wipe + Firebase JWT auto-revocation | `app/api/v1/endpoints/account.py` |
| `POST` | `/api/v1/personalize` | Structured JSON clinical risk evaluation (W1) | [Section 5.2](#52-endpoint-post-apiv1personalize) |
| `POST` | `/api/v1/personalize/verify-key` | Live validation of user BYOK Gemini API key | `app/api/v1/endpoints/personalization.py` |
| `POST` | `/api/v1/personalize/chat/stream` | Word-by-word Server-Sent Events (SSE) (W2) | [Section 12](#12-streaming-ai-architecture--server-sent-events-kalvium-week-2-streaming-responses) |
| `POST` | `/api/v1/personalize/agent/query` | Gemini autonomous database tool calling (W3) | [Section 13](#13-autonomous-function-calling--tool-use-architecture-kalvium-week-3-tool-use) |
| `POST` | `/api/v1/personalize/rag/query` | Hybrid BM25 + Cosine RAG (`512d`/`768d`) & clinical synonyms (W4) | [Section 14](#14-clinical-vector-store--retrieval-augmented-generation-rag-architecture-kalvium-week-4-rag) |
| `POST/GET/PUT/DELETE` | `/api/v1/feedback` | SQL (`feedback_records`) / MongoDB (`scan_feedback`) CRUD | [Section 9](#9-nosql-document-storage--mongodb-crud-layer-kalvium-nosql) |

---

## 6. Pipeline State Machine

```mermaid
stateDiagram-v2
    [*] --> INTAKE: Upload image via HTTP POST
    INTAKE --> PREPROCESSING: Check resolution & format
    
    state PREPROCESSING {
        [*] --> BLUR_CHECK: Compute Laplacian Variance
        BLUR_CHECK --> REJECTED: Variance < 100.0
        BLUR_CHECK --> DESKEWING: Variance >= 100.0
        DESKEWING --> BINARIZATION: Otsu adaptive threshold
    }

    REJECTED --> [*]: Return 422 (ERR_IMAGE_BLURRY)
    PREPROCESSING --> OCR_DISPATCH: Clean grayscale array

    state OCR_DISPATCH {
        [*] --> PADDLE_OCR: Run primary detector
        PADDLE_OCR --> TESSERACT_FALLBACK: Timeout / Empty tokens
        PADDLE_OCR --> TOKEN_PARSER: Tokens found
        TESSERACT_FALLBACK --> TOKEN_PARSER: Fallback tokens
    }

    OCR_DISPATCH --> SALT_NORMALIZATION: Line strings
    
    state SALT_NORMALIZATION {
        [*] --> EXTRACT_ENTITIES: Regex salt & dosage patterns
        EXTRACT_ENTITIES --> INN_MAPPING: Levenshtein distance check
        INN_MAPPING --> SEPARATE_EXCIPIENTS: Identify inactive fillers
    }

    SALT_NORMALIZATION --> MONOGRAPH_GROUNDING: Canonical INN list
    
    state MONOGRAPH_GROUNDING {
        [*] --> LOCAL_DB: Query internal IP monographs
        LOCAL_DB --> OPENFDA_RAG: Query openFDA REST API
        OPENFDA_RAG --> SYNTHESIZE_REPORT: Constrained Gemini Prompt (Temp 0.0)
    }

    MONOGRAPH_GROUNDING --> CONFIDENCE_SCORING: Formulated report
    CONFIDENCE_SCORING --> PERSIST_DB: Commit transaction
    PERSIST_DB --> COMPLETED: Return JSON payload
    COMPLETED --> [*]
```

---

## 7. Standardized Error Catalog & Exception Hierarchy

* **Runtime Error Contract (`app/core/errors.py` & `app/main.py`):** All domain failures extend `MedLensException` and serialize via `ErrorResponse` (`error_code`, `message`, `details`, `timestamp`). Includes `RateLimitExceededError` (`429 Too Many Requests`, `ERR_RATE_LIMIT_EXCEEDED`, `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`), while unhandled exceptions return a sanitized `500` JSON payload (`ERR_INTERNAL_SERVER_ERROR`: `"An unexpected internal error occurred."`) with full CORS and security headers attached.

```python
# app/core/errors.py
class MedLensException(Exception):
    def __init__(self, error_code: str, message: str, status_code: int = 400, details: Optional[Dict[str, Any]] = None):
        self.error_code = error_code
        self.message = message
        self.status_code = status_code
        self.details = details or {}

class ImageValidationError(MedLensException):
    # Raised on unsupported MIME magic bytes, >15 MB file, >25 MP image, or Laplacian blur < threshold
    ...

class AnalysisNotFoundError(MedLensException):
    # HTTP 404 ERR_ANALYSIS_NOT_FOUND
    ...

class RateLimitExceededError(MedLensException):
    # HTTP 429 ERR_RATE_LIMIT_EXCEEDED (with Retry-After and X-RateLimit-* headers)
    ...
```

---

## 8. Test Strategy & Verification Suites

### 8.1 Automated Unit, Integration & E2E Testing
MedLens enforces continuous automated testing across **33 backend pytest modules**, **7 Vitest files**, and **4 Playwright + Axe specs**:
* **Backend Test Runner:** `pytest` with `pytest-asyncio` and custom markers (`ocr_real`, `postgres`, `slow` in `backend/pyproject.toml`):
  * Hermetic suite (`-m "not ocr_real and not postgres"`): **`247 passed, 5 deselected`** (covers `test_auth_access_control.py`, `test_async_jobs_and_privacy.py`, `test_analysis_pipeline.py`, `test_rag_pipeline.py`, `test_rule_extractor.py`, `test_preprocessor.py`, `test_rate_limit.py`, `test_health.py`).
  * Real OCR gate (`-m ocr_real`): **4 tests** in `test_ocr_real_eval.py` against `frontend/public/samples/` & `samples_ground_truth.json`.
  * PostgreSQL migration gate (`-m postgres`): `test_migrations_postgres.py` runs `alembic upgrade head` (`001`–`003`) + `command.check` zero-drift + seeded CRUD on `postgres:16` in CI.
* **Frontend Test Runners:** Vitest + Testing Library (`7 files, 22 tests passed`) and Playwright + `@axe-core/playwright` (`6 tests in 4 files` listed).

```python
# backend/tests/test_preprocessor.py (excerpt)
import numpy as np
from app.services.preprocessor import ImagePreprocessor

def test_laplacian_blur_detection_sharp():
    sharp_img = np.zeros((400, 400), dtype=np.uint8)
    sharp_img[::20, :] = 255
    sharp_img[:, ::20] = 255
    preprocessor = ImagePreprocessor()
    variance = preprocessor.compute_blur_variance(sharp_img)
    assert variance > 100.0
```

---

## 9. NoSQL Document Storage & MongoDB CRUD Layer (Kalvium: NoSQL)

### 9.1 Data Model & Collection Schema (`scan_feedback`)
Unstructured patient and pharmacist scan feedback, telemetry data, and verification ratings are stored in MongoDB:

```json
{
  "_id": "550e8400-e29b-41d4-a716-446655440000",
  "analysis_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "medicine_name": "Paracetamol 500mg",
  "rating": 5,
  "comment": "Accurate detection of active pharmaceutical salt.",
  "category": "accuracy",
  "is_verified_by_pharmacist": true,
  "status": "pending",
  "created_at": "2026-11-16T12:00:00Z",
  "updated_at": "2026-11-16T12:00:00Z"
}
```

### 9.2 Asynchronous CRUD Repository Implementation (`app.database.mongodb`)

```python
class MongoFeedbackRepository:
    """Encapsulates full NoSQL CRUD operations for MongoDB 'scan_feedback' collection."""

    COLLECTION_NAME = "scan_feedback"

    async def create(self, doc_data: Dict[str, Any]) -> Dict[str, Any]:
        """CRUD: CREATE - insert_one with UUID4 and UTC timestamp."""
        ...

    async def get_by_id(self, doc_id: str) -> Optional[Dict[str, Any]]:
        """CRUD: READ - find_one by document ID."""
        ...

    async def list_all(self, category: Optional[str] = None, skip: int = 0, limit: int = 50) -> List[Dict[str, Any]]:
        """CRUD: READ - find with category filtering, skip, and limit pagination."""
        ...

    async def update(self, doc_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """CRUD: UPDATE - update_one with $set and updated_at timestamp."""
        ...

    async def delete(self, doc_id: str) -> bool:
        """CRUD: DELETE - delete_one matching document."""
        ...
```

---

## 10. Custom Middleware, Security Headers & Rate Limiting (Kalvium: Middleware)

MedLens registers custom HTTP middleware in `app.main:create_application()` alongside `SlidingWindowRateLimiter` (in-memory or Redis-backed via `REDIS_URL`) and optional Sentry PII scrubbing (`init_sentry()` / `scrub_sentry_event()`):

```python
@app.middleware("http")
async def audit_and_security_headers_middleware(request: Request, call_next):
    """Assigns X-Request-ID, measures request duration, and enforces security headers."""
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    start_time = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Process-Time-Ms"] = f"{(time.perf_counter() - start_time) * 1000.0:.2f}"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=()"
    response.headers["X-XSS-Protection"] = "0"
    if settings.ENVIRONMENT.lower() == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response
```

---

## 11. Frontend JavaScript Architecture & Core Concepts (Kalvium: Frontend)

Located in `frontend/lib/js-concepts.ts`:

1. **Event Loop Mechanics:** Explains and implements Call Stack $\rightarrow$ Microtask Queue (`queueMicrotask`, Promises) $\rightarrow$ Macrotask Queue (`setTimeout`), providing `yieldToEventLoop()` to release main-thread time slices during camera processing.
2. **Hoisting Mechanics:** Details the difference between function declaration hoisting, `var` hoisting (`undefined`), and `let`/`const` block-scoping within the Temporal Dead Zone (TDZ).
3. **Promises vs Callbacks (Promisification):** Implements `promisifyFileReader(file: File): Promise<string>` to convert legacy callback-based `FileReader.onload` into modern async/await Promise chains.

---

## 12. Streaming AI Architecture & Server-Sent Events (Kalvium: Week 2 Streaming Responses)

MedLens implements real-time word-by-word streaming responses for the Live Clinical AI Consultant:

```
[Patient Inquires]
       │ (HTTP POST /api/v1/personalize/chat/stream)
       ▼
┌────────────────────────────────────────────────────────┐
│ FastAPI ASGI Handler                                   │
│ StreamingResponse(service.stream_chat_response(req))   │
│ Media Type: text/event-stream                          │
└────────────────────────────────────────────────────────┘
       │
       ├─────────────────────────────────┐
       ▼                                 ▼
┌──────────────────────────────┐  ┌──────────────────────────────┐
│ BYOK Gemini Streaming Client │  │ Clinical Offline Fallback    │
│ client.models.               │  │ Async generator streaming    │
│ generate_content_stream()    │  │ pharmacopeia monographs      │
└──────────────────────────────┘  └──────────────────────────────┘
       │                                 │
       └────────────────┬────────────────┘
                        │
                        ▼ (SSE Framing: "data: {\"chunk\": \"...\", \"done\": false}\n\n")
┌────────────────────────────────────────────────────────┐
│ Next.js Frontend Client (ReadableStream + TextDecoder) │
│ Updates React useState word-by-word with typing cursor │
└────────────────────────────────────────────────────────┘
```

1. **Protocol Selection:** Server-Sent Events (SSE) was selected over WebSockets due to unidirectional delivery semantics, native HTTP/2 multiplexing, zero handshake overhead, and resilience across mobile cellular networks.
2. **Backend Implementation:** `PersonalizationService.stream_chat_response()` yields SSE-formatted events (`data: {...}\n\n`) asynchronously.
3. **Frontend Implementation:** `frontend/lib/api.ts:streamChat()` uses `fetch()` with `response.body.getReader()`, decoding Uint8Array chunks via `TextDecoder` and triggering UI re-renders through `useState`.
4. **Resilience & Fallback:** Works in both live online BYOK mode (using `gemini-2.5-flash`) and offline/keyless mode using deterministic pharmacopeial monographs chunked with simulated token intervals.

---

## 13. Autonomous Function Calling & Tool Use Architecture (Kalvium: Week 3 Tool Use)

MedLens exposes executable Python database tools to Gemini via `types.FunctionDeclaration` schemas:

1. `search_medicine_database(query: str)`: Executes multi-table queries on `Product` and `Ingredient` tables to retrieve active chemical compositions, dosage forms, and manufacturers.
2. `check_drug_interaction(drug_a: str, drug_b: str)`: Detects duplicate therapy hazards (e.g. concurrent Paracetamol ingestion exceeding 4,000 mg/day) and queries pairwise pharmacological interactions from `drug_interactions`.
3. `get_monograph_safety(drug_or_salt: str)`: Retrieves section-level precautions, contraindications, and boxed warnings from `clinical_information`.

### Multi-Turn Tool Invocation Loop:
```
[User Inquiry] ──► Gemini 2.5 Flash
                         │ (Determines tool required)
                         ▼
             [FunctionCall: check_drug_interaction]
                         │
                         ▼
        [FastAPI Dispatches Local Python Tool]
        [Queries SQLite/Postgres ORM Relations]
                         │
                         ▼
             [FunctionResponse Payload] ──► Gemini 2.5 Flash
                                                  │
                                                  ▼
                                     [Synthesized Grounded Answer]
                                     [+ ToolCallTrace Badges on UI]
```


---

## 14. Clinical Vector Store & Retrieval-Augmented Generation (RAG) Architecture (Kalvium: Week 4 RAG)

Located in `backend/app/services/rag/`:

### 14.1 Vector Store Engine (`vector_store.py`)
To comply strictly with Render's 512MB RAM ceiling and avoid cold-start latency or out-of-memory SIGKILL kills caused by multi-gigabyte ML runtimes (e.g. FAISS, PyTorch, SentenceTransformers), MedLens implements a lightweight, zero-dependency in-memory vector store:

```
[Clinical Regulatory Monographs]
(Indian Pharmacopoeia, openFDA, PubChem)
             │
             ▼
[Passage Chunking: 500-800 chars / Section Boundaries]
             │
             ▼
┌────────────────────────────────────────────────────────┐
│ Dual-Space Embedding Pipeline                          │
│  - Online: Cached Gemini `text-embedding-004` (768d)   │
│  - Offline / Fallback: 512d Normalized N-Gram Hash     │
└────────────────────────────────────────────────────────┘
             │
             ▼
┌────────────────────────────────────────────────────────┐
│ `ClinicalVectorStore` + `BM25Index` (<5MB RAM)         │
│  - `BM25Index` (k1=1.5, b=0.75) + `CLINICAL_SYNONYMS`  │
│  - `search_hybrid`: 0.6 * cosine + 0.4 * norm_BM25     │
│  - Synced to `monograph_embeddings` SQL table (Mig 003)│
│  - Full-Corpus 512d Fallback on Partial Online Errors  │
└────────────────────────────────────────────────────────┘
             │
             ▼ (Top-K Semantic Ranking)
┌────────────────────────────────────────────────────────┐
│ Context Synthesis & Source Attribution                 │
│  - Prompts LLM with strict grounding instructions     │
│  - Emits inline bracketed citations ([Source 1])       │
│  - Returns full retrieved chunks & similarity scores   │
└────────────────────────────────────────────────────────┘
```

### 14.2 Mathematical Formulation of Vector Retrieval
Cosine similarity measures the angular cosine distance between query vector $\mathbf{q} \in \mathbb{R}^d$ and monograph chunk vector $\mathbf{c} \in \mathbb{R}^d$:

$$\text{similarity}(\mathbf{q}, \mathbf{c}) = \frac{\mathbf{q} \cdot \mathbf{c}}{\|\mathbf{q}\|_2 \|\mathbf{c}\|_2} = \frac{\sum_{i=1}^d q_i c_i}{\sqrt{\sum_{i=1}^d q_i^2} \sqrt{\sum_{i=1}^d c_i^2}}$$

Because all embeddings in `ClinicalVectorStore` are $L_2$-normalized upon storage ($\|\mathbf{c}\|_2 = 1$) and the query vector is normalized at query time ($\|\mathbf{q}\|_2 = 1$), the denominator equals $1$, simplifying the search to an inner dot product:

$$\text{similarity}(\mathbf{q}, \mathbf{c}) = \mathbf{q} \cdot \mathbf{c} = \sum_{i=1}^d q_i c_i$$

This allows top-$K$ search across thousands of monograph chunks to execute in $<5\text{ms}$ with zero external vector database infrastructure.

### 14.3 API & Schema Specifications
- **Endpoint:** `POST /api/v1/personalize/rag/query` (dispatches async `await rag_service.aquery_rag(request, db_session=db)` syncing persisted `monograph_embeddings` before retrieval)
- **Request Body (`RAGQueryRequest`):**
  - `query` (str): Patient clinical inquiry (e.g., *"What are hepatic injury risks for Paracetamol?"* — expanded via bidirectional `CLINICAL_SYNONYMS`).
  - `top_k` (int, default `3`): Number of semantic passages to retrieve.
  - `min_similarity` (float, default `0.15`): Relevance cutoff threshold (`0.15` offline / `0.25` online calibration).
  - `gemini_api_key` (optional str): Optional BYOK Gemini key for online `text-embedding-004` and generation.
- **Response Body (`RAGQueryResponse`):**
  - `query` (str): Original query echo.
  - `answer` (str): Clinical response synthesized from retrieved context with citation anchors.
  - `retrieved_chunks` (List[`RetrievedChunkSchema`]): Ranked passages with `chunk_id`, `medicine_name`, `source_name`, `section`, `text`, and `similarity_score`.
  - `model_used` (str): Embedding/generation model identifier (`offline-hybrid-bm25-ngram` or Gemini hybrid).
