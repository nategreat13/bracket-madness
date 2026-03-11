import AsyncStorage from "@react-native-async-storage/async-storage";
import { firebaseAuth } from "../firebase";
import { REVIEW_EMAIL, APP_STORE_TEST_PREFIX } from "@madness/shared";

const API_BASE = __DEV__
  ? "http://localhost:3001"
  : "https://us-central1-madness-f6029.cloudfunctions.net/api";

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = firebaseAuth.currentUser;
  if (!user) return {};

  const token = await user.getIdToken();
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };

  if (user.email === REVIEW_EMAIL) {
    headers["X-Test-Mode"] = APP_STORE_TEST_PREFIX;
  } else {
    const testMode = await AsyncStorage.getItem("madness_test_mode");
    if (testMode === "true") {
      headers["X-Test-Mode"] = "true";
    }
  }

  return headers;
}

export async function apiGet<T>(path: string): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}${path}`, { headers });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `GET ${path} failed with ${res.status}`);
  }

  return res.json();
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `POST ${path} failed with ${res.status}`);
  }

  return res.json();
}

export async function apiDelete<T>(path: string): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}${path}`, {
    method: "DELETE",
    headers,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `DELETE ${path} failed with ${res.status}`);
  }

  return res.json();
}

export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}${path}`, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `PUT ${path} failed with ${res.status}`);
  }

  return res.json();
}
