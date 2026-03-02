import { Stack } from "expo-router";
import { colors } from "../../../src/theme";

export default function LeaderboardLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
      }}
    >
      <Stack.Screen name="index" options={{ title: "Standings" }} />
    </Stack>
  );
}
