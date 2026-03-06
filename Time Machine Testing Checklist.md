Time Machine Testing Checklist

Setup (one time)

Terminal 1 — Start the app:
cd projects/app
yarn start
Then press i for iOS simulator or scan the QR code on your phone.

Terminal 2 — Server directory (for time machine):
cd projects/server

Enable Test Mode on your device

1. Open the app
2. Go to the Profile tab
3. Under Dev Tools, flip Test Mode on
4. You should see the yellow hint: "Reading tournament data from test/ path"
5. The app may show a loading state or no tournament — that's correct, the test/ path is empty

---

Test Scenarios

Start the time machine in Terminal 2:
npx ts-node --project tsconfig.json src/scripts/time-machine.ts 2024

You'll see the CLI start at pre-tournament. Run each scenario below, then check the app after each one.

1. Pre-tournament — Bracket filling

scenario pre

- App shows tournament in "pre" status
- Brackets are editable (not locked)
- All games show TBD matchups for R32+
- R64 matchups all have teams populated

2. R64 early — Live scores

scenario r64-early

- Live games visible with scores (red dot / live indicator)
- Bracket enters locked mode (can't edit picks)
- Interpolated scores update (not final scores)
- Upcoming games still show start times

3. Step through a game completing

next game
(repeat a few times)

- A live game finishes → shows "Final" with real score
- Correct/incorrect pick indicators appear for completed games
- Next game starts → goes from pre to live

4. R64 mid — Mix of states

scenario r64-mid

- Mix of completed, live, and upcoming games
- Completed games show correct/incorrect indicators
- Live games show interpolated scores

5. R64 complete

scenario r64-done

- All 32 R64 games show final scores
- R32 matchups are populated (winners advanced)
- No live games

6. R32 complete — Repick window

scenario r32-done

- All R32 games complete, S16 teams populated
- Repick button appears (if group has repicks enabled)
- Can submit repicks for S16+ games

7. S16 in progress — Repick closed

scenario s16-mid

- S16 games are live
- Repick window is closed (no longer editable)
- Live scores for S16 games

8. S16 complete

scenario s16-done

- E8 matchups populated
- All S16 games final

9. E8 complete — What-If simulator

scenario e8-done

- What-If tab available (tournament status is "active")
- 3 remaining games (F4 + Championship)
- Brute force probabilities calculate (2^3 = 8 scenarios)

10. F4 complete — What-If with 1 game

scenario f4-done

- 1 remaining game (Championship)
- What-If shows win probabilities for final game

11. Championship live

scenario final-live

- Championship game shows live score
- Interpolated scores visible

12. Tournament complete

scenario complete

- All 63 games final
- Tournament status is "complete"
- Final standings locked in

---

Score Recalculation

After any scenario with completed games:
score

- Leaderboard updates in the app
- Scores match expected correct/incorrect picks

---

Other Useful Commands

# Jump to a specific date/time

goto 2025-03-21 14:00

# Step through time

next hour
next day
next game

# Finish everything on the current day

finish day

# Finish the entire current round

finish round

# See current state

status

# See all games in a round

games R64
games S16

# Start over

reset

---

Cleanup

1. When done, type quit in the time machine
2. On your device, go to Profile → flip Test Mode off
3. App immediately switches back to live tournament data

The test data stays at test/tournaments/ in Firebase and doesn't affect anything when test mode is off. You can delete it manually from the Firebase
console if you want, or just leave it — it's inert.
