import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";
import { initializeAuth } from "firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Resolved by Metro's react-native platform resolver at runtime
const { getReactNativePersistence } = require("firebase/auth");

const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "madness-XXXXX.firebaseapp.com",
  databaseURL: "https://madness-XXXXX-default-rtdb.firebaseio.com",
  projectId: "madness-XXXXX",
  storageBucket: "madness-XXXXX.firebasestorage.app",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:000000000000",
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export const firebaseAuth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage),
});
