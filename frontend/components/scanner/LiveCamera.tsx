"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import { IcoX } from "../Icons";
import { optimizePackagingImage } from "@/lib/imageOptimizer";

interface LiveCameraProps {
  onCapture: (file: File) => void;
  onClose: () => void;
}

interface MediaTrackCapabilitiesWithTorch extends MediaTrackCapabilities {
  torch?: boolean;
}

export default function LiveCamera({ onCapture, onClose }: LiveCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  // P1: Optional guide-frame crop & preview review state
  const [cropToGuide, setCropToGuide] = useState(true);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [isProcessingCapture, setIsProcessingCapture] = useState(false);

  // P3: Multi-camera & Android torch support
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceIndex, setActiveDeviceIndex] = useState(0);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stopActiveStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startCameraStream = useCallback(
    async (deviceId?: string) => {
      stopActiveStream();
      setIsVideoReady(false);
      setHasTorch(false);
      setTorchOn(false);

      try {
        const videoConstraint: MediaTrackConstraints = deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } };

        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: false,
        });

        streamRef.current = mediaStream;
        setStream(mediaStream);
        setError(null);

        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }

        const primaryTrack = mediaStream.getVideoTracks?.()[0];
        const caps = primaryTrack?.getCapabilities?.() as MediaTrackCapabilitiesWithTorch | undefined;
        if (caps && "torch" in caps && caps.torch) {
          setHasTorch(true);
        }

        if (typeof navigator.mediaDevices.enumerateDevices === "function") {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          setVideoDevices(allDevices.filter((d) => d.kind === "videoinput"));
        }
      } catch (err) {
        console.error("Error accessing camera:", err);
        setError("Unable to access camera. Check browser camera permissions or upload a photo instead.");
      }
    },
    [stopActiveStream]
  );

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      await startCameraStream();
      if (!isMounted) {
        stopActiveStream();
      }
    };
    void init();

    // iOS Safari track recovery when returning from background
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !capturedFile) {
        const current = streamRef.current;
        const tracks = current?.getVideoTracks?.() ?? [];
        const needsRestart =
          tracks.length === 0 || tracks.some((t) => t.readyState === "ended" || t.muted);
        if (needsRestart) {
          const targetId = videoDevices[activeDeviceIndex]?.deviceId;
          void startCameraStream(targetId);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopActiveStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (capturedPreviewUrl) {
        URL.revokeObjectURL(capturedPreviewUrl);
      }
    };
  }, [capturedPreviewUrl]);

  const handleVideoReady = () => {
    const video = videoRef.current;
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      setIsVideoReady(true);
      setCaptureError(null);
    }
  };

  const handleToggleTorch = async () => {
    const track = stream?.getVideoTracks?.()[0];
    if (!track || !hasTorch) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setCaptureError("Flashlight/torch is unavailable on this camera lens.");
    }
  };

  const handleSwitchCamera = () => {
    if (videoDevices.length < 2) return;
    const nextIdx = (activeDeviceIndex + 1) % videoDevices.length;
    setActiveDeviceIndex(nextIdx);
    void startCameraStream(videoDevices[nextIdx]?.deviceId);
  };

  const handleCapture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) {
      setCaptureError("Camera preview is not ready. Please try again or upload an image.");
      return;
    }

    if (!isVideoReady || video.videoWidth === 0 || video.videoHeight === 0) {
      setCaptureError("Camera feed is still initializing. Please wait a moment and try again.");
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");
    if (!context) {
      setCaptureError("Unable to initialize camera capture buffer. Please upload a photo instead.");
      return;
    }

    setCaptureError(null);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          setCaptureError("Failed to capture image from camera feed. Please try again.");
          return;
        }

        setIsProcessingCapture(true);
        try {
          const rawFile = new File([blob], "camera-scan.jpg", { type: "image/jpeg" });
          const optimized = await optimizePackagingImage(
            rawFile,
            cropToGuide ? { cropRect: { x: 0.1, y: 0.2, width: 0.8, height: 0.6 } } : undefined
          );
          if (capturedPreviewUrl) {
            URL.revokeObjectURL(capturedPreviewUrl);
          }
          setCapturedFile(optimized);
          setCapturedPreviewUrl(URL.createObjectURL(optimized));
        } finally {
          setIsProcessingCapture(false);
        }
      },
      "image/jpeg",
      0.9
    );
  };

  const handleRetake = () => {
    if (capturedPreviewUrl) {
      URL.revokeObjectURL(capturedPreviewUrl);
    }
    setCapturedPreviewUrl(null);
    setCapturedFile(null);
    setCaptureError(null);
  };

  const handleConfirmPhoto = () => {
    if (!capturedFile) return;
    stopActiveStream();
    onCapture(capturedFile);
  };

  return (
    <div
      style={{
        width: "100%",
        maxWidth: "600px",
        margin: "0 auto",
        backgroundColor: "var(--card-bg)",
        borderRadius: "16px",
        overflow: "hidden",
        border: "1px solid var(--border)",
        boxShadow: "var(--shadow-md)",
        position: "relative",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 16px",
          borderBottom: "1px solid var(--border)",
          gap: "8px",
          flexWrap: "wrap",
        }}
      >
        <h3 style={{ fontSize: "16px", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
          Live Camera Scanner
        </h3>

        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          {!capturedPreviewUrl && !error && hasTorch && (
            <button
              type="button"
              onClick={() => void handleToggleTorch()}
              aria-pressed={torchOn}
              aria-label={torchOn ? "Turn off camera flash" : "Turn on camera flash"}
              style={{
                padding: "8px 12px",
                minHeight: "44px",
                borderRadius: "8px",
                border: torchOn ? "1px solid var(--blue)" : "1px solid var(--border)",
                backgroundColor: torchOn ? "var(--blue-dim)" : "var(--surface)",
                color: torchOn ? "var(--blue)" : "var(--text-primary)",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {torchOn ? "Flash On" : "Flash"}
            </button>
          )}

          {!capturedPreviewUrl && !error && videoDevices.length > 1 && (
            <button
              type="button"
              onClick={handleSwitchCamera}
              aria-label="Switch camera lens"
              style={{
                padding: "8px 12px",
                minHeight: "44px",
                borderRadius: "8px",
                border: "1px solid var(--border)",
                backgroundColor: "var(--surface)",
                color: "var(--text-primary)",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Switch Camera
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              stopActiveStream();
              onClose();
            }}
            aria-label="Close live camera"
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--text-secondary)",
              minWidth: "44px",
              minHeight: "44px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "6px",
            }}
          >
            <IcoX size={20} />
          </button>
        </div>
      </div>

      <div
        style={{
          position: "relative",
          backgroundColor: "#0f172a",
          width: "100%",
          height: "380px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {error ? (
          <div style={{ padding: "24px", textAlign: "center", maxWidth: "360px" }}>
            <p style={{ color: "#ffffff", marginBottom: "16px", fontSize: "14px", lineHeight: 1.5 }}>{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="btn-primary"
              style={{ padding: "10px 18px", fontSize: "13.5px", minHeight: "44px" }}
            >
              Upload Image Instead
            </button>
          </div>
        ) : capturedPreviewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={capturedPreviewUrl}
            alt="Captured packaging preview"
            style={{ width: "100%", height: "100%", objectFit: "contain", backgroundColor: "#0f172a" }}
          />
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={handleVideoReady}
            onPlaying={handleVideoReady}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        )}
        <canvas ref={canvasRef} style={{ display: "none" }} />

        {!error && !capturedPreviewUrl && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: "80%",
              height: "60%",
              border: cropToGuide ? "2px dashed rgba(255,255,255,0.85)" : "1px dashed rgba(255,255,255,0.45)",
              borderRadius: "10px",
              pointerEvents: "none",
            }}
          />
        )}
      </div>

      {captureError && !error && (
        <div
          role="alert"
          style={{
            padding: "10px 16px",
            backgroundColor: "#fef2f2",
            borderTop: "1px solid #fecaca",
            color: "#b91c1c",
            fontSize: "13px",
            fontWeight: 500,
            textAlign: "center",
          }}
        >
          {captureError}
        </div>
      )}

      <div
        style={{
          padding: "16px 20px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: "12px",
          backgroundColor: "var(--surface)",
        }}
      >
        {capturedPreviewUrl ? (
          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", justifyContent: "center" }}>
            <button
              type="button"
              onClick={handleRetake}
              className="btn-secondary"
              style={{ minHeight: "44px", padding: "10px 20px", fontSize: "14px" }}
            >
              Retake
            </button>
            <button
              type="button"
              onClick={handleConfirmPhoto}
              className="btn-primary"
              style={{ minHeight: "44px", padding: "10px 22px", fontSize: "14px" }}
            >
              Use Photo
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setCropToGuide((prev) => !prev)}
              aria-pressed={cropToGuide}
              style={{
                padding: "8px 14px",
                minHeight: "44px",
                borderRadius: "20px",
                border: cropToGuide ? "1px solid var(--blue)" : "1px solid var(--border)",
                backgroundColor: cropToGuide ? "var(--blue-dim)" : "var(--card-bg)",
                color: cropToGuide ? "var(--blue)" : "var(--text-secondary)",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {cropToGuide ? "✓ Auto-Crop to Guide Frame" : "Full Frame Capture"}
            </button>
            <button
              type="button"
              onClick={handleCapture}
              disabled={!!error || !isVideoReady || isProcessingCapture}
              style={{
                width: "64px",
                height: "64px",
                borderRadius: "50%",
                backgroundColor: "#ffffff",
                border: "4px solid var(--blue)",
                cursor: error || !isVideoReady || isProcessingCapture ? "not-allowed" : "pointer",
                boxShadow: "0 4px 12px rgba(37, 99, 235, 0.2)",
                opacity: error || !isVideoReady || isProcessingCapture ? 0.5 : 1,
              }}
              aria-label={!error && !isVideoReady ? "Initializing camera feed" : "Capture photo"}
            />
            {!error && !isVideoReady && (
              <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                Initializing camera feed...
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
