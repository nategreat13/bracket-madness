import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { authRouter } from "./routes/auth";
import { groupsRouter } from "./routes/groups";
import { standaloneBracketsRouter } from "./routes/brackets";
import { tournamentRouter } from "./routes/tournament";
import { authenticate } from "./middleware/authenticate";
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

app.get("/diagnostics/logs", authenticate, (_req, res) => {
  res.json(getLogs());
});

app.use("/auth", authRouter);
app.use("/groups", groupsRouter);
app.use("/brackets", standaloneBracketsRouter);
app.use("/tournament", tournamentRouter);

// Global error handler — catches rejected promises from async routes (Express 5)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : "Internal server error";
  console.error("Unhandled error:", err);
  res.status(500).json({ error: message });
});

export { app };
