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
      <Stack.Screen
        name="index"
        options={{ title: "Group", headerBackTitle: "Groups" }}
      />
      <Stack.Screen
        name="settings"
        options={{ title: "Settings", headerBackTitle: "Group" }}
      />
    </Stack>
  );
}
