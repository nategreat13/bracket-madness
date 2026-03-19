/**
 * Finds brackets missing play-in 16-seeds (Howard, Lehigh/Prairie View A&M)
 * as sure losers and suggests replacing their highest-seeded (lowest seed number)
 * sure loser picks with the missing 16-seeds.
 *
 * DRY RUN ONLY — logs suggestions, does not write to Firebase.
 *
 * Usage:
 *   npx ts-node --project tsconfig.json src/scripts/fix-sure-losers.ts
 *
 * To apply changes, uncomment the write section at the bottom.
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
  id: string;
  name: string;
  seed: number;
  region: string;
}

async function main() {
  // 1. Find the latest tournament
  const tournSnap = await db.ref("tournaments").get();
  if (!tournSnap.exists()) {
    console.error("No tournaments found");
    process.exit(1);
  }
  const tournaments = tournSnap.val() as Record<string, any>;
  const latest = Object.values(tournaments).sort(
    (a: any, b: any) => b.year - a.year
  )[0] as any;
  console.log(`Tournament: ${latest.id} (${latest.year})\n`);

  const teams: Record<string, TeamInfo> = {};
  for (const [id, t] of Object.entries(latest.teams as Record<string, any>)) {
    teams[id] = { id, name: t.name, seed: t.seed, region: t.region };
  }

  // 2. Find the play-in 16-seed team IDs
  // Look for teams that won play-in games (seed 16, real team IDs)
  const playinWinners: TeamInfo[] = [];
  for (const game of Object.values(latest.games as Record<string, any>)) {
    if (game.round !== "PLAYIN" || game.status !== "post" || !game.winnerId) continue;
    const winner = teams[game.winnerId];
    if (winner && winner.seed === 16) {
      playinWinners.push(winner);
    }
  }

  if (playinWinners.length === 0) {
    console.error("No resolved play-in 16-seed winners found");
    process.exit(1);
  }

  console.log("Play-in 16-seed winners:");
  for (const pw of playinWinners) {
    console.log(`  ${pw.name} (${pw.id}) — seed ${pw.seed}, ${pw.region}`);
  }
  console.log();

  // Also include any remaining virtual play-in teams (unresolved play-ins)
  const playin16Seeds = new Set(playinWinners.map((t) => t.id));
  for (const [id, t] of Object.entries(teams)) {
    if (id.startsWith("team_playin_") && t.seed === 16) {
      playin16Seeds.add(id);
      console.log(`Unresolved play-in team: ${t.name} (${id})`);
    }
  }
  console.log();

  // 3. Fetch all brackets
  const bracketsSnap = await db.ref("brackets").get();
  if (!bracketsSnap.exists()) {
    console.log("No brackets found");
    process.exit(0);
  }
  const allBrackets = bracketsSnap.val() as Record<string, Record<string, any>>;

  // 4. Cache user display names
  const usersSnap = await db.ref("users").get();
  const users = usersSnap.exists() ? (usersSnap.val() as Record<string, any>) : {};

  // 5. Process each bracket
  const line = "═".repeat(70);
  let totalBracketsNeedingFix = 0;
  let totalBracketsSkipped = 0;
  const allUpdates: Record<string, string[]> = {}; // path -> new sureLosers

  for (const [userId, userBrackets] of Object.entries(allBrackets)) {
    const displayName = users[userId]?.displayName ?? userId;

    for (const [bracketId, bracket] of Object.entries(userBrackets)) {
      const sureLosers: string[] = bracket.sureLosers || [];
      if (sureLosers.length === 0) continue;

      // Find which play-in 16-seeds are missing
      const missing = [...playin16Seeds].filter((id) => !sureLosers.includes(id));
      if (missing.length === 0) continue; // already has all play-in 16-seeds

      // Resolve missing team names
      const missingTeams = missing
        .map((id) => teams[id])
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name));

      // Find the highest-ranked (lowest seed number) sure losers to replace
      const currentWithInfo = sureLosers
        .map((id) => ({ id, ...(teams[id] ?? { name: id, seed: 99, region: "?" }) }))
        .sort((a, b) => a.seed - b.seed || a.name.localeCompare(b.name));

      // Take the N highest-ranked (lowest seed) to replace, where N = number of missing 16-seeds
      const toReplace = currentWithInfo.slice(0, missingTeams.length);

      // Check: don't replace if the "worst" replacement is already a 16-seed
      // (i.e., they already have all 16-seeds and just missed these specific ones)
      if (toReplace.length > 0 && toReplace[toReplace.length - 1].seed >= 16) {
        totalBracketsSkipped++;
        continue;
      }

      totalBracketsNeedingFix++;
      console.log(line);
      console.log(`  ${displayName} — "${bracket.name}"`);
      console.log(`  Path: brackets/${userId}/${bracketId}`);
      console.log("  " + "─".repeat(60));

      for (let i = 0; i < toReplace.length; i++) {
        const old = toReplace[i];
        const replacement = missingTeams[i];
        console.log(
          `    REMOVE: #${String(old.seed).padStart(2)} ${old.name.padEnd(30)} (${old.id})`
        );
        console.log(
          `    ADD:    #${String(replacement.seed).padStart(2)} ${replacement.name.padEnd(30)} (${replacement.id})`
        );
        if (i < toReplace.length - 1) console.log();
      }

      // Build new sureLosers array
      const removeIds = new Set(toReplace.map((t) => t.id));
      const newSureLosers = sureLosers.filter((id) => !removeIds.has(id));
      for (const mt of missingTeams) {
        newSureLosers.push(mt.id);
      }

      allUpdates[`brackets/${userId}/${bracketId}/sureLosers`] = newSureLosers;
      console.log();
    }
  }

  console.log(line);
  console.log();
  console.log(`Brackets needing fix: ${totalBracketsNeedingFix}`);
  console.log(`Brackets skipped (already have 16-seeds): ${totalBracketsSkipped}`);
  console.log(`Total update paths: ${Object.keys(allUpdates).length}`);
  console.log();

  // --- UNCOMMENT TO APPLY ---
  // if (Object.keys(allUpdates).length > 0) {
  //   await db.ref().update(allUpdates);
  //   console.log("Updates applied!");
  // }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
