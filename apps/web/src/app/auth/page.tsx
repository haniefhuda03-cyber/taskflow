"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { demoSignInAvailable, getSession, signInDemoRole } from "@/lib/api/auth-adapter";
import { apiRequest, apiSend } from "@/lib/api/client";
import { siteConfig } from "@/config/site";
import { explainError as errorText } from "@/lib/ui-text";
import type { UserRole } from "@/lib/api/types";

type ProbeResult = { label: string; status: string };

const demoRoles: Array<{ role: UserRole; email: string }> = [
  { role: "OWNER", email: "hanif@taskflow.dev" },
  { role: "MEMBER", email: "raka@taskflow.dev" },
  { role: "VIEWER", email: "recruiter@guest.dev" },
];

const permissions = [
  ["Read tasks, sprints, labels, and activity", "Allowed", "Allowed", "Read only"],
  ["Create tasks", "Allowed", "Allowed", "Not allowed"],
  ["Edit tasks", "All tasks", "Own or assigned", "Not allowed"],
  ["Soft-delete tasks", "Allowed", "Own tasks", "Not allowed"],
  ["Manage sprints and master labels", "Allowed", "Not allowed", "Not allowed"],
  ["Restore or hard-delete tasks", "Allowed", "Not allowed", "Not allowed"],
  ["Change tasks in a completed sprint", "Read only", "Read only", "Read only"],
  ["Reset demo sandbox", "Allowed in demo mode", "404 / 403", "404 / 403"],
];


export default function AuthPage() {
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const queryClient = useQueryClient();
  const sessionQuery = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => (await getSession()).data,
    retry: false,
  });
  const currentUser = sessionQuery.data?.user ?? null;
  const isOwner = currentUser?.role === "OWNER";

  const finishAuth = async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: ["auth", "session"] });
    setNotice(message);
    setFormError(null);
  };

  const switchDemoRole = async (role: UserRole) => {
    setFormError(null);
    try {
      await signInDemoRole(role);
      await finishAuth(`Demo session changed to ${role}.`);
    } catch (error) {
      setFormError(errorText(error));
    }
  };

  const runProbe = async (label: string, action: () => Promise<unknown>) => {
    setProbe(null);
    try {
      const result = await action();
      const status = result && typeof result === "object" && "status" in result
        ? String(result.status)
        : "Request completed";
      setProbe({ label, status });
    } catch (error) {
      setProbe({ label, status: errorText(error) });
    }
    window.dispatchEvent(new CustomEvent("taskflow:inspect"));
    await queryClient.invalidateQueries({ queryKey: ["tasks"] });
  };

  const tryEditTask = () =>
    runProbe("Try Edit TSK-102", () =>
      apiSend(`/tasks/${"44444444-4444-4444-8444-444444444102"}`, "PATCH", {
        title: "Add composite index (sprint_id, status, position)",
      }),
    );
  const tryDeleteTask = () =>
    runProbe("Try Delete TSK-103", () =>
      apiSend(`/tasks/${"44444444-4444-4444-8444-444444444103"}`, "DELETE"),
    );
  const tryHardDeleteTask = () =>
    runProbe("Try Hard Delete TSK-105", () =>
      apiRequest(`/tasks/${"44444444-4444-4444-8444-444444444105"}?permanent=true`, {
        method: "DELETE",
      }),
    );
  const tryCreateLabel = () =>
    runProbe("Try Create Label", () =>
      apiSend("/labels", "POST", { name: "Auth", colorHex: "#10B981" }),
    );

  return (
    <section className="auth-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Workspace</span>
          <h1>Account & permissions</h1>
          <p className="page-subtitle">Review your current session and what each role can do.</p>
        </div>
      </div>

      {notice ? <div className="inline-notice" role="status">{notice}</div> : null}
      {formError ? <div className="inline-error" role="alert">{formError}</div> : null}

      <div className="auth-grid">
        <section className="surface-card auth-form-card">
          <div className="session-card">
            <span className="eyebrow">Current session</span>
            {sessionQuery.isLoading ? <p>Checking session…</p> : currentUser ? (
              <>
                <strong>{currentUser.name} <span className={`role-chip role-${currentUser.role.toLowerCase()}`}>{currentUser.role}</span></strong>
                <span>{currentUser.email}</span>
                <code className="mono">Signed in</code>
              </>
            ) : <p>Sign in to view your account.</p>}
            <button className="text-link" onClick={() => void queryClient.invalidateQueries({ queryKey: ["auth", "session"] })}>Refresh session</button>
          </div>
        </section>

        {demoSignInAvailable && <section className="surface-card demo-switcher-card">
          <span className="eyebrow">STANDARD SIGN-IN FLOW</span>
          <h2>1-Click Demo Account</h2>
          <p>Each account signs in through POST /api/v1/auth/sign-in/email. No role-switch endpoint is used.</p>
          <div className="demo-role-list">
            {demoRoles.map((item) => (
              <button className="demo-role-button" disabled={!demoSignInAvailable} key={item.role} onClick={() => void switchDemoRole(item.role)}>
                <span className={`role-chip role-${item.role.toLowerCase()}`}>{item.role}</span>
                <span>{item.email}</span>
                <span aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </section>}
      </div>

      <section className="surface-card permission-card">
        <div className="section-title">
          <div><span className="eyebrow">Workspace roles</span><h2>Permission Matrix</h2></div>
          <span className="role-chip role-current">{currentUser?.role ?? "SIGNED OUT"}</span>
        </div>
        <div className="data-table-wrap">
          <table className="data-table permission-table">
            <thead><tr><th>Resource / action</th><th>OWNER</th><th>MEMBER</th><th>VIEWER</th></tr></thead>
            <tbody>{permissions.filter(([action]) => siteConfig.apiMode === "mock" || !action.includes("demo")).map(([action, owner, member, viewer]) => (
              <tr key={action}>
                <td>{action}</td>
                <td>{owner}</td>
                <td>{member}</td>
                <td>{viewer}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      {siteConfig.apiMode === "mock" && <section className="surface-card probe-card">
        <div className="section-title">
          <div><span className="eyebrow">LIVE REQUESTS · INSPECTOR CAPTURED</span><h2>Test RBAC Guard (403)</h2></div>
          <span className="mono">{currentUser?.role ?? "NO SESSION"}</span>
        </div>
        <p>Requests use the active session and immediately appear in the Live API Inspector.</p>
        {isOwner ? (
          <p className="probe-owner-warning" id="owner-probe-warning" role="note">
            Authorized as OWNER — switch to MEMBER/VIEWER to trigger 403
          </p>
        ) : null}
        <div className="probe-actions">
          <button className="button button-secondary" onClick={() => void tryEditTask()}>Try Edit TSK-102</button>
          <button
            className="button button-secondary red"
            disabled={isOwner}
            title={isOwner ? "Authorized as OWNER — switch to MEMBER/VIEWER to trigger 403" : undefined}
            aria-describedby={isOwner ? "owner-probe-warning" : undefined}
            onClick={() => void tryDeleteTask()}
          >
            Try Delete TSK-103
          </button>
          <button
            className="button button-secondary red"
            disabled={isOwner}
            title={isOwner ? "Authorized as OWNER — switch to MEMBER/VIEWER to trigger 403" : undefined}
            aria-describedby={isOwner ? "owner-probe-warning" : undefined}
            onClick={() => void tryHardDeleteTask()}
          >
            Try Hard Delete TSK-105
          </button>
          <button className="button button-secondary" onClick={() => void tryCreateLabel()}>Try Create Label</button>
        </div>
        {probe ? <div className="probe-result" role="status"><strong>{probe.label}</strong><span>{probe.status}</span></div> : null}
      </section>}
    </section>
  );
}
