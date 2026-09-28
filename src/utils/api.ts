import { getApiBaseUrl, DEFAULT_API_BASE_URL, PRODUCTION_API_BASE_URL } from "./auth";

const DEFAULT_TIMEOUT_MS = 15000;

type ApiRequestParams = {
  path: string;
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: Record<string, unknown> | null;
  token?: string | null;
};

export type ApiResponse<T = unknown> = {
  ok: boolean;
  status: number;
  data: T | string | null;
  errorMessage?: string;
};

const buildHeaders = (token: string | null | undefined, hasBody: boolean) => {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (hasBody) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  return headers;
};

const doFetch = async <T = unknown>(
  url: string,
  params: ApiRequestParams
): Promise<ApiResponse<T>> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: params.method || "GET",
      headers: buildHeaders(params.token, Boolean(params.body)),
      body: params.body ? JSON.stringify(params.body) : undefined,
      signal: controller.signal,
    });

    const contentType = response.headers.get("content-type") || "";
    const isJson = contentType.includes("application/json");
    const data = isJson ? await response.json() : await response.text();

    return {
      ok: response.ok,
      status: response.status,
      data,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorMessage:
        error instanceof Error && error.name === "AbortError"
          ? "Request timeout"
          : "Network error",
    };
  } finally {
    clearTimeout(timeout);
  }
};

export const apiRequest = async <T = unknown>(
  params: ApiRequestParams
): Promise<ApiResponse<T>> => {
  const primaryBaseUrl = await getApiBaseUrl();
  const primaryUrl = `${primaryBaseUrl}${params.path}`;

  const res = await doFetch<T>(primaryUrl, params);
  if (res.ok || (res.status > 0 && res.status !== 502 && res.status !== 503)) {
    return res;
  }

  // Fallback if primary fails with network error
  const fallbackBaseUrl =
    primaryBaseUrl === DEFAULT_API_BASE_URL
      ? PRODUCTION_API_BASE_URL
      : DEFAULT_API_BASE_URL;
  const fallbackUrl = `${fallbackBaseUrl}${params.path}`;

  const fallbackRes = await doFetch<T>(fallbackUrl, params);
  if (fallbackRes.ok || fallbackRes.status > 0) {
    return fallbackRes;
  }

  return res;
};
