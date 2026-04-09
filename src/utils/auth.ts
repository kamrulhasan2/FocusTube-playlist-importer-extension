const DEFAULT_API_BASE_URL = "http://localhost:4000/api/v1";
const DEFAULT_WEB_ORIGIN = "http://localhost:3000";
const COOKIE_NAME = "focustube_token_cookie_name123";
const STORAGE_TOKEN_KEY = "focusTubeUser_Storage_Key123";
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
  return result[STORAGE_API_BASE_URL_KEY] || DEFAULT_API_BASE_URL;
};

export const getWebOrigin = async (): Promise<string> => {
  const result = await storageGet<Record<string, string>>("sync", [
    STORAGE_WEB_ORIGIN_KEY,
  ]);
  return result[STORAGE_WEB_ORIGIN_KEY] || DEFAULT_WEB_ORIGIN;
};

const isLikelyJwt = (token: unknown): token is string => {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  return parts.length === 3 && parts.every((part) => part.length > 5);
};

export const getAuthToken = async (): Promise<{
  token: string | null;
  source: "cookie" | "storage" | "none";
}> => {
  const webOrigin = await getWebOrigin();

  const cookie = await chrome.cookies.get({
    url: webOrigin,
    name: COOKIE_NAME,
  });

  if (cookie && cookie.value && isLikelyJwt(cookie.value)) {
    return { token: cookie.value, source: "cookie" };
  }

  const stored = await storageGet<Record<string, string>>("local", [
    STORAGE_TOKEN_KEY,
  ]);
  const token = stored[STORAGE_TOKEN_KEY];

  if (token && isLikelyJwt(token)) {
    return { token, source: "storage" };
  }

  return { token: null, source: "none" };
};

export const getAuthStatus = async () => {
  const { token } = await getAuthToken();
  return { loggedIn: Boolean(token) };
};

export const CONFIG_KEYS = {
  STORAGE_API_BASE_URL_KEY,
  STORAGE_WEB_ORIGIN_KEY,
  STORAGE_TOKEN_KEY,
  COOKIE_NAME,
};
