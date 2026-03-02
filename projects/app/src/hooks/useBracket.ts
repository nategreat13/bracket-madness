import { useState, useCallback } from "react";
import { apiGet, apiPost } from "../services/api";
import type { UserBracket, BracketPick, GetBracketResponse, SubmitBracketRequest } from "@madness/shared";

export function useBracket(groupId: string) {
  const [bracket, setBracket] = useState<UserBracket | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchBracket = useCallback(async () => {
    setIsLoading(true);
    try {
      const { bracket: b } = await apiGet<GetBracketResponse>(`/groups/${groupId}/bracket`);
      setBracket(b);
    } catch {
      setBracket(null);
    } finally {
      setIsLoading(false);
    }
  }, [groupId]);

  const submitBracket = useCallback(async (picks: Record<string, BracketPick>) => {
    const { bracket: b } = await apiPost<{ bracket: UserBracket }>(`/groups/${groupId}/bracket`, { picks });
    setBracket(b);
    return b;
  }, [groupId]);

  return { bracket, isLoading, fetchBracket, submitBracket };
}
