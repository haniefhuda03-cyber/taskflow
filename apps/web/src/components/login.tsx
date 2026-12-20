"use client";

import { Choice } from "@/features/product/choice";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AccessibilityMenu } from "@/features/product/accessibility";
import { Brand, Icon } from "@/components/icon";
import { siteConfig } from "@/config/site";
import {
  demoSignInAvailable,
  getSession,
  signIn,
  signInDemoRole,
} from "@/lib/api/auth-adapter";
import { explainError } from "@/lib/ui-text";
import { ApiError, apiRequest } from "@/lib/api/client";
import type { UserRole } from "@/lib/api/types";

function OfficeFilm() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = videoRef.current!;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (
        document.hidden ||
        motion.matches ||
        document.documentElement.dataset.access?.includes("motion")
      )
        video.pause();
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-access"],
    });
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <aside className="office-film" aria-label="Team at work">
      <video
        ref={videoRef}
        muted
        loop
        playsInline
        preload="none"
        poster="/team-at-work.jpg"
        aria-hidden="true"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      <div className="film-caption">
        <span>TaskFlow API Studio</span>
        <p>
          From the first note
          <br />
          to the final task.
        </p>
      </div>
      {!failed && (
        <button
          type="button"
          aria-label={playing ? "Pause video" : "Play video"}
          onClick={() => {
            const video = videoRef.current!;
            if (!video.hasAttribute("src")) video.src = "/team-at-work.mp4";
            if (video.paused) void video.play().catch(() => setFailed(true));
            else video.pause();
          }}
        >
          <Icon name={playing ? "pause" : "play"} size={20} />
        </button>
      )}
    </aside>
  );
}

function Introduction() {
  return <>
    <h1>Sign in to TaskFlow</h1>
    <p>Manage private tasks, plan team sprints on a Scrum board and keep a daily logbook.</p>
  </>;
}

function GuideLinks() {
  return <nav className="login-guides" aria-label="TaskFlow guides">
    <a href="/guides/personal">Personal tasks</a>
    <a href="/guides/board">Scrum board</a>
    <a href="/guides/journal">Daily logbook</a>
  </nav>;
}

export function LoginSkeleton() {
  return <main className="login-page">
    <div className="login-side">
      <header><Brand /></header>
      <section className="login-content">
        <Introduction />
        <noscript>Please enable JavaScript to sign in to TaskFlow.</noscript>
        <div className="login-loading" aria-hidden="true">
          <div className="ghost" /><div className="ghost" /><div className="ghost" />
        </div>
      </section>
      <footer><GuideLinks /></footer>
    </div>
    <div className="office-film" aria-hidden="true" />
  </main>;
}

export function Login({
  theme,
  toggleTheme,
}: {
  theme: "dark" | "light";
  toggleTheme: () => void;
}) {
  const [invite] = useState(() =>
    typeof window === "undefined" ? "" : location.hash.match(/^#join=([A-Za-z0-9_-]{8,128})$/)?.[1] ?? "",
  );
  const [mode, setMode] = useState(invite ? (invite.length === 16 ? "viewer" : "member") : "personal");
  const pathname = usePathname();
  const [register, setRegister] = useState(false);
  const [recovery, setRecovery] = useState(() =>
    new URLSearchParams(
      typeof window === "undefined" ? "" : window.location.search,
    ).has("token")
      ? "reset"
      : "",
  );
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(() =>
    typeof window !== "undefined" && sessionStorage.getItem("tf.closed")
      ? "Account deleted. Your personal data was removed."
      : "",
  );
  useEffect(() => {
    sessionStorage.removeItem("tf.closed");
  }, []);
  const client = useQueryClient();
  const mock = siteConfig.apiMode === "mock";

  async function authenticate(data: FormData | UserRole) {
    if (pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      if (typeof data === "string") {
        await signInDemoRole(data);
      } else {
        const email = String(data.get("email")).trim().toLowerCase();
        const password = String(data.get("password"));
        if (register) {
          await apiRequest("/auth/sign-up/email", {
            method: "POST",
            body: JSON.stringify({
              name: String(data.get("name")).trim(),
              email,
              password,
              ...(!mock ? { callbackURL: location.origin + "/profile" } : {}),
            }),
          });
          const join = String(data.get("join") ?? "").trim();
          if (!mock && (mode === "viewer" || mode === "member") && join.length === 43) {
            // Email invitations require verification. Keep the token in the fragment only.
            location.replace("/members#join=" + encodeURIComponent(join));
            if (pathname === "/members") location.reload();
            return;
          }
          if (!mock && mode !== "personal") {
            try {
              const { data: workspace } = await apiRequest<{ id: string }>(
                mode === "owner" ? "/workspaces" : "/workspaces/join",
                {
                  method: "POST",
                  body: JSON.stringify(
                    mode === "owner"
                      ? {
                          name: data.get("workspace"),
                          timeZone:
                            Intl.DateTimeFormat().resolvedOptions().timeZone,
                        }
                      : { code: data.get("join") },
                  ),
                },
              );
              sessionStorage.setItem("tf.workspace", workspace.id);
              if (invite) history.replaceState(null, "", location.pathname);
            } catch (cause) {
              setRegister(false);
              setNotice("Account created. Sign in and retry from Workspaces.");
              throw cause;
            }
          }
          setVisible(false);
          setRegister(false);
          setNotice("Account created. Sign in with your new password.");
        } else {
          await signIn(email, password);
        }
      }
      const session = (await getSession()).data;
      if (!session?.user && !register)
        throw new Error("No active session. Please try again.");
      client.setQueryData(["auth", "session"], session);
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 401
          ? "The email or password is incorrect."
          : explainError(cause),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-page" id="sign-in">
      <div className="login-side">
        <header>
          <Brand />
          <div className="tf-utilities" role="group" aria-label="Display preferences">
            <AccessibilityMenu />
            <button
              className="icon-button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            >
              <Icon name={theme === "dark" ? "sun" : "moon"} size={20} />
            </button>
          </div>
        </header>
        <section className="login-content">
          {recovery ? (
            <>
              <h1>
                {recovery === "reset" ? "Choose a password" : "Reset password"}
              </h1>
              <p>{recovery === "reset" ? "Use at least 8 characters for your new password." : "Enter your account email to receive a reset link."}</p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPending(true);
                  setNotice("");
                  setError("");
                  try {
                    const fields = Object.fromEntries(
                      new FormData(e.currentTarget),
                    );
                    const reset = recovery === "reset";
                    await apiRequest(
                      reset
                        ? "/auth/reset-password"
                        : "/auth/request-password-reset",
                      {
                        method: "POST",
                        body: JSON.stringify(
                          reset
                            ? {
                                ...fields,
                                token: new URLSearchParams(location.search).get(
                                  "token",
                                ),
                              }
                            : { ...fields, redirectTo: location.origin + "/" },
                        ),
                      },
                    );
                    history.replaceState(null, "", "/");
                    setVisible(false);
                    setRecovery("");
                    setNotice(
                      reset
                        ? "Password changed. Sign in to continue."
                        : "If email delivery is enabled and an account exists, a reset link is on its way.",
                    );
                  } catch (cause) {
                    setError(explainError(cause));
                  } finally {
                    setPending(false);
                  }
                }}
              >
                {recovery === "reset" ? (
                  <label>
                    New password
                    <span className="login-field">
                      <Icon name="lock" />
                      <input
                        placeholder="At least 8 characters"
                        name="newPassword"
                        type={visible ? "text" : "password"}
                        minLength={8}
                        autoComplete="new-password"
                        required
                      />
                      <button type="button" className="icon-button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
                        <Icon name={visible ? "hidden" : "eye"} />
                      </button>
                    </span>
                  </label>
                ) : (
                  <label>
                    Email
                    <span className="login-field">
                      <Icon name="mail" />
                      <input
                        placeholder="you@company.com"
                        type="email"
                        name="email"
                        autoComplete="email"
                        required
                      />
                    </span>
                  </label>
                )}
                {error && <small role="alert">{error}</small>}
                <button className="button button-primary" disabled={pending}>
                  {recovery === "reset"
                    ? "Save new password"
                    : "Send reset link"}
                </button>
                <button
                  type="button"
                  className="login-back"
                  onClick={() => {
                    history.replaceState(null, "", "/");
                    setVisible(false);
                    setRecovery("");
                    setError("");
                  }}
                >
                  Back to sign in
                </button>
              </form>
            </>
          ) : (
            <>
              {register ? <>
                <h1>Create your account</h1>
                <p>Set up your TaskFlow workspace access.</p>
              </> : <Introduction />}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void authenticate(new FormData(event.currentTarget));
                }}
              >
                {register && !mock && (
                  <>
                    <label>
                      How will you use TaskFlow?
                      <Choice
                        value={mode}
                        onChange={(nextValue) => setMode(nextValue)}
                      >
                        <option value="personal">
                          Personal · Private tasks only
                        </option>
                        <option value="owner">
                          Owner · Create a workspace
                        </option>
                        <option value="member">
                          Member · Accept an invitation
                        </option>
                        <option value="viewer">
                          Viewer · Join with a code
                        </option>
                      </Choice>
                    </label>
                    {mode === "owner" && (
                      <label>
                        Workspace name
                        <span className="login-field">
                          <input name="workspace" required maxLength={80} />
                        </span>
                      </label>
                    )}
                    {["viewer", "member"].includes(mode) && (
                      <label>
                        Join code or invitation token
                        <span className="login-field">
                          <input
                            name="join"
                            defaultValue={invite}
                            minLength={8}
                            required
                            autoComplete="off"
                          />
                        </span>
                      </label>
                    )}
                  </>
                )}
                {register && (
                  <label>
                    Full name
                    <span className="login-field">
                      <Icon name="user" />
                      <input
                        name="name"
                        placeholder="Your name"
                        autoComplete="name"
                        required
                      />
                    </span>
                  </label>
                )}
                <label>
                  Email address
                  <span className="login-field">
                    <Icon name="mail" />
                    <input
                      type="email"
                      name="email"
                      placeholder="you@company.com"
                      autoComplete="email"
                      required
                    />
                  </span>
                </label>
                <label>
                  Password
                  <span className="login-field">
                    <Icon name="lock" />
                    <input
                      key={register ? "new" : "current"}
                      type={visible ? "text" : "password"}
                      name="password"
                      autoComplete={
                        register ? "new-password" : "current-password"
                      }
                      minLength={register ? 8 : undefined}
                      placeholder={
                        register
                          ? "At least 8 characters"
                          : "Enter your password"
                      }
                      required
                    />
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={visible ? "Hide password" : "Show password"}
                      onClick={() => setVisible(!visible)}
                    >
                      <Icon name={visible ? "hidden" : "eye"} />
                    </button>
                  </span>
                </label>
                {register && (
                  <small>
                    {mock
                      ? "New accounts have Viewer access in this browser."
                      : mode === "personal"
                        ? "Your tasks are private. Create a team anytime."
                        : mode === "owner"
                          ? "Only invited people can join."
                          : "Shared codes grant Viewer access. Member invitations require verified email."}
                  </small>
                )}
                {notice && <small role="status">{notice}</small>}
                {error && <small role="alert">{error}</small>}
                <button className="button button-primary" disabled={pending}>
                  {pending
                    ? "Please wait…"
                    : register
                      ? "Create account"
                      : "Sign in"}
                  <Icon name="arrow" />
                </button>
              </form>
              <div className="login-switch">
                {register ? "Already have an account?" : "New to TaskFlow?"}{" "}
                <button
                  disabled={pending}
                  onClick={() => {
                    setRegister(!register);
                    setVisible(false);
                    setNotice("");
                    setError("");
                  }}
                >
                  {register ? "Sign in" : "Create account"}
                </button>
              </div>
              {!register && !mock && (
                <div className="login-switch">
                  <button
                    onClick={() => {
                      setVisible(false);
                      setRecovery("forgot");
                      setError("");
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
              )}
              {!register && demoSignInAvailable && (
                <div className="demo-entry">
                  <div>Or try a demo account</div>
                  <div>
                    {(["OWNER", "MEMBER", "VIEWER"] as const).map((role) => (
                      <button
                        key={role}
                        disabled={pending}
                        onClick={() => void authenticate(role)}
                      >
                        <Icon
                          name={
                            role === "OWNER"
                              ? "shield"
                              : role === "MEMBER"
                                ? "user"
                                : "eye"
                          }
                          size={16}
                        />
                        {role[0] + role.slice(1).toLowerCase()}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
        <footer>
          {mock
            ? "Sandbox · Data stays in this browser"
            : <GuideLinks />}
        </footer>
      </div>
      <OfficeFilm />
    </main>
  );
}
