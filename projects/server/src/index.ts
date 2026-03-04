import { onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { app } from "./app";
import { updateLiveScores } from "./services/live-scores";

export const api = onRequest({ invoker: "public" }, app);

export const pollLiveScores = onSchedule("* * * * *", async () => {
  await updateLiveScores();
  await new Promise((resolve) => setTimeout(resolve, 30_000));
  await updateLiveScores();
});
