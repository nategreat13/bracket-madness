import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { apiGet, apiPost, apiDelete } from "../../../../src/services/api";
import { logger } from "../../../../src/services/logger";
import { useAuth } from "../../../../src/contexts/AuthContext";
import { useGroup } from "../../../../src/contexts/GroupContext";
import { Button } from "../../../../src/components/Button";
import { SectionCard } from "../../../../src/components/SectionCard";
import { ProbabilityResults } from "../../../../src/components/ProbabilityResults";
import { colors, fontSize, spacing, borderRadius } from "../../../../src/theme";
import { ROUNDS, ROUND_LABELS, SEEDS } from "../../../../src/utils/scoring-defaults";
import * as Clipboard from "expo-clipboard";
import type {
  Group,
  GetGroupResponse,
  UserBracket,
  GetUserBracketsResponse,
  GetAllBracketsResponse,
  LeaderboardEntry,
  LeaderboardResponse,
  WhatIfProbabilityResponse,
  Tournament,
} from "@madness/shared";
import { useTournament } from "../../../../src/hooks/useTournament";
import { useCountdown } from "../../../../src/hooks/useCountdown";
import { getTournamentStartDate } from "@madness/shared";
import { useTestMode } from "../../../../src/contexts/TestModeContext";
import { WhatIfTab } from "../../../../src/components/WhatIfTab";
import { WhoPickedWhoTab } from "../../../../src/components/WhoPickedWhoTab";

type Tab = "leaderboard" | "brackets" | "odds" | "settings" | "whatif" | "picks";

export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { profile } = useAuth();
  const { refreshGroups } = useGroup();

  const [activeTab, setActiveTab] = useState<Tab>("leaderboard");
  const [group, setGroup] = useState<Group | null>(null);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [myBrackets, setMyBrackets] = useState<UserBracket[]>([]);
  const [allBrackets, setAllBrackets] = useState<UserBracket[]>([]);
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const { tournament } = useTournament();
  const { testMode } = useTestMode();

  const lockDate = useMemo(
    () => (tournament ? getTournamentStartDate(tournament.games) : null),
    [tournament]
  );

  const isLocked = tournament?.status !== "pre" ||
    (!testMode && lockDate != null && Date.now() >= lockDate.getTime());

  const { timeLeft, urgency } = useCountdown(!isLocked ? lockDate : null);

  const isLeader = profile?.id === group?.leaderId;

  const fetchData = useCallback(async () => {
    if (!id) return;
    setFetchError(null);
    try {
      const [{ group: g }, { entries: e }, { brackets }, { brackets: all }] = await Promise.all([
        apiGet<GetGroupResponse>(`/groups/${id}`),
        apiGet<LeaderboardResponse>(`/groups/${id}/leaderboard`).catch(
          (err) => {
            logger.warn("GroupDetail", "Leaderboard fetch failed", err);
            return { entries: [] as LeaderboardEntry[] };
          }
        ),
        apiGet<GetUserBracketsResponse>(`/groups/${id}/bracket`),
        apiGet<GetAllBracketsResponse>(`/groups/${id}/brackets`).catch(
          (err) => {
            logger.warn("GroupDetail", "All brackets fetch failed", err);
            return { brackets: [] as UserBracket[] };
          }
        ),
      ]);
      setGroup(g);
      setEntries(e);
      setMyBrackets(brackets);
      setAllBrackets(all);
      navigation.setOptions({ title: g.name });
    } catch (e) {
      logger.error("GroupDetail", "Failed to load group data", e);
      setFetchError(e instanceof Error ? e.message : "Failed to load group");
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  const handleDeleteGroup = () => {
    if (!group) return;
    Alert.alert(
      "Delete Group",
      `Are you sure you want to delete "${group.name}"? This will remove all members, brackets, and scores. This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await apiDelete(`/groups/${id}`);
              await refreshGroups();
              router.back();
            } catch (e: any) {
              logger.error("GroupDetail", "Failed to delete group", e);
              Alert.alert("Error", e.message || "Failed to delete group");
            }
          },
        },
      ]
    );
  };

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
        pathname: `/(main)/groups/${id}/bracket-edit`,
        params: { bracketId: assigned.id },
      });
    } catch (e: any) {
      logger.error("GroupDetail", "Failed to create bracket", e);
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

  const handleLeaveGroup = () => {
    if (!group) return;
    Alert.alert(
      "Leave Group",
      `Are you sure you want to leave "${group.name}"? Your brackets will be unassigned and sure picks / repicks will be cleared.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: async () => {
            try {
              await apiPost(`/groups/${id}/leave`);
              await refreshGroups();
              router.back();
            } catch (e: any) {
              logger.error("GroupDetail", "Failed to leave group", e);
              Alert.alert("Error", e.message || "Failed to leave group");
            }
          },
        },
      ]
    );
  };

  const doRemoveBracket = async (bracketId: string) => {
    try {
      await apiPost(`/groups/${id}/brackets/remove`, { bracketId });
      setMyBrackets((prev) => prev.filter((b) => b.id !== bracketId));
    } catch (e: any) {
      logger.error("GroupDetail", "Failed to remove bracket", e);
      Alert.alert("Error", e.message || "Failed to remove bracket");
    }
  };

  if (fetchError) {
    return (
      <View style={[styles.container, styles.centered]}>
        <Text style={[styles.emptyHint, { color: colors.error, fontStyle: "normal" }]}>
          {fetchError}
        </Text>
        <TouchableOpacity
          style={{ marginTop: spacing.md, backgroundColor: colors.surfaceLight, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: borderRadius.md }}
          onPress={fetchData}
        >
          <Text style={{ color: colors.text, fontSize: fontSize.md, fontWeight: "600" }}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!group) {
    return (
      <View style={styles.container}>
        <Text style={styles.loading}>Loading...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Top tabs */}
      <View style={styles.tabBar}>
        {(["leaderboard", "brackets", "picks", "odds", "whatif", "settings"] as const).map((tab) => {
          const iconName: Record<Tab, keyof typeof Ionicons.glyphMap> = {
            leaderboard: "trophy-outline",
            brackets: "grid-outline",
            picks: "people-outline",
            odds: "stats-chart-outline",
            whatif: "flask-outline",
            settings: "settings-outline",
          };
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, activeTab === tab && styles.tabActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Ionicons
                name={iconName[tab]}
                size={20}
                color={activeTab === tab ? colors.text : colors.textMuted}
              />
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Lock countdown banner */}
      {!isLocked && timeLeft && (
        <View
          style={[
            styles.countdownBanner,
            urgency === "warning" && styles.countdownWarning,
            urgency === "critical" && styles.countdownCritical,
          ]}
        >
          <Ionicons
            name="time-outline"
            size={16}
            color={urgency === "normal" ? colors.textSecondary : urgency === "warning" ? colors.warning : colors.error}
          />
          <Text
            style={[
              styles.countdownText,
              urgency === "warning" && styles.countdownTextWarning,
              urgency === "critical" && styles.countdownTextCritical,
            ]}
          >
            Brackets lock in {timeLeft}
          </Text>
        </View>
      )}
      {isLocked && tournament?.status === "pre" && (
        <View style={styles.countdownBanner}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.textMuted} />
          <Text style={[styles.countdownText, { color: colors.textMuted }]}>
            Brackets are locked
          </Text>
        </View>
      )}

      {activeTab === "leaderboard" ? (
        <LeaderboardTab
          entries={entries}
          tournamentStatus={tournament?.status ?? "pre"}
          refreshing={refreshing}
          onRefresh={onRefresh}
          currentUserId={profile?.id}
          canCreateBracket={!isLocked && myBrackets.length < (group?.maxBracketsPerUser || 1)}
          onCreateBracket={handleCreateBracket}
          creating={creating}
          onViewBracket={(entry) =>
            entry.userId === profile?.id
              ? router.push({
                  pathname: `/(main)/groups/${id}/bracket-edit`,
                  params: { bracketId: entry.bracketId },
                })
              : router.push({
                  pathname: `/(main)/groups/${id}/bracket-view`,
                  params: {
                    bracketId: entry.bracketId,
                    userId: entry.userId,
                    groupId: id!,
                    bracketName: `${entry.displayName} — ${entry.bracketName}`,
                  },
                })
          }
        />
      ) : activeTab === "brackets" ? (
        <BracketsTab
          myBrackets={myBrackets}
          creating={creating}
          isLocked={isLocked}
          entries={entries}
          tournamentStarted={isLocked}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onCreateBracket={handleCreateBracket}
          onRemoveBracket={handleRemoveBracket}
          onOpenBracket={(b) =>
            router.push({
              pathname: `/(main)/groups/${id}/bracket-edit`,
              params: { bracketId: b.id },
            })
          }
        />
      ) : activeTab === "picks" ? (
        tournament?.status === "active" ? (
          <WhoPickedWhoTab allBrackets={allBrackets} tournament={tournament} />
        ) : (
          <ComingSoonTab feature="Who Picked Who" description="See which teams everyone picked in each game" />
        )
      ) : activeTab === "odds" ? (
        tournament?.status === "active" && tournament ? (
          <ProbabilitiesTab groupId={id!} tournament={tournament} />
        ) : (
          <ComingSoonTab feature="Win Probabilities" description="Simulates thousands of possible outcomes to estimate each bracket's chances to win" />
        )
      ) : activeTab === "whatif" ? (
        tournament?.status === "active" && tournament ? (
          <WhatIfTab
            group={group}
            tournament={tournament}
            allBrackets={allBrackets}
            currentEntries={entries}
            userId={profile?.id || ""}
          />
        ) : (
          <ComingSoonTab feature="What If" description="Simulate remaining games and see how the leaderboard would change" />
        )
      ) : (
        <SettingsTab group={group} isLeader={isLeader} onLeaveGroup={handleLeaveGroup} onDeleteGroup={handleDeleteGroup} />
      )}
    </View>
  );
}

// ── Leaderboard Tab ──

function LeaderboardTab({
  entries,
  tournamentStatus,
  refreshing,
  onRefresh,
  currentUserId,
  canCreateBracket,
  onCreateBracket,
  creating,
  onViewBracket,
}: {
  entries: LeaderboardEntry[];
  tournamentStatus: "pre" | "active" | "complete";
  refreshing: boolean;
  onRefresh: () => void;
  currentUserId?: string;
  canCreateBracket: boolean;
  onCreateBracket: () => void;
  creating: boolean;
  onViewBracket: (entry: LeaderboardEntry) => void;
}) {
  const isTappable = tournamentStatus !== "pre";

  return (
    <FlatList
      data={entries}
      keyExtractor={(item) => item.bracketId}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      ListHeaderComponent={
        canCreateBracket ? (
          <View style={{ marginBottom: spacing.md }}>
            <Button
              title="Create Bracket"
              onPress={onCreateBracket}
              loading={creating}
            />
          </View>
        ) : null
      }
      renderItem={({ item, index }) => {
        const isPicksComplete = item.pickCount === item.totalGames && item.totalGames > 0;
        const isSLComplete = item.sureLoserRequired === 0 || item.sureLoserCount >= item.sureLoserRequired;
        const isOwn = item.userId === currentUserId;
        const canTap = isTappable || isOwn;
        const row = (
          <View style={styles.lbRow}>
            <Text style={styles.lbRank}>{index + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.lbName}>{item.bracketName}</Text>
              <View style={styles.lbSubRow}>
                <Text style={styles.lbBracketName}>{item.displayName}</Text>
                {isPicksComplete ? (
                  <Ionicons name="checkmark-circle" size={14} color={colors.success} style={{ marginLeft: 6 }} />
                ) : (
                  <Text style={[styles.lbCompletion, !isTappable && { color: colors.warning }]}>
                    {item.pickCount}/{item.totalGames}
                  </Text>
                )}
                {!isTappable && item.sureLoserRequired > 0 && (
                  isSLComplete ? (
                    <View style={{ flexDirection: "row", alignItems: "center", marginLeft: 6 }}>
                      <Text style={{ color: colors.success, fontSize: fontSize.xs }}>SL </Text>
                      <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                    </View>
                  ) : (
                    <Text style={[styles.lbCompletion, { color: colors.warning }]}>
                      {item.sureLoserCount}/{item.sureLoserRequired} SL
                    </Text>
                  )
                )}
              </View>
              {isTappable && item.championTeamName && (
                <Text style={styles.lbChampion}>Champ: {item.championTeamName}</Text>
              )}
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={styles.lbScore}>{item.totalScore}</Text>
              {isTappable && item.potentialScore > item.totalScore && (
                <Text style={styles.lbPotential}>{item.potentialScore} pot</Text>
              )}
            </View>
            {canTap && (
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} style={{ marginLeft: 4 }} />
            )}
          </View>
        );

        if (canTap) {
          return (
            <TouchableOpacity onPress={() => onViewBracket(item)} activeOpacity={0.7}>
              {row}
            </TouchableOpacity>
          );
        }
        return row;
      }}
      contentContainerStyle={styles.tabContent}
      ListEmptyComponent={
        <Text style={styles.emptyHint}>No brackets in this group yet</Text>
      }
    />
  );
}

// ── Brackets Tab ──

function BracketsTab({
  myBrackets,
  creating,
  isLocked,
  entries,
  tournamentStarted,
  refreshing,
  onRefresh,
  onCreateBracket,
  onRemoveBracket,
  onOpenBracket,
}: {
  myBrackets: UserBracket[];
  creating: boolean;
  isLocked: boolean;
  entries: LeaderboardEntry[];
  tournamentStarted: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onCreateBracket: () => void;
  onRemoveBracket: (b: UserBracket) => void;
  onOpenBracket: (b: UserBracket) => void;
}) {
  const entryMap: Record<string, LeaderboardEntry> = {};
  for (const e of entries) entryMap[e.bracketId] = e;

  return (
    <FlatList
      data={myBrackets}
      keyExtractor={(item) => item.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      renderItem={({ item }) => {
        const entry = entryMap[item.id];
        return (
        <TouchableOpacity
          style={styles.bracketRow}
          onPress={() => onOpenBracket(item)}
          activeOpacity={0.7}
        >
          <View style={styles.bracketInfo}>
            <Text style={styles.bracketName} numberOfLines={1}>
              {item.name}
            </Text>
            {tournamentStarted && entry ? (
              <Text style={styles.bracketMeta}>
                {entry.totalScore} pts
                {entry.potentialScore > entry.totalScore && (
                  <Text style={{ color: colors.textMuted }}> / {entry.potentialScore} pot</Text>
                )}
              </Text>
            ) : (
              <Text style={styles.bracketMeta}>
                {Object.keys(item.picks || {}).length} picks
              </Text>
            )}
          </View>
          {!isLocked && (
            <TouchableOpacity
              onPress={() => onRemoveBracket(item)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={{ marginRight: spacing.sm }}
            >
              <Ionicons name="close-circle" size={22} color={colors.error} />
            </TouchableOpacity>
          )}
          <Ionicons
            name="chevron-forward"
            size={20}
            color={colors.textMuted}
          />
        </TouchableOpacity>
        );
      }}
      contentContainerStyle={styles.tabContent}
      ListEmptyComponent={
        <Text style={styles.emptyHint}>
          No brackets in this group yet.
        </Text>
      }
      ListFooterComponent={
        !isLocked ? (
          <View style={{ marginTop: spacing.sm }}>
            <Button
              title="Create Bracket"
              onPress={onCreateBracket}
              loading={creating}
              variant="outline"
            />
          </View>
        ) : null
      }
    />
  );
}

// ── Settings Tab (read-only for members, edit button for leaders) ──

function SettingsTab({
  group,
  isLeader,
  onLeaveGroup,
  onDeleteGroup,
}: {
  group: Group;
  isLeader: boolean;
  onLeaveGroup: () => void;
  onDeleteGroup: () => void;
}) {
  const router = useRouter();
  const sp = group.surePickConfig;
  const rp = group.repickConfig;
  const hasMatrix = group.scoringMatrix && Object.keys(group.scoringMatrix).length > 0;
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(group.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <ScrollView contentContainerStyle={styles.tabContent}>
      <SectionCard title="Invite Code">
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={styles.codeValue}>{group.inviteCode}</Text>
          <TouchableOpacity onPress={handleCopy} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              {copied && <Text style={{ color: colors.success, fontSize: fontSize.xs }}>Copied!</Text>}
              <Ionicons name={copied ? "checkmark-circle" : "copy-outline"} size={22} color={copied ? colors.success : colors.accent} />
            </View>
          </TouchableOpacity>
        </View>
      </SectionCard>

      {hasMatrix && (
        <SectionCard title="Scoring Matrix">
          <View style={styles.gridRow}>
            <View style={styles.seedCol}>
              <Text style={styles.gridHeader}>#</Text>
            </View>
            {ROUNDS.map((round) => (
              <View key={round} style={styles.roundCol}>
                <Text style={styles.gridHeader}>{ROUND_LABELS[round]}</Text>
              </View>
            ))}
          </View>
          {SEEDS.map((seed) => (
            <View key={seed} style={styles.gridRow}>
              <View style={styles.seedCol}>
                <Text style={styles.gridHeader}>{seed}</Text>
              </View>
              {ROUNDS.map((round) => (
                <View key={round} style={styles.roundCol}>
                  <Text style={styles.gridCell}>
                    {group.scoringMatrix[seed]?.[round] ?? 0}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </SectionCard>
      )}

      <SectionCard title="Brackets">
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Max per user</Text>
          <Text style={styles.settingValue}>{group.maxBracketsPerUser}</Text>
        </View>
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
              <Text style={styles.settingLabel}>Penalty per win</Text>
              <Text style={styles.settingValue}>{Math.abs(sp.sureLoserPenalty)} pts</Text>
            </View>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.xs, marginTop: spacing.xs }}>
              Penalty stacks — if your sure loser wins 3 games, you lose {Math.abs(sp.sureLoserPenalty) * 3} pts
            </Text>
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

      {isLeader && (
        <Button
          title="Delete Group"
          onPress={onDeleteGroup}
          variant="outline"
          style={{ marginTop: spacing.md }}
          textStyle={{ color: colors.error }}
        />
      )}

      {!isLeader && (
        <Button
          title="Leave Group"
          onPress={onLeaveGroup}
          variant="outline"
          style={{ marginTop: spacing.md }}
          textStyle={{ color: colors.error }}
        />
      )}

      <View style={{ height: spacing.xxl }} />
    </ScrollView>
  );
}

// ── Coming Soon Tab ──

function ComingSoonTab({ feature, description }: { feature: string; description: string }) {
  return (
    <View style={styles.centered}>
      <Ionicons name="time-outline" size={48} color={colors.textMuted} />
      <Text style={styles.comingSoonTitle}>{feature}</Text>
      <Text style={styles.comingSoonDesc}>{description}</Text>
      <Text style={styles.comingSoonLabel}>Available once the tournament starts</Text>
    </View>
  );
}

// ── Probabilities Tab ──

function ProbabilitiesTab({
  groupId,
  tournament,
}: {
  groupId: string;
  tournament: Tournament;
}) {
  const [data, setData] = useState<WhatIfProbabilityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Check if R32 is complete
  const r32Complete = Object.values(tournament.games).every(
    (g) => g.round !== "R32" || g.status === "post"
  );

  useEffect(() => {
    if (!r32Complete) {
      setLoading(false);
      return;
    }
    setLoading(true);
    apiPost<WhatIfProbabilityResponse>(`/groups/${groupId}/probabilities`, {})
      .then(setData)
      .catch((e) => setError(e.message || "Failed to load probabilities"))
      .finally(() => setLoading(false));
  }, [groupId, r32Complete]);

  if (!r32Complete) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyHint}>
          Check back once the Round of 32 is complete.
        </Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (error || !data) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyHint}>{error || "No data available"}</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.tabContent}>
      <ProbabilityResults data={data} />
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

  // Countdown banner
  countdownBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surface,
  },
  countdownWarning: {
    backgroundColor: "rgba(245, 166, 35, 0.12)",
  },
  countdownCritical: {
    backgroundColor: "rgba(233, 69, 96, 0.12)",
  },
  countdownText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: "600",
  },
  countdownTextWarning: {
    color: colors.warning,
  },
  countdownTextCritical: {
    color: colors.error,
  },

  // Tab bar
  tabBar: {
    flexDirection: "row",
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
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
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  // Empty hint
  emptyHint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontStyle: "italic",
    textAlign: "center",
    marginTop: spacing.lg,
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
  lbSubRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  lbBracketName: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  lbCompletion: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginLeft: 6,
  },
  lbChampion: {
    color: colors.accent,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  lbScore: {
    color: colors.primary,
    fontSize: fontSize.lg,
    fontWeight: "700",
  },
  lbPotential: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },

  // Bracket rows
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

  // Scoring matrix grid
  gridRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  seedCol: {
    width: 28,
    alignItems: "center",
    paddingVertical: 2,
  },
  roundCol: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 2,
  },
  gridHeader: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  gridCell: {
    color: colors.text,
    fontSize: fontSize.xs,
    textAlign: "center",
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

  // Coming soon
  comingSoonTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: "700",
    marginTop: spacing.md,
  },
  comingSoonDesc: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    textAlign: "center",
    marginTop: spacing.xs,
    marginHorizontal: spacing.xl,
  },
  comingSoonLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontStyle: "italic",
    marginTop: spacing.md,
  },
});
