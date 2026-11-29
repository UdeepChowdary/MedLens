"""Analysis lifecycle endpoints: image intake and report retrieval."""

import asyncio
import hashlib
import json
import logging
import uuid
from typing import Any, AsyncGenerator, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ImageValidationError, AnalysisNotFoundError, MedLensException
from app.core.auth import get_current_session, get_optional_session, verify_analysis_ownership
from app.core.rate_limit import rate_limit
from app.database.session import async_session_factory, get_db
from app.models.analysis import Analysis
from app.repositories.analysis_repository import AnalysisRepository
from app.schemas.analysis import (
    AnalysisConfirmRequest,
    AnalysisCreateResponse,
    AnalysisResponse,
    AnalysisStatusResponse,
    TextAnalysisRequest,
    AnalysisSummary,
    MultidimensionalConfidence,
)
from app.schemas.ocr import OCRMetadata
from app.schemas.common import VerificationState, RoleType
from app.schemas.product import (
    ProductReport,
    SafetyProfile,
    IngredientReport,
    StrengthSchema,
    EvidenceSourceSchema,
)
from app.services.analysis_service import AnalysisPipelineService
from app.services.image_processing.preprocessor import ImagePreprocessor, InvalidImageError

logger = logging.getLogger(__name__)
router = APIRouter()
_read_rate_limit = Depends(rate_limit("read", "RATE_LIMIT_READ_PER_MINUTE"))
_ANALYSIS_SEMAPHORE = asyncio.Semaphore(4)
_PROGRESS_SUBSCRIBERS: Dict[str, List[asyncio.Queue]] = {}
_BACKGROUND_TASKS: set[asyncio.Task] = set()

# Allowed image MIME types per Blueprint Section 05
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
_UPLOAD_CHUNK_BYTES = 1024 * 1024


def _stage_message(stage: str, error_detail: Optional[str] = None) -> str:
    messages = {
        "received": "Scan queued for verification...",
        "preprocessing": "Validating image & enhancing label contrast...",
        "ocr": "Extracting packaging text via OCR...",
        "grounding": "Normalizing INNs & grounding pharmacopeia monographs...",
        "completed": "Verification report ready.",
        "failed": error_detail or "Scan processing failed.",
    }
    return messages.get(stage, "Processing scan...")


async def _publish_progress(
    analysis_id: str,
    status_val: str,
    stage: str,
    progress_pct: int,
    message: str,
    error_detail: Optional[str] = None,
) -> None:
    payload = {
        "analysis_id": analysis_id,
        "status": status_val,
        "stage": stage,
        "progress_pct": progress_pct,
        "message": message,
        "error_detail": error_detail,
    }
    for q in list(_PROGRESS_SUBSCRIBERS.get(analysis_id, [])):
        await q.put(payload)


async def _run_background_analysis_job(
    analysis_id: str,
    raw_bytes: bytes,
    session_id: str,
    requested_ocr_engine: Optional[str],
    allow_mock_ocr: bool,
    gemini_api_key: Optional[str],
) -> None:
    """Executes scan pipeline asynchronously under bounded RAM concurrency and emits stage telemetry."""
    async with _ANALYSIS_SEMAPHORE:
        async with async_session_factory() as bg_db:
            async def _on_stage(stage: str, pct: int, msg: str) -> None:
                try:
                    rec = await bg_db.get(Analysis, analysis_id)
                    if rec:
                        rec.stage = stage
                        rec.progress_pct = pct
                        if stage != "completed":
                            rec.status = "processing"
                        await bg_db.commit()
                except Exception:
                    pass
                await _publish_progress(
                    analysis_id=analysis_id,
                    status_val="completed" if stage == "completed" else "processing",
                    stage=stage,
                    progress_pct=pct,
                    message=msg,
                )

            try:
                service = AnalysisPipelineService(db_session=bg_db)
                report = await service.process_image(
                    raw_bytes=raw_bytes,
                    analysis_id=analysis_id,
                    session_id=session_id,
                    requested_ocr_engine=requested_ocr_engine,
                    allow_mock_ocr=allow_mock_ocr,
                    gemini_api_key=gemini_api_key,
                    progress_callback=_on_stage,
                )
                await _publish_progress(
                    analysis_id=analysis_id,
                    status_val=report.status.value,
                    stage="completed",
                    progress_pct=100,
                    message="Verification report ready.",
                )
            except Exception as exc:
                logger.warning("Background analysis job %s failed: %s", analysis_id, exc)
                err_msg = str(exc)[:500]
                try:
                    rec = await bg_db.get(Analysis, analysis_id)
                    if rec:
                        rec.status = "failed"
                        rec.stage = "failed"
                        rec.progress_pct = 100
                        rec.error_detail = err_msg
                        await bg_db.commit()
                except Exception:
                    pass
                await _publish_progress(
                    analysis_id=analysis_id,
                    status_val="failed",
                    stage="failed",
                    progress_pct=100,
                    message=err_msg,
                    error_detail=err_msg,
                )


async def _read_upload_bounded(file: UploadFile, max_bytes: int) -> bytes:
    """Reads multipart upload incrementally so oversized payloads fail fast without OOM buffering."""
    chunks: List[bytes] = []
    total = 0
    while True:
        chunk = await file.read(_UPLOAD_CHUNK_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ImageValidationError(
                message=f"File size exceeds maximum {settings.MAX_UPLOAD_SIZE_MB}MB limit.",
                details={"file_size_bytes": total, "max_bytes": max_bytes},
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.post(
    "",
    response_model=AnalysisCreateResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(rate_limit("analyses", "RATE_LIMIT_ANALYSES_PER_MINUTE"))],
)
async def create_analysis(
    file: UploadFile = File(..., description="Medicine packaging image (JPEG, PNG, WebP)"),
    ocr_engine: Optional[str] = Form(None, description="Explicitly requested OCR engine (paddleocr, tesseract, mock)"),
    gemini_api_key: Optional[str] = Form(None, description="Optional BYOK Gemini key for low-confidence Vision OCR fallback"),
    async_mode: bool = Query(False, description="When true, queues scan in background and returns immediately for SSE/status polling"),
    x_ocr_engine: Optional[str] = Header(None, alias="X-OCR-Engine", description="Optional header specifying OCR engine"),
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key", description="Optional BYOK Gemini API key header"),
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> AnalysisCreateResponse:
    """Accepts and validates medicine label packaging photo, runs pipeline, and returns tracking ID."""
    if file.content_type not in ALLOWED_MIME_TYPES:
        raise ImageValidationError(
            message=f"Unsupported file format '{file.content_type}'. Must be JPEG, PNG, or WebP.",
            details={"content_type": file.content_type, "allowed": list(ALLOWED_MIME_TYPES)},
        )

    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    contents = await _read_upload_bounded(file, max_bytes=max_bytes)
    if not contents:
        raise ImageValidationError(
            message="Uploaded image byte stream is empty.",
            details={"file_size_bytes": 0},
        )

    analysis_id = str(uuid.uuid4())
    target_engine = ocr_engine or x_ocr_engine
    effective_gemini_key = gemini_api_key or x_gemini_api_key
    is_prod = getattr(settings, "ENVIRONMENT", "development").lower() in {"production", "prod"}
    if is_prod and target_engine and target_engine.strip().lower() == "mock":
        target_engine = None

    if async_mode:
        try:
            ImagePreprocessor().validate_magic_bytes(contents)
        except InvalidImageError as exc:
            raise ImageValidationError(
                message=str(exc),
                details={"reason": getattr(exc, "reason", "invalid_image")},
            )

        queued_record = Analysis(
            id=analysis_id,
            session_id=session_id,
            status="received",
            stage="received",
            progress_pct=5,
            image_sha256=hashlib.sha256(contents).hexdigest(),
            processing_time_ms=0,
            confidence_aggregate=0.0,
            model_version="v0.2.0-pipeline",
        )
        await AnalysisRepository(db).create(queued_record)

        task = asyncio.create_task(
            _run_background_analysis_job(
                analysis_id=analysis_id,
                raw_bytes=contents,
                session_id=session_id,
                requested_ocr_engine=target_engine,
                allow_mock_ocr=not is_prod,
                gemini_api_key=effective_gemini_key,
            )
        )
        _BACKGROUND_TASKS.add(task)
        task.add_done_callback(_BACKGROUND_TASKS.discard)
        return AnalysisCreateResponse(
            analysis_id=analysis_id,
            status="received",
            stage="received",
            progress_pct=5,
        )

    # Execute full analysis pipeline synchronously and persist to database (ML-030 to ML-032, ML-046)
    try:
        service = AnalysisPipelineService(db_session=db)
        await service.process_image(
            raw_bytes=contents,
            analysis_id=analysis_id,
            session_id=session_id,
            requested_ocr_engine=target_engine,
            allow_mock_ocr=not is_prod,
            gemini_api_key=effective_gemini_key,
        )
    except MedLensException:
        raise
    except InvalidImageError as exc:
        raise ImageValidationError(
            message=str(exc),
            details={"reason": getattr(exc, "reason", "invalid_image")},
        )

    return AnalysisCreateResponse(
        analysis_id=analysis_id,
        status="received",
        stage="completed",
        progress_pct=100,
    )


@router.post(
    "/text",
    response_model=AnalysisCreateResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("analyses", "RATE_LIMIT_ANALYSES_PER_MINUTE"))],
)
async def create_text_analysis(
    payload: TextAnalysisRequest,
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> AnalysisCreateResponse:
    """Manual text medicine search/lookup intake fallback (for torn, cut, or damaged blister packs)."""
    analysis_id = str(uuid.uuid4())
    service = AnalysisPipelineService(db_session=db)
    await service.process_text(
        text_query=payload.query,
        analysis_id=analysis_id,
        session_id=session_id,
    )
    return AnalysisCreateResponse(analysis_id=analysis_id, status="completed")



@router.get("", response_model=List[AnalysisSummary], dependencies=[_read_rate_limit])
async def list_analyses(
    limit: int = Query(50, ge=1, le=100),
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> List[AnalysisSummary]:
    """Retrieves list of past scanned analyses scoped to the authenticated caller session (ML-046, ML-047)."""
    repo = AnalysisRepository(db)
    # Filter strictly by caller session_id (including "default-session") so private scans never leak
    records = await repo.list_recent(limit=limit, session_id=session_id)

    summaries: List[AnalysisSummary] = []
    for r in records:
        detected_name = "Packaging Scan"
        dosage_form = "Tablet"
        active_ingredients: List[str] = []

        if r.report_json:
            try:
                parsed = AnalysisResponse.model_validate_json(r.report_json)
                detected_name = parsed.product.detected_name
                dosage_form = parsed.product.dosage_form
                active_ingredients = [ing.canonical_name for ing in parsed.active_ingredients]
            except Exception:
                pass

        summaries.append(
            AnalysisSummary(
                analysis_id=r.id,
                status=r.status,
                image_sha256=r.image_sha256,
                detected_name=detected_name,
                dosage_form=dosage_form,
                active_ingredients=active_ingredients,
                confidence_score=round(r.confidence_aggregate, 2),
                created_at=r.created_at,
                processing_time_ms=r.processing_time_ms,
            )
        )
    return summaries


@router.get("/{analysis_id}", response_model=AnalysisResponse, dependencies=[_read_rate_limit])
async def get_analysis(
    analysis_id: str,
    session_id: Optional[str] = Depends(get_optional_session),
    db: AsyncSession = Depends(get_db),
) -> AnalysisResponse:
    """Retrieves verified report with session ownership access control enforcement (ML-033, ML-046)."""
    if session_id is None and analysis_id != "demo-scan":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication or session token required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 1. Query database for live persisted report by UUID
    repo = AnalysisRepository(db)
    record = await repo.get_by_id(analysis_id)
    if record:
        # Enforce session ownership verification (ML-046)
        verify_analysis_ownership(record, session_id)

        if record.report_json:
            try:
                return AnalysisResponse.model_validate_json(record.report_json)
            except Exception:
                pass

    # 2. Return demonstrative fixture for 'demo-scan' backward compatibility
    if analysis_id == "demo-scan":
        pubchem_source = EvidenceSourceSchema(
            name="National Library of Medicine / PubChem",
            url="https://pubchem.ncbi.nlm.nih.gov/compound/1983",
            source_id="1983",
            jurisdiction="GLOBAL",
        )
        openfda_source = EvidenceSourceSchema(
            name="openFDA Drug Product Labels",
            url="https://open.fda.gov/apis/drug/label/",
            source_id="openfda-paracetamol",
            jurisdiction="US",
        )

        return AnalysisResponse(
            analysis_id="demo-scan",
            status=VerificationState.VERIFIED,
            processing_time_ms=1850,
            confidence=MultidimensionalConfidence(
                ocr_quality=0.96,
                extraction_quality=0.95,
                identity_confidence=0.98,
                evidence_coverage=0.92,
            ),
            product=ProductReport(
                id="dolo-650",
                detected_name="Dolo 650",
                dosage_form="Tablet",
                manufacturer="Micro Labs Ltd",
                is_verified=True,
            ),
            active_ingredients=[
                IngredientReport(
                    canonical_name="Paracetamol (Acetaminophen)",
                    raw_label_text="Paracetamol IP 650 mg",
                    strength=StrengthSchema(
                        raw_text="650 mg",
                        numeric_value=650.0,
                        unit="mg",
                        basis="per tablet",
                    ),
                    role=RoleType.ACTIVE,
                    confidence=0.98,
                    explanation="An analgesic and antipyretic agent that reduces pain signals in the nervous system and lowers body temperature by central prostaglandin inhibition.",
                    therapeutic_purpose="Symptomatic relief of mild-to-moderate pain and reduction of fever.",
                    evidence_sources=[pubchem_source, openfda_source],
                )
            ],
            inactive_ingredients=[
                IngredientReport(
                    canonical_name="Maize Starch",
                    raw_label_text="Maize Starch q.s.",
                    strength=StrengthSchema(raw_text="q.s.", unit="q.s."),
                    role=RoleType.INACTIVE,
                    confidence=0.95,
                    explanation="Binder and disintegrant helping the tablet maintain cohesion and disintegrate in the gastric tract.",
                    therapeutic_purpose="Tablet binding agent; non-therapeutic.",
                    evidence_sources=[],
                ),
                IngredientReport(
                    canonical_name="Povidone K30",
                    raw_label_text="Povidone K30 q.s.",
                    strength=StrengthSchema(raw_text="q.s.", unit="q.s."),
                    role=RoleType.INACTIVE,
                    confidence=0.92,
                    explanation="Polymer vehicle used as a granulating binder.",
                    therapeutic_purpose="Tablet cohesion; non-therapeutic.",
                    evidence_sources=[],
                ),
            ],
            safety_profile=SafetyProfile(
                purpose_summary="Symptomatic relief of fever and mild-to-moderate pain. Not a substitute for ongoing medical evaluation.",
                precautions=[
                    "Do not exceed maximum daily dose of 4000mg to avoid liver injury.",
                    "Avoid concurrent alcohol intake as it potentiates hepatotoxicity risk.",
                    "Consult a physician if febrile symptoms persist beyond 3 days.",
                ],
                contraindications=[
                    "Known hypersensitivity to paracetamol.",
                    "Severe hepatic impairment or active liver disease.",
                ],
                adverse_effects=["Nausea", "Allergic skin rash", "Hepatotoxicity (in overdose)"],
            ),
            uncertainties=[],
            audit_hash="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            ocr_metadata=OCRMetadata(
                engine_name="mock",
                engine_version="demo-fixture",
                is_mock=True,
                fallback_used=False,
                mean_confidence=0.96,
                execution_time_ms=1850,
            ),
            sources=[pubchem_source, openfda_source],
        )

    # 3. Not found in database or fixtures
    raise AnalysisNotFoundError(analysis_id=analysis_id)


@router.get("/{analysis_id}/status", response_model=AnalysisStatusResponse, dependencies=[_read_rate_limit])
async def get_analysis_status(
    analysis_id: str,
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> AnalysisStatusResponse:
    """Returns current async job stage and progress percentage with ownership verification."""
    record = await AnalysisRepository(db).get_by_id(analysis_id)
    if not record:
        raise AnalysisNotFoundError(analysis_id=analysis_id)
    verify_analysis_ownership(record, session_id)
    stage = getattr(record, "stage", "completed") or "completed"
    progress = int(getattr(record, "progress_pct", 100) or 0)
    err = getattr(record, "error_detail", None)
    return AnalysisStatusResponse(
        analysis_id=record.id,
        status=record.status,
        stage=stage,
        progress_pct=progress,
        message=_stage_message(stage, err),
        error_detail=err,
    )


@router.get("/{analysis_id}/stream", dependencies=[_read_rate_limit])
async def stream_analysis_progress(
    analysis_id: str,
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """Streams real-time scan processing stages via Server-Sent Events (SSE)."""
    record = await AnalysisRepository(db).get_by_id(analysis_id)
    if not record:
        raise AnalysisNotFoundError(analysis_id=analysis_id)
    verify_analysis_ownership(record, session_id)

    initial_stage = getattr(record, "stage", "completed") or "completed"
    initial_pct = int(getattr(record, "progress_pct", 100) or 0)
    initial_err = getattr(record, "error_detail", None)
    initial_payload = {
        "analysis_id": record.id,
        "status": record.status,
        "stage": initial_stage,
        "progress_pct": initial_pct,
        "message": _stage_message(initial_stage, initial_err),
        "error_detail": initial_err,
    }

    async def _event_stream() -> AsyncGenerator[str, None]:
        queue: asyncio.Queue = asyncio.Queue()
        _PROGRESS_SUBSCRIBERS.setdefault(analysis_id, []).append(queue)
        try:
            yield f"data: {json.dumps(initial_payload)}\n\n"
            if initial_stage in ("completed", "failed"):
                return
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=25.0)
                    yield f"data: {json.dumps(event)}\n\n"
                    if event.get("stage") in ("completed", "failed"):
                        return
                except asyncio.TimeoutError:
                    # Fallback DB check in case completion happened in another worker/before subscription
                    async with async_session_factory() as poll_db:
                        latest = await poll_db.get(Analysis, analysis_id)
                        if latest and latest.stage in ("completed", "failed"):
                            final_payload = {
                                "analysis_id": latest.id,
                                "status": latest.status,
                                "stage": latest.stage,
                                "progress_pct": latest.progress_pct,
                                "message": _stage_message(latest.stage, latest.error_detail),
                                "error_detail": latest.error_detail,
                            }
                            yield f"data: {json.dumps(final_payload)}\n\n"
                            return
                    yield ": keep-alive\n\n"
        finally:
            subs = _PROGRESS_SUBSCRIBERS.get(analysis_id)
            if subs and queue in subs:
                subs.remove(queue)
                if not subs:
                    _PROGRESS_SUBSCRIBERS.pop(analysis_id, None)

    return StreamingResponse(
        _event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.patch(
    "/{analysis_id}/confirm",
    response_model=AnalysisResponse,
    dependencies=[Depends(rate_limit("analyses", "RATE_LIMIT_ANALYSES_PER_MINUTE"))],
)
async def confirm_analysis(
    analysis_id: str,
    payload: AnalysisConfirmRequest,
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> AnalysisResponse:
    """Re-verifies user-confirmed active ingredients and strengths for an existing private scan."""
    repo = AnalysisRepository(db)
    record = await repo.get_by_id(analysis_id)
    if not record:
        raise AnalysisNotFoundError(analysis_id=analysis_id)

    if not record.session_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Public or unassigned legacy scans cannot be modified.",
        )

    verify_analysis_ownership(record, session_id)
    return await AnalysisPipelineService(db).reverify_analysis(record, payload)


@router.delete("/{analysis_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[_read_rate_limit])
async def delete_analysis(
    analysis_id: str,
    session_id: str = Depends(get_current_session),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Deletes a private analysis owned by the caller session."""
    repo = AnalysisRepository(db)
    record = await repo.get_by_id(analysis_id)
    if not record:
        raise AnalysisNotFoundError(analysis_id=analysis_id)

    if not record.session_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Public or unassigned legacy scans cannot be deleted.",
        )

    verify_analysis_ownership(record, session_id)
    deleted = await repo.delete_by_id(analysis_id)
    if not deleted:
        raise AnalysisNotFoundError(analysis_id=analysis_id)

    return Response(status_code=status.HTTP_204_NO_CONTENT)
