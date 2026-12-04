"""Tesseract OCR engine adapter using pytesseract."""

import io
import time
from typing import Dict, List, Optional, Tuple
import numpy as np
from PIL import Image

from app.schemas.ocr import OCRResult, OCRLine, OCRToken, BoundingBox
from .base import BaseOCREngine


class TesseractOCREngine(BaseOCREngine):
    """Adapter for Google Tesseract-OCR via pytesseract."""

    def __init__(self, psm: int = 6, oem: int = 3):
        self._psm = psm
        self._oem = oem
        self._version = self._detect_version()

    @property
    def name(self) -> str:
        return "tesseract"

    @property
    def version(self) -> str:
        return self._version

    def _detect_version(self) -> str:
        try:
            import pytesseract
            ver = str(pytesseract.get_tesseract_version())
            return ver.split()[0]
        except Exception:
            return "unavailable"

    def is_available(self) -> bool:
        if self._version == "unavailable":
            self._version = self._detect_version()
        return self._version != "unavailable"

    def _detect_orientation_angle(self, pil_image: Image.Image) -> int:
        """Runs Tesseract OSD safely to detect 90/180/270 rotation; returns 0 on failure."""
        try:
            import pytesseract
            osd = pytesseract.image_to_osd(
                pil_image, output_type=pytesseract.Output.DICT, timeout=10
            )
            rotate_deg = int(osd.get("rotate", 0) or 0)
            return rotate_deg if rotate_deg in (90, 180, 270) else 0
        except Exception:
            return 0

    def _run_tesseract_pass(
        self, pil_image: Image.Image, psm: int
    ) -> Tuple[List[OCRLine], float, int]:
        """Executes a single Tesseract image_to_data pass and returns (lines, mean_conf, token_count)."""
        import pytesseract

        config = f"--oem {self._oem} --psm {psm}"
        data = pytesseract.image_to_data(
            pil_image, config=config, output_type=pytesseract.Output.DICT, timeout=30
        )

        lines_map: Dict[tuple, List[OCRToken]] = {}
        line_texts: Dict[tuple, List[str]] = {}

        n_boxes = len(data["text"])
        for i in range(n_boxes):
            word = data["text"][i].strip()
            conf = float(data["conf"][i])

            # Tesseract reports conf=-1 for non-word structural elements
            if not word or conf < 0:
                continue

            normalized_conf = max(0.0, min(1.0, conf / 100.0))
            box = BoundingBox(
                x_min=float(data["left"][i]),
                y_min=float(data["top"][i]),
                x_max=float(data["left"][i] + data["width"][i]),
                y_max=float(data["top"][i] + data["height"][i]),
            )
            token = OCRToken(text=word, confidence=normalized_conf, box=box)

            line_key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
            if line_key not in lines_map:
                lines_map[line_key] = []
                line_texts[line_key] = []

            lines_map[line_key].append(token)
            line_texts[line_key].append(word)

        lines_out: List[OCRLine] = []
        all_confs: List[float] = []

        for line_key, tokens in lines_map.items():
            line_str = " ".join(line_texts[line_key])
            line_conf = float(np.mean([t.confidence for t in tokens])) if tokens else 0.0
            all_confs.extend([t.confidence for t in tokens])

            line_box = BoundingBox(
                x_min=min(t.box.x_min for t in tokens if t.box),
                y_min=min(t.box.y_min for t in tokens if t.box),
                x_max=max(t.box.x_max for t in tokens if t.box),
                y_max=max(t.box.y_max for t in tokens if t.box),
            ) if any(t.box for t in tokens) else None

            lines_out.append(
                OCRLine(
                    text=line_str,
                    confidence=line_conf,
                    tokens=tokens,
                    box=line_box,
                )
            )

        mean_conf = float(np.mean(all_confs)) if all_confs else 0.0
        return lines_out, mean_conf, len(all_confs)

    @staticmethod
    def _score_pass(mean_conf: float, token_count: int) -> float:
        return mean_conf * float(min(token_count, 60))

    @staticmethod
    def _merge_line_passes(
        primary_lines: List[OCRLine],
        extra_lines: List[OCRLine],
    ) -> Tuple[List[OCRLine], float, int]:
        """Merges novel text lines from auxiliary PSM passes while preserving primary order."""
        merged = list(primary_lines)
        seen = {" ".join(line.text.lower().split()) for line in merged if line.text.strip()}
        for line in extra_lines:
            norm = " ".join(line.text.lower().split())
            if norm and norm not in seen:
                seen.add(norm)
                merged.append(line)

        all_confs = [
            tok.confidence
            for line in merged
            for tok in (line.tokens or [])
        ] or [line.confidence for line in merged]
        mean_conf = sum(all_confs) / len(all_confs) if all_confs else 0.0
        token_count = sum(len(line.tokens or []) for line in merged)
        return merged, mean_conf, token_count

    def extract_text(
        self,
        image_bytes: bytes,
        pil_image: Optional[Image.Image] = None,
        np_array: Optional[np.ndarray] = None,
        fallback_pil_image: Optional[Image.Image] = None,
    ) -> OCRResult:
        if not self.is_available():
            raise RuntimeError("Tesseract OCR is not installed or not in PATH.")

        start_time = time.perf_counter()

        if pil_image is None:
            pil_image = Image.open(io.BytesIO(image_bytes))

        try:
            lines_out, mean_conf, token_count = self._run_tesseract_pass(pil_image, self._psm)
        except Exception as e:
            raise RuntimeError(f"Tesseract OCR inference execution failed: {e}") from e

        best_score = self._score_pass(mean_conf, token_count)

        # Case 1: Primary pass produced almost no usable text (< 3 tokens) -> replace with PSM 11 / OSD rescue
        if token_count < 3:
            candidates: List[Tuple[Image.Image, int]] = []
            if self._psm != 11:
                candidates.append((pil_image, 11))
            if fallback_pil_image is not None and fallback_pil_image is not pil_image:
                candidates.append((fallback_pil_image, 11))
            rotate_deg = self._detect_orientation_angle(pil_image)
            if rotate_deg:
                rotated_img = pil_image.rotate(-rotate_deg, expand=True)
                candidates.append((rotated_img, self._psm))
                if self._psm != 11:
                    candidates.append((rotated_img, 11))

            for cand_img, cand_psm in candidates:
                try:
                    c_lines, c_conf, c_tokens = self._run_tesseract_pass(cand_img, cand_psm)
                    c_score = self._score_pass(c_conf, c_tokens)
                    if c_tokens > 0 and (c_score > best_score or token_count == 0):
                        lines_out, mean_conf, token_count = c_lines, c_conf, c_tokens
                        best_score = c_score
                except Exception:
                    continue
        # Case 2: Blister strips scatter brand/composition across panels -> merge PSM 11 passes across frames
        elif self._psm != 11 and (mean_conf < 0.78 or token_count < 30 or fallback_pil_image is not None):
            aux_images = [pil_image]
            if fallback_pil_image is not None and fallback_pil_image is not pil_image:
                aux_images.append(fallback_pil_image)
            for aux_img in aux_images:
                try:
                    sparse_lines, _s_conf, s_tokens = self._run_tesseract_pass(aux_img, 11)
                    if s_tokens > 0:
                        lines_out, mean_conf, token_count = self._merge_line_passes(lines_out, sparse_lines)
                except Exception:
                    continue

        elapsed_ms = int((time.perf_counter() - start_time) * 1000)
        full_text = "\n".join(l.text for l in lines_out)

        return OCRResult(
            engine_name=self.name,
            engine_version=self.version,
            full_text=full_text,
            lines=lines_out,
            mean_confidence=round(mean_conf, 3),
            execution_time_ms=elapsed_ms,
        )

