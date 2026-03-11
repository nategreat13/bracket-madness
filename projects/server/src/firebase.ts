import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getAuth } from "firebase-admin/auth";

initializeApp({
  databaseURL: "https://madness-f6029-default-rtdb.firebaseio.com",
});

export const db = getDatabase();
export const auth = getAuth();

/**
 * Returns a Firebase ref, prefixing the path when testMode is set.
 * - `true` → prefix with `test/`
 * - string (e.g. `"app-store-test"`) → prefix with that string
 * Paths starting with `users/` are never prefixed (user profiles are global).
 */
export function dbRef(path: string, testMode?: boolean | string) {
  if (testMode && !path.startsWith("users/")) {
    const prefix = typeof testMode === "string" ? testMode : "test";
    return db.ref(`${prefix}/${path}`);
  }
  return db.ref(path);
}
