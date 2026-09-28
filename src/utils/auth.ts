export const DEFAULT_API_BASE_URL = "http://localhost:4000/api/v1";
export const DEFAULT_WEB_ORIGIN = "http://localhost:3000";
export const PRODUCTION_WEB_ORIGIN = "https://focus-tube-frontend.vercel.app";
export const PRODUCTION_API_BASE_URL = "https://focustube-backend-lq4t.onrender.com/api/v1";

const COOKIE_NAMES = [
  "focustube_token",
  "focustube-auth-token",
  "focustube_token_cookie_name123",
  "token",
];

const STORAGE_TOKEN_KEYS = [
  "focustube_token",
  "focusTubeUser_Storage_Key123",
  "token",
];

const STORAGE_API_BASE_URL_KEY = "focustube_api_base_url";
const STORAGE_WEB_ORIGIN_KEY = "focustube_web_origin";

type StorageAreaName = "local" | "sync" | "session";

const storageGet = <T extends Record<string, unknown>>(
  area: StorageAreaName,
  keys: string[]
) =>
  new Promise<T>((resolve) => {
    chrome.storage[area].get(keys, (result) => resolve((result || {}) as T));
  });

export const getApiBaseUrl = async (): Promise<string> => {
  const result = await storageGet<Record<string, string>>("sync", [
    STORAGE_API_BASE_URL_KEY,
  ]);
  if (result[STORAGE_API_BASE_URL_KEY]) {
    return result[STORAGE_API_BASE_URL_KEY];
  }
  return DEFAULT_API_BASE_URL;
};

export const getWebOrigin = async (): Promise<string> => {
  const result = await storageGet<Record<string, string>>("sync", [
    STORAGE_WEB_ORIGIN_KEY,
  ]);
  if (result[STORAGE_WEB_ORIGIN_KEY]) {
    return result[STORAGE_WEB_ORIGIN_KEY];
  }
  return DEFAULT_WEB_ORIGIN;
};

const isLikelyJwt = (token: unknown): token is string => {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  return parts.length === 3 && parts.every((part) => part.length > 5);
};

export const getAuthToken = async (): Promise<{
  token: string | null;
  source: "cookie" | "storage" | "none";
  activeOrigin?: string;
}> => {
  const originsToCheck = [
    await getWebOrigin(),
    DEFAULT_WEB_ORIGIN,
    PRODUCTION_WEB_ORIGIN,
    "http://127.0.0.1:3000",
  ];

  // 1. Try checking cookies across potential origins and cookie names
  for (const origin of originsToCheck) {
    for (const cookieName of COOKIE_NAMES) {
      try {
        const cookie = await chrome.cookies.get({
          url: origin,
          name: cookieName,
        });

        if (cookie && cookie.value && isLikelyJwt(cookie.value)) {
          return { token: cookie.value, source: "cookie", activeOrigin: origin };
        }
      } catch {
        // Skip inaccessible origins
      }
    }
  }

  // 2. Try checking extension local storage
  const stored = await storageGet<Record<string, string>>("local", STORAGE_TOKEN_KEYS);
  for (const key of STORAGE_TOKEN_KEYS) {
    const token = stored[key];
    if (token && isLikelyJwt(token)) {
      return { token, source: "storage" };
    }
  }

  return { token: null, source: "none" };
};

export const getAuthStatus = async () => {
  const { token, activeOrigin } = await getAuthToken();
  return { loggedIn: Boolean(token), activeOrigin };
};

export const CONFIG_KEYS = {
  STORAGE_API_BASE_URL_KEY,
  STORAGE_WEB_ORIGIN_KEY,
};
