import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { apiGet } from "../services/api";
import { logger } from "../services/logger";
import { useAuth } from "./AuthContext";
import { useTestMode } from "./TestModeContext";
import type { Group } from "@madness/shared";

interface GroupState {
  groups: Group[];
  currentGroup: Group | null;
  isLoading: boolean;
  error: string | null;
  refreshGroups: () => Promise<void>;
  setCurrentGroup: (group: Group | null) => void;
}

const GroupContext = createContext<GroupState>({
  groups: [],
  currentGroup: null,
  isLoading: false,
  error: null,
  refreshGroups: async () => {},
  setCurrentGroup: () => {},
});

export function GroupProvider({ children }: { children: React.ReactNode }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [currentGroup, setCurrentGroup] = useState<Group | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { firebaseUser } = useAuth();
  const { testMode } = useTestMode();

  const refreshGroups = useCallback(async () => {
    if (!firebaseUser) {
      setGroups([]);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const { groups: fetched } = await apiGet<{ groups: Group[] }>("/groups");
      setGroups(fetched);
    } catch (e) {
      logger.error("GroupContext", "Failed to fetch groups", e);
      setError(e instanceof Error ? e.message : "Failed to load groups");
      setGroups([]);
    } finally {
      setIsLoading(false);
    }
  }, [firebaseUser]);

  // Re-fetch groups when auth state or test mode changes
  useEffect(() => {
    refreshGroups();
  }, [firebaseUser, testMode]);

  return (
    <GroupContext.Provider value={{ groups, currentGroup, isLoading, error, refreshGroups, setCurrentGroup }}>
      {children}
    </GroupContext.Provider>
  );
}

export function useGroup() {
  return useContext(GroupContext);
}
