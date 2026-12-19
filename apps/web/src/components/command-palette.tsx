"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { siteConfig } from "@/config/site";
import { updateChaosSettings } from "@/mocks/chaos";
import { apiGet } from "@/lib/api/client";
import type { Task } from "@/lib/api/types";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onToggleInspector: () => void;
  onCreate: (kind: "task" | "sprint" | "label") => void;
  onResetDemo: () => void;
  isOwner: boolean;
}

const routes = [
  { href: "/board", label: "Board", icon: "board" },
  { href: "/backlog", label: "Backlog & activity", icon: "backlog" },
  { href: "/auth", label: "Account & permissions", icon: "shield" },
  { href: "/docs", label: "API reference & interactive ERD", icon: "docs" },
] as const;

export function CommandPalette({
  open,
  onOpenChange,
  theme,
  onToggleTheme,
  onToggleInspector,
  onCreate,
  onResetDemo,
  isOwner,
}: CommandPaletteProps) {
  const [search, setSearch] = useState("");
  const live=siteConfig.apiMode==="live";
  const hasTeam=!live||(typeof window!=="undefined"&&!!sessionStorage.getItem("tf.workspace"));
  const privateTasks=useQuery({
    queryKey:["product","/me/tasks"],
    queryFn:async()=>(await apiGet<{id:string;title:string;deletedAt:string|null}[]>("/me/tasks")).data,
    enabled:live&&open&&search.length>0,
  });
  const router = useRouter();
  const taskQuery = useQuery({
    queryKey: ["tasks", "command-palette", search],
    queryFn: async () => (await apiGet<Task[]>(`/tasks?search=${encodeURIComponent(search)}&limit=8`)).data,
    enabled: hasTeam && open && search.trim().length > 0,
    retry: false,
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!open) setSearch("");
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onOpenChange, open]);

  const navigate = (href: string) => {
    router.push(href);
    onOpenChange(false);
  };
  const create = (kind: "task" | "sprint" | "label") => {
    onCreate(kind);
    onOpenChange(false);
  };

  return (
    <>
      <button
        className="command-shortcut"
        onClick={() => { setSearch(""); onOpenChange(true); }}
        aria-keyshortcuts="Control+k Meta+k"
        title="Search tasks or commands · Ctrl/Cmd+K"
      >
        <Icon name="search" size={18} />
        <span>Search tasks or commands</span>{" "}
        <kbd>Ctrl K</kbd>
      </button>
      <Command.Dialog
        open={open}
        onOpenChange={onOpenChange}
        label="TaskFlow command palette"
        overlayClassName="command-overlay"
        contentClassName="command-dialog"
      >
        <div className="command-search">
          <Icon name="search" size={21} />
          <Command.Input
            value={search}
            onValueChange={setSearch}
            placeholder="Search pages, tasks, and actions…"
            aria-label="Search commands"
          />
          <button type="button" aria-label="Close commands" onClick={() => onOpenChange(false)}><kbd>Esc</kbd></button>
        </div>
        <Command.List className="command-list">
          <Command.Empty>No matching commands.</Command.Empty>
          <Command.Group heading="Navigate">
            {live&&[["/","Overview"],["/personal","My tasks"],["/journal","My logbook"],["/members","Workspaces"],["/team-logbook","Team logbook"],["/profile","My profile"],["/inbox","Notifications"],["/support","Help and support"]].map(([href,label])=><Command.Item key={href} value={label} onSelect={()=>navigate(href)}>{label}</Command.Item>)}
            {routes.map((route) => (
              <Command.Item key={route.href} value={route.label} onSelect={() => navigate(route.href)}>
                <Icon name={route.icon} />{route.label}<kbd>Open</kbd>
              </Command.Item>
            ))}
          </Command.Group>
          {live&&search&&privateTasks.data?.length ? <Command.Group heading="Private tasks">
            {privateTasks.data.filter(t=>!t.deletedAt).map(t=><Command.Item key={t.id} value={t.title+" "+t.id} onSelect={()=>{window.location.assign("/personal?edit="+t.id);}}>{t.title}</Command.Item>)}
          </Command.Group>:null}
          {taskQuery.data?.length ? (
            <Command.Group heading="Tasks">
              {taskQuery.data.map((task) => (
                <Command.Item
                  key={task.id}
                  value={`${task.code} ${task.title}`}
                  onSelect={() => {
                    router.push("/board");
                    window.setTimeout(
                      () => window.dispatchEvent(new CustomEvent("taskflow:open-task", { detail: task.id })),
                      160,
                    );
                    onOpenChange(false);
                  }}
                >
                  <span className="mono">{task.code}</span>{task.title}
                </Command.Item>
              ))}
            </Command.Group>
          ) : null}
          <Command.Group heading="Workspace">
            <Command.Item value="Toggle theme" onSelect={() => { onToggleTheme(); onOpenChange(false); }}>
              <Icon name={theme === "dark" ? "sun" : "moon"} />Toggle {theme === "dark" ? "light" : "dark"} theme
            </Command.Item>
            <Command.Item value="Open API Inspector" onSelect={() => { onToggleInspector(); onOpenChange(false); }}>
              <Icon name="inspector" />Open API Inspector
            </Command.Item>
            <Command.Item disabled={!hasTeam} value="Create task" onSelect={() => create("task")}>
              <Icon name="plus" />New Task
            </Command.Item>
            <Command.Item value="Create sprint" disabled={!isOwner} title={isOwner ? undefined : "Only workspace owners can do this."} onSelect={() => create("sprint")}>
              <Icon name="board" />Create Sprint
            </Command.Item>
            <Command.Item value="Manage labels" disabled={!isOwner} title={isOwner ? undefined : "Only workspace owners can do this."} onSelect={() => create("label")}>
              <Icon name="tag" />Manage Labels
            </Command.Item>
            {siteConfig.apiMode === "mock" ? (
              <Command.Item
                value="Reset Demo Sandbox"
                disabled={!isOwner}
                title={isOwner ? undefined : "Only workspace owners can do this."}
                onSelect={() => { onResetDemo(); onOpenChange(false); }}
              >
                <span aria-hidden="true">↻</span>Reset Demo Sandbox
              </Command.Item>
            ) : null}
          </Command.Group>
          {siteConfig.apiMode === "mock" ? (
            <Command.Group heading="MSW Chaos">
              {([429, 500, 503] as const).map((status) => (
                <Command.Item
                  key={status}
                  value={`Inject ${status}`}
                  onSelect={() => {
                    updateChaosSettings({ injectedStatus: status });
                    onOpenChange(false);
                  }}
                >
                  <span aria-hidden="true">⚡</span>Inject {status} response
                </Command.Item>
              ))}
              <Command.Item value="Clear chaos" onSelect={() => { updateChaosSettings({ injectedStatus: null, latencyMs: 0 }); onOpenChange(false); }}>
                <span aria-hidden="true">✓</span>Clear chaos settings
              </Command.Item>
            </Command.Group>
          ) : null}
        </Command.List>
      </Command.Dialog>
    </>
  );
}
