import { doc, getDoc, setDoc, deleteDoc } from "firebase/firestore";
import { db } from "./firebase";

export interface UserHealthProfile {
  displayName?: string;
  allergies: string[];
  conditions: string[];
  medications?: string[];
  updatedAt?: string;
}

/**
 * Saves health profile to Cloud Firestore under users/{uid}/profile.
 * Gracefully falls back if Firestore is offline or uninitialized.
 */
export async function saveProfileToFirestore(
  uid: string,
  profile: UserHealthProfile
): Promise<boolean> {
  if (!db || !uid) return false;
  try {
    const userDocRef = doc(db, "users", uid);
    await setDoc(
      userDocRef,
      {
        profile: {
          ...(profile.displayName !== undefined ? { displayName: profile.displayName } : {}),
          allergies: profile.allergies,
          conditions: profile.conditions,
          medications: profile.medications ?? [],
          updatedAt: new Date().toISOString(),
        },
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn("Firestore profile sync notice (non-fatal):", err);
    return false;
  }
}

/**
 * Loads health profile from Cloud Firestore and syncs to localStorage.
 */
export async function loadProfileFromFirestore(
  uid: string
): Promise<UserHealthProfile | null> {
  if (!db || !uid) return null;
  try {
    const userDocRef = doc(db, "users", uid);
    const snap = await getDoc(userDocRef);
    if (snap.exists()) {
      const data = snap.data();
      if (data?.profile) {
        const profile: UserHealthProfile = {
          displayName: typeof data.profile.displayName === "string" ? data.profile.displayName : undefined,
          allergies: Array.isArray(data.profile.allergies) ? data.profile.allergies : [],
          conditions: Array.isArray(data.profile.conditions) ? data.profile.conditions : [],
          medications: Array.isArray(data.profile.medications) ? data.profile.medications : undefined,
          updatedAt: data.profile.updatedAt,
        };
        // Sync to local device cache
        try {
          if (profile.displayName) {
            localStorage.setItem("medlens_user_name", profile.displayName);
          }
          localStorage.setItem("medlens_user_allergies", JSON.stringify(profile.allergies));
          localStorage.setItem("medlens_user_conditions", JSON.stringify(profile.conditions));
          if (profile.medications) {
            localStorage.setItem("medlens_user_medications", JSON.stringify(profile.medications));
          }
        } catch {
          // Ignore local storage error
        }
        return profile;
      }
    }
    return null;
  } catch (err) {
    console.warn("Firestore profile fetch notice (non-fatal):", err);
    return null;
  }
}

/**
 * Deletes the user's Cloud Firestore profile document under users/{uid}.
 */
export async function deleteProfileFromFirestore(uid: string): Promise<boolean> {
  if (!db || !uid) return false;
  try {
    await deleteDoc(doc(db, "users", uid));
    return true;
  } catch (err) {
    console.warn("Firestore profile deletion notice (non-fatal):", err);
    return false;
  }
}

export function getSavedDailyMedications(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("medlens_user_medications");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function isMedicationInDailyList(medLabel: string, list: string[]): boolean {
  const target = medLabel.trim().toLowerCase();
  if (!target) return false;
  return list.some((m) => m.trim().toLowerCase() === target);
}

/**
 * Toggles a medicine in the user's Current Daily Medications list (localStorage + Firestore).
 */
export async function toggleDailyMedication(
  medLabel: string,
  uid?: string
): Promise<{ medications: string[]; added: boolean }> {
  const trimmed = medLabel.trim();
  const current = getSavedDailyMedications();
  if (!trimmed) {
    return { medications: current, added: false };
  }

  const exists = isMedicationInDailyList(trimmed, current);
  const next = exists
    ? current.filter((m) => m.trim().toLowerCase() !== trimmed.toLowerCase())
    : [...current, trimmed];

  let allergies: string[] = [];
  let conditions: string[] = [];
  try {
    localStorage.setItem("medlens_user_medications", JSON.stringify(next));
    const rawAllergies = localStorage.getItem("medlens_user_allergies");
    if (rawAllergies) {
      const parsed = JSON.parse(rawAllergies);
      if (Array.isArray(parsed)) allergies = parsed;
    }
    const rawConditions = localStorage.getItem("medlens_user_conditions");
    if (rawConditions) {
      const parsed = JSON.parse(rawConditions);
      if (Array.isArray(parsed)) conditions = parsed;
    }
  } catch {
    // Storage fallback
  }

  if (uid) {
    await saveProfileToFirestore(uid, { allergies, conditions, medications: next });
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("medlens:medications-updated", { detail: next }));
  }

  return { medications: next, added: !exists };
}
