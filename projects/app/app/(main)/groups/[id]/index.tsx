import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { apiGet, apiPost } from "../../../../src/services/api";
import { useAuth } from "../../../../src/contexts/AuthContext";
import { Button } from "../../../../src/components/Button";
import { SectionCard } from "../../../../src/components/SectionCard";
import { colors, fontSize, spacing, borderRadius } from "../../../../src/theme";
import type {
  Group,
  GetGroupResponse,
  UserBracket,
  GetUserBracketsResponse,
  LeaderboardEntry,
  LeaderboardResponse,
  GetAllBracketsResponse,
} from "@madness/shared";

type Tab = "leaderboard" | "settings";

export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { profile } = useAuth();

  const [activeTab, setActiveTab] = useState<Tab>("leaderboard");
  const [group, setGroup] = useState<Group | null>(null);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [myBrackets, setMyBrackets] = useState<UserBracket[]>([]);
  const [creating, setCreating] = useState(false);

  const isLeader = profile?.id === group?.leaderId;

  const fetchData = useCallback(async () => {
    if (!id) return;
    try {
      const [{ group: g }, { entries: e }, { brackets }] = await Promise.all([
        apiGet<GetGroupResponse>(`/groups/${id}`),
        apiGet<LeaderboardResponse>(`/groups/${id}/leaderboard`).catch(
          () => ({ entries: [] as LeaderboardEntry[] })
        ),
        apiGet<GetUserBracketsResponse>(`/groups/${id}/bracket`),
      ]);
      setGroup(g);
      setEntries(e);
      setMyBrackets(brackets);
    } catch {
      // ignore
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const handleCreateBracket = () => {
    if (!group) return;
    const max = group.maxBracketsPerUser || 1;
    if (myBrackets.length >= max) {
      Alert.alert(
        "Limit Reached",
        `Maximum of ${max} bracket(s) allowed in this group.`
      );
      return;
    }

    if (Platform.OS === "ios") {
      Alert.prompt(
        "Bracket Name",
        "Give your bracket a name:",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Create",
            onPress: (name?: string) => doCreateBracket(name?.trim()),
          },
        ],
        "plain-text",
        `Bracket ${myBrackets.length + 1}`
      );
    } else {
      doCreateBracket(`Bracket ${myBrackets.length + 1}`);
    }
  };

  const doCreateBracket = async (name?: string) => {
    if (!id) return;
    setCreating(true);
    try {
      // Create bracket then assign to this group
      const body: Record<string, unknown> = {};
      if (name) body.name = name;

      const { bracket } = await apiPost<{ bracket: UserBracket }>(
        "/brackets",
        body
      );
      const { bracket: assigned } = await apiPost<{ bracket: UserBracket }>(
        `/groups/${id}/brackets/add`,
        { bracketId: bracket.id }
      );

      setMyBrackets((prev) => [...prev, assigned]);
      router.push({
        pathname: "/(main)/bracket/[id]",
        params: { id: assigned.id },
      });
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to create bracket");
    } finally {
      setCreating(false);
    }
  };

  const handleRemoveBracket = (bracket: UserBracket) => {
    Alert.alert(
      "Remove Bracket",
      `Remove "${bracket.name}" from this group? Sure picks and repicks will be cleared.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => doRemoveBracket(bracket.id),
        },
      ]
    );
  };

  const doRemoveBracket = async (bracketId: string) => {
    try {
      await apiPost(`/groups/${id}/brackets/remove`, { bracketId });
      setMyBrackets((prev) => prev.filter((b) => b.id !== bracketId));
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to remove bracket");
    }
  };

  if (!group) {
    return (
      <View style={styles.container}>
        <Text style={styles.loading}>Loading...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Group name */}
      <Text style={styles.title}>{group.name}</Text>

      {/* Top tabs */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, activeTab === "leaderboard" && styles.tabActive]}
          onPress={() => setActiveTab("leaderboard")}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === "leaderboard" && styles.tabTextActive,
            ]}
          >
            Leaderboard
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === "settings" && styles.tabActive]}
          onPress={() => setActiveTab("settings")}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === "settings" && styles.tabTextActive,
            ]}
          >
            Settings
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === "leaderboard" ? (
        <LeaderboardTab
          entries={entries}
          myBrackets={myBrackets}
          creating={creating}
          onCreateBracket={handleCreateBracket}
          onRemoveBracket={handleRemoveBracket}
          onOpenBracket={(b) =>
            router.push({
              pathname: "/(main)/bracket/[id]",
              params: { id: b.id },
            })
          }
        />
      ) : (
        <SettingsTab group={group} isLeader={isLeader} />
      )}
    </View>
  );
}

// ── Leaderboard Tab ──

function LeaderboardTab({
  entries,
  myBrackets,
  creating,
  onCreateBracket,
  onRemoveBracket,
  onOpenBracket,
}: {
  entries: LeaderboardEntry[];
  myBrackets: UserBracket[];
  creating: boolean;
  onCreateBracket: () => void;
  onRemoveBracket: (b: UserBracket) => void;
  onOpenBracket: (b: UserBracket) => void;
}) {
  type ListItem =
    | { type: "leaderboard-header" }
    | { type: "leaderboard-entry"; entry: LeaderboardEntry; rank: number }
    | { type: "leaderboard-empty" }
    | { type: "my-brackets-header" }
    | { type: "my-bracket"; bracket: UserBracket }
    | { type: "my-brackets-empty" }
    | { type: "create-button" };

  const data: ListItem[] = [];

  // Leaderboard section
  data.push({ type: "leaderboard-header" });
  if (entries.length === 0) {
    data.push({ type: "leaderboard-empty" });
  } else {
    entries.forEach((entry, i) =>
      data.push({ type: "leaderboard-entry", entry, rank: i + 1 })
    );
  }

  // My brackets section
  data.push({ type: "my-brackets-header" });
  if (myBrackets.length === 0) {
    data.push({ type: "my-brackets-empty" });
  } else {
    myBrackets.forEach((bracket) =>
      data.push({ type: "my-bracket", bracket })
    );
  }
  data.push({ type: "create-button" });

  return (
    <FlatList
      data={data}
      keyExtractor={(item, i) => {
        switch (item.type) {
          case "leaderboard-entry":
            return `lb_${item.entry.bracketId}`;
          case "my-bracket":
            return `mb_${item.bracket.id}`;
          default:
            return `${item.type}_${i}`;
        }
      }}
      renderItem={({ item }) => {
        switch (item.type) {
          case "leaderboard-header":
            return (
              <Text style={styles.sectionTitle}>Standings</Text>
            );
          case "leaderboard-empty":
            return (
              <Text style={styles.emptyHint}>No scores yet</Text>
            );
          case "leaderboard-entry":
            return (
              <View style={styles.lbRow}>
                <Text style={styles.lbRank}>{item.rank}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lbName}>{item.entry.displayName}</Text>
                  <Text style={styles.lbBracketName}>
                    {item.entry.bracketName}
                  </Text>
                </View>
                <Text style={styles.lbScore}>{item.entry.totalScore}</Text>
              </View>
            );
          case "my-brackets-header":
            return (
              <Text style={[styles.sectionTitle, { marginTop: spacing.lg }]}>
                My Brackets
              </Text>
            );
          case "my-brackets-empty":
            return (
              <Text style={styles.emptyHint}>
                No brackets in this group yet.
              </Text>
            );
          case "my-bracket":
            return (
              <TouchableOpacity
                style={styles.bracketRow}
                onPress={() => onOpenBracket(item.bracket)}
                activeOpacity={0.7}
              >
                <View style={styles.bracketInfo}>
                  <Text style={styles.bracketName} numberOfLines={1}>
                    {item.bracket.name}
                  </Text>
                  <Text style={styles.bracketMeta}>
                    {Object.keys(item.bracket.picks || {}).length} picks
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => onRemoveBracket(item.bracket)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ marginRight: spacing.sm }}
                >
                  <Ionicons
                    name="close-circle"
                    size={22}
                    color={colors.error}
                  />
                </TouchableOpacity>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            );
          case "create-button":
            return (
              <View style={{ marginTop: spacing.sm }}>
                <Button
                  title="Create Bracket"
                  onPress={onCreateBracket}
                  loading={creating}
                  variant="outline"
                />
              </View>
            );
          default:
            return null;
        }
      }}
      contentContainerStyle={styles.tabContent}
    />
  );
}

// ── Settings Tab (read-only for members, edit button for leaders) ──

function SettingsTab({
  group,
  isLeader,
}: {
  group: Group;
  isLeader: boolean;
}) {
  const router = useRouter();
  const sp = group.surePickConfig;
  const rp = group.repickConfig;

  return (
    <ScrollView contentContainerStyle={styles.tabContent}>
      <SectionCard title="Invite Code">
        <Text style={styles.codeValue}>{group.inviteCode}</Text>
      </SectionCard>

      <SectionCard title="Brackets">
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Max per user</Text>
          <Text style={styles.settingValue}>{group.maxBracketsPerUser}</Text>
        </View>
      </SectionCard>

      <SectionCard title="Sure Winners">
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Enabled</Text>
          <Text style={styles.settingValue}>
            {sp.sureWinnersEnabled ? "Yes" : "No"}
          </Text>
        </View>
        {sp.sureWinnersEnabled && (
          <>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Count</Text>
              <Text style={styles.settingValue}>{sp.sureWinnerCount}</Text>
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Bonus</Text>
              <Text style={styles.settingValue}>+{sp.sureWinnerBonus}</Text>
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Penalty</Text>
              <Text style={styles.settingValue}>{sp.sureWinnerPenalty}</Text>
            </View>
          </>
        )}
      </SectionCard>

      <SectionCard title="Sure Losers">
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Enabled</Text>
          <Text style={styles.settingValue}>
            {sp.sureLosersEnabled ? "Yes" : "No"}
          </Text>
        </View>
        {sp.sureLosersEnabled && (
          <>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Count</Text>
              <Text style={styles.settingValue}>{sp.sureLoserCount}</Text>
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Bonus</Text>
              <Text style={styles.settingValue}>+{sp.sureLoserBonus}</Text>
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>Penalty</Text>
              <Text style={styles.settingValue}>{sp.sureLoserPenalty}</Text>
            </View>
          </>
        )}
      </SectionCard>

      <SectionCard title="Repicks">
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Enabled</Text>
          <Text style={styles.settingValue}>
            {rp.enabled ? "Yes" : "No"}
          </Text>
        </View>
        {rp.enabled && (
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Repick count</Text>
            <Text style={styles.settingValue}>{rp.repickCount}</Text>
          </View>
        )}
      </SectionCard>

      {isLeader && (
        <Button
          title="Edit Settings"
          onPress={() => router.push(`/(main)/groups/${group.id}/settings`)}
          variant="secondary"
        />
      )}

      <View style={{ height: spacing.xxl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  loading: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    textAlign: "center",
    marginTop: spacing.xxl,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xxl,
    fontWeight: "700",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },

  // Tab bar
  tabBar: {
    flexDirection: "row",
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: 3,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm,
  },
  tabActive: {
    backgroundColor: colors.surfaceLight,
  },
  tabText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: "600",
  },
  tabTextActive: {
    color: colors.text,
  },

  // Tab content
  tabContent: {
    padding: spacing.md,
  },

  // Section title
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  emptyHint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontStyle: "italic",
    marginBottom: spacing.sm,
  },

  // Leaderboard rows
  lbRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lbRank: {
    color: colors.accent,
    fontSize: fontSize.lg,
    fontWeight: "700",
    width: 40,
  },
  lbName: {
    color: colors.text,
    fontSize: fontSize.md,
  },
  lbBracketName: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  lbScore: {
    color: colors.primary,
    fontSize: fontSize.lg,
    fontWeight: "700",
  },

  // My bracket rows
  bracketRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bracketInfo: {
    flex: 1,
  },
  bracketName: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: "600",
  },
  bracketMeta: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    marginTop: 2,
  },

  // Settings rows
  settingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.xs,
  },
  settingLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
  },
  settingValue: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: "600",
  },
  codeValue: {
    color: colors.accent,
    fontSize: fontSize.xl,
    fontWeight: "700",
    letterSpacing: 2,
  },
});
