import { useEffect, useState } from "react";
import { ref, onValue } from "firebase/database";
import { db } from "../firebase";
import type { Tournament } from "@madness/shared";

export function useTournament() {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const tournamentsRef = ref(db, "tournaments");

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
  }, []);

  return { tournament, loading, error };
}
