"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode } from "react";
import {
  User,
  onIdTokenChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth, googleProvider, isFirebaseConfigured } from "@/lib/firebase";
import { loadProfileFromFirestore } from "@/lib/firebaseSync";
import {
  clearStoredGeminiApiKey,
  getClientSessionId,
  revokeAuthSession,
  rotateClientSessionId,
} from "@/lib/api";

export interface MedLensUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  isAnonymous?: boolean;
}

interface AuthContextType {
  user: MedLensUser | null;
  loading: boolean;
  isFirebaseReady: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string) => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  isFirebaseReady: false,
  signInWithGoogle: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  updateDisplayName: async () => {},
  logout: async () => {},
  getIdToken: async () => null,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MedLensUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isFirebaseConfigured && auth) {
      const unsubscribe = onIdTokenChanged(auth, async (firebaseUser: User | null) => {
        if (firebaseUser) {
          setUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split("@")[0] : "User"),
            photoURL: firebaseUser.photoURL,
            isAnonymous: firebaseUser.isAnonymous,
          });
          // Sync refreshed ID token and cloud health profile for immediate cross-device availability
          try {
            const token = await firebaseUser.getIdToken();
            localStorage.setItem("medlens_auth_token", token);
            localStorage.setItem("medlens_session_id", firebaseUser.uid);
          } catch {
            // Ignore token storage errors
          }
          try {
            const cloudProfile = await loadProfileFromFirestore(firebaseUser.uid);
            if (cloudProfile) {
              if (Array.isArray(cloudProfile.allergies) && cloudProfile.allergies.length > 0) {
                localStorage.setItem("medlens_user_allergies", JSON.stringify(cloudProfile.allergies));
              }
              if (Array.isArray(cloudProfile.conditions) && cloudProfile.conditions.length > 0) {
                localStorage.setItem("medlens_user_conditions", JSON.stringify(cloudProfile.conditions));
              }
              if (Array.isArray(cloudProfile.medications) && cloudProfile.medications.length > 0) {
                localStorage.setItem("medlens_user_medications", JSON.stringify(cloudProfile.medications));
              }
            }
          } catch {
            // Non-blocking Firestore sync fallback
          }
        } else {
          setUser(null);
          localStorage.removeItem("medlens_auth_token");
        }
        setLoading(false);
      });

      return () => unsubscribe();
    } else {
      // Local development fallback session if Firebase keys are not yet populated
      const timer = setTimeout(() => {
        try {
          const localUser = localStorage.getItem("medlens_local_user");
          if (localUser) {
            setUser(JSON.parse(localUser));
          }
        } catch {
          setUser(null);
        } finally {
          setLoading(false);
        }
      }, 0);
      return () => clearTimeout(timer);
    }
  }, []);

  const signInWithGoogle = async () => {
    if (isFirebaseConfigured && auth && googleProvider) {
      await signInWithPopup(auth, googleProvider);
    } else {
      // Dev mode local mock user
      const mockUser: MedLensUser = {
        uid: "usr_google_dev_demo",
        email: "user@medlens.health",
        displayName: "User",
        photoURL: null,
      };
      setUser(mockUser);
      localStorage.setItem("medlens_local_user", JSON.stringify(mockUser));
      localStorage.setItem("medlens_session_id", mockUser.uid);
    }
  };

  const signInWithEmail = async (email: string, pass: string) => {
    if (isFirebaseConfigured && auth) {
      await signInWithEmailAndPassword(auth, email, pass);
    } else {
      const mockUser: MedLensUser = {
        uid: `usr_${email.replace(/[^a-zA-Z0-9]/g, "_")}`,
        email,
        displayName: email.split("@")[0],
        photoURL: null,
      };
      setUser(mockUser);
      localStorage.setItem("medlens_local_user", JSON.stringify(mockUser));
      localStorage.setItem("medlens_session_id", mockUser.uid);
    }
  };

  const signUpWithEmail = async (email: string, pass: string) => {
    if (isFirebaseConfigured && auth) {
      await createUserWithEmailAndPassword(auth, email, pass);
    } else {
      await signInWithEmail(email, pass);
    }
  };

  const logout = async () => {
    if (isFirebaseConfigured && auth) {
      if (auth.currentUser) {
        await revokeAuthSession().catch(() => false);
      }
      await signOut(auth);
    }
    setUser(null);
    localStorage.removeItem("medlens_local_user");
    localStorage.removeItem("medlens_auth_token");
    rotateClientSessionId();
    localStorage.removeItem("medlens_user_allergies");
    localStorage.removeItem("medlens_user_conditions");
    localStorage.removeItem("medlens_user_medications");
    localStorage.removeItem("medlens_user_name");
    localStorage.removeItem("medlens_user_email");
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key && (key.startsWith("scanned_image_") || key === "analysis_id")) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {
      // Ignore storage restrictions
    }
    clearStoredGeminiApiKey();
  };

  const updateDisplayName = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (isFirebaseConfigured && auth?.currentUser) {
      await updateProfile(auth.currentUser, { displayName: trimmed });
    }
    setUser((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, displayName: trimmed };
      try {
        if (localStorage.getItem("medlens_local_user")) {
          localStorage.setItem("medlens_local_user", JSON.stringify(updated));
        }
      } catch {
        // Ignore storage restrictions
      }
      return updated;
    });
    try {
      localStorage.setItem("medlens_user_name", trimmed);
    } catch {
      // Ignore storage restrictions
    }
  };

  const getIdToken = async (): Promise<string | null> => {
    if (isFirebaseConfigured && auth?.currentUser) {
      return auth.currentUser.getIdToken();
    }
    return localStorage.getItem("medlens_auth_token") || getClientSessionId() || null;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isFirebaseReady: isFirebaseConfigured,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        updateDisplayName,
        logout,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
