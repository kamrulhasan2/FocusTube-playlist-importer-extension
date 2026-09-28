export const DEFAULT_API_BASE_URL = "http://localhost:4000/api/v1";
export const DEFAULT_WEB_ORIGIN = "http://localhost:3000";
export const PRODUCTION_WEB_ORIGIN = "https://focus-tube-frontend.vercel.app";
export const PRODUCTION_API_BASE_URL = "https://focustube-backend-lq4t.onrender.com/api/v1";

const COOKIE_NAMES = [
  "focustube_token_cookie_name123",
  "focustube_token",
  "focustube-auth-token",
  "__Secure-focustube_token",
  "token",
];

const STORAGE_TOKEN_KEYS = [
  "focusTubeUser_Storage_Key123",
  "focustube_token",
  "focustube-auth-token",
  "token",
];

const STORAGE_API_BASE_URL_KEY = "focustube_api_base_url";
const STORAGE_WEB_ORIGIN_KEY = "focustube_web_origin";
const STORAGE_DYNAMIC_API_BASE_URL_KEY = "focustube_dynamic_api_url";

type StorageAreaName = "local" | "sync" | "session";

const storageGet = <T extends Record<string, unknown>>(
  area: StorageAreaName,
  keys: string[]
) =>
  new Promise<T>((resolve) => {
    chrome.storage[area].get(keys, (result) => resolve((result || {}) as T));
  });

export const getApiBaseUrl = async (): Promise<string> => {
  const syncResult = await storageGet<Record<string, string>>("sync", [
    STORAGE_API_BASE_URL_KEY,
  ]);
  if (syncResult[STORAGE_API_BASE_URL_KEY]) {
    return syncResult[STORAGE_API_BASE_URL_KEY];
  }

  const localResult = await storageGet<Record<string, string>>("local", [
    STORAGE_DYNAMIC_API_BASE_URL_KEY,
  ]);
  if (localResult[STORAGE_DYNAMIC_API_BASE_URL_KEY]) {
    return localResult[STORAGE_DYNAMIC_API_BASE_URL_KEY];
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

export const decodeJwtPayload = (token: string): Record<string, unknown> | null => {
  try {
    const parts = token.trim().split(".");
    if (parts.length !== 3 || !parts[1]) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload) as Record<string, unknown>;
  } catch {
    return null;
  }
};

export const isLikelyJwt = (token: unknown): token is string => {
  if (!token || typeof token !== "string") return false;
  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || !parts.every((part) => part.length > 5)) {
    return false;
  }

  const payload = decodeJwtPayload(trimmed);
  if (!payload) return false;

  // Validate expiration if exp claim is present
  const expClaim = payload["exp"];
  if (typeof expClaim === "number") {
    const nowSeconds = Math.floor(Date.now() / 1000);
    // Token is expired or expiring within next 10 seconds
    if (expClaim <= nowSeconds + 10) {
      return false;
    }
  }

  return true;
};

export const clearStoredAuth = async (): Promise<void> => {
  try {
    await chrome.storage.local.remove([
      "focustube_token",
      STORAGE_DYNAMIC_API_BASE_URL_KEY,
    ]);
  } catch {
    // Ignore storage clear errors
  }
};

export const syncAuthFromTabs = async (): Promise<{
  token: string;
  activeOrigin: string;
} | null> => {
  try {
    const tabs = await chrome.tabs.query({
      url: [
        "http://localhost:3000/*",
        "http://127.0.0.1:3000/*",
        "https://focus-tube-frontend.vercel.app/*",
        "https://*.vercel.app/*",
      ],
    });

    for (const tab of tabs) {
      if (tab && tab.id && tab.url) {
        try {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
              // 1. Check direct localStorage keys
              const candidates = [
                localStorage.getItem("focusTubeUser_Storage_Key123"),
                localStorage.getItem("focustube_token"),
                localStorage.getItem("focustube-auth-token"),
                localStorage.getItem("token"),
              ];
              for (const c of candidates) {
                if (c && c.trim().split(".").length === 3) return c.trim();
              }

              // 2. Check zustand auth state in localStorage
              const authState = localStorage.getItem("focustube-auth");
              if (authState) {
                try {
                  const parsed = JSON.parse(authState);
                  const stateToken = parsed?.state?.token;
                  if (stateToken && typeof stateToken === "string") {
                    return stateToken.trim();
                  }
                } catch {}
              }

              // 3. Check document cookies
              const cookiePairs = document.cookie.split(";");
              for (const pair of cookiePairs) {
                const [rawName, rawVal] = pair.split("=");
                const name = (rawName || "").trim();
                const val = (rawVal || "").trim();
                if (
                  (name.includes("focustube") || name.includes("token")) &&
                  val.split(".").length === 3
                ) {
                  return val;
                }
              }

              return null;
            },
          });

          const rawToken = results && results[0] && results[0].result;
          if (rawToken && isLikelyJwt(rawToken)) {
            const token = rawToken.trim();
            const isVercel = tab.url.includes("vercel.app");
            const activeOrigin = isVercel ? PRODUCTION_WEB_ORIGIN : DEFAULT_WEB_ORIGIN;
            const apiUrl = isVercel ? PRODUCTION_API_BASE_URL : DEFAULT_API_BASE_URL;

            await chrome.storage.local.set({
              focustube_token: token,
              [STORAGE_DYNAMIC_API_BASE_URL_KEY]: apiUrl,
            });

            return { token, activeOrigin };
          }
        } catch {
          // Scripting may fail on restricted tabs, continue
        }
      }
    }
  } catch {
    // Ignore tab query errors
  }
  return null;
};

export const getAuthToken = async (): Promise<{
  token: string | null;
  source: "cookie" | "storage" | "tab" | "none";
  activeOrigin?: string;
}> => {
  // 1. Try reading directly from any active FocusTube tab first (most accurate live state)
  const tabAuth = await syncAuthFromTabs();
  if (tabAuth) {
    return { token: tabAuth.token, source: "tab", activeOrigin: tabAuth.activeOrigin };
  }

  // 2. Try checking cookies by exact URLs
  const originsToCheck = [
    await getWebOrigin(),
    DEFAULT_WEB_ORIGIN,
    "http://127.0.0.1:3000",
    PRODUCTION_WEB_ORIGIN,
  ];

  for (const origin of originsToCheck) {
    try {
      const urlCookies = await chrome.cookies.getAll({ url: origin });
      for (const c of urlCookies) {
        const isTargetCookie =
          COOKIE_NAMES.includes(c.name) ||
          c.name.toLowerCase().includes("focustube") ||
          c.name === "token";

        if (isTargetCookie && isLikelyJwt(c.value)) {
          const token = c.value.trim();
          const isVercel = origin.includes("vercel.app");
          const activeOrigin = isVercel ? PRODUCTION_WEB_ORIGIN : DEFAULT_WEB_ORIGIN;
          const apiUrl = isVercel ? PRODUCTION_API_BASE_URL : DEFAULT_API_BASE_URL;

          await chrome.storage.local.set({
            focustube_token: token,
            [STORAGE_DYNAMIC_API_BASE_URL_KEY]: apiUrl,
          });

          return { token, source: "cookie", activeOrigin };
        }
      }
    } catch {}
  }

  // 3. Try checking cookies by domain
  const domainsToCheck = ["localhost", "127.0.0.1", "vercel.app"];
  for (const domain of domainsToCheck) {
    try {
      const domainCookies = await chrome.cookies.getAll({ domain });
      for (const c of domainCookies) {
        const isTargetCookie =
          COOKIE_NAMES.includes(c.name) ||
          c.name.toLowerCase().includes("focustube") ||
          c.name === "token";

        if (isTargetCookie && isLikelyJwt(c.value)) {
          const token = c.value.trim();
          const isVercel = domain.includes("vercel");
          const activeOrigin = isVercel ? PRODUCTION_WEB_ORIGIN : DEFAULT_WEB_ORIGIN;
          const apiUrl = isVercel ? PRODUCTION_API_BASE_URL : DEFAULT_API_BASE_URL;

          await chrome.storage.local.set({
            focustube_token: token,
            [STORAGE_DYNAMIC_API_BASE_URL_KEY]: apiUrl,
          });

          return { token, source: "cookie", activeOrigin };
        }
      }
    } catch {}
  }

  // 4. Try checking extension local storage
  const stored = await storageGet<Record<string, string>>("local", STORAGE_TOKEN_KEYS);
  for (const key of STORAGE_TOKEN_KEYS) {
    const candidate = stored[key];
    if (candidate) {
      if (isLikelyJwt(candidate)) {
        return { token: candidate.trim(), source: "storage" };
      } else {
        // Stale or expired token, clean it up
        await chrome.storage.local.remove([key]);
      }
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
  STORAGE_DYNAMIC_API_BASE_URL_KEY,
};
