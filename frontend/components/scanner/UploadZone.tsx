"use client";

import React, { useState, useRef } from "react";
import { IcoScan } from "../Icons";
import LiveCamera from "./LiveCamera";
import { optimizePackagingImage } from "@/lib/imageOptimizer";

interface UploadZoneProps {
  onFileSelected: (file: File) => void;
}

export default function UploadZone({ onFileSelected }: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [cropCenterGuide, setCropCenterGuide] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processSelectedFile = async (rawFile: File) => {
    setIsOptimizing(true);
    try {
      const optimized = await optimizePackagingImage(
        rawFile,
        cropCenterGuide
          ? { cropRect: { x: 0.1, y: 0.15, width: 0.8, height: 0.7 } }
          : undefined
      );
      onFileSelected(optimized);
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleClick = () => {
    if (!showCamera && !isOptimizing) {
      fileInputRef.current?.click();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void processSelectedFile(e.target.files[0]);
    }
  };

  if (showCamera) {
    return (
      <div style={{ width: "100%", padding: "12px 0" }}>
        <LiveCamera
          onCapture={(file) => {
            setShowCamera(false);
            onFileSelected(file);
          }}
          onClose={() => setShowCamera(false)}
        />
      </div>
    );
  }

  return (
    <section
      aria-label="Upload or capture medicine packaging photo"
      className="relative w-full max-w-2xl mx-auto rounded-2xl border-2 border-dashed flex flex-col items-center justify-center"
      style={{
        minHeight: "320px",
        backgroundColor: isDragging ? "var(--blue-dim)" : "var(--card-bg)",
        borderColor: isDragging ? "var(--blue)" : "var(--border)",
        transition: "background-color 0.25s ease, border-color 0.25s ease, transform 0.25s ease",
        transform: isDragging ? "scale(1.01)" : "scale(1)",
        padding: "40px 24px",
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/png, image/jpeg, image/jpg, image/webp"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />

      <div
        style={{
          backgroundColor: "var(--blue-dim)",
          padding: "18px",
          borderRadius: "50%",
          marginBottom: "20px",
        }}
      >
        <IcoScan size={36} color="var(--blue)" />
      </div>

      <h3 style={{ fontSize: "22px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "10px", textAlign: "center" }}>
        Upload or Take a Photo
      </h3>
      <p style={{ color: "var(--text-secondary)", textAlign: "center", maxWidth: "430px", marginBottom: "28px", fontSize: "15px" }}>
        Drag and drop a clear photo of your medicine blister pack, carton, or bottle label.
      </p>

      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", justifyContent: "center" }}>
        <button
          type="button"
          onClick={handleClick}
          disabled={isOptimizing}
          className="btn-primary"
          style={{ minHeight: "44px" }}
        >
          {isOptimizing ? "Optimizing..." : "Select Image"}
        </button>
        <button
          type="button"
          onClick={() => setShowCamera(true)}
          disabled={isOptimizing}
          className="btn-secondary"
          style={{ minHeight: "44px" }}
        >
          Use Camera
        </button>
      </div>

      <button
        type="button"
        onClick={() => setCropCenterGuide((prev) => !prev)}
        aria-pressed={cropCenterGuide}
        style={{
          marginTop: "16px",
          minHeight: "44px",
          padding: "8px 14px",
          borderRadius: "20px",
          border: cropCenterGuide ? "1px solid var(--blue)" : "1px solid var(--border)",
          backgroundColor: cropCenterGuide ? "var(--blue-dim)" : "var(--surface)",
          color: cropCenterGuide ? "var(--blue)" : "var(--text-secondary)",
          fontSize: "12px",
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        {cropCenterGuide ? "✓ Center-Crop Blister Enabled" : "Optional: Center-Crop Strip"}
      </button>

      <p style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "12px" }}>
        Supports JPG, PNG, or WebP up to 15 MB (auto-resized &lt;= 1600px)
      </p>
    </section>
  );
}
