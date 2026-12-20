import { siteConfig } from "@/config/site";
import { captureAuthResponse, readAuthToken } from "@/lib/api/auth-adapter";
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
  // Workspace changes perform a full navigation to discard the previous cache.
  if (siteConfig.apiMode === "live" && /^\/(users|tasks|sprints|labels|activities)(\/|\?|$)/.test(path)) {
    const id = sessionStorage.getItem("tf.workspace");
    if (!id) throw new Error("Choose a workspace first.");
    path = "/workspaces/" + encodeURIComponent(id) + path;
  }
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const base = new URL(siteConfig.apiBaseUrl, window.location.origin);
  if (normalizedPath.startsWith("/health/")) return new URL(normalizedPath, base.origin);
  return new URL(base.pathname.replace(/\/$/, "") + normalizedPath, base.origin);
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

  const sameOriginLive = siteConfig.apiMode === "live" && url.origin === window.location.origin;
  const token = sameOriginLive || siteConfig.apiMode !== "live" ? null : readAuthToken();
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
    cache: "no-store",
  });
  if (siteConfig.apiMode === "live" && !sameOriginLive && response.ok && path.startsWith("/auth/")) {
    captureAuthResponse(response);
  }
  if (siteConfig.apiMode === "live" && response.ok && method !== "GET") {
    const sessionChange = /^\/auth\/(sign-in|sign-out|sign-up|reset-password|change-password)/.test(path) ||
      (path === "/me" && method === "DELETE");
    try {
      const channel = new BroadcastChannel("taskflow.sync");
      channel.postMessage(sessionChange ? "session" : "changed");
      channel.close();
    } catch {
      // Focus refetch remains available in browsers without BroadcastChannel.
    }
  }
  const workspaceDenied = response.status === 403 && url.pathname.includes("/workspaces/");
  if ((response.status === 401 || workspaceDenied) && !path.startsWith("/auth/") && path !== "/me") {
    window.dispatchEvent(new Event("taskflow:refresh-session"));
  }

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
  const visibleRequestHeaders = headersToRecord(requestHeaders);
  if (visibleRequestHeaders.authorization) visibleRequestHeaders.authorization = "[redacted]";
  for (const key of ["set-auth-token", "x-auth-token", "set-cookie"]) {
    if (responseHeaders[key]) responseHeaders[key] = "[redacted]";
  }
  const visibleUrl = new URL(url);
  for (const name of [...visibleUrl.searchParams.keys()]) {
    if (/token|password|invite|code|secret/i.test(name)) visibleUrl.searchParams.set(name, "[redacted]");
  }
  visibleUrl.pathname = visibleUrl.pathname.replace(/(\/reset-password\/)[^/]+/i, "$1[redacted]");
  const pathAndQuery = visibleUrl.pathname + visibleUrl.search;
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

  const sensitive = /^\/(auth|me|support|workspaces)(\/|\?|$)/.test(path) || path.includes("join-code");
  const exchange: InspectorExchange = {
    id: `${requestId}-${Date.now()}`,
    method,
    path: pathAndQuery,
    url: visibleUrl.toString(),
    status: response.status,
    latencyMs,
    requestId: getRequestId(response.headers, body),
    requestHeaders: visibleRequestHeaders,
    responseHeaders,
    requestBody: sensitive && requestBody ? { redacted: true } : requestBody,
    responseBody: sensitive && body ? { redacted: true } : body,
    isMock: siteConfig.apiMode === "mock",
    pipeline,
    errorCode: error?.code ?? null,
  };
  publishExchange(exchange);
  if (siteConfig.apiMode==="live" && method!=="GET" && /^\/(tasks|sprints|labels)(\/|\?|$)/.test(path)){
    const noun=path.includes("/subtasks")?"Subtask":path.includes("/labels")?"Label":path.includes("/sprints")?"Sprint":"Task";
    const action=method==="DELETE"?"removed":path.endsWith("/restore")?"restored":path.endsWith("/activate")?"started":path.endsWith("/complete")?"completed":method==="POST"?"created":"updated";
    const message = error?.code==="INVALID_STATUS_TRANSITION"
      ? "Move rejected. Choose the next available status."
      : error?.message??"Update failed.";
    window.dispatchEvent(new CustomEvent("taskflow:feedback",{detail:{ok:response.ok,message:response.ok?noun+" "+action+".":message}}));
  }

  if (!response.ok) {
    const authFailure = path.startsWith("/auth/") && body && typeof body === "object" && "message" in body && typeof body.message === "string" ? body.message : null;
    throw new ApiError(
      error?.message ?? authFailure ?? (response.statusText || "Request failed"),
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
