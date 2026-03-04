import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth";
import { groupsRouter } from "./routes/groups";
import { standaloneBracketsRouter } from "./routes/brackets";
import { scoringRouter } from "./routes/scoring";
import { propsRouter } from "./routes/props";
import { tournamentRouter } from "./routes/tournament";
import { pushLog, getLogs } from "./services/log-buffer";

const app = express();

app.use(cors({ origin: true }));
app.use(express.json());

app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    pushLog({
      ts: new Date().toISOString(),
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      ms: Date.now() - start,
    });
  });
  next();
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/diagnostics/logs", (_req, res) => {
  res.json(getLogs());
});

app.use("/auth", authRouter);
app.use("/groups", groupsRouter);
app.use("/brackets", standaloneBracketsRouter);
app.use("/tournament", tournamentRouter);

export { app };
