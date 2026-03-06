import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getAuth } from "firebase-admin/auth";

initializeApp({
  databaseURL: "https://madness-f6029-default-rtdb.firebaseio.com",
});

export const db = getDatabase();
export const auth = getAuth();

/**
 * Returns a Firebase ref, prefixing the path with `test/` when testMode is true.
 * Paths starting with `users/` are never prefixed (user profiles are global).
 */
export function dbRef(path: string, testMode?: boolean) {
  if (testMode && !path.startsWith("users/")) {
    return db.ref(`test/${path}`);
  }
  return db.ref(path);
}
