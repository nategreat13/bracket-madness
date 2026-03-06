import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

interface TestModeState {
  testMode: boolean;
  setTestMode: (value: boolean) => Promise<void>;
}

const TestModeContext = createContext<TestModeState>({
  testMode: false,
  setTestMode: async () => {},
});

const STORAGE_KEY = "madness_test_mode";

export function TestModeProvider({ children }: { children: React.ReactNode }) {
  const [testMode, setTestModeState] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((val) => {
      setTestModeState(val === "true");
      setLoaded(true);
    });
  }, []);

  const setTestMode = useCallback(async (value: boolean) => {
    await AsyncStorage.setItem(STORAGE_KEY, String(value));
    setTestModeState(value);
  }, []);

  if (!loaded) return null;

  return (
    <TestModeContext.Provider value={{ testMode, setTestMode }}>
      {children}
    </TestModeContext.Provider>
  );
}

export function useTestMode() {
  return useContext(TestModeContext);
}
