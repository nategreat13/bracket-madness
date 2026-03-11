import { useEffect, useState } from "react";
import { ref, onValue } from "firebase/database";
import { db } from "../firebase";
import { useTestMode } from "../contexts/TestModeContext";
import { useAuth } from "../hooks/useAuth";
import { REVIEW_EMAIL, APP_STORE_TEST_PREFIX } from "@madness/shared";
import type { Tournament } from "@madness/shared";

export function useTournament() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { testMode } = useTestMode();
  const { firebaseUser } = useAuth();

  const isReviewAccount = firebaseUser?.email === REVIEW_EMAIL;

  useEffect(() => {
    setLoading(true);
    const path = isReviewAccount
      ? `${APP_STORE_TEST_PREFIX}/tournaments`
      : testMode
        ? "test/tournaments"
        : "tournaments";
    const tournamentsRef = ref(db, path);

    const unsubscribe = onValue(
      tournamentsRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          setTournament(null);
          setLoading(false);
          return;
        }

        const tournaments = snapshot.val() as Record<string, Tournament>;
        const latest = Object.values(tournaments).sort(
          (a, b) => b.year - a.year
        )[0];

        setTournament(latest ?? null);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [testMode, isReviewAccount]);

  return { tournament, loading, error };
}
