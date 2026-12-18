import { siteConfig } from "@/config/site";
import { captureAuthResponse } from "@/lib/api/auth-adapter";
import { publishExchange } from "@/lib/api/inspector-events";
import type {
  ApiErrorEnvelope,
  Envelope,
  InspectorExchange,
} from "@/lib/api/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string | null;
  readonly headers: Headers;

  constructor(
    message: string,
    status: number,
    code: string,
    headers: Headers,
    requestId: string | null,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.headers = headers;
    this.requestId = requestId;
    this.details = details;
  }
}

function headersToRecord(headers: Headers): Record<string, string> {
  return Object.fromEntries(headers.entries());
}

function getRequestId(headers: Headers, body: unknown): string {
  if (headers.get("x-request-id")) return headers.get("x-request-id") as string;
  if (body && typeof body === "object" && "requestId" in body) {
    return String(body.requestId);
  }
  return "unavailable";
}

function makeRequestId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `req_${Date.now()}`;
}

function buildUrl(path: string): URL {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (normalizedPath.startsWith("/health/")) {
    const base = new URL(siteConfig.apiBaseUrl);
    return new URL(normalizedPath, base.origin);
  }
  if (siteConfig.apiMode === "mock") {
    return new URL(`${siteConfig.apiBaseUrl}${normalizedPath}`);
  }
  return new URL(`${siteConfig.apiBaseUrl}${normalizedPath}`);
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<Envelope<T>> {
  const url = buildUrl(path);
  const method = (init.method ?? "GET").toUpperCase();
  const requestId = makeRequestId();
  const requestHeaders = new Headers(init.headers);
  requestHeaders.set("accept", "application/json");
  requestHeaders.set("x-request-id", requestId);
  if (init.body && !requestHeaders.has("content-type")) {
    requestHeaders.set("content-type", "application/json");
  }

  const token = readAuthToken();
  if (token) requestHeaders.set("authorization", `Bearer ${token}`);

  let requestBody: unknown = null;
  if (typeof init.body === "string") {
    try {
      requestBody = JSON.parse(init.body) as unknown;
    } catch {
      requestBody = init.body;
    }
  }

  const startedAt = performance.now();
  const response = await fetch(url, {
    ...init,
    method,
    headers: requestHeaders,
    credentials: "include",
  });
  captureAuthResponse(response);

  const responseText = await response.clone().text();
  let body: unknown = null;
  if (responseText) {
    try {
      body = JSON.parse(responseText) as unknown;
    } catch {
      body = responseText;
    }
  }

  const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
  const responseHeaders = headersToRecord(response.headers);
  const pathAndQuery = `${url.pathname}${url.search}`;
  const error =
    body && typeof body === "object" && "error" in body
      ? (body as ApiErrorEnvelope).error
      : null;
  const pipelineHeader = response.headers.get("x-taskflow-pipeline");
  let pipeline: string[] | null = null;
  if (siteConfig.apiMode === "mock" && pipelineHeader) {
    try {
      pipeline = JSON.parse(pipelineHeader) as string[];
    } catch (parseError) {
      console.warn("Mock pipeline metadata could not be parsed.", parseError);
    }
  }

  const exchange: InspectorExchange = {
    id: `${requestId}-${Date.now()}`,
    method,
    path: pathAndQuery,
    url: url.toString(),
    status: response.status,
    latencyMs,
    requestId: getRequestId(response.headers, body),
    requestHeaders: headersToRecord(requestHeaders),
    responseHeaders,
    requestBody,
    responseBody: body,
    isMock: siteConfig.apiMode === "mock",
    pipeline,
    errorCode: error?.code ?? null,
  };
  publishExchange(exchange);

  if (!response.ok) {
    throw new ApiError(
      error?.message ?? response.statusText ?? "Request failed",
      response.status,
      error?.code ?? "INTERNAL_SERVER_ERROR",
      response.headers,
      exchange.requestId,
      error?.details,
    );
  }

  return body as Envelope<T>;
}

export async function apiGet<T>(
  path: string,
  init: RequestInit = {},
): Promise<Envelope<T>> {
  return apiRequest<T>(path, { ...init, method: "GET" });
}

export async function apiSend<T>(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<Envelope<T>> {
  return apiRequest<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function readAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(siteConfig.authTokenStorageKey);
  } catch (error) {
    console.warn("Live API token storage is unavailable.", error);
    return null;
  }
}
