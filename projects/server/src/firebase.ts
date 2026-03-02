import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getAuth } from "firebase-admin/auth";

initializeApp({
  databaseURL: "https://madness-XXXXX-default-rtdb.firebaseio.com",
});

export const db = getDatabase();
export const auth = getAuth();
