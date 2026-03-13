import { useState, useCallback } from "react";
import { apiGet, apiPost } from "../services/api";
import { logger } from "../services/logger";
import type { UserBracket, BracketPick, GetUserBracketsResponse } from "@madness/shared";

export function useBracket(groupId: string) {
  const [brackets, setBrackets] = useState<UserBracket[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchBrackets = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const { brackets: b } = await apiGet<GetUserBracketsResponse>(`/groups/${groupId}/bracket`);
      setBrackets(b);
    } catch (e) {
      logger.error("useBracket", `Failed to fetch brackets for group ${groupId}`, e);
      setError(e instanceof Error ? e.message : "Failed to load brackets");
      setBrackets([]);
    } finally {
      setIsLoading(false);
    }
  }, [groupId]);

  const submitBracket = useCallback(async (
    picks: Record<string, BracketPick>,
    bracketId?: string,
    name?: string,
  ) => {
    const { bracket: b } = await apiPost<{ bracket: UserBracket }>(
      `/groups/${groupId}/bracket`,
      { picks, bracketId, name }
    );
    setBrackets((prev) => {
      const idx = prev.findIndex((x) => x.id === b.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = b;
        return next;
      }
      return [...prev, b];
    });
    return b;
  }, [groupId]);

  return { brackets, isLoading, error, fetchBrackets, submitBracket };
}
