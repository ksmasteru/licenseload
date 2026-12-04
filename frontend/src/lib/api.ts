import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import type { AuthResponse } from "./types";

const base = import.meta.env.VITE_API_URL ?? "";
let accessToken: string | null = null;
let onAuthChange: ((auth: AuthResponse | null) => void) | null = null;

export function setAuthListener(fn: (auth: AuthResponse | null) => void) {
  onAuthChange = fn;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export const api = axios.create({ baseURL: base, withCredentials: true });

api.interceptors.request.use((cfg) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  return cfg;
});

let refreshing: Promise<string | null> | null = null;

/** Trades the refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshAccess(): Promise<string | null> {
  if (!refreshing) {
    refreshing = axios
      .post<AuthResponse>(`${base}/api/auth/refresh`, null, { withCredentials: true })
      .then((r) => {
        accessToken = r.data.accessToken;
        onAuthChange?.(r.data);
        return accessToken;
      })
      .catch(() => {
        accessToken = null;
        onAuthChange?.(null);
        return null;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

type Retry = InternalAxiosRequestConfig & { _retried?: boolean };

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const cfg = error.config as Retry | undefined;
    if (error.response?.status === 401 && cfg && !cfg._retried && !cfg.url?.includes("/api/auth/")) {
      cfg._retried = true;
      const token = await refreshAccess();
      if (token) return api(cfg);
    }
    return Promise.reject(error);
  },
);

/** The server's message for an error, ready to show. */
export function errorMessage(e: unknown): string {
  if (axios.isAxiosError(e)) {
    const data = e.response?.data as { detail?: string } | Blob | undefined;
    if (data && !(data instanceof Blob) && typeof data.detail === "string") return data.detail;
    if (!e.response) return "The server cannot be reached. Check the connection and try again.";
  }
  return "Something went wrong. Try again.";
}

/** Saves a response blob as a file. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}
