export const GITHUB_REPO_URL =
  process.env.NEXT_PUBLIC_GITHUB_REPO_URL ?? "https://github.com/";
export const PORTFOLIO_URL =
  process.env.NEXT_PUBLIC_PORTFOLIO_URL ?? "https://example.com/";
export const NEXT_PUBLIC_DEMO_MODE =
  process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export const siteConfig = {
  name: "TaskFlow API Studio",
  repositoryUrl: GITHUB_REPO_URL,
  portfolioUrl: PORTFOLIO_URL,
  demoMode: NEXT_PUBLIC_DEMO_MODE,
  apiMode: process.env.NEXT_PUBLIC_API_MODE === "live" ? "live" : "mock",
  apiBaseUrl:
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    "http://localhost:4000/api/v1",
  sandboxStorageKey: "taskflow_sandbox_v1_3",
  authTokenStorageKey: "taskflow_live_auth_token",
} as const;

export const apiErrorCodes = [
  "VALIDATION_ERROR",
  "INVALID_QUERY_PARAM",
  "AUTH_UNAUTHORIZED",
  "AUTH_SESSION_EXPIRED",
  "FORBIDDEN_RESOURCE",
  "FORBIDDEN_HARD_DELETE",
  "TASK_NOT_FOUND",
  "SPRINT_NOT_FOUND",
  "LABEL_NOT_FOUND",
  "SUBTASK_NOT_FOUND",
  "DEMO_MODE_DISABLED",
  "SPRINT_ACTIVE_CONFLICT",
  "SPRINT_ALREADY_COMPLETED",
  "LABEL_NAME_CONFLICT",
  "TASK_ALREADY_DELETED",
  "TASK_NOT_DELETED",
  "DUPLICATE_TASK_CODE",
  "INVALID_STATUS_TRANSITION",
  "SUBTASK_LIMIT_EXCEEDED",
  "SPRINT_CARRY_OVER_INVALID",
  "RATE_LIMIT_EXCEEDED",
  "INTERNAL_SERVER_ERROR",
  "SERVICE_UNAVAILABLE",
] as const;

export type ApiErrorCode = (typeof apiErrorCodes)[number];
