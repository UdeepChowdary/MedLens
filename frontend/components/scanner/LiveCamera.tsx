"use client";

import React, { useRef, useState, useEffect } from "react";
import { IcoX } from "../Icons";

interface LiveCameraProps {
  onCapture: (file: File) => void;
  onClose: () => void;
}

export default function LiveCamera({ onCapture, onClose }: LiveCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    let currentStream: MediaStream | null = null;
    async function startCamera() {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (!isMounted) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }
        currentStream = mediaStream;
        setStream(mediaStream);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err) {
        console.error("Error accessing camera:", err);
        if (isMounted) {
          setError("Unable to access camera. Check browser camera permissions or upload a photo instead.");
        }
      }
    }

    startCamera();

    return () => {
      isMounted = false;
      if (currentStream) {
        currentStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const handleVideoReady = () => {
    const video = videoRef.current;
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      setIsVideoReady(true);
      setCaptureError(null);
    }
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
      (blob) => {
        if (!blob) {
          setCaptureError("Failed to capture image from camera feed. Please try again.");
          return;
        }

        const file = new File([blob], "camera-scan.jpg", { type: "image/jpeg" });

        if (stream) {
          stream.getTracks().forEach((track) => track.stop());
        }

        onCapture(file);
      },
      "image/jpeg",
      0.9
    );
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
          padding: "16px 20px",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <h3 style={{ fontSize: "16px", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
          Live Camera Scanner
        </h3>
        <button
          type="button"
          onClick={onClose}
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
              style={{ padding: "10px 18px", fontSize: "13.5px" }}
            >
              Upload Image Instead
            </button>
          </div>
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

        {!error && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: "80%",
              height: "60%",
              border: "2px dashed rgba(255,255,255,0.6)",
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
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: "10px",
          backgroundColor: "var(--surface)",
        }}
      >
        <button
          type="button"
          onClick={handleCapture}
          disabled={!!error || !isVideoReady}
          style={{
            width: "64px",
            height: "64px",
            borderRadius: "50%",
            backgroundColor: "#ffffff",
            border: "4px solid var(--blue)",
            cursor: error || !isVideoReady ? "not-allowed" : "pointer",
            boxShadow: "0 4px 12px rgba(37, 99, 235, 0.2)",
            opacity: error || !isVideoReady ? 0.5 : 1,
          }}
          aria-label={!error && !isVideoReady ? "Initializing camera feed" : "Capture photo"}
        />
        {!error && !isVideoReady && (
          <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
            Initializing camera feed...
          </span>
        )}
      </div>
    </div>
  );
}
