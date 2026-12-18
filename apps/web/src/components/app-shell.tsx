"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { siteConfig } from "@/config/site";
import { getSession, signInDemoRole, signOut } from "@/lib/api/auth-adapter";
import { getRecentExchanges, subscribeToExchanges } from "@/lib/api/inspector-events";
import type { AuthSession } from "@/lib/api/auth-adapter";
import type { InspectorExchange, UserRole } from "@/lib/api/types";
import { InspectorDrawer } from "@/components/inspector-drawer";

const navItems = [
  { href: "/board", label: "Board", glyph: "▦" },
  { href: "/backlog", label: "Backlog", glyph: "☷" },
  { href: "/auth", label: "Auth & RBAC", glyph: "◈" },
  { href: "/docs", label: "Docs & ERD", glyph: "⌘" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [architectureOpen, setArchitectureOpen] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [lastExchange, setLastExchange] = useState<InspectorExchange | null>(null);
  const [sessionMessage, setSessionMessage] = useState("");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const sessionQuery = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => (await getSession()).data,
    retry: false,
  });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("taskflow_theme");
      if (saved === "dark" || saved === "light") setTheme(saved);
      const banner = window.localStorage.getItem("taskflow_sandbox_banner_dismissed");
      setBannerVisible(banner !== "true");
    } catch (error) {
      console.warn("Display preferences could not be loaded.", error);
    }
    setPreferencesLoaded(true);
    setLastExchange(getRecentExchanges()[0] ?? null);
    return subscribeToExchanges((exchange) => setLastExchange(exchange));
  }, []);

  useEffect(() => {
    const openArchitecture = () => setArchitectureOpen(true);
    window.addEventListener("taskflow:architecture", openArchitecture);
    return () => window.removeEventListener("taskflow:architecture", openArchitecture);
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) return;
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("taskflow_theme", theme);
    } catch (error) {
      console.warn("Display preference could not be saved.", error);
    }
  }, [preferencesLoaded, theme]);

  const session = sessionQuery.data as AuthSession | null | undefined;
  const user = session?.user ?? null;
  const boardRoute = pathname === "/" || pathname === "/board" || pathname === "/backlog";
  const isLocked = boardRoute && !sessionQuery.isLoading && !user;

  const chooseRole = async (role: UserRole) => {
    setSessionError(null);
    try {
      await signInDemoRole(role);
      await queryClient.invalidateQueries({ queryKey: ["auth", "session"] });
      setSessionMessage(`Demo session changed to ${role}.`);
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : "Unable to change demo session.");
    }
  };

  const handleSignOut = async () => {
    setSessionError(null);
    try {
      await signOut();
      queryClient.clear();
      setSessionMessage("POST /auth/sign-out · 200 OK");
      router.push("/auth");
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : "Sign out failed.");
    }
  };

  const dismissBanner = () => {
    setBannerVisible(false);
    try {
      window.localStorage.setItem("taskflow_sandbox_banner_dismissed", "true");
    } catch (error) {
      console.warn("Sandbox banner preference could not be saved.", error);
    }
  };

  return (
    <div className="app-frame">
      <header className="telemetry-bar">
        <Link className="telemetry-brand" href="/" aria-label="TaskFlow API Studio home">
          <span className="brand-mark">TF</span>
          <span className="brand-name">TaskFlow <b>API Studio</b></span>
        </Link>
        <div className="telemetry-items">
          <span className={`mode-badge ${siteConfig.apiMode === "mock" ? "mode-mock" : "mode-live"}`}>
            <span className="online-dot" />
            {siteConfig.apiMode === "mock" ? "MSW v3 Sandbox" : "Live API"}
          </span>
          <span className="telemetry-metric">
            Rate limit <strong>{lastExchange?.responseHeaders["x-ratelimit-remaining"] ?? "—"}</strong>
            <span className="muted">/ {lastExchange?.responseHeaders["x-ratelimit-limit"] ?? "100"}</span>
          </span>
          <span className="telemetry-metric">
            Latency <strong>{lastExchange ? `${lastExchange.latencyMs} ms` : "—"}</strong>
          </span>
          {user ? (
            <span className="role-pill">
              {user.role}
              <span className="role-user">{user.name}</span>
            </span>
          ) : (
            <span className="role-pill role-guest">NO SESSION</span>
          )}
          {siteConfig.apiMode === "mock" ? (
            <label className="role-switcher">
              <span className="visually-hidden">Switch sandbox role</span>
              <select
                aria-label="Switch sandbox role"
                value={user?.role ?? ""}
                onChange={(event) => void chooseRole(event.target.value as UserRole)}
              >
                <option value="" disabled>
                  Switch role
                </option>
                <option value="OWNER">OWNER</option>
                <option value="MEMBER">MEMBER</option>
                <option value="VIEWER">VIEWER</option>
              </select>
            </label>
          ) : null}
          <button
            className="icon-button theme-toggle"
            onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? "☼" : "☾"}
          </button>
          <button
            className={`inspector-toggle ${inspectorOpen ? "toggle-on" : ""}`}
            onClick={() => setInspectorOpen((current) => !current)}
            aria-expanded={inspectorOpen}
          >
            <span className="inspector-glyph">◫</span>
            Inspector
            {lastExchange ? <span className="request-count">{getRecentExchanges().length}</span> : null}
          </button>
        </div>
      </header>
      <div className="workspace">
        <aside className={`sidebar ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
          <button
            className="sidebar-collapse icon-button"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setSidebarCollapsed((current) => !current)}
          >
            {sidebarCollapsed ? "›" : "‹"}
          </button>
          <nav className="primary-nav" aria-label="Primary navigation">
            {navItems.map((item) => (
              <Link
                aria-current={pathname === item.href || (item.href === "/board" && pathname === "/") ? "page" : undefined}
                className={`nav-link ${pathname === item.href || (item.href === "/board" && pathname === "/") ? "nav-active" : ""}`}
                href={item.href}
                key={item.href}
                title={sidebarCollapsed ? item.label : undefined}
              >
                <span className="nav-glyph" aria-hidden="true">{item.glyph}</span>
                <span className="nav-label">{item.label}</span>
              </Link>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <a className="nav-link" href={siteConfig.repositoryUrl} target="_blank" rel="noreferrer">
              <span className="nav-glyph" aria-hidden="true">⌁</span>
              <span className="nav-label">Source Code</span>
            </a>
            <button
              className="nav-link nav-button"
              onClick={() => window.dispatchEvent(new CustomEvent("taskflow:architecture"))}
            >
              <span className="nav-glyph" aria-hidden="true">◇</span>
              <span className="nav-label">Architecture Notes</span>
            </button>
            {user ? (
              <button className="nav-link nav-button" onClick={() => void handleSignOut()}>
                <span className="nav-glyph" aria-hidden="true">↗</span>
                <span className="nav-label">Sign Out</span>
              </button>
            ) : null}
            <span className="sidebar-version mono">v1.3.0</span>
          </div>
        </aside>
        <main className={`main-canvas ${inspectorOpen ? "canvas-with-inspector" : ""}`}>
          {sessionMessage ? (
            <div className="toast-message" role="status">
              {sessionMessage}
              <button onClick={() => setSessionMessage("")} aria-label="Dismiss notification">×</button>
            </div>
          ) : null}
          {sessionError ? (
            <div className="inline-error" role="alert">
              {sessionError}
              <button onClick={() => setSessionError(null)} aria-label="Dismiss error">×</button>
            </div>
          ) : null}
          {pathname === "/" && siteConfig.apiMode === "mock" && bannerVisible && !isLocked ? (
            <section className="sandbox-banner">
              <span className="banner-spark">✳</span>
              <div>
                <strong>Interactive Sandbox</strong>
                <span>Powered by MSW v3 · Zero login required</span>
              </div>
              <Link href="/docs" className="banner-link">Open API Docs</Link>
              <button
                className="banner-link"
                disabled
                title="The MSW Chaos Simulator is scheduled for Phase 4."
              >
                Try Chaos 500
              </button>
              <button className="banner-link" onClick={() => window.dispatchEvent(new CustomEvent("taskflow:architecture"))}>
                Architecture Notes
              </button>
              <button className="banner-dismiss" onClick={dismissBanner} aria-label="Dismiss sandbox banner">
                ×
              </button>
            </section>
          ) : null}
          {sessionQuery.isLoading ? (
            <div className="page-loading">
              <div className="skeleton-line skeleton-wide" />
              <div className="skeleton-board">{Array.from({ length: 5 }, (_, index) => <div className="skeleton-column" key={index} />)}</div>
            </div>
          ) : isLocked ? (
            <section className="locked-state">
              <span className="locked-icon">401</span>
              <p className="eyebrow">AUTH_UNAUTHORIZED</p>
              <h1>Session required</h1>
              <p>Sign in to access the board. The current API returned no active session.</p>
              {siteConfig.apiMode === "mock" ? (
                <button className="button button-primary" onClick={() => void chooseRole("OWNER")}>
                  1-Click Demo Account
                </button>
              ) : (
                <Link className="button button-primary" href="/auth">Sign In</Link>
              )}
            </section>
          ) : (
            children
          )}
        </main>
      </div>
      <InspectorDrawer
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        theme={theme}
      />
      {pathname === "/auth" && user ? (
        <button className="signout-floating" onClick={() => void handleSignOut()}>
          Sign Out
        </button>
      ) : null}
      {architectureOpen ? (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setArchitectureOpen(false);
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="architecture-title">
            <header className="modal-heading">
              <div>
                <span className="eyebrow">ENGINEERING NOTES</span>
                <h2 id="architecture-title">Architecture & Trade-offs</h2>
              </div>
              <button className="icon-button" onClick={() => setArchitectureOpen(false)} aria-label="Close architecture notes">×</button>
            </header>
            <div className="architecture-notes">
              <p><strong>Contract-first requests</strong><span>Every board action travels through the shared REST client and appears in the Inspector.</span></p>
              <p><strong>Explicit state transitions</strong><span>Task moves use the status endpoint; invalid transitions return the API error and roll back optimistic UI.</span></p>
              <p><strong>Durable audit snapshots</strong><span>Task and activity history preserve identifiers and readable snapshots through hard deletion.</span></p>
              <p><strong>Sandbox boundary</strong><span>MSW handlers run only in mock mode. Live mode sends requests to the configured API origin.</span></p>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
