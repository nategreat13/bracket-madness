import AsyncStorage from "@react-native-async-storage/async-storage";

const LOG_KEY = "madness_error_log";
const MAX_ENTRIES = 100;

export interface LogEntry {
  timestamp: string;
  level: "error" | "warn" | "info";
  context: string;
  message: string;
  details?: string;
}

let logBuffer: LogEntry[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    try {
      const existing = await AsyncStorage.getItem(LOG_KEY);
      const entries: LogEntry[] = existing ? JSON.parse(existing) : [];
      entries.push(...logBuffer);
      logBuffer = [];
      // Keep only the most recent entries
      const trimmed = entries.slice(-MAX_ENTRIES);
      await AsyncStorage.setItem(LOG_KEY, JSON.stringify(trimmed));
    } catch {
      // Last resort - don't crash the logger
    }
  }, 1000);
}

function log(level: LogEntry["level"], context: string, message: string, error?: unknown) {
  const details = error instanceof Error
    ? `${error.message}\n${error.stack ?? ""}`
    : error !== undefined
      ? String(error)
      : undefined;

  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    context,
    message,
    details,
  };

  if (__DEV__) {
    const fn = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
    fn(`[${context}] ${message}`, error ?? "");
  }

  logBuffer.push(entry);
  scheduleFlush();
}

export const logger = {
  error: (context: string, message: string, error?: unknown) => log("error", context, message, error),
  warn: (context: string, message: string, error?: unknown) => log("warn", context, message, error),
  info: (context: string, message: string) => log("info", context, message),

  async getLogs(): Promise<LogEntry[]> {
    try {
      const raw = await AsyncStorage.getItem(LOG_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  async clearLogs(): Promise<void> {
    await AsyncStorage.removeItem(LOG_KEY);
  },
};
