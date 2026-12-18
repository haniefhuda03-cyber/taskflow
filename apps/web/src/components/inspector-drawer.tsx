"use client";

import { useEffect, useMemo, useState } from "react";
import { getRecentExchanges, subscribeToExchanges } from "@/lib/api/inspector-events";
import type { InspectorExchange } from "@/lib/api/types";
import { ShikiCode } from "@/components/shiki-code";

type InspectorTab = "pipeline" | "headers" | "request" | "response" | "curl";

function maskedHeaders(headers: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key,
      /authorization|set-auth-token|x-auth-token/i.test(key) ? "Bearer ••••••••" : value,
    ]),
  );
}

function makeCurl(exchange: InspectorExchange): string {
  const shellQuote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;
  const lines = [`curl -X ${exchange.method}`, `  ${shellQuote(exchange.url)}`];
  if (exchange.requestHeaders.authorization) {
    lines.push(`  -H ${shellQuote("Authorization: Bearer <redacted>")}`);
  }
  if (exchange.requestBody !== null) {
    lines.push(
      `  -H ${shellQuote("Content-Type: application/json")}`,
      `  --data ${shellQuote(JSON.stringify(exchange.requestBody))}`,
    );
  }
  return lines.join(" \\\n");
}

export function InspectorDrawer({
  open,
  onClose,
  theme,
}: {
  open: boolean;
  onClose: () => void;
  theme: "dark" | "light";
}) {
  const [exchanges, setExchanges] = useState<InspectorExchange[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<InspectorTab>("pipeline");
  const [dock, setDock] = useState<"right" | "bottom">("right");
  const [width, setWidth] = useState(420);

  useEffect(() => {
    setExchanges(getRecentExchanges());
    return subscribeToExchanges((exchange) => {
      setExchanges((current) => [exchange, ...current].slice(0, 50));
      setSelectedId(exchange.id);
    });
  }, []);

  const selected = useMemo(
    () => exchanges.find((exchange) => exchange.id === selectedId) ?? exchanges[0] ?? null,
    [exchanges, selectedId],
  );

  if (!open) return null;

  const curl = selected ? makeCurl(selected) : "";
  const displayTabContent = () => {
    if (!selected) return null;
    if (tab === "pipeline") {
      if (!selected.isMock) {
        return (
          <div className="live-summary">
            <p className="eyebrow">LIVE RESPONSE · HEADER-DERIVED</p>
            <dl>
              <dt>X-Request-ID</dt>
              <dd className="mono">{selected.requestId}</dd>
              <dt>X-RateLimit-Limit</dt>
              <dd>{selected.responseHeaders["x-ratelimit-limit"] ?? "Not provided"}</dd>
              <dt>X-RateLimit-Remaining</dt>
              <dd>{selected.responseHeaders["x-ratelimit-remaining"] ?? "Not provided"}</dd>
              <dt>Retry-After</dt>
              <dd>{selected.responseHeaders["retry-after"] ?? "Not provided"}</dd>
              <dt>Latency</dt>
              <dd>{selected.latencyMs} ms</dd>
              <dt>HTTP status</dt>
              <dd>{selected.status}</dd>
            </dl>
          </div>
        );
      }
      return (
        <ol className="pipeline-list">
          {(selected.pipeline ?? [
            "CORS",
            "Helmet",
            "RequestID",
            "RateLimit",
            "AuthGuard",
            "CASL",
            "ZodPipe",
            "Service",
            "Serializer",
            "Response",
          ]).map((step) => (
            <li className={selected.errorCode && step === "Response" ? "pipeline-failed" : ""} key={step}>
              <span className="pipeline-dot" />
              <span>{step}</span>
              {selected.errorCode && step === "Response" ? (
                <code>{selected.errorCode}</code>
              ) : null}
            </li>
          ))}
        </ol>
      );
    }
    if (tab === "headers") {
      return (
        <div className="inspector-section">
          <h3>Request headers</h3>
          <ShikiCode
            code={JSON.stringify(maskedHeaders(selected.requestHeaders), null, 2)}
            lang="json"
            theme={theme}
          />
          <h3>Response headers</h3>
          <ShikiCode
            code={JSON.stringify(maskedHeaders(selected.responseHeaders), null, 2)}
            lang="json"
            theme={theme}
          />
        </div>
      );
    }
    if (tab === "request") {
      return (
        <ShikiCode
          code={JSON.stringify(selected.requestBody ?? {}, null, 2)}
          lang="json"
          theme={theme}
        />
      );
    }
    if (tab === "response") {
      return (
        <ShikiCode
          code={JSON.stringify(selected.responseBody ?? {}, null, 2)}
          lang="json"
          theme={theme}
        />
      );
    }
    return <ShikiCode code={curl} lang="bash" theme={theme} />;
  };

  const copyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curl);
    } catch (error) {
      console.error("cURL could not be copied to the clipboard.", error);
    }
  };

  return (
    <aside
      className={`inspector-drawer ${dock === "bottom" ? "inspector-bottom" : ""}`}
      style={dock === "right" ? { width } : undefined}
      aria-label="Live API Inspector"
    >
      <header className="inspector-heading">
        <div>
          <span className="eyebrow">NETWORK TRACE</span>
          <h2>Live API Inspector</h2>
        </div>
        <div className="inspector-actions">
          <button
            className="icon-button"
            onClick={() => setDock((current) => (current === "right" ? "bottom" : "right"))}
            aria-label={`Dock inspector ${dock === "right" ? "to bottom" : "to right"}`}
            title={`Dock ${dock === "right" ? "bottom" : "right"}`}
          >
            ⇄
          </button>
          <button className="icon-button" onClick={onClose} aria-label="Close inspector">
            ×
          </button>
        </div>
      </header>
      {dock === "right" ? (
        <label className="inspector-resize">
          <span>Panel width</span>
          <input
            type="range"
            min="340"
            max="680"
            value={width}
            onChange={(event) => setWidth(Number(event.target.value))}
            aria-label="Inspector panel width"
          />
        </label>
      ) : null}
      <div className="inspector-content">
        <div className="exchange-list">
          {exchanges.length === 0 ? (
            <p className="inspector-empty">
              No requests captured yet — interact with the board or click Try It in API Docs.
            </p>
          ) : (
            exchanges.map((exchange) => (
              <button
                className={`exchange-item ${selected?.id === exchange.id ? "exchange-selected" : ""}`}
                key={exchange.id}
                onClick={() => setSelectedId(exchange.id)}
              >
                <span className={`method method-${exchange.method.toLowerCase()}`}>
                  {exchange.method}
                </span>
                <span className="exchange-path mono">{exchange.path}</span>
                <span className={`status-code status-${Math.floor(exchange.status / 100)}xx`}>
                  {exchange.status}
                </span>
                <span className="exchange-latency">{exchange.latencyMs} ms</span>
              </button>
            ))
          )}
        </div>
        {selected ? (
          <section className="exchange-detail">
            <div className="exchange-detail-head">
              <div>
                <span className={`method method-${selected.method.toLowerCase()}`}>
                  {selected.method}
                </span>
                <span className="mono detail-path">{selected.path}</span>
              </div>
              <span className="mono request-id">{selected.requestId}</span>
            </div>
            <div className="inspector-tabs" role="tablist" aria-label="Exchange details">
              {(["pipeline", "headers", "request", "response", "curl"] as const).map((item) => (
                <button
                  aria-selected={tab === item}
                  className={tab === item ? "inspector-tab active-tab" : "inspector-tab"}
                  key={item}
                  onClick={() => setTab(item)}
                  role="tab"
                >
                  {item === "curl" ? "cURL" : item}
                </button>
              ))}
              {tab === "curl" ? (
                <button className="copy-button" onClick={copyCurl}>
                  Copy cURL
                </button>
              ) : null}
            </div>
            <div className="inspector-tab-content">{displayTabContent()}</div>
          </section>
        ) : null}
      </div>
    </aside>
  );
}
