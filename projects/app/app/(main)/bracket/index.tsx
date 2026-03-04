import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useGroup } from "../../../src/contexts/GroupContext";
import { apiGet, apiPut } from "../../../src/services/api";
import { colors, fontSize, spacing, borderRadius } from "../../../src/theme";
import type { GetUserBracketsResponse, UserBracket } from "@madness/shared";

export default function BracketListScreen() {
  const { groups } = useGroup();
  const router = useRouter();

  const [brackets, setBrackets] = useState<UserBracket[]>([]);
  const [loading, setLoading] = useState(true);

  const groupNameMap: Record<string, string> = {};
  for (const g of groups) groupNameMap[g.id] = g.name;

  const fetchBrackets = useCallback(async () => {
    setLoading(true);
    try {
      const { brackets: b } = await apiGet<GetUserBracketsResponse>("/brackets");
      setBrackets(b);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchBrackets();
    }, [fetchBrackets])
  );

  const handleRename = (bracket: UserBracket) => {
    if (Platform.OS === "ios") {
      Alert.prompt(
        "Rename Bracket",
        "Enter a new name:",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Save",
            onPress: (newName?: string) => {
              if (newName && newName.trim()) {
                doRename(bracket, newName.trim());
              }
            },
          },
        ],
        "plain-text",
        bracket.name
      );
    } else {
      Alert.alert(
        "Rename Bracket",
        `Current name: "${bracket.name}"\n\nTo rename, edit the bracket and use the save function.`,
        [{ text: "OK" }]
      );
    }
  };

  const doRename = async (bracket: UserBracket, newName: string) => {
    try {
      await apiPut(`/brackets/${bracket.id}`, { name: newName });
      setBrackets((prev) =>
        prev.map((b) =>
          b.id === bracket.id ? { ...b, name: newName } : b
        )
      );
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to rename bracket");
    }
  };

  const handleOpenBracket = (bracket: UserBracket) => {
    router.push({
      pathname: "/(main)/bracket/[id]",
      params: { id: bracket.id },
    });
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Loading brackets...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={brackets}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const subtitle = item.groupId
            ? groupNameMap[item.groupId] || "Group"
            : "Not in a group";
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => handleOpenBracket(item)}
              onLongPress={() => handleRename(item)}
              activeOpacity={0.7}
            >
              <View style={styles.cardContent}>
                <View style={styles.cardText}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.cardSubtitle} numberOfLines={1}>
                    {subtitle}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.editButton}
                  onPress={() => handleRename(item)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons
                    name="pencil"
                    size={18}
                    color={colors.textSecondary}
                  />
                </TouchableOpacity>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.textMuted}
                />
              </View>
            </TouchableOpacity>
          );
        }}
        contentContainerStyle={[
          styles.listContent,
          brackets.length === 0 && styles.listContentEmpty,
        ]}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>
              No brackets yet — go to a group to create one!
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  centered: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    textAlign: "center",
  },

  // List
  listContent: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  listContentEmpty: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyContainer: {
    alignItems: "center",
    padding: spacing.xl,
  },

  // Card
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  cardText: {
    flex: 1,
  },
  cardTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: "600",
  },
  cardSubtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    marginTop: 2,
  },
  editButton: {
    padding: spacing.xs,
    marginRight: spacing.sm,
  },
});
