interface LogEntry {
  ts: string;
  method: string;
  path: string;
  status: number;
  ms: number;
}

const MAX_LOGS = 200;
const logs: LogEntry[] = [];

export function pushLog(entry: LogEntry) {
  logs.push(entry);
  if (logs.length > MAX_LOGS) logs.shift();
}

export function getLogs(): LogEntry[] {
  return logs;
}
