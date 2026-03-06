import { Stack } from "expo-router";
import { colors } from "../../../src/theme";

export default function BracketLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
      }}
    >
      <Stack.Screen name="index" options={{ title: "My Brackets" }} />
      <Stack.Screen name="[id]" options={{ title: "Edit Bracket" }} />
      <Stack.Screen name="view" options={{ title: "View Bracket" }} />
    </Stack>
  );
}
