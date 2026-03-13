import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { onAuthStateChanged, User as FirebaseUser } from "firebase/auth";
import { firebaseAuth } from "../firebase";
import { apiGet } from "../services/api";
import { logger } from "../services/logger";
import type { User } from "@madness/shared";

interface AuthState {
  firebaseUser: FirebaseUser | null;
  profile: User | null;
  isLoading: boolean;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  firebaseUser: null,
  profile: null,
  isLoading: true,
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }
    });
    return unsubscribe;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!firebaseAuth.currentUser) {
      setProfile(null);
      return;
    }
    try {
      const { user } = await apiGet<{ user: User }>("/auth/profile");
      setProfile(user);
    } catch (e) {
      logger.error("AuthContext", "Failed to fetch profile", e);
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    if (firebaseUser) {
      refreshProfile().finally(() => setIsLoading(false));
    }
  }, [firebaseUser, refreshProfile]);

  return (
    <AuthContext.Provider value={{ firebaseUser, profile, isLoading, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
