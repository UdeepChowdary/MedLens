# Contributing to MedLens

Thank you for helping improve **MedLens** — our verification-first medicine composition analyzer and pharmaceutical safety platform. Because MedLens deals with clinical and medication safety information, contributions must uphold strict determinism, evidence provenance, and automated verification.

Please review our [Code of Conduct](CODE_OF_CONDUCT.md) and [Security Policy](SECURITY.md) before participating.

---

## Core Engineering & Safety Principles

Every change must preserve MedLens's five core guarantees:

1. **Zero-Mock Policy:** Production endpoints and evaluation paths must never silently fall back to synthetic or mock medicine data. Missing dependencies or unreadable inputs must fail explicitly (e.g., `HTTP 503` or `UNABLE_TO_VERIFY`).
2. **Deterministic Extraction & Normalization:** Dosages, strengths, units, and canonical International Nonproprietary Name (INN) salt mappings must remain deterministic and rule-grounded — never rely on unverified LLM guesses for extracted packaging facts.
3. **Section-Level Provenance:** Clinical claims, contraindications, and warnings must cite specific section-level sources (PubChem, DailyMed FDA SPL, WHO EML, or IPC/CDSCO), never generic homepages.
4. **Honest Uncertainty:** Blurry, cut, or unprinted blister packaging must surface `UNABLE_TO_VERIFY` or `NEEDS_CONFIRMATION` rather than fabricating facts.
5. **No Real Patient PHI:** Never commit real patient records, prescriptions with personal details, API keys, or `.env` files to the repository.

---

## Getting Started

### Prerequisites

- **Python** 3.11+ (CI runs on 3.13)
- **Node.js** 18.17+ (20+ LTS recommended; CI runs on 24)
- **Tesseract OCR** (`tesseract-ocr` / `tesseract-ocr-eng`) if running real OCR evaluation tests
- **Git**

### 1. Fork & Clone

Fork the repository on GitHub first, then clone your fork:

```bash
git clone https://github.com/<your-username>/MedLens.git
cd MedLens
git checkout -b feat/your-change
```

### 2. Backend Setup (`backend/`)

```bash
cd backend
python -m venv .venv
# Windows (PowerShell): .\.venv\Scripts\Activate.ps1
# Linux / macOS:        source .venv/bin/activate

pip install -r requirements.txt -r requirements-dev.txt
```

Seed the local clinical knowledge base (idempotent):

```bash
python -c "import sys; sys.path.insert(0, '.'); import asyncio; from app.database.seed import main; asyncio.run(main())"
```

### 3. Frontend Setup (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

---

## Running Checks Before Opening a PR

All changes are gated by [`.github/workflows/ci.yml`](.github/workflows/ci.yml). Please run the relevant checks locally before pushing:

### Backend

```bash
cd backend
# Hermetic unit & API suite
python -m pytest tests/ -m "not ocr_real and not postgres" -v --tb=short

# Real Tesseract OCR evaluation gate (requires tesseract installed)
python -m pytest tests/test_ocr_real_eval.py -m ocr_real -v --tb=short
```

If you modify SQLAlchemy models or database schemas, create an Alembic migration and verify zero schema drift against PostgreSQL:

```bash
cd backend
alembic upgrade head
alembic check
```

### Frontend

```bash
cd frontend
npm test        # Vitest unit & component tests
npm run lint    # ESLint (0 errors required)
npm run build   # Production Next.js Turbopack build + PWA SW stamp
npm run test:e2e # Playwright E2E + Axe WCAG 2.1 AA checks (requires backend on :8000)
```

---

## Pull Request Workflow

1. **Keep PRs focused:** Target one feature, bug fix, dataset addition, or documentation improvement per pull request.
2. **Use semantic commit messages:** Follow Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`).
3. **Add tests for behavior changes:** New endpoints, extraction rules, UI components, or accessibility changes should include corresponding `pytest`, `vitest`, or Playwright coverage.
4. **Update documentation when behavior changes:** Keep `README.md`, API tables, or [`ACCESSIBILITY.md`](ACCESSIBILITY.md) accurate if your PR changes public contracts or UI behavior.
5. **Complete the PR template:** Fill out all applicable checklist items in [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).

---

## Reporting Bugs & Suggesting Features

- Use the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.yml) template for OCR failures, normalization bugs, API errors, or UI/accessibility barriers.
- Use the [Feature Request](.github/ISSUE_TEMPLATE/feature_request.yml) template for new medicines/monographs, dataset expansions, or workflow improvements.
- **Do not** report security vulnerabilities in public issues — follow [`SECURITY.md`](SECURITY.md) instead.
