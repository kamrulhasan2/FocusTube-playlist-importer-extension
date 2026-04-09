import { getApiBaseUrl } from "./auth";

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

export const apiRequest = async <T = unknown>({
  path,
  method = "GET",
  body,
  token,
}: ApiRequestParams): Promise<ApiResponse<T>> => {
  const baseUrl = await getApiBaseUrl();
  const url = `${baseUrl}${path}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method,
      headers: buildHeaders(token, Boolean(body)),
      body: body ? JSON.stringify(body) : undefined,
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
