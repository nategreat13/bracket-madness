import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getAuth } from "firebase-admin/auth";

initializeApp({
  databaseURL: "https://madness-f6029-default-rtdb.firebaseio.com",
});

export const db = getDatabase();
export const auth = getAuth();
