import { Stack } from "expo-router";
import { colors } from "../../../../src/theme";

export default function GroupDetailLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
      }}
    >
      <Stack.Screen name="index" options={{ title: "Group" }} />
      <Stack.Screen name="settings" options={{ title: "Group Settings" }} />
    </Stack>
  );
}
