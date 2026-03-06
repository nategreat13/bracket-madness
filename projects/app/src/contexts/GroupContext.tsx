import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { apiGet } from "../services/api";
import { useTestMode } from "./TestModeContext";
import type { Group } from "@madness/shared";

interface GroupState {
  groups: Group[];
  currentGroup: Group | null;
  isLoading: boolean;
  refreshGroups: () => Promise<void>;
  setCurrentGroup: (group: Group | null) => void;
}

const GroupContext = createContext<GroupState>({
  groups: [],
  currentGroup: null,
  isLoading: false,
  refreshGroups: async () => {},
  setCurrentGroup: () => {},
});

export function GroupProvider({ children }: { children: React.ReactNode }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [currentGroup, setCurrentGroup] = useState<Group | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { testMode } = useTestMode();

  const refreshGroups = useCallback(async () => {
    setIsLoading(true);
    try {
      const { groups: fetched } = await apiGet<{ groups: Group[] }>("/groups");
      setGroups(fetched);
    } catch {
      setGroups([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Re-fetch groups when test mode changes
  useEffect(() => {
    refreshGroups();
  }, [testMode]);

  return (
    <GroupContext.Provider value={{ groups, currentGroup, isLoading, refreshGroups, setCurrentGroup }}>
      {children}
    </GroupContext.Provider>
  );
}

export function useGroup() {
  return useContext(GroupContext);
}
