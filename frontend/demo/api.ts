// The demo build swaps src/lib/api.ts for this file (see vite.demo.config.ts): the same interface as the real API
// client, answered by the in-browser demo server instead of the backend.
import type { AuthResponse } from "../src/lib/types";
import { DemoError, currentAuth, handle } from "./server";

let onAuthChange: ((auth: AuthResponse | null) => void) | null = null;

export function setAuthListener(fn: (auth: AuthResponse | null) => void) {
  onAuthChange = fn;
}

export function setAccessToken(token: string | null) {
  void token;
}

/** Tells the app who is logged in now (used by the demo's "view as" switch). */
export function announceUser() {
  onAuthChange?.(currentAuth());
}

export function refreshAccess(): Promise<string | null> {
  const auth = currentAuth();
  onAuthChange?.(auth);
  return Promise.resolve(auth?.accessToken ?? null);
}

type Config = { params?: Record<string, unknown>; responseType?: string };
const wait = () => new Promise((r) => setTimeout(r, 90));

async function call<T>(method: string, url: string, body?: unknown, cfg?: Config): Promise<{ data: T }> {
  await wait();
  return { data: handle(method, url, body, cfg?.params) as T };
}

export const api = {
  get: <T = unknown>(url: string, cfg?: Config) => call<T>("GET", url, undefined, cfg),
  post: <T = unknown>(url: string, body?: unknown, cfg?: Config) => call<T>("POST", url, body, cfg),
  put: <T = unknown>(url: string, body?: unknown, cfg?: Config) => call<T>("PUT", url, body, cfg),
  patch: <T = unknown>(url: string, body?: unknown, cfg?: Config) => call<T>("PATCH", url, body, cfg),
  delete: <T = unknown>(url: string, cfg?: Config) => call<T>("DELETE", url, undefined, cfg),
};

/** The server's message for an error, ready to show. */
export function errorMessage(e: unknown): string {
  if (e instanceof DemoError) return e.message;
  return "Something went wrong. Try again.";
}

/** Downloads are not possible inside the demo's frame. */
export function saveBlob(blob: Blob, filename: string) {
  void blob;
  void filename;
}
