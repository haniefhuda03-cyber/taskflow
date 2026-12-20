"use client";
import { AccessibilityMenu } from "./accessibility";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  LayoutGrid,
  CalendarCheck2,
  ChevronDown,
  Columns3,
  Users,
  LifeBuoy,
  Bell,
  LogOut,
  UserCircle,
  NotebookPen,
  ListTodo,
  Sun,
  Moon,
  PanelRight,
  Code2,
} from "lucide-react";
import { Brand } from "@/components/icon";
import { CommandPalette } from "@/components/command-palette";
import { InspectorDrawer } from "@/components/inspector-drawer";
import { clearExchanges } from "@/lib/api/inspector-events";
import { signOut, type Membership } from "@/lib/api/auth-adapter";
import { go, useData, useProduct, problem } from "./common";
import { Team } from "./team";

export function Avatar({ src, name }: { src?: string | null; name: string }) {
  const url =
    src && /^(data:image\/webp;base64,|\/api\/v1\/)/.test(src) ? src : null;
  return (
    <span
      className="tf-avatar"
      style={url ? { backgroundImage: "url(" + JSON.stringify(url) + ")" } : {}}
    >
      {!url && name.slice(0, 1).toUpperCase()}
    </span>
  );
}
function WorkspaceSwitcher({ current, memberships }: {
  current: Membership["workspace"];
  memberships: Membership[];
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionsId = useId();
  const others = memberships.filter(({ workspace }) => workspace.id !== current.id);
  const identity = (
    <>
      <Avatar name={current.name} src={current.image} />
      <span className="tf-workspace-name">{current.name}</span>
    </>
  );
  if (!others.length) return <div className="tf-switch">{identity}</div>;

  return (
    <div className="tf-workspaces"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button ref={trigger} type="button" className="tf-switch"
        aria-label={"Switch workspace, current workspace " + current.name}
        aria-controls={optionsId} aria-expanded={open} onClick={() => setOpen(!open)}>
        {identity}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div id={optionsId} hidden={!open} className="tf-workspace-options">
        {others.map(({ workspace }) => (
          <button key={workspace.id} type="button" onClick={() => go(workspace.id)}>
            <Avatar name={workspace.name} src={workspace.image} />
            <span className="tf-workspace-name">{workspace.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const links = [
  ["/", "Overview", LayoutGrid],
  ["/personal", "My tasks", CalendarCheck2],
  ["/journal", "My logbook", NotebookPen],
  ["/board", "Scrum board", Columns3],
  ["/backlog", "Backlog", ListTodo],
  ["/team-logbook", "Team logbook", BookOpen],
  ["/members", "Workspaces", Users],
  ["/profile", "My account", UserCircle],
  ["/inbox", "Notifications", Bell],
  ["/support", "Help & support", LifeBuoy],
  ["/docs", "API docs & ERD", Code2],
] as const;
export function LiveFrame({
  children,
  theme,
  toggleTheme,
  create,
}: {
  children: ReactNode;
  theme: "light" | "dark";
  toggleTheme: () => void;
  create: (kind: "task" | "sprint" | "label") => void;
}) {
  const { profile, selected, notify } = useProduct();
  const path = usePathname();
  const [palette, setPalette] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [tick, setTick] = useState(0);
  const inbox = useData<{
    entries: { read: boolean; id: string; title: string }[];
  }>("/me/notifications", 2 * 60_000);
  const unread = inbox.data?.entries.filter((n) => !n.read).length ?? 0;
  const [seen, setSeen] = useState<string[]>();
  useEffect(() => {
    if (!inbox.data) return;
    const ids = inbox.data.entries.map((n) => n.id);
    if (seen)
      inbox.data.entries
        .filter((n) => !n.read && !seen.includes(n.id))
        .slice(0, 3)
        .forEach((n) => notify(n.title, "info"));
    if (ids.join() !== seen?.join()) setSeen(ids);
  }, [seen, inbox.data, notify]);
  useEffect(() => {
    const start = Date.now();
    setTick(0);
    const timer = setInterval(() => setTick(Date.now() - start), 15000);
    const open = () => setInspect(true);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobile(false);
    };
    window.addEventListener("taskflow:inspect", open);
    window.addEventListener("keydown", escape);
    return () => {
      clearInterval(timer);
      window.removeEventListener("taskflow:inspect", open);
      window.removeEventListener("keydown", escape);
    };
  }, [profile.serverTime]);
  async function logout() {
    try {
      if ("serviceWorker" in navigator) {
        const device = await navigator.serviceWorker
          .getRegistration()
          .then((r) => r?.pushManager?.getSubscription())
          .catch(() => null);
        await device?.unsubscribe().catch(() => false);
      }
      await signOut();
      clearExchanges();
      sessionStorage.removeItem("tf.workspace");
      location.replace("/");
    } catch (e) {
      notify(problem(e), "error");
    }
  }
  const nav = (start: number, end: number) =>
    links.slice(start, end).map(([href, label, Icon]) => (
      <Link
        aria-current={path === href ? "page" : undefined}
        key={href}
        href={href}
        onClick={() => setMobile(false)}
        title={label}
        aria-label={label}
      >
        <Icon size={18} />
        <span>{label}</span>
      </Link>
    ));
  useEffect(() => {
    const media = matchMedia("(max-width: 940px)");
    const sync = () => {
      setNarrow(media.matches);
      setMobile(false);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!mobile) return;
    document.querySelector<HTMLButtonElement>(".tf-close")?.focus();
    return () => {
      document
        .querySelector<HTMLButtonElement>(
          '.tf-bar .brand-toggle',
        )
        ?.focus();
    };
  }, [mobile]);
  const workspace = selected?.workspace;
  const expanded = narrow ? mobile : !sidebar;
  const action = expanded ? "Collapse navigation" : "Expand navigation";
  const gated =
    ["/board", "/backlog", "/team-logbook"].includes(path) && !workspace;
  return (
    <div
      className={
        "tf-frame" + (sidebar ? " small" : "") + (mobile ? " expanded" : "")
      }
    >
      <a className="tf-skip" href="#main">
        Skip to content
      </a>
      <header className="tf-bar" inert={mobile}>
        <button type="button" className="brand-toggle"
          title={action} aria-label={"TaskFlow — " + action}
          aria-controls="workspace-navigation" aria-expanded={expanded}
          onClick={() => narrow ? setMobile(!mobile) : setSidebar(!sidebar)}
        >
          <Brand />
        </button>
        <CommandPalette
          open={palette}
          onOpenChange={setPalette}
          theme={theme}
          onToggleTheme={toggleTheme}
          onToggleInspector={() => setInspect(!inspect)}
          onCreate={create}
          onResetDemo={() => {}}
          isOwner={selected?.role === "OWNER"}
        />
        <div className="tf-tools">
          <div className="tf-utilities" role="group" aria-label="Preferences and notifications">
            <AccessibilityMenu />
            <button aria-label="Toggle theme" onClick={toggleTheme}
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
              {theme === "dark" ? <Sun /> : <Moon />}
            </button>
            <Link
              aria-label={"Notifications, " + unread + " unread"}
              title="Notifications"
              href="/inbox"
            >
              <Bell />
              {unread > 0 && <b>{unread}</b>}
            </Link>
          </div>
          <button
            title="Live API Inspector"
            aria-label="API Inspector"
            aria-expanded={inspect}
            onClick={() => setInspect(!inspect)}
          >
            <PanelRight />
            <span>Inspector</span>
          </button>
          <Link className="tf-account" href="/profile" aria-label="Account" title="Account">
            <Avatar name={profile.name} src={profile.image} />
          </Link>
        </div>
      </header>
      {mobile && (
        <button
          className="tf-scrim"
          onClick={() => setMobile(false)}
          tabIndex={-1}
          aria-label="Close navigation"
        />
      )}
      <aside
        id="workspace-navigation"
        className="tf-rail"
        aria-label="Workspace navigation"
      >
        <button
          className="tf-close brand-toggle"
          type="button"
          onClick={() => setMobile(false)}
          title="Close navigation"
          aria-label="TaskFlow — Close navigation"
          aria-controls="workspace-navigation"
          aria-expanded={mobile}
        >
          <Brand />
        </button>
        <nav aria-label="Main">
          <small>Personal</small>
          {nav(0, 3)}
          <small>Workspace</small>
          {workspace && <WorkspaceSwitcher key={workspace.id} current={workspace} memberships={profile.memberships} />}
          {workspace && nav(3, 6)}
          {nav(6, 7)}
          <small>Account</small>
          {nav(7, 11)}
        </nav>
        <footer>
          <div className="tf-clock">
            <span>Server · {profile.serverZone.replaceAll("_", " ")}</span>
            <strong>
              {new Date(Date.parse(profile.serverTime) + tick).toLocaleString(
                "en-GB",
                {
                  timeZone: profile.serverZone,
                  hour: "2-digit",
                  minute: "2-digit",
                  day: "numeric",
                  month: "short",
                },
              )}
            </strong>
          </div>
          <button className="red" onClick={logout} title="Sign out" aria-label="Sign out">
            <LogOut size={18} />
            <span>Sign out</span>
          </button>
          <small className="tf-legal">© 2026 TaskFlow™</small>
        </footer>
      </aside>
      <main
        id="main"
        tabIndex={-1}
        inert={mobile}
        className={
          "tf-main main-canvas" + (inspect ? " canvas-with-inspector" : "")
        }
      >
        {gated ? <Team /> : children}
      </main>
      <InspectorDrawer
        theme={theme}
        open={inspect}
        onClose={() => setInspect(false)}
      />
    </div>
  );
}
