"use client";

import React, { useState, useRef } from "react";
import { IcoScan } from "../Icons";
import LiveCamera from "./LiveCamera";

interface UploadZoneProps {
  onFileSelected: (file: File) => void;
}

export default function UploadZone({ onFileSelected }: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      onFileSelected(e.dataTransfer.files[0]);
    }
  };

  const handleClick = () => {
    if (!showCamera) {
      fileInputRef.current?.click();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleClick();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFileSelected(e.target.files[0]);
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
    <div
      role="button"
      tabIndex={0}
      aria-label="Upload medicine packaging image by clicking, pressing Enter, or dragging and dropping"
      className="relative w-full max-w-2xl mx-auto rounded-2xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer"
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
      onClick={handleClick}
      onKeyDown={handleKeyDown}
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
          onClick={(e) => {
            e.stopPropagation();
            handleClick();
          }}
          className="btn-primary"
        >
          Select Image
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowCamera(true);
          }}
          className="btn-secondary"
        >
          Use Camera
        </button>
      </div>

      <p style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "24px" }}>
        Supports JPG, PNG, or WebP up to 15 MB
      </p>
    </div>
  );
}
