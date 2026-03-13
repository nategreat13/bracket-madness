import { Slot, useRouter, useSegments } from "expo-router";
import * as Updates from "expo-updates";
import { useEffect } from "react";
import { View } from "react-native";
import { AuthProvider, useAuth } from "../src/contexts/AuthContext";
import { GroupProvider } from "../src/contexts/GroupContext";
import { TestModeProvider } from "../src/contexts/TestModeContext";
import { ErrorBoundary } from "../src/components/ErrorBoundary";
import { logger } from "../src/services/logger";
import { colors } from "../src/theme";

function AuthGate() {
  const { firebaseUser, profile, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === "(auth)";

    if (!firebaseUser && !inAuthGroup) {
      router.replace("/(auth)/sign-in");
    } else if (firebaseUser && !profile && segments.join("/") !== "(auth)/profile-setup") {
      router.replace("/(auth)/profile-setup");
    } else if (firebaseUser && profile && inAuthGroup) {
      router.replace("/(main)/groups");
    }
  }, [firebaseUser, profile, isLoading, segments]);

  return <Slot />;
}

export default function RootLayout() {
  useEffect(() => {
    if (__DEV__) return;
    Updates.checkForUpdateAsync()
      .then(({ isAvailable }) => {
        if (isAvailable) return Updates.fetchUpdateAsync();
      })
      .catch((e) => logger.warn("RootLayout", "OTA update check failed", e));
  }, []);

  return (
    <ErrorBoundary>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TestModeProvider>
          <AuthProvider>
            <GroupProvider>
              <AuthGate />
            </GroupProvider>
          </AuthProvider>
        </TestModeProvider>
      </View>
    </ErrorBoundary>
  );
}
