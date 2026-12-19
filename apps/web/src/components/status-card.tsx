"use client";
import { useState, type ReactNode } from "react";
import { CloudOff, CircleAlert, LockKeyhole, RefreshCw, FileQuestion, type LucideIcon } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { explainError, networkFailure } from "@/lib/ui-text";

type Layout = "screen" | "page" | "inline";

function Card({ title, description, icon: Icon, layout, children }: {
  title: string;
  description: string;
  icon: LucideIcon;
  layout: Layout;
  children: ReactNode;
}) {
  const Heading = layout === "inline" ? "h2" : "h1";
  return (
    <div className={"status-stage status-" + layout}>
      <section className="status-card" role="alert">
        <div className="status-symbol"><Icon size={32} strokeWidth={1.7} aria-hidden /></div>
        <Heading>{title}</Heading>
        <p>{description}</p>
        <div className="status-actions">{children}</div>
      </section>
    </div>
  );
}

export function MissingPage() {
  return <Card title="Page not found" description="This page may have moved or the link may be incorrect." layout="page" icon={FileQuestion}>
    <a className="button button-primary" href="/">Go home</a>
    <a className="button button-secondary" href="/docs">API docs</a>
  </Card>;
}

export function Failed({ error, retry, layout = "page", boundary = false }: {
  error: unknown;
  retry: () => unknown;
  layout?: Layout;
  boundary?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const status = error instanceof ApiError ? error.status : 0;
  const offline = networkFailure(error);
  const title = boundary ? "Something went wrong" : offline ? "Unable to connect"
    : status === 401 ? "Your session has expired" : status === 403 ? "Access denied"
    : status === 429 ? "Please wait a moment" : status >= 500 ? "Service temporarily unavailable"
    : "Couldn't load your data";
  const description = boundary ? "We couldn't display this page. Try again or return home."
    : offline ? "Check your connection or try again shortly."
    : status === 401 ? "Sign in again to continue."
    : status === 403 ? "Your account does not have access to this content."
    : status ? explainError(error) : "Please try again in a moment.";
  async function reload() {
    if (pending) return;
    setPending(true);
    try { await retry(); }
    finally { setPending(false); }
  }
  return <Card title={title} description={description} layout={layout}
    icon={offline ? CloudOff : status === 401 || status === 403 ? LockKeyhole : CircleAlert}>
    {status === 401 || status === 403
      ? <a className="button button-primary" href="/">{status === 401 ? "Sign in" : "Go home"}</a>
      : <button type="button" className="button button-primary" disabled={pending} aria-busy={pending} onClick={reload}>
          <RefreshCw size={16} aria-hidden />{pending ? "Trying again…" : "Try again"}
        </button>}
    {boundary && <a className="button button-secondary" href="/">Go home</a>}
  </Card>;
}
