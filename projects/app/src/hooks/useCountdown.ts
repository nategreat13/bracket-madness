import { useEffect, useState, useRef } from "react";

type Urgency = "normal" | "warning" | "critical";

interface CountdownResult {
  timeLeft: string | null;
  urgency: Urgency;
}

export function useCountdown(targetDate: Date | null): CountdownResult {
  const [timeLeft, setTimeLeft] = useState<string | null>(null);
  const [urgency, setUrgency] = useState<Urgency>("normal");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!targetDate) {
      setTimeLeft(null);
      return;
    }

    const update = () => {
      const now = Date.now();
      const diff = targetDate.getTime() - now;

      if (diff <= 0) {
        setTimeLeft(null);
        setUrgency("normal");
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        return;
      }

      const hours = diff / (1000 * 60 * 60);
      if (hours < 1) {
        setUrgency("critical");
      } else if (hours < 24) {
        setUrgency("warning");
      } else {
        setUrgency("normal");
      }

      setTimeLeft(formatDuration(diff));
    };

    update();

    // Tick every second when < 1hr, every minute otherwise
    const getInterval = () => {
      const diff = targetDate.getTime() - Date.now();
      return diff < 60 * 60 * 1000 ? 1000 : 60_000;
    };

    const startInterval = () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      const ms = getInterval();
      intervalRef.current = setInterval(() => {
        update();
        // Switch to faster ticking when approaching the hour mark
        const diff = targetDate.getTime() - Date.now();
        if (diff <= 0) return;
        const needed = diff < 60 * 60 * 1000 ? 1000 : 60_000;
        if (needed !== ms) startInterval();
      }, ms);
    };

    startInterval();

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [targetDate?.getTime()]);

  return { timeLeft, urgency };
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m ${seconds}s`;
}
