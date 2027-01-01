"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { IcoShield } from "@/components/Icons";
import { useAuth } from "@/context/AuthContext";
import { useBackendStatus } from "@/context/BackendStatusContext";
import {
  verifyGeminiKey,
  VerifyKeyResponse,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  deleteAllUserData,
} from "@/lib/api";
import { useOnlineStatus } from "@/lib/useOnlineStatus";
import {
  saveProfileToFirestore,
  loadProfileFromFirestore,
  deleteProfileFromFirestore,
} from "@/lib/firebaseSync";

const SUGGESTED_ALLERGIES = ["Penicillin", "Sulfa drugs", "Aspirin", "Ibuprofen", "Lactose", "Paracetamol", "NSAIDs"];
const SUGGESTED_CONDITIONS = [
  "GERD / Acid Reflux",
  "Hypertension",
  "Diabetes Type 2",
  "Asthma",
  "Chronic Kidney Disease",
  "Osteoporosis",
  "Peptic Ulcer",
  "Liver Impairment",
  "Pregnancy",
];

const SUGGESTED_MEDICATIONS = [
  "Clopilet 75 (Clopidogrel)",
  "Omez 20 (Omeprazole)",
  "Ecosprin 75 (Aspirin)",
  "Atorva 10 (Atorvastatin)",
  "Glycomet 500 (Metformin)",
  "Telma 40 (Telmisartan)",
  "Ibuprofen 400",
  "Dolo 650 (Paracetamol)",
];

export default function ProfilePage() {
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const { user, updateDisplayName, logout } = useAuth();
  const { status: backendStatus, elapsedSeconds, progress, retry: retryBackendCheck } = useBackendStatus();
  const [fullName, setFullName] = useState("User");
  const [email, setEmail] = useState("user@medlens.health");

  const [allergies, setAllergies] = useState<string[]>([]);
  const [newAllergyInput, setNewAllergyInput] = useState("");
  const [isAddingAllergy, setIsAddingAllergy] = useState(false);

  const [conditions, setConditions] = useState<string[]>([]);
  const [newConditionInput, setNewConditionInput] = useState("");
  const [isAddingCondition, setIsAddingCondition] = useState(false);

  const [medications, setMedications] = useState<string[]>([]);
  const [newMedicationInput, setNewMedicationInput] = useState("");
  const [isAddingMedication, setIsAddingMedication] = useState(false);

  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [keyValidation, setKeyValidation] = useState<VerifyKeyResponse | null>(null);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [showDeleteDataConfirm, setShowDeleteDataConfirm] = useState(false);
  const [isDeletingAccountData, setIsDeletingAccountData] = useState(false);
  const [deleteDataError, setDeleteDataError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      try {
        const storedAllergies = localStorage.getItem("medlens_user_allergies");
        if (storedAllergies) {
          const parsed = JSON.parse(storedAllergies);
          if (Array.isArray(parsed)) setAllergies(parsed);
        }

        const storedConditions = localStorage.getItem("medlens_user_conditions");
        if (storedConditions) {
          const parsed = JSON.parse(storedConditions);
          if (Array.isArray(parsed)) setConditions(parsed);
        }

        const storedMedications = localStorage.getItem("medlens_user_medications");
        if (storedMedications) {
          const parsed = JSON.parse(storedMedications);
          if (Array.isArray(parsed)) setMedications(parsed);
        }

        const storedKey = getStoredGeminiApiKey();
        if (storedKey) setGeminiApiKey(storedKey);

        const storedName = localStorage.getItem("medlens_user_name");
        setFullName(storedName || user?.displayName || "");

        const storedEmail = localStorage.getItem("medlens_user_email");
        setEmail(storedEmail || user?.email || "");
      } catch {
        // Storage read fallback
      }

      if (user?.uid) {
        loadProfileFromFirestore(user.uid).then((cloudProfile) => {
          if (!active || !cloudProfile) return;
          if (cloudProfile.displayName) {
            setFullName(cloudProfile.displayName);
          }
          if (Array.isArray(cloudProfile.allergies) && cloudProfile.allergies.length > 0) {
            setAllergies(cloudProfile.allergies);
          }
          if (Array.isArray(cloudProfile.conditions) && cloudProfile.conditions.length > 0) {
            setConditions(cloudProfile.conditions);
          }
          if (Array.isArray(cloudProfile.medications) && cloudProfile.medications.length > 0) {
            setMedications(cloudProfile.medications);
          }
        });
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [user]);

  const handleRemoveAllergy = (allergyToRemove: string) => {
    setAllergies((prev) => prev.filter((a) => a !== allergyToRemove));
    setHasUnsavedChanges(true);
    setSaveSuccess(false);
  };

  const handleAddAllergy = (itemToAdd?: string) => {
    const val = (itemToAdd || newAllergyInput).trim();
    if (val && !allergies.some((a) => a.toLowerCase() === val.toLowerCase())) {
      setAllergies((prev) => [...prev, val]);
      setNewAllergyInput("");
      setIsAddingAllergy(false);
      setHasUnsavedChanges(true);
      setSaveSuccess(false);
    }
  };

  const handleRemoveCondition = (condToRemove: string) => {
    setConditions((prev) => prev.filter((c) => c !== condToRemove));
    setHasUnsavedChanges(true);
    setSaveSuccess(false);
  };

  const handleAddCondition = (itemToAdd?: string) => {
    const val = (itemToAdd || newConditionInput).trim();
    if (val && !conditions.some((c) => c.toLowerCase() === val.toLowerCase())) {
      setConditions((prev) => [...prev, val]);
      setNewConditionInput("");
      setIsAddingCondition(false);
      setHasUnsavedChanges(true);
      setSaveSuccess(false);
    }
  };

  const handleRemoveMedication = (medToRemove: string) => {
    setMedications((prev) => prev.filter((m) => m !== medToRemove));
    setHasUnsavedChanges(true);
    setSaveSuccess(false);
  };

  const handleAddMedication = (itemToAdd?: string) => {
    const val = (itemToAdd || newMedicationInput).trim();
    if (val && !medications.some((m) => m.toLowerCase() === val.toLowerCase())) {
      setMedications((prev) => [...prev, val]);
      setNewMedicationInput("");
      setIsAddingMedication(false);
      setHasUnsavedChanges(true);
      setSaveSuccess(false);
    }
  };

  const handleTestGeminiKey = async () => {
    if (!geminiApiKey.trim()) {
      setKeyValidation({ valid: false, message: "Please enter a Gemini API key first." });
      return;
    }
    setIsTestingKey(true);
    setKeyValidation(null);
    try {
      const { data, error } = await verifyGeminiKey(geminiApiKey.trim());
      if (error) {
        setKeyValidation({ valid: false, message: error.message });
      } else if (data) {
        setKeyValidation(data);
      }
    } catch {
      setKeyValidation({ valid: false, message: "Connection to verification service failed." });
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    const trimmedName = fullName.trim();

    try {
      localStorage.setItem("medlens_user_allergies", JSON.stringify(allergies));
      localStorage.setItem("medlens_user_conditions", JSON.stringify(conditions));
      localStorage.setItem("medlens_user_medications", JSON.stringify(medications));
      setStoredGeminiApiKey(geminiApiKey);
      localStorage.setItem("medlens_user_name", trimmedName);
      localStorage.setItem("medlens_user_email", email);

      if (trimmedName) {
        await updateDisplayName(trimmedName);
      }

      if (user?.uid) {
        await saveProfileToFirestore(user.uid, {
          displayName: trimmedName || undefined,
          allergies,
          conditions,
          medications,
        });
      }

      setHasUnsavedChanges(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4500);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Could not save your profile changes. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAllAccountData = async () => {
    setIsDeletingAccountData(true);
    setDeleteDataError(null);

    try {
      const { error } = await deleteAllUserData();
      if (error) {
        setDeleteDataError(error.message || "Unable to purge server scan records right now.");
        setIsDeletingAccountData(false);
        return;
      }

      if (user?.uid) {
        await deleteProfileFromFirestore(user.uid);
      }

      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith("medlens_"))
          .forEach((k) => localStorage.removeItem(k));
        Object.keys(sessionStorage)
          .filter((k) => k.startsWith("medlens_") || k.startsWith("scanned_image_") || k === "analysis_id")
          .forEach((k) => sessionStorage.removeItem(k));
      } catch {
        // Ignore storage restrictions
      }

      await logout();
      router.push("/login");
    } catch (err: unknown) {
      setDeleteDataError(err instanceof Error ? err.message : "Failed to delete all account data.");
      setIsDeletingAccountData(false);
    }
  };

  return (
    <div style={{ padding: "32px 24px", maxWidth: "840px", margin: "0 auto" }}>
      <div style={{ marginBottom: "28px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h1 style={{ fontSize: "28px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "8px" }}>
            Health Profile &amp; Safety Settings
          </h1>
          <p style={{ color: "var(--text-secondary)", lineHeight: "1.6", maxWidth: "620px" }}>
            Add your documented drug allergies and medical conditions so MedLens can flag conflicts automatically.
            Optionally connect your personal Google Gemini API key for AI clinical cross-reactivity checks.
          </p>
        </div>

        {hasUnsavedChanges && (
          <span
            style={{
              fontSize: "12px",
              fontWeight: 600,
              padding: "5px 12px",
              borderRadius: "9999px",
              backgroundColor: "var(--surface-amber)",
              color: "var(--amber)",
              border: "1px solid var(--border-amber)",
            }}
          >
            Unsaved changes
          </span>
        )}
      </div>

      {saveSuccess && (
        <div
          role="status"
          style={{
            marginBottom: "24px",
            padding: "16px 20px",
            backgroundColor: "var(--surface-green)",
            border: "1px solid var(--border-green)",
            borderRadius: "12px",
            color: "var(--green)",
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <IcoShield size={20} color="var(--green)" />
          <span>Profile saved. All upcoming scans will cross-check your documented allergies and conditions.</span>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          style={{
            marginBottom: "24px",
            padding: "16px 20px",
            backgroundColor: "var(--red-dim)",
            border: "1px solid var(--border-red)",
            borderRadius: "12px",
            color: "var(--red)",
            fontWeight: 500,
          }}
        >
          {saveError}
        </div>
      )}

      {/* Personal Info */}
      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          padding: "24px",
          marginBottom: "24px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <h2 style={{ fontSize: "18px", fontWeight: 600, marginBottom: "20px", color: "var(--text-primary)" }}>
          Personal Information
        </h2>

        <div className="mobile-col">
          <div>
            <label htmlFor="profile-name" style={{ display: "block", fontSize: "14px", fontWeight: 500, marginBottom: "8px", color: "var(--text-primary)" }}>
              Full Name
            </label>
            <input
              id="profile-name"
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                setHasUnsavedChanges(true);
              }}
              style={{
                width: "100%",
                padding: "12px 14px",
                borderRadius: "8px",
                border: "1px solid var(--border)",
                backgroundColor: "var(--input-bg)",
                color: "var(--text-primary)",
                fontSize: "15px",
              }}
            />
          </div>
          <div>
            <label htmlFor="profile-email" style={{ display: "block", fontSize: "14px", fontWeight: 500, marginBottom: "8px", color: "var(--text-primary)" }}>
              Email Address
            </label>
            <input
              id="profile-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setHasUnsavedChanges(true);
              }}
              style={{
                width: "100%",
                padding: "12px 14px",
                borderRadius: "8px",
                border: "1px solid var(--border)",
                backgroundColor: "var(--input-bg)",
                color: "var(--text-primary)",
                fontSize: "15px",
              }}
            />
          </div>
        </div>
      </div>

      {/* Documented Allergies */}
      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          padding: "24px",
          marginBottom: "24px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: 600, color: "var(--text-primary)" }}>
            Documented Drug Allergies &amp; Sensitivities
          </h2>
          <span
            style={{
              fontSize: "12px",
              padding: "3px 10px",
              borderRadius: "12px",
              backgroundColor: allergies.length > 0 ? "var(--red-dim)" : "var(--surface-alt)",
              color: allergies.length > 0 ? "var(--red)" : "var(--text-secondary)",
              border: `1px solid ${allergies.length > 0 ? "var(--border-red)" : "var(--border)"}`,
              fontWeight: 600,
            }}
          >
            {allergies.length} Documented
          </span>
        </div>
        <p style={{ fontSize: "14px", color: "var(--text-secondary)", marginBottom: "20px", lineHeight: "1.5" }}>
          Add only substances or drug classes that trigger adverse reactions for you (e.g., <em>Penicillin, Sulfa, Ibuprofen</em>).
        </p>

        {allergies.length === 0 && !isAddingAllergy && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "8px",
              backgroundColor: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
              fontSize: "13px",
              marginBottom: "14px",
            }}
          >
            No drug allergies saved yet. Add one below or pick a common suggestion if applicable.
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
          {allergies.map((allergy) => (
              <div
                key={allergy}
                style={{
                  backgroundColor: "var(--red-dim)",
                  color: "var(--red)",
                  padding: "0 2px 0 12px",
                  borderRadius: "8px",
                  fontSize: "14px",
                  fontWeight: 500,
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  border: "1px solid var(--border-red)",
                }}
              >
                <span>{allergy}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveAllergy(allergy)}
                  aria-label={`Remove allergy ${allergy}`}
                  style={{
                    background: "none",
                    border: "none",
                    color: "inherit",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: "44px",
                    minHeight: "44px",
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
          ))}

          {isAddingAllergy ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddAllergy();
              }}
              style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}
            >
              <input
                type="text"
                autoFocus
                aria-label="New drug allergy"
                placeholder="e.g. Sulfa drugs"
                value={newAllergyInput}
                onChange={(e) => setNewAllergyInput(e.target.value)}
                style={{
                  padding: "7px 12px",
                  borderRadius: "6px",
                  border: "1px solid var(--blue)",
                  backgroundColor: "var(--input-bg)",
                  color: "var(--text-primary)",
                  fontSize: "14px",
                }}
              />
              <button
                type="submit"
                style={{
                  backgroundColor: "var(--blue)",
                  color: "#ffffff",
                  border: "none",
                  padding: "8px 14px",
                  borderRadius: "6px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setIsAddingAllergy(false)}
                style={{
                  backgroundColor: "transparent",
                  color: "var(--text-secondary)",
                  border: "1px solid var(--border)",
                  padding: "7px 10px",
                  borderRadius: "6px",
                  fontSize: "13px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsAddingAllergy(true)}
              style={{
                backgroundColor: "transparent",
                border: "1px dashed var(--border)",
                color: "var(--blue)",
                padding: "8px 16px",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              + Add Allergy
            </button>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "12px", color: "var(--text-secondary)" }}>
          <span>Common allergies:</span>
          {SUGGESTED_ALLERGIES.filter((s) => !allergies.some((a) => a.toLowerCase() === s.toLowerCase())).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => handleAddAllergy(item)}
              style={{
                padding: "4px 10px",
                borderRadius: "12px",
                border: "1px solid var(--border)",
                backgroundColor: "var(--surface)",
                color: "var(--text-secondary)",
                cursor: "pointer",
                fontSize: "12px",
              }}
            >
              + {item}
            </button>
          ))}
        </div>
      </div>

      {/* Pre-Existing Health Conditions */}
      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          padding: "24px",
          marginBottom: "24px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: 600, color: "var(--text-primary)" }}>
            Pre-Existing Health Conditions
          </h2>
          <span
            style={{
              fontSize: "12px",
              padding: "3px 10px",
              borderRadius: "12px",
              backgroundColor: "var(--surface-blue)",
              color: "var(--blue)",
              border: "1px solid var(--blue-border)",
              fontWeight: 600,
            }}
          >
            {conditions.length} Documented
          </span>
        </div>
        <p style={{ fontSize: "14px", color: "var(--text-secondary)", marginBottom: "20px", lineHeight: "1.5" }}>
          Add diagnosed conditions to check whether a scanned medicine requires extra caution or avoids organ stress.
        </p>

        {conditions.length === 0 && !isAddingCondition && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "8px",
              backgroundColor: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
              fontSize: "13px",
              marginBottom: "14px",
            }}
          >
            No medical conditions saved yet.
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
          {conditions.map((cond) => (
            <div
              key={cond}
              style={{
                backgroundColor: "var(--surface-blue)",
                color: "var(--blue)",
                padding: "0 2px 0 12px",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 500,
                display: "flex",
                alignItems: "center",
                gap: "4px",
                border: "1px solid var(--blue-border)",
              }}
            >
              <span>{cond}</span>
              <button
                type="button"
                onClick={() => handleRemoveCondition(cond)}
                aria-label={`Remove condition ${cond}`}
                style={{
                  background: "none",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minWidth: "44px",
                  minHeight: "44px",
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          ))}

          {isAddingCondition ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddCondition();
              }}
              style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}
            >
              <input
                type="text"
                autoFocus
                aria-label="New health condition"
                placeholder="e.g. Hypertension"
                value={newConditionInput}
                onChange={(e) => setNewConditionInput(e.target.value)}
                style={{
                  padding: "7px 12px",
                  borderRadius: "6px",
                  border: "1px solid var(--blue)",
                  backgroundColor: "var(--input-bg)",
                  color: "var(--text-primary)",
                  fontSize: "14px",
                }}
              />
              <button
                type="submit"
                style={{
                  backgroundColor: "var(--blue)",
                  color: "#ffffff",
                  border: "none",
                  padding: "8px 14px",
                  borderRadius: "6px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setIsAddingCondition(false)}
                style={{
                  backgroundColor: "transparent",
                  color: "var(--text-secondary)",
                  border: "1px solid var(--border)",
                  padding: "7px 10px",
                  borderRadius: "6px",
                  fontSize: "13px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsAddingCondition(true)}
              style={{
                backgroundColor: "transparent",
                border: "1px dashed var(--border)",
                color: "var(--blue)",
                padding: "8px 16px",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              + Add Condition
            </button>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "12px", color: "var(--text-secondary)" }}>
          <span>Common conditions:</span>
          {SUGGESTED_CONDITIONS.filter((s) => !conditions.some((c) => c.toLowerCase() === s.toLowerCase())).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => handleAddCondition(item)}
              style={{
                padding: "4px 10px",
                borderRadius: "12px",
                border: "1px solid var(--border)",
                backgroundColor: "var(--surface)",
                color: "var(--text-secondary)",
                cursor: "pointer",
                fontSize: "12px",
              }}
            >
              + {item}
            </button>
          ))}
        </div>
      </div>

      {/* Current Daily Medications */}
      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          padding: "24px",
          marginBottom: "24px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: 600, color: "var(--text-primary)" }}>
            Current Daily Medications
          </h2>
          <span
            style={{
              fontSize: "12px",
              padding: "3px 10px",
              borderRadius: "12px",
              backgroundColor: "var(--surface-green)",
              color: "var(--green)",
              border: "1px solid var(--border-green)",
              fontWeight: 600,
            }}
          >
            {medications.length} Active
          </span>
        </div>
        <p style={{ fontSize: "14px", color: "var(--text-secondary)", marginBottom: "20px", lineHeight: "1.5" }}>
          List medicines you take regularly so MedLens automatically flags drug-drug interactions and duplicate salts when you scan a new pack.
        </p>

        {medications.length === 0 && !isAddingMedication && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "8px",
              backgroundColor: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
              fontSize: "13px",
              marginBottom: "14px",
            }}
          >
            No daily medications saved yet.
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
          {medications.map((med) => (
            <div
              key={med}
              style={{
                backgroundColor: "var(--surface-green)",
                color: "var(--green)",
                padding: "0 2px 0 12px",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 500,
                display: "flex",
                alignItems: "center",
                gap: "4px",
                border: "1px solid var(--border-green)",
              }}
            >
              <span>{med}</span>
              <button
                type="button"
                onClick={() => handleRemoveMedication(med)}
                aria-label={`Remove medication ${med}`}
                style={{
                  background: "none",
                  border: "none",
                  color: "inherit",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minWidth: "44px",
                  minHeight: "44px",
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          ))}

          {isAddingMedication ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddMedication();
              }}
              style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}
            >
              <input
                type="text"
                autoFocus
                aria-label="New daily medication"
                placeholder="e.g. Clopilet 75 or Omeprazole"
                value={newMedicationInput}
                onChange={(e) => setNewMedicationInput(e.target.value)}
                style={{
                  padding: "7px 12px",
                  borderRadius: "6px",
                  border: "1px solid var(--blue)",
                  backgroundColor: "var(--input-bg)",
                  color: "var(--text-primary)",
                  fontSize: "14px",
                }}
              />
              <button
                type="submit"
                style={{
                  backgroundColor: "var(--blue)",
                  color: "#ffffff",
                  border: "none",
                  padding: "8px 14px",
                  borderRadius: "6px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setIsAddingMedication(false)}
                style={{
                  backgroundColor: "transparent",
                  color: "var(--text-secondary)",
                  border: "1px solid var(--border)",
                  padding: "7px 10px",
                  borderRadius: "6px",
                  fontSize: "13px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsAddingMedication(true)}
              style={{
                backgroundColor: "transparent",
                border: "1px dashed var(--border)",
                color: "var(--blue)",
                padding: "8px 16px",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              + Add Medication
            </button>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "12px", color: "var(--text-secondary)" }}>
          <span>Common medications:</span>
          {SUGGESTED_MEDICATIONS.filter((s) => !medications.some((m) => m.toLowerCase() === s.toLowerCase())).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => handleAddMedication(item)}
              style={{
                padding: "4px 10px",
                borderRadius: "12px",
                border: "1px solid var(--border)",
                backgroundColor: "var(--surface)",
                color: "var(--text-secondary)",
                cursor: "pointer",
                fontSize: "12px",
              }}
            >
              + {item}
            </button>
          ))}
        </div>
      </div>

      {/* BYOK Gemini API Key */}
      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: "16px",
          padding: "24px",
          marginBottom: "32px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "6px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: 600, color: "var(--text-primary)" }}>
            Google Gemini API Key
          </h2>
          <span
            style={{
              fontSize: "12px",
              padding: "3px 10px",
              borderRadius: "12px",
              backgroundColor: "var(--surface-alt)",
              color: "var(--text-secondary)",
              fontWeight: 600,
              border: "1px solid var(--border)",
            }}
          >
            Optional • Bring Your Own Key
          </span>
        </div>
        <p style={{ fontSize: "14px", color: "var(--text-secondary)", lineHeight: "1.5" }}>
          Add your own Google Gemini API key for AI-powered cross-reactivity insights. Without a key, MedLens runs using deterministic pharmacopeia rules.
        </p>

        <div style={{ marginTop: "20px" }}>
          <label htmlFor="profile-gemini-key" style={{ display: "block", fontSize: "14px", fontWeight: 500, marginBottom: "8px", color: "var(--text-primary)" }}>
            Gemini API Key
          </label>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ position: "relative", flex: "1 1 260px" }}>
              <input
                id="profile-gemini-key"
                type={showApiKey ? "text" : "password"}
                placeholder="Enter your Gemini API key..."
                value={geminiApiKey}
                onChange={(e) => {
                  setGeminiApiKey(e.target.value);
                  setKeyValidation(null);
                  setHasUnsavedChanges(true);
                }}
                style={{
                  width: "100%",
                  padding: "12px 54px 12px 14px",
                  borderRadius: "8px",
                  border: "1px solid var(--border)",
                  backgroundColor: "var(--input-bg)",
                  color: "var(--text-primary)",
                  fontSize: "14px",
                  fontFamily: "var(--font-mono)",
                }}
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                style={{
                  position: "absolute",
                  right: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--text-secondary)",
                  fontSize: "12px",
                  fontWeight: 600,
                }}
              >
                {showApiKey ? "Hide" : "Show"}
              </button>
            </div>

            <button
              type="button"
              onClick={handleTestGeminiKey}
              disabled={isTestingKey || !geminiApiKey.trim()}
              style={{
                backgroundColor: "var(--surface)",
                color: "var(--text-primary)",
                border: "1px solid var(--border)",
                padding: "12px 20px",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 600,
                cursor: isTestingKey || !geminiApiKey.trim() ? "not-allowed" : "pointer",
                opacity: !geminiApiKey.trim() ? 0.6 : 1,
                whiteSpace: "nowrap",
              }}
            >
              {isTestingKey ? "Testing..." : "Test Key"}
            </button>
          </div>

          {keyValidation && (
            <div
              role="status"
              style={{
                marginTop: "12px",
                padding: "10px 14px",
                borderRadius: "8px",
                fontSize: "13px",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                backgroundColor: keyValidation.valid ? "var(--surface-green)" : "var(--red-dim)",
                color: keyValidation.valid ? "var(--green)" : "var(--red)",
                border: `1px solid ${keyValidation.valid ? "var(--border-green)" : "var(--border-red)"}`,
              }}
            >
              <span>{keyValidation.message}</span>
            </div>
          )}

          <div style={{ marginTop: "12px", fontSize: "12px", color: "var(--text-secondary)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
            <span>Stored locally in your browser and sent only when running personalized checks.</span>
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noreferrer"
              style={{ color: "var(--blue)", textDecoration: "none", fontWeight: 600 }}
            >
              Get free Gemini API Key ↗
            </a>
          </div>
        </div>
      </div>

      {/* Global Save Button */}
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "32px" }}>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={isSaving}
          className="btn-primary"
          style={{
            padding: "14px 32px",
            fontSize: "15.5px",
            opacity: isSaving ? 0.7 : 1,
          }}
        >
          {isSaving ? "Saving..." : "Save Profile Settings"}
        </button>
      </div>

      {/* Backend Server Status */}
      {(() => {
        const badgeStyles =
          backendStatus === "ready"
            ? {
                label: "Online",
                bg: "var(--surface-green)",
                color: "var(--green)",
                border: "var(--border-green)",
                detail: "API server is awake and ready for packaging scans.",
              }
            : backendStatus === "waking"
              ? {
                  label: `Waking up · ${elapsedSeconds}s`,
                  bg: "var(--surface-amber)",
                  color: "var(--amber)",
                  border: "var(--border-amber)",
                  detail: "Cold-starting on free-tier hosting (usually 40–60s). Scans will start automatically once ready.",
                }
              : backendStatus === "timeout"
                ? {
                    label: "Unreachable",
                    bg: "var(--red-dim)",
                    color: "var(--red)",
                    border: "var(--border-red)",
                    detail: `API server did not respond after ${elapsedSeconds}s. Please try again.`,
                  }
                : backendStatus === "offline"
                  ? {
                      label: "Offline",
                      bg: "var(--surface-alt)",
                      color: "var(--text-secondary)",
                      border: "var(--border)",
                      detail: "No internet connection detected. Reconnect to reach the API server.",
                    }
                  : {
                      label: "Checking...",
                      bg: "var(--surface-blue)",
                      color: "var(--blue)",
                      border: "var(--blue-border)",
                      detail: "Checking live API server availability...",
                    };

        return (
          <div
            style={{
              backgroundColor: "var(--card-bg)",
              border: "1px solid var(--border)",
              borderRadius: "16px",
              padding: "24px",
              marginBottom: "24px",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
                Backend Server Status
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span
                  role="status"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    padding: "4px 12px",
                    borderRadius: "9999px",
                    backgroundColor: badgeStyles.bg,
                    color: badgeStyles.color,
                    border: `1px solid ${badgeStyles.border}`,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {(backendStatus === "waking" || backendStatus === "checking") && (
                    <span
                      aria-hidden="true"
                      style={{
                        width: "11px",
                        height: "11px",
                        borderRadius: "50%",
                        border: `2px solid ${badgeStyles.border}`,
                        borderTopColor: badgeStyles.color,
                        animation: "spin 0.85s linear infinite",
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <span>{badgeStyles.label}</span>
                </span>

                {(backendStatus === "ready" || backendStatus === "timeout") && (
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={retryBackendCheck}
                    style={{
                      backgroundColor: "var(--surface)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      padding: "6px 12px",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      cursor: isOnline ? "pointer" : "not-allowed",
                      opacity: isOnline ? 1 : 0.55,
                      minHeight: "34px",
                    }}
                  >
                    {backendStatus === "timeout" ? "Retry" : "Check again"}
                  </button>
                )}
              </div>
            </div>

            <p style={{ fontSize: "14px", color: "var(--text-secondary)", lineHeight: "1.5", margin: 0 }}>
              {badgeStyles.detail}
            </p>

            {backendStatus === "waking" && (
              <div
                role="progressbar"
                aria-label="API server wake-up progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
                style={{
                  marginTop: "14px",
                  width: "100%",
                  height: "4px",
                  borderRadius: "9999px",
                  backgroundColor: "rgba(180, 83, 9, 0.14)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${progress}%`,
                    height: "100%",
                    backgroundColor: "var(--amber)",
                    transition: "width 250ms linear",
                  }}
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* Privacy & Account Data Deletion */}
      <div
        style={{
          backgroundColor: "var(--card-bg)",
          border: "1px solid var(--border-red)",
          borderRadius: "16px",
          padding: "24px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <h2 style={{ fontSize: "18px", fontWeight: 600, color: "var(--red)", marginBottom: "6px" }}>
          Privacy &amp; Data Management
        </h2>
        <p style={{ fontSize: "14px", color: "var(--text-secondary)", lineHeight: "1.5", marginBottom: "16px" }}>
          Permanently erase all saved scan analyses, feedback entries, synced health profile records, and local browser data associated with this account.
        </p>

        {deleteDataError && (
          <div
            role="alert"
            style={{
              marginBottom: "14px",
              padding: "12px 14px",
              borderRadius: "8px",
              backgroundColor: "var(--red-dim)",
              border: "1px solid var(--border-red)",
              color: "var(--red)",
              fontSize: "13px",
              fontWeight: 500,
            }}
          >
            {deleteDataError}
          </div>
        )}

        {showDeleteDataConfirm ? (
          <div
            role="region"
            aria-label="Confirm permanent data deletion"
            style={{
              padding: "16px",
              borderRadius: "12px",
              backgroundColor: "var(--red-dim)",
              border: "1px solid var(--border-red)",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <p style={{ fontSize: "13.5px", fontWeight: 600, color: "var(--red)", margin: 0 }}>
              This permanently deletes all your scan history and profile data on the server and signs you out. This action cannot be undone.
            </p>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={!isOnline || isDeletingAccountData}
                onClick={() => void handleDeleteAllAccountData()}
                style={{
                  padding: "10px 18px",
                  minHeight: "44px",
                  borderRadius: "8px",
                  border: "1px solid #dc2626",
                  backgroundColor: "#dc2626",
                  color: "#ffffff",
                  fontSize: "13.5px",
                  fontWeight: 600,
                  cursor: !isOnline || isDeletingAccountData ? "not-allowed" : "pointer",
                  opacity: !isOnline || isDeletingAccountData ? 0.65 : 1,
                }}
              >
                {isDeletingAccountData ? "Deleting All Data..." : "Confirm Permanent Deletion"}
              </button>
              <button
                type="button"
                disabled={isDeletingAccountData}
                onClick={() => {
                  setShowDeleteDataConfirm(false);
                  setDeleteDataError(null);
                }}
                style={{
                  padding: "10px 16px",
                  minHeight: "44px",
                  borderRadius: "8px",
                  border: "1px solid var(--border)",
                  backgroundColor: "var(--card-bg)",
                  color: "var(--text-primary)",
                  fontSize: "13.5px",
                  fontWeight: 600,
                  cursor: isDeletingAccountData ? "not-allowed" : "pointer",
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => {
              setDeleteDataError(null);
              setShowDeleteDataConfirm(true);
            }}
            style={{
              padding: "10px 18px",
              minHeight: "44px",
              borderRadius: "8px",
              border: "1px solid var(--border-red)",
              backgroundColor: "transparent",
              color: "var(--red)",
              fontSize: "14px",
              fontWeight: 600,
              cursor: !isOnline ? "not-allowed" : "pointer",
              opacity: !isOnline ? 0.55 : 1,
            }}
          >
            {isOnline ? "Delete All My Data" : "Delete All My Data (Reconnect required)"}
          </button>
        )}
      </div>
    </div>
  );
}
