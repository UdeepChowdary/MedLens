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
        +int min_dimension
        +validate_resolution(image: np.ndarray) bool
        +compute_blur_variance(image: np.ndarray) float
        +deskew_perspective(image: np.ndarray) np.ndarray
        +adaptive_binarize(image: np.ndarray) np.ndarray
        +process(image_bytes: bytes) PreprocessResult
    }

    class BaseOCRDispatcher {
        <<abstract>>
        +extract_text(image_array: np.ndarray) OCRResult
    }

    class PaddleOCREngine {
        -PaddleOCR _ocr
        +extract_text(image_array: np.ndarray) OCRResult
    }

    class TesseractOCREngine {
        -string tesseract_cmd
        +extract_text(image_array: np.ndarray) OCRResult
    }

    class SaltExtractionEngine {
        -dict salt_regex_patterns
        -dict excipient_lexicon
        +extract_entities(raw_lines: List~string~) ExtractionResult
        +normalize_to_inn(raw_salt_name: string) INNMappingResult
        +separate_excipients(tokens: List~string~) Tuple~List, List~
    }

    class MonographService {
        -AsyncSession db_session
        -httpx.AsyncClient http_client
        +get_local_monograph(canonical_inn: string) Monograph
        +fetch_openfda_label(substance_name: string) dict
        +fetch_pubchem_cid(compound_name: string) int
        +ground_and_verify(salts: List~ActiveSalt~) GroundedMonographReport
    }

    class PersonalizationService {
        -GeminiClient gemini_client
        +evaluate_safety(profile: UserProfile, salts: List~ActiveSalt~) SafetyConsultation
        +check_drug_interactions(new_salt: string, current_drugs: List~string~) List~InteractionAlert~
    }

    BaseOCRDispatcher <|-- PaddleOCREngine
    BaseOCRDispatcher <|-- TesseractOCREngine
    ImagePreprocessor ..> BaseOCRDispatcher : feeds
    BaseOCRDispatcher ..> SaltExtractionEngine : tokens
    SaltExtractionEngine ..> MonographService : canonical salts
    MonographService ..> PersonalizationService : grounded context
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

```sql
-- Analyses Table: Master record for every packaging scan
CREATE TABLE analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id VARCHAR(128) NULL,
    image_path VARCHAR(512) NOT NULL,
    image_hash VARCHAR(64) NOT NULL,
    detected_brand_name VARCHAR(255) NULL,
    manufacturer VARCHAR(255) NULL,
    confidence_score FLOAT NOT NULL DEFAULT 0.0,
    status VARCHAR(32) NOT NULL DEFAULT 'completed',
    raw_ocr_text TEXT NULL,
    clinical_summary TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_analyses_user_id ON analyses(user_id);
CREATE INDEX idx_analyses_image_hash ON analyses(image_hash);

-- Analysis Salts Table: Extracted Active Pharmaceutical Ingredients (APIs)
CREATE TABLE analysis_salts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    analysis_id INTEGER NOT NULL,
    salt_name VARCHAR(255) NOT NULL,
    canonical_inn VARCHAR(255) NOT NULL,
    strength_value FLOAT NOT NULL,
    strength_unit VARCHAR(32) NOT NULL,
    pharmacopeial_standard VARCHAR(16) DEFAULT 'IP',
    therapeutic_category VARCHAR(128) NULL,
    confidence FLOAT NOT NULL DEFAULT 1.0,
    FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
);

CREATE INDEX idx_salts_analysis_id ON analysis_salts(analysis_id);
CREATE INDEX idx_salts_canonical_inn ON analysis_salts(canonical_inn);

-- Monographs Table: Canonical Clinical Grounding Knowledge Base
CREATE TABLE monographs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    salt_name VARCHAR(255) NOT NULL UNIQUE,
    canonical_inn VARCHAR(255) NOT NULL,
    cas_number VARCHAR(64) NULL,
    pubchem_cid INTEGER NULL,
    indications TEXT NOT NULL,
    contraindications TEXT NOT NULL,
    dosage_guidelines TEXT NOT NULL,
    side_effects TEXT NOT NULL,
    source_standard VARCHAR(32) DEFAULT 'Indian Pharmacopoeia'
);

CREATE UNIQUE INDEX idx_monographs_salt_name ON monographs(salt_name);

-- User Profiles Table: Patient medical conditions for personalization
CREATE TABLE user_profiles (
    user_id VARCHAR(128) PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    age INTEGER NULL,
    gender VARCHAR(32) NULL,
    is_pregnant BOOLEAN DEFAULT 0,
    is_lactating BOOLEAN DEFAULT 0,
    conditions TEXT DEFAULT '[]', -- JSON string array: ["CKD", "Hypertension"]
    allergies TEXT DEFAULT '[]',  -- JSON string array: ["Penicillin", "NSAIDs"]
    current_medications TEXT DEFAULT '[]', -- JSON string array: ["Metformin 500mg"]
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

---

## 5. API Endpoint Specifications & OpenAPI Contracts

### 5.1 Endpoint: `POST /api/v1/analyses/scan`
* **Purpose:** Upload medicine package image, execute full analysis pipeline, and return verification report.
* **Content-Type:** `multipart/form-data`
* **Request Parameters:**
  * `file`: Binary file stream (image formats `.jpg`, `.jpeg`, `.png`, `.webp`, max $15\text{ MB}$).
  * `user_id`: Optional string identifying the authenticated patient.

#### Response Payload (`200 OK` Application/JSON):
```json
{
  "id": 104,
  "detected_brand_name": "Dolo 650",
  "manufacturer": "Micro Labs Ltd.",
  "confidence_score": 0.94,
  "status": "completed",
  "raw_ocr_text": "Dolo 650\nEach tablet contains:\nParacetamol IP 650mg\nExcipients q.s.",
  "active_salts": [
    {
      "salt_name": "Paracetamol",
      "canonical_inn": "Paracetamol",
      "strength_value": 650.0,
      "strength_unit": "mg",
      "pharmacopeial_standard": "IP",
      "therapeutic_category": "Analgesic & Antipyretic",
      "confidence": 0.98
    }
  ],
  "excipients": [
    "Microcrystalline Cellulose",
    "Magnesium Stearate",
    "Povidone"
  ],
  "clinical_summary": {
    "indications": "Relief of mild to moderate pain and pyrexia (fever).",
    "safe_usage": "Adult dose: 1 tablet every 4 to 6 hours as required. Do not exceed 4 tablets in 24 hours.",
    "warnings": "Liver toxicity warning: Overdose may cause severe liver damage.",
    "contraindications": "Hypersensitivity to paracetamol; severe active hepatic impairment."
  },
  "created_at": "2026-11-05T06:15:00Z"
}
```

### 5.2 Endpoint: `POST /api/v1/personalization/analyze`
* **Purpose:** Evaluates safety and flags contraindications against user health profile.
* **Content-Type:** `application/json`

#### Request Payload:
```json
{
  "user_profile": {
    "age": 58,
    "gender": "Female",
    "is_pregnant": false,
    "conditions": ["Chronic Kidney Disease (Stage 3)", "Peptic Ulcer"],
    "allergies": ["Aspirin", "Ibuprofen"],
    "current_medications": ["Amlodipine 5mg", "Pantoprazole 40mg"]
  },
  "detected_salts": [
    {
      "salt_name": "Ibuprofen",
      "strength": "400 mg"
    }
  ]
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
| `POST` | `/api/v1/analyses` | Optical scan pipeline & spatial OCR | [Section 5.1](#51-endpoint-post-apiv1analyses) |
| `POST` | `/api/v1/analyses/text` | Multimodal manual text search fallback | [Section 5.3](#53-endpoint-post-apiv1analysestext) |
| `DELETE` | `/api/v1/analyses/{analysis_id}` | Session-scoped scan deletion (`204 No Content`, cascaded cleanup) | [Section 5.1](#51-endpoint-post-apiv1analyses) |
| `POST` | `/api/v1/personalize` | Structured JSON clinical risk evaluation (W1) | [Section 5.2](#52-endpoint-post-apiv1personalize) |
| `POST` | `/api/v1/personalize/verify-key` | Live validation of user BYOK Gemini API key | [Section 12.4](#12-streaming-ai-architecture--server-sent-events-kalvium-week-2-streaming-responses) |
| `POST` | `/api/v1/personalize/chat/stream` | Word-by-word Server-Sent Events (SSE) (W2) | [Section 12](#12-streaming-ai-architecture--server-sent-events-kalvium-week-2-streaming-responses) |
| `POST` | `/api/v1/personalize/agent/query` | Gemini autonomous database tool calling (W3) | [Section 13](#13-autonomous-function-calling--tool-use-architecture-kalvium-week-3-tool-use) |
| `POST` | `/api/v1/personalize/rag/query` | In-memory cosine vector store & monograph RAG (W4) | [Section 14](#14-clinical-vector-store--retrieval-augmented-generation-rag-architecture-kalvium-week-4-rag) |
| `POST/GET/PUT/DELETE` | `/api/v1/feedback` | MongoDB NoSQL asynchronous CRUD operations | [Section 9](#9-nosql-document-storage--mongodb-crud-layer-kalvium-nosql) |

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
# app/core/exceptions.py
from fastapi import HTTPException, status

class MedLensException(HTTPException):
    def __init__(self, code: str, message: str, status_code: int = status.HTTP_400_BAD_REQUEST):
        super().__init__(status_code=status_code, detail={"code": code, "message": message})

class ImageTooBlurryException(MedLensException):
    def __init__(self, variance: float):
        super().__init__(
            code="ERR_IMAGE_BLURRY",
            message=f"Image clarity is insufficient (Laplacian variance: {variance:.1f} < 100.0). Please hold steady and recapture in brighter light.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY
        )

class NoPackagingTextFoundException(MedLensException):
    def __init__(self):
        super().__init__(
            code="ERR_OCR_NO_TEXT",
            message="No legible text or pharmaceutical composition markings were detected in the frame.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY
        )

class UnsupportedImageFormatException(MedLensException):
    def __init__(self, mime_type: str):
        super().__init__(
            code="ERR_UNSUPPORTED_FORMAT",
            message=f"File MIME type '{mime_type}' is unsupported. Only JPEG, PNG, and WebP images are permitted.",
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
        )
```

---

## 8. Test Strategy & Verification Suites

### 8.1 Automated Unit & Integration Testing (207 Tests Across 28 Suites)
MedLens maintains 100% automated test coverage across all image processing, OCR adapters, INN normalization, multi-salt queries, and REST endpoints:
* **Test Runner:** `pytest` with `pytest-asyncio` plugin.
* **Test Fixtures:**
  * In-memory async SQLite database (`sqlite+aiosqlite:///:memory:`).
  * Mocked OpenCV test arrays (sharp contrast grid vs. blurred Gaussian noise).
  * Mocked HTTP responses for openFDA and PubChem endpoints.

```python
# backend/tests/test_image_preprocessing.py
import pytest
import numpy as np
from app.services.image.preprocessor import ImagePreprocessor

def test_laplacian_blur_detection_sharp():
    # Synthetic sharp image: checkerboard pattern
    sharp_img = np.zeros((400, 400), dtype=np.uint8)
    sharp_img[::20, :] = 255
    sharp_img[:, ::20] = 255
    preprocessor = ImagePreprocessor()
    variance = preprocessor.compute_blur_variance(sharp_img)
    assert variance > 100.0, f"Expected sharp variance > 100, got {variance}"

def test_laplacian_blur_detection_blurred():
    # Synthetic blurred image: uniform constant value
    blurred_img = np.ones((400, 400), dtype=np.uint8) * 128
    preprocessor = ImagePreprocessor()
    variance = preprocessor.compute_blur_variance(blurred_img)
    assert variance < 10.0, f"Expected blurred variance < 10, got {variance}"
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

## 10. Custom Middleware & Request Performance Tracking (Kalvium: Middleware)

MedLens registers custom HTTP middleware in `app.main:create_application()`:

```python
@app.middleware("http")
async def request_performance_and_audit_middleware(request: Request, call_next):
    """Measures request duration, attaches audit headers, and enforces security headers."""
    import time
    start_time = time.perf_counter()
    response = await call_next(request)
    process_time_ms = (time.perf_counter() - start_time) * 1000.0
    response.headers["X-Process-Time-Ms"] = f"{process_time_ms:.2f}"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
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
│ `ClinicalVectorStore` (In-Memory Float32 Matrix)       │
│  - Storage Footprint: <2MB RAM                         │
│  - Dimension-Isolated Cosine Similarity (L2-normed)    │
│  - Full-Corpus 512d Fallback on Partial Online Errors  │
│    cos(θ) = (u · v) / (||u|| * ||v||)                  │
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
- **Endpoint:** `POST /api/v1/personalize/rag/query`
- **Request Body (`RAGQueryRequest`):**
  - `query` (str): Patient clinical inquiry (e.g., *"What is the maximum daily dosage of paracetamol for adults?"*).
  - `top_k` (int, default 3): Number of semantic passages to retrieve.
  - `min_similarity` (float, default 0.1): Relevance cutoff threshold.
  - `api_key` (optional str): Optional BYOK Gemini key for online `text-embedding-004` and generation.
- **Response Body (`RAGQueryResponse`):**
  - `query` (str): Original query echo.
  - `answer` (str): Clinical response synthesized from retrieved context with citation anchors.
  - `retrieved_chunks` (List[`RetrievedChunkSchema`]): Ranked passages with `chunk_id`, `medicine_name`, `source`, `section`, `snippet`, and `similarity_score`.
  - `model_used` (str): Embedding/generation model identifier.
