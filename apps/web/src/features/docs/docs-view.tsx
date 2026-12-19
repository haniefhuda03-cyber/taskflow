"use client";

import { useMemo, useState } from "react";
import openApiDocument from "../../../../api/openapi.json";
import { Icon } from "@/components/icon";
import { label, explainError as resultText } from "@/lib/ui-text";
import { apiErrorCodes, siteConfig } from "@/config/site";
import { apiRequest } from "@/lib/api/client";
import { ErdDiagram } from "@/features/docs/erd-diagram";

type HttpMethod = "get" | "post" | "put" | "patch" | "delete";
interface ApiOperation {
  operationId?: string;
  summary?: string;
  description?: string;
  responses?: Record<string, { description?: string }>;
}
interface ApiContract {
  paths: Record<string, Partial<Record<HttpMethod, ApiOperation>>>;
}

const contract: ApiContract = openApiDocument;
const methods: HttpMethod[] = ["get", "post", "put", "patch", "delete"];
const errorDetails: Record<string, { status: number; description: string; retryable: string }> = {
  VALIDATION_ERROR: { status: 400, description: "Request body, route parameters, or strict DTO validation failed.", retryable: "No" },
  INVALID_QUERY_PARAM: { status: 400, description: "A filter, sort, or pagination parameter is outside its schema.", retryable: "No" },
  AUTH_UNAUTHORIZED: { status: 401, description: "No valid session or bearer token was supplied.", retryable: "No" },
  AUTH_SESSION_EXPIRED: { status: 401, description: "The session or token has expired and requires re-authentication.", retryable: "No" },
  FORBIDDEN_RESOURCE: { status: 403, description: "RBAC or ownership policy denied the operation.", retryable: "No" },
  FORBIDDEN_HARD_DELETE: { status: 403, description: "A non-OWNER attempted a permanent task deletion.", retryable: "No" },
  TASK_NOT_FOUND: { status: 404, description: "The task does not exist or is hidden as deleted.", retryable: "No" },
  SPRINT_NOT_FOUND: { status: 404, description: "The sprint does not exist.", retryable: "No" },
  LABEL_NOT_FOUND: { status: 404, description: "The label does not exist.", retryable: "No" },
  SUBTASK_NOT_FOUND: { status: 404, description: "The subtask does not exist.", retryable: "No" },
  DEMO_MODE_DISABLED: { status: 404, description: "Demo reset is disabled outside demo mode.", retryable: "No" },
  SPRINT_ACTIVE_CONFLICT: { status: 409, description: "Another sprint is already active.", retryable: "No" },
  SPRINT_ALREADY_COMPLETED: { status: 409, description: "Completed sprints and their tasks are read-only.", retryable: "No" },
  LABEL_NAME_CONFLICT: { status: 409, description: "A label with the same case-insensitive name already exists.", retryable: "No" },
  TASK_ALREADY_DELETED: { status: 409, description: "A deleted task cannot be mutated again.", retryable: "No" },
  TASK_NOT_DELETED: { status: 409, description: "Restore was requested for an active task.", retryable: "No" },
  DUPLICATE_TASK_CODE: { status: 409, description: "The generated task code collided with an existing code.", retryable: "Yes, internally" },
  INVALID_STATUS_TRANSITION: { status: 422, description: "The requested status move violates the task state machine.", retryable: "No" },
  SUBTASK_LIMIT_EXCEEDED: { status: 422, description: "A task cannot have more than 20 subtasks.", retryable: "No" },
  SPRINT_CARRY_OVER_INVALID: { status: 422, description: "Unfinished tasks can only move to a planned sprint.", retryable: "No" },
  RATE_LIMIT_EXCEEDED: { status: 429, description: "The configured request quota was exceeded.", retryable: "Yes, after Retry-After" },
  INTERNAL_SERVER_ERROR: { status: 500, description: "An unexpected server error occurred; stack details are hidden.", retryable: "Yes" },
  SERVICE_UNAVAILABLE: { status: 503, description: "A required dependency is unavailable.", retryable: "Yes" },
};

function requestPath(path: string): string {
  return path
    .replaceAll("{id}", path.includes("/sprints/") ? "22222222-2222-4222-8222-222222222004" : "44444444-4444-4444-8444-444444444102")
    .replaceAll("{taskId}", "44444444-4444-4444-8444-444444444102")
    .replaceAll("{subId}", "55555555-5555-4555-8555-555555551041")
    .replaceAll("{labelId}", "33333333-3333-4333-8333-333333333001")
    .replace(/^\/api\/v1(?=\/)/, "");
}

const descriptions: Record<string, string> = {
  live: "Check whether the API is running",
  ready: "Check database and cache availability",
  me: "Get your account details",
  users: "List people in the workspace",
  sprints: "List sprints and their progress",
  createSprint: "Schedule a sprint",
  updateSprint: "Edit sprint details",
  activateSprint: "Start a planned sprint",
  completeSprint: "Complete a sprint and move unfinished tasks",
  labels: "List available labels",
  createLabel: "Create a label",
  updateLabel: "Edit a label",
  deleteLabel: "Delete a label",
  tasks: "Find tasks by status, sprint or keyword",
  createTask: "Create a task",
  taskDetail: "Get task details, subtasks and recent activity",
  updateTask: "Edit task details",
  deleteTask: "Delete a task",
  updateTaskStatus: "Move or reorder a task",
  restoreTask: "Restore a deleted task",
  attachLabel: "Add a label to a task",
  detachLabel: "Remove a label from a task",
  createSubtask: "Add a subtask",
  updateSubtask: "Edit a subtask",
  deleteSubtask: "Delete a subtask",
  taskActivities: "View activity for a task",
  activities: "Browse workspace activity",
  demoReset: "Reset the demo workspace (sandbox only)",
};

function canTry(path: string, method: HttpMethod) {
  return siteConfig.apiMode === "mock" || (method === "get" && !path.includes("{"));
}

export function DocsView() {
  const [tab, setTab] = useState<"reference" | "erd">("reference");
  const [result, setResult] = useState<{ path: string; body: string; clipboard?: boolean } | null>(null);
  const operations = useMemo(
    () =>
      Object.entries(contract.paths).flatMap(([path, pathItem]) =>
        methods.flatMap((method) => {
          const operation = pathItem[method];
          return operation ? [{ path, method, operation }] : [];
        }),
      ),
    [],
  );

  const tryOperation = async (path: string, method: HttpMethod) => {
    if (!canTry(path, method)) return;
    const resolvedPath = requestPath(path);
    if (
      method !== "get" &&
      !window.confirm(`Send ${method.toUpperCase()} ${path} to the active API? Review destructive operations before continuing.`)
    ) {
      return;
    }
    setResult({ path, body: "Request in progress…" });
    window.dispatchEvent(new CustomEvent("taskflow:inspect"));
    try {
      const response = await apiRequest(resolvedPath, {
        method: method.toUpperCase(),
        ...(method === "post" || method === "patch" || method === "put"
          ? { body: JSON.stringify({}) }
          : {}),
      });
      setResult({ path, body: /^\/api\/v1\/(auth|me|workspaces)/.test(path) ? "Request succeeded. Account details are hidden." : JSON.stringify(response, null, 2) });
    } catch (error) {
      setResult({ path, body: resultText(error) });
    }
  };

  return (
    <section className="docs-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Developer tools</span>
          <h1>API documentation</h1>
          <p className="page-subtitle">Explore endpoints and see how workspace data is connected.</p>
        </div>
        <span className="contract-count mono">{operations.length} operations · {apiErrorCodes.length} error codes</span>
      </div>
      <div className="view-tabs" role="tablist" aria-label="Documentation views">
        <button role="tab" aria-selected={tab === "reference"} className={tab === "reference" ? "view-tab active-view-tab" : "view-tab"} onClick={() => setTab("reference")}><Icon name="docs" />API Reference</button>
        <button role="tab" aria-selected={tab === "erd"} className={tab === "erd" ? "view-tab active-view-tab" : "view-tab"} onClick={() => setTab("erd")}><Icon name="diagram" />Interactive ERD</button>
      </div>

      {tab === "reference" ? (
        <>
          <section className="surface-card operations-card">
            <div className="section-title"><div><span className="eyebrow">OPENAPI 3.1</span><h2>Endpoints</h2></div><code className="mono">TaskFlow API · v1</code></div>
            <div className="operations-list">
              {operations.map(({ path, method, operation }) => (
                <article className="operation-row" key={`${method}-${path}`}>
                  <span className={`method method-${method}`}>{method.toUpperCase()}</span>
                  <div className="operation-detail">
                    <code className="mono">{path}</code>
                    <span>{descriptions[operation.operationId?.split("_").pop() ?? ""] ?? operation.summary ?? "View endpoint details"}</span>
                    {path.startsWith("/api/v1/auth/") ? <span className="native-auth-badge">Better Auth</span> : null}
                  </div>
                  <span className="operation-status mono">{Object.keys(operation.responses ?? {})[0] ?? "200"}</span>
                  {canTry(path, method)
                    ? <button className="button button-secondary" onClick={() => void tryOperation(path, method)}>Try it</button>
                    : <button className="button button-secondary" onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(path);
                        setResult({path, clipboard: true, body: "Endpoint path copied."});
                      } catch {
                        setResult({path, clipboard: true, body: "Copy the path directly from this page."});
                      }
                    }}>Copy path</button>}
                </article>
              ))}
            </div>
          </section>
          {result && result.clipboard && <div className="toast-message" role="status">{result.body}<button aria-label="Dismiss" onClick={() => setResult(null)}>×</button></div>}
          {result && !result.clipboard ? (
            <section className="surface-card try-result" aria-live="polite">
              <div className="section-title"><h2>Try It Result</h2><button className="text-link" onClick={() => setResult(null)}>Clear</button></div>
              <code className="mono">{result.path}</code>
              <pre className="code-block">{result.body}</pre>
              <p className="form-hint">The request was sent through the active MSW or Live API transport and captured by the Inspector.</p>
            </section>
          ) : null}
          <section className="surface-card error-catalog">
            <div className="section-title"><div><span className="eyebrow">STANDARD ERROR ENVELOPE</span><h2>Error guide</h2></div><span className="mono">{apiErrorCodes.length} codes</span></div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead><tr><th>Issue</th><th>HTTP</th><th>Condition</th><th>Retry</th></tr></thead>
                <tbody>{apiErrorCodes.map((code) => {
                  const detail = errorDetails[code];
                  return <tr key={code}><td><span className="readable-status">{label(code)}</span></td><td className="mono">{detail.status}</td><td>{detail.description}</td><td>{detail.retryable}</td></tr>;
                })}</tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <section className="surface-card erd-card">
          <div className="section-title"><div><span className="eyebrow">POSTGRESQL DATA MODEL</span><h2>Database relationships</h2></div><span className="mono">20 tables · drag nodes · zoom / pan</span></div>
          <ErdDiagram />
          <div className="erd-footnotes">
            <span>Only one sprint can be active.</span>
            <span>Backlog tasks have no sprint.</span>
            <span>Label names are unique regardless of case.</span>
            <span>Activity records survive permanent task deletion.</span>
          </div>
        </section>
      )}
    </section>
  );
}
