/**
 * Fetches all brackets in a group and logs each bracket's sure losers
 * in an organized table, sorted by seed.
 *
 * Usage:
 *   npx ts-node --project tsconfig.json src/scripts/group-sure-losers.ts <groupId>
 */
import dotenv from "dotenv";
dotenv.config({ path: ".secret.local" });
process.env.GOOGLE_APPLICATION_CREDENTIALS = "./service-account.json";

import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";

initializeApp({
  databaseURL: "https://madness-f6029-default-rtdb.firebaseio.com",
});

const db = getDatabase();

interface TeamInfo {
  name: string;
  seed: number;
  region: string;
}

interface BracketEntry {
  displayName: string;
  bracketName: string;
  sureLosers: { seed: number; name: string; region: string }[];
}

async function main() {
  console.log("Here", "AnmaIyrC9C");
  const groupId = process.argv[2];
  if (!groupId) {
    console.error(
      "Usage: npx ts-node --project tsconfig.json src/scripts/group-sure-losers.ts <groupId>",
    );
    process.exit(1);
  }

  // 1. Fetch the group to get tournamentId
  const groupSnap = await db.ref(`groups/${groupId}`).get();
  if (!groupSnap.exists()) {
    console.error(`Group ${groupId} not found`);
    process.exit(1);
  }
  const group = groupSnap.val();

  // 2. Fetch tournament teams for seed/name lookup
  const teamsSnap = await db
    .ref(`tournaments/${group.tournamentId}/teams`)
    .get();
  const teams: Record<string, TeamInfo> = teamsSnap.val() || {};

  // 3. Fetch groupBrackets index
  const gbSnap = await db.ref(`groupBrackets/${groupId}`).get();
  if (!gbSnap.exists()) {
    console.log("No brackets in this group.");
    process.exit(0);
  }
  const groupBrackets: Record<string, Record<string, true>> = gbSnap.val();

  // 4. Collect all bracket entries
  const entries: BracketEntry[] = [];
  const teamPickCounts: Record<string, number> = {};

  for (const [userId, bracketMap] of Object.entries(groupBrackets)) {
    const userSnap = await db.ref(`users/${userId}`).get();
    const displayName = userSnap.exists() ? userSnap.val().displayName : userId;

    for (const bracketId of Object.keys(bracketMap)) {
      const bracketSnap = await db.ref(`brackets/${userId}/${bracketId}`).get();
      if (!bracketSnap.exists()) continue;
      const bracket = bracketSnap.val();

      const sureLosers: string[] = bracket.sureLosers || [];
      const losers = sureLosers
        .map((teamId) => {
          const team = teams[teamId];
          if (!team) return { seed: 99, name: teamId, region: "?" };
          teamPickCounts[teamId] = (teamPickCounts[teamId] || 0) + 1;
          return { seed: team.seed, name: team.name, region: team.region };
        })
        .sort((a, b) => b.seed - a.seed || a.name.localeCompare(b.name));

      entries.push({
        displayName,
        bracketName: bracket.name,
        sureLosers: losers,
      });
    }
  }

  // Sort entries by display name
  entries.sort((a, b) => a.displayName.localeCompare(b.displayName));

  // 5. Print header
  const line = "═".repeat(60);
  console.log(line);
  console.log(`  GROUP: ${group.name}  (${entries.length} brackets)`);
  console.log(line);

  // 6. Print each bracket
  for (const entry of entries) {
    console.log();
    console.log(`  ${entry.displayName} — ${entry.bracketName}`);
    console.log("  " + "─".repeat(40));

    if (entry.sureLosers.length === 0) {
      console.log("    (no sure losers)");
    } else {
      for (const loser of entry.sureLosers) {
        const seedStr = String(loser.seed).padStart(2);
        console.log(
          `    #${seedStr}  ${loser.name.padEnd(30)} ${loser.region}`,
        );
      }
      console.log(`    ${"".padEnd(4)}(${entry.sureLosers.length} picks)`);
    }
  }

  // 7. Print most-picked summary
  const sorted = Object.entries(teamPickCounts)
    .map(([teamId, count]) => {
      const team = teams[teamId];
      return { seed: team?.seed ?? 99, name: team?.name ?? teamId, count };
    })
    .sort((a, b) => b.count - a.count || b.seed - a.seed);

  console.log();
  console.log(line);
  console.log("  MOST PICKED SURE LOSERS");
  console.log(line);
  for (const { seed, name, count } of sorted) {
    const bar = "█".repeat(count);
    const seedStr = String(seed).padStart(2);
    console.log(
      `    #${seedStr}  ${name.padEnd(30)} ${bar} ${count}/${entries.length}`,
    );
  }
  console.log();

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
