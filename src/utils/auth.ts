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

export const isLikelyJwt = (token: unknown): token is string => {
  if (!token || typeof token !== "string") return false;
  const parts = token.trim().split(".");
  return parts.length === 3 && parts.every((part) => part.length > 5);
};

export const syncAuthFromTabs = async (): Promise<string | null> => {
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
      if (tab && tab.id) {
        try {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
              const t1 =
                localStorage.getItem("focustube_token") ||
                localStorage.getItem("focustube-auth-token") ||
                localStorage.getItem("token");
              if (t1) return t1;
              const authState = localStorage.getItem("focustube-auth");
              if (authState) {
                try {
                  const parsed = JSON.parse(authState);
                  return parsed?.state?.token || null;
                } catch {
                  return null;
                }
              }
              return null;
            },
          });

          const rawToken = results && results[0] && results[0].result;
          if (rawToken && isLikelyJwt(rawToken)) {
            const token = rawToken.trim();
            await chrome.storage.local.set({ focustube_token: token });
            return token;
          }
        } catch {
          // Scripting might fail on restricted tab, continue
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
  const originsToCheck = [
    await getWebOrigin(),
    DEFAULT_WEB_ORIGIN,
    "http://127.0.0.1:3000",
    PRODUCTION_WEB_ORIGIN,
  ];

  // 1. Try checking cookies by exact URLs
  for (const origin of originsToCheck) {
    try {
      const urlCookies = await chrome.cookies.getAll({ url: origin });
      for (const c of urlCookies) {
        if (isLikelyJwt(c.value) || COOKIE_NAMES.includes(c.name)) {
          if (isLikelyJwt(c.value)) {
            const token = c.value.trim();
            await chrome.storage.local.set({ focustube_token: token });
            return { token, source: "cookie", activeOrigin: origin };
          }
        }
      }
    } catch {}
  }

  // 2. Try checking cookies by domain
  const domainsToCheck = ["localhost", "127.0.0.1", "vercel.app"];
  for (const domain of domainsToCheck) {
    try {
      const domainCookies = await chrome.cookies.getAll({ domain });
      for (const c of domainCookies) {
        if (isLikelyJwt(c.value) || COOKIE_NAMES.includes(c.name)) {
          if (isLikelyJwt(c.value)) {
            const token = c.value.trim();
            const activeOrigin = domain.includes("vercel")
              ? PRODUCTION_WEB_ORIGIN
              : DEFAULT_WEB_ORIGIN;
            await chrome.storage.local.set({ focustube_token: token });
            return { token, source: "cookie", activeOrigin };
          }
        }
      }
    } catch {}
  }

  // 3. Try reading directly from any open FocusTube browser tab
  const tabToken = await syncAuthFromTabs();
  if (tabToken) {
    return { token: tabToken, source: "tab" };
  }

  // 4. Try checking extension local storage
  const stored = await storageGet<Record<string, string>>("local", STORAGE_TOKEN_KEYS);
  for (const key of STORAGE_TOKEN_KEYS) {
    const token = stored[key];
    if (token && isLikelyJwt(token)) {
      return { token: token.trim(), source: "storage" };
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
