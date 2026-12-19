import { ApiError } from "@/lib/api/client";

export function label(value: string) {
  if (value === "TODO") return "To do";
  const words = value.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const messages: Record<string, string> = {
  AUTH_UNAUTHORIZED: "Sign in to continue.",
  AUTH_SESSION_EXPIRED: "Your session expired. Please sign in again.",
  FORBIDDEN_RESOURCE: "Your role does not allow this action.",
  FORBIDDEN_HARD_DELETE: "Only an owner can permanently delete a task.",
  TASK_NOT_FOUND: "This task is no longer available. Refresh the board.",
  TASK_ALREADY_DELETED: "This task has been deleted. Restore it before editing.",
  SPRINT_ALREADY_COMPLETED: "This sprint is complete. Its tasks are read-only.",
  SPRINT_ACTIVE_CONFLICT: "Finish the current sprint before starting another.",
  LABEL_NAME_CONFLICT: "That label already exists. Choose a different name.",
  INVALID_STATUS_TRANSITION: "This move is not allowed. Choose the next available status.",
  SUBTASK_LIMIT_EXCEEDED: "A task can have up to 20 subtasks.",
  SPRINT_CARRY_OVER_INVALID: "Choose a planned sprint for unfinished work.",
  RATE_LIMIT_EXCEEDED: "Too many requests. Please wait a minute and try again.",
  SERVICE_UNAVAILABLE: "The service is temporarily unavailable. Try again shortly.",
};

export function networkFailure(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return /^(Failed to fetch|Load failed|Network request failed|NetworkError when attempting to fetch resource|fetch failed)\.?$/i.test(text.trim());
}

export function explainError(error: unknown) {
  if (networkFailure(error)) return "Cannot reach the server. Check your connection and try again.";
  if (error instanceof ApiError && error.status === 429) return messages.RATE_LIMIT_EXCEEDED;
  if (error instanceof ApiError && error.status === 503) return messages.SERVICE_UNAVAILABLE;
  const detail = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/\n|<html|<!doctype|prisma|postgresql:\/\/|ECONN|ENOTFOUND|at \w+ \(/i.test(detail) || detail.length > 350)
    return "The request could not be completed. Please try again.";

  if (typeof error === "string") return error.replaceAll("_", " ");
  if (error instanceof ApiError && messages[error.code]) return messages[error.code];
  if (error instanceof ApiError && error.status >= 500) return "The server could not complete your request. Please try again.";
  if (!(error instanceof Error) || !error.message) return "The request could not be completed.";
  return error.message.replace(/\b[A-Z]+(?:_[A-Z]+)+\b/g, label);
}
