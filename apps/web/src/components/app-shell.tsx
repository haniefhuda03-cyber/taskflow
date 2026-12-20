"use client";

import { Choice } from "@/features/product/choice";
import {AccessibilityMenu} from "@/features/product/accessibility";
import { ProductProvider,Skeleton, Failed, problem } from "@/features/product/common";
import { LiveFrame } from "@/features/product/frame";
import { Brand, Icon } from "@/components/icon";
import { Login, LoginSkeleton } from "@/components/login";
import Link from "next/link";
import { usePathname, useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { siteConfig } from "@/config/site";
import { clearAuthToken, getSession, signInDemoRole, signOut } from "@/lib/api/auth-adapter";
import { apiSend } from "@/lib/api/client";
import { clearExchanges, getRecentExchanges, subscribeToExchanges } from "@/lib/api/inspector-events";
import type { AuthSession } from "@/lib/api/auth-adapter";
import type { InspectorExchange, UserRole } from "@/lib/api/types";
import { InspectorDrawer } from "@/components/inspector-drawer";
import { ChaosSimulator } from "@/components/chaos-simulator";
import { CommandPalette } from "@/components/command-palette";
import { resetChaosSettings } from "@/mocks/chaos";

const navItems = [
  { href: "/board", label: "Board", glyph: "board" },
  { href: "/backlog", label: "Backlog", glyph: "backlog" },
  { href: "/auth", label: "Account", glyph: "shield" },
  { href: "/docs", label: "API docs", glyph: "docs" },
] as const;

// Some touch browsers defer :active until the tap ends. Observe the gesture
// without capturing it or interfering with scrolling and native clicks.
function useTouchFeedback() {
  useEffect(() => {
    let pressed: Element | null = null;
    const clear = () => {
      pressed?.removeAttribute("data-touch-pressed");
      pressed = null;
    };
    const start = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !event.isPrimary || !(event.target instanceof Element)) return;
      clear();
      pressed = event.target.closest("button:enabled,a[href],label.upload,[role=option]");
      pressed?.setAttribute("data-touch-pressed", "");
    };
    const end = (event: PointerEvent) => {
      if (event.pointerType === "touch" && event.isPrimary) clear();
    };
    document.addEventListener("pointerdown", start, true);
    document.addEventListener("pointerup", end, true);
    document.addEventListener("pointercancel", end, true);
    window.addEventListener("blur", clear);
    return () => {
      clear();
      document.removeEventListener("pointerdown", start, true);
      document.removeEventListener("pointerup", end, true);
      document.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", clear);
    };
  }, []);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  // Static product guides never need a session or any workspace requests.
  const segment = useSelectedLayoutSegment();
  if (segment === "guides") return children;
  return <SessionShell>{children}</SessionShell>;
}

function SessionShell({ children }: { children: React.ReactNode }) {
  useTouchFeedback();
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [architectureOpen, setArchitectureOpen] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [lastExchange, setLastExchange] = useState<InspectorExchange | null>(null);
  const [sessionMessage, setSessionMessage] = useState("");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const sessionQuery = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => (await getSession()).data,
    // Signed-in checks also fetch /me. Changes and access errors refresh sooner.
    refetchInterval: (query) =>
      siteConfig.apiMode === "live" && query.state.data?.user ? 5 * 60_000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: siteConfig.apiMode === "live",
    retry: false,
  });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("taskflow_theme");
      if (saved === "dark" || saved === "light") setTheme(saved);

    } catch (error) {
      console.warn("Display preferences could not be loaded.", error);
    }
    setPreferencesLoaded(true);
    setLastExchange(getRecentExchanges()[0] ?? null);
    return subscribeToExchanges((exchange) => setLastExchange(exchange));
  }, []);

  useEffect(() => {
    if (siteConfig.apiMode !== "live") return;
    clearAuthToken();
    const refreshSession = () => {
      void queryClient.invalidateQueries({ queryKey: ["auth", "session"] });
    };
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("taskflow.sync");
    if (channel) channel.onmessage = ({ data }) => {
      if (data === "session") {
        clearExchanges();
        refreshSession();
      } else if (data === "changed") {
        void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
        refreshSession();
      }
    };
    window.addEventListener("taskflow:refresh-session", refreshSession);
    return () => {
      channel?.close();
      window.removeEventListener("taskflow:refresh-session", refreshSession);
    };
  }, [queryClient]);

  useEffect(() => {
    const openArchitecture = () => setArchitectureOpen(true);
    const openInspector = () => setInspectorOpen(true);
    window.addEventListener("taskflow:architecture", openArchitecture);
    window.addEventListener("taskflow:inspect", openInspector);
    return () => {
      window.removeEventListener("taskflow:architecture", openArchitecture);
      window.removeEventListener("taskflow:inspect", openInspector);
    };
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


  const chooseRole = async (role: UserRole) => {
    setSessionError(null);
    try {
      await signInDemoRole(role);
      await queryClient.invalidateQueries({ queryKey: ["auth", "session"] });
      setSessionMessage(`Signed in as ${role.toLowerCase()}.`);
    } catch (error) {
      setSessionError(problem(error));
    }
  };

  const handleSignOut = async () => {
    setSessionError(null);
    try {
      await signOut();
      sessionStorage.removeItem("tf.workspace");
      resetChaosSettings();
      clearExchanges();
      setLastExchange(null);
      setSessionMessage("");
      setInspectorOpen(false);
      setToolsOpen(false);
      setPaletteOpen(false);
      setArchitectureOpen(false);
      queryClient.setQueryData(["auth", "session"], null);
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
      router.replace("/");
    } catch (error) {
      setSessionError(problem(error));
    }
  };


  const startCreateFlow = (kind: "task" | "sprint" | "label") => {
    router.push("/board");
    window.setTimeout(
      () => window.dispatchEvent(new CustomEvent(`taskflow:create-${kind}`)),
      pathname === "/board" ? 0 : 160,
    );
  };

  const resetDemoSandbox = async () => {
    if (!user || user.role !== "OWNER") {
      setSessionError("Only owners can reset the demo workspace.");
      return;
    }
    if (!window.confirm("Reset the demo sandbox to the canonical seed data? Activity snapshots remain part of the seeded history.")) {
      return;
    }
    try {
      await apiSend("/demo/reset", "POST");
      resetChaosSettings();
      await queryClient.invalidateQueries();
      setSessionMessage("The demo workspace has been reset.");
      router.push("/board");
    } catch (error) {
      setSessionError(problem(error));
    }
  };

  const toggleTheme = () => setTheme((current) => current === "dark" ? "light" : "dark");
  if (sessionQuery.isPending || !preferencesLoaded) {
    if (pathname === "/" && siteConfig.apiMode === "live") return <LoginSkeleton />;
    return <main className="tf-boot"><Brand/><Skeleton kind={pathname}/></main>;
  }
  if (sessionQuery.error && !session) return <main><Failed layout="screen" error={sessionQuery.error} retry={sessionQuery.refetch}/></main>;
  const extra=["/personal","/journal","/team-logbook","/members","/profile","/inbox","/support"];
  if (extra.includes(pathname) && siteConfig.apiMode==="mock") return <main className="tf tf-panel">Sign in to the live app to manage private data.</main>;
  if (!user || (pathname === "/" && typeof window !== "undefined" && new URLSearchParams(location.search).has("token"))) {
    if (pathname !== "/" && !extra.includes(pathname) && !navItems.some(({ href }) => href === pathname)) {
      return <main className="main-canvas">{children}</main>;
    }
    return <Login theme={theme} toggleTheme={toggleTheme} />;
  }

  if(session?.profile) return <ProductProvider key={session.profile.id+(session.selected?.workspace.id??"")} profile={session.profile} selected={session.selected}>
    <LiveFrame theme={theme} toggleTheme={toggleTheme} create={startCreateFlow}>{children}</LiveFrame>
  </ProductProvider>;
  return (
    <div className="app-frame">
      <header className="telemetry-bar">
        <div className="brand-area">
          <button className="telemetry-brand brand-toggle" type="button"
            aria-controls="sandbox-navigation"
            aria-label={sidebarCollapsed ? "TaskFlow — Expand sidebar" : "TaskFlow — Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!sidebarCollapsed}
            onClick={() => setSidebarCollapsed((current) => !current)}>
            <Brand />
          </button>
        </div>
        <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            theme={theme}
            onToggleTheme={toggleTheme}
            onToggleInspector={() => setInspectorOpen((current) => !current)}
            onCreate={startCreateFlow}
            onResetDemo={() => void resetDemoSandbox()}
            isOwner={user?.role === "OWNER"}
          />
        <div className="telemetry-items">
          {siteConfig.apiMode === "mock" ? (
            <label className="role-switcher">
              <span className="visually-hidden">Switch sandbox role</span>
              <Choice
                label="Switch sandbox role"
                value={user?.role ?? ""}
                onChange={(nextValue) => void chooseRole(nextValue as UserRole)}
              >
                <option value="" disabled>
                  Switch role
                </option>
                <option value="OWNER">OWNER</option>
                <option value="MEMBER">MEMBER</option>
                <option value="VIEWER">VIEWER</option>
              </Choice>
            </label>
          ) : null}
          <div className="tf-utilities" role="group" aria-label="Display preferences">
            <AccessibilityMenu />
            <button
              className="icon-button theme-toggle"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            >
              <Icon name={theme === "dark" ? "sun" : "moon"} />
            </button>
          </div>
          {siteConfig.apiMode === "mock" && <button className="icon-button tools-toggle" aria-expanded={toolsOpen} title="Chaos Simulator"
            aria-label="Chaos Simulator" onClick={() => setToolsOpen(!toolsOpen)}>
            <Icon name="sliders" />
          </button>}
          <button aria-label="API Inspector"
            className={`inspector-toggle ${inspectorOpen ? "toggle-on" : ""}`}
            onClick={() => setInspectorOpen((current) => !current)}
            aria-expanded={inspectorOpen}
          >
            <Icon name="inspector" />
            Inspector
            {lastExchange ? <span className="request-count">{getRecentExchanges().length}</span> : null}
          </button>
          <Link className="profile-link" href="/auth" title={user.name + " · " + user.role}>
            <span className="avatar-initials">{user.name.trim().split(/\s+/).slice(0,2).map(part => part[0]).join("").toUpperCase()}</span>
            <span className="profile-text"><strong>{user.name}</strong><span>{user.role}</span></span>
          </Link>
        </div>
      </header>
      <div className="workspace">
        <aside id="sandbox-navigation" className={`sidebar ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
          <span className="sidebar-section">Workspace</span>
          <nav className="primary-nav" aria-label="Primary navigation">
            {navItems.map((item) => (
              <Link
                aria-current={pathname === item.href || (item.href === "/board" && pathname === "/") ? "page" : undefined}
                className={`nav-link ${pathname === item.href || (item.href === "/board" && pathname === "/") ? "nav-active" : ""}`}
                href={item.href}
                key={item.href}
                aria-label={item.label} title={item.label}
              >
                <span className="nav-glyph" aria-hidden="true"><Icon name={item.glyph} /></span>
                <span className="nav-label">{item.label}</span>
              </Link>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="connection-summary">
              <span className={`mode-badge ${siteConfig.apiMode === "mock" ? "mode-mock" : "mode-live"}`}>
                <span className="online-dot" />
                {siteConfig.apiMode === "mock" ? "Sandbox" : "Live API"}
              </span>
              {(lastExchange?.responseHeaders["x-ratelimit-remaining"] || lastExchange?.responseHeaders["x-ratelimit-remaining-business"]) && <span className="telemetry-metric">
                  Requests left <strong>{lastExchange?.responseHeaders["x-ratelimit-remaining"] ?? lastExchange?.responseHeaders["x-ratelimit-remaining-business"] ?? "—"}</strong>
                  <span className="muted">/ {lastExchange?.responseHeaders["x-ratelimit-limit"] ?? lastExchange?.responseHeaders["x-ratelimit-limit-business"] ?? "—"}</span>
              </span>}
              <span className="telemetry-metric">
                Response time <strong>{lastExchange ? `${lastExchange.latencyMs} ms` : "—"}</strong>
              </span>
            </div>
            {siteConfig.repositoryUrl !== "https://github.com/" && <a className="nav-link" aria-label="Source Code" href={siteConfig.repositoryUrl} target="_blank" rel="noreferrer">
              <span className="nav-glyph" aria-hidden="true"><Icon name="code" /></span>
              <span className="nav-label">Source Code</span>
            </a>}
            <button
              className="nav-link nav-button" aria-label="Architecture Notes"
              onClick={() => window.dispatchEvent(new CustomEvent("taskflow:architecture"))}
            >
              <span className="nav-glyph" aria-hidden="true"><Icon name="layers" /></span>
              <span className="nav-label">Architecture Notes</span>
            </button>
            {user ? (
              <button className="nav-link nav-button red" aria-label="Sign Out" onClick={() => void handleSignOut()}>
                <span className="nav-glyph" aria-hidden="true"><Icon name="logout" /></span>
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
          {toolsOpen && <ChaosSimulator onReset={() => void resetDemoSandbox()} canReset={user?.role === "OWNER"} />}
          {children}
        </main>
      </div>
      <InspectorDrawer
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        theme={theme}
      />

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
