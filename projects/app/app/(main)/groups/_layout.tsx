import { Stack } from "expo-router";
import { colors } from "../../../src/theme";

export default function GroupsLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerBackTitle: "Groups",
      }}
    >
      <Stack.Screen name="index" options={{ title: "My Groups" }} />
      <Stack.Screen name="create" options={{ title: "Create Group" }} />
      <Stack.Screen name="join" options={{ title: "Join Group" }} />
      <Stack.Screen name="[id]" options={{ headerShown: false }} />
    </Stack>
  );
}
