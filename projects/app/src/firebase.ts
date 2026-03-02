import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";
import { initializeAuth } from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Resolved by Metro's react-native platform resolver at runtime
const { getReactNativePersistence } = require("firebase/auth");

const firebaseConfig = {
  apiKey: "AIzaSyBf_0_dSC9Wqwej19rt8CJCxVrYl-ZGef8",
  authDomain: "madness-f6029.firebaseapp.com",
  databaseURL: "https://madness-f6029-default-rtdb.firebaseio.com",
  projectId: "madness-f6029",
  storageBucket: "madness-f6029.firebasestorage.app",
  messagingSenderId: "566511445855",
  appId: "1:566511445855:web:749a951ff04aba81b9f8ea",
  measurementId: "G-32Z06CDD08",
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export const firebaseAuth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage),
});
