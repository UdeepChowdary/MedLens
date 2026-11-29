/**
 * Client-side packaging image optimizer.
 * Performs EXIF-aware decoding, optional normalized cropping, proportional downscaling
 * (<= 1600px longest edge), and bounded JPEG re-encoding (~250-400 KB target) while
 * skipping tiny/already-optimal samples to preserve OCR sharpness.
 */

export interface CropRect {
  /** Normalized [0..1] X offset */
  x: number;
  /** Normalized [0..1] Y offset */
  y: number;
  /** Normalized [0..1] width */
  width: number;
  /** Normalized [0..1] height */
  height: number;
}

export interface OptimizeImageOptions {
  maxDim?: number;
  targetMaxBytes?: number;
  skipThresholdBytes?: number;
  cropRect?: CropRect;
  qualitySteps?: number[];
}

interface DecodedImage {
  width: number;
  height: number;
  source: CanvasImageSource;
  cleanup: () => void;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
    } catch {
      resolve(null);
    }
  });
}

async function decodeImageFile(file: File): Promise<DecodedImage | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        width: bitmap.width,
        height: bitmap.height,
        source: bitmap,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fall through to HTMLImageElement fallback
    }
  }

  if (typeof Image === "undefined" || typeof URL === "undefined") {
    return null;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      resolve({
        width,
        height,
        source: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

export async function optimizePackagingImage(
  file: File,
  options: OptimizeImageOptions = {}
): Promise<File> {
  if (typeof document === "undefined" || !file.type.startsWith("image/")) {
    return file;
  }

  const maxDim = options.maxDim ?? 1600;
  const targetMaxBytes = options.targetMaxBytes ?? 400 * 1024;
  const skipThresholdBytes = options.skipThresholdBytes ?? 350 * 1024;
  const qualitySteps = options.qualitySteps ?? [0.88, 0.80, 0.74];

  const decoded = await decodeImageFile(file);
  if (!decoded || decoded.width <= 0 || decoded.height <= 0) {
    decoded?.cleanup();
    return file;
  }

  try {
    const { width: srcW, height: srcH, source } = decoded;

    // Preserve small / already-optimal samples untouched to avoid double-JPEG blur
    if (!options.cropRect && file.size <= skipThresholdBytes && Math.max(srcW, srcH) <= maxDim) {
      return file;
    }

    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;

    if (options.cropRect) {
      const nx = Math.max(0, Math.min(1, options.cropRect.x));
      const ny = Math.max(0, Math.min(1, options.cropRect.y));
      const nw = Math.max(0.05, Math.min(1 - nx, options.cropRect.width));
      const nh = Math.max(0.05, Math.min(1 - ny, options.cropRect.height));
      sx = Math.round(nx * srcW);
      sy = Math.round(ny * srcH);
      sw = Math.max(1, Math.round(nw * srcW));
      sh = Math.max(1, Math.round(nh * srcH));
    }

    const longest = Math.max(sw, sh);
    const scale = longest > maxDim ? maxDim / longest : 1;
    const targetW = Math.max(1, Math.round(sw * scale));
    const targetH = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);

    let bestBlob: Blob | null = null;
    for (const quality of qualitySteps) {
      const candidate = await canvasToJpegBlob(canvas, quality);
      if (!candidate) break;
      bestBlob = candidate;
      if (candidate.size <= targetMaxBytes) {
        break;
      }
    }

    if (!bestBlob) {
      return file;
    }

    // If no crop/resize occurred and re-encoding increased size, keep original
    if (!options.cropRect && Math.max(sw, sh) <= maxDim && bestBlob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "packaging-scan";
    return new File([bestBlob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified || Date.now(),
    });
  } finally {
    decoded.cleanup();
  }
}
