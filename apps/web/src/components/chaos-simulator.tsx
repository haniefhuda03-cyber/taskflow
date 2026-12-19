"use client";

import { Choice } from "@/features/product/choice";
import { useEffect, useState } from "react";
import { siteConfig } from "@/config/site";
import {
  getChaosSettings,
  subscribeToChaosSettings,
  updateChaosSettings,
  type ChaosSettings,
  type InjectedStatus,
} from "@/mocks/chaos";

export function ChaosSimulator({
  onReset,
  canReset,
}: {
  onReset: () => void;
  canReset: boolean;
}) {
  const [settings, setSettings] = useState<ChaosSettings>(getChaosSettings());
  const isMock = siteConfig.apiMode === "mock";

  useEffect(() => subscribeToChaosSettings(setSettings), []);

  if (!isMock) {
    return (
      <div className="chaos-live-notice">
        <span className="eyebrow">MSW SANDBOX ONLY</span>
        <span>Disabled in Live API mode.</span>
      </div>
    );
  }

  return (
    <section className="chaos-strip" aria-label="Chaos Simulator">
      <div className="chaos-title">
        <span className="online-dot" />
        <strong>Chaos Simulator</strong>
        <span className="chaos-mode">MSW only</span>
      </div>
      <label className="chaos-control">
        Inject response
        <Choice
          value={settings.injectedStatus ?? ""}
          onChange={(nextValue) =>
            updateChaosSettings({
              injectedStatus: nextValue ? Number(nextValue) as InjectedStatus : null,
            })
          }
          label="Inject an HTTP response"
        >
          <option value="">Off</option>
          <option value="429">429 Rate Limit</option>
          <option value="500">500 Server Error</option>
          <option value="503">503 Service Unavailable</option>
        </Choice>
      </label>
      <label className="chaos-latency">
        <span>Latency <strong>{settings.latencyMs} ms</strong></span>
        <input
          type="range"
          min="0"
          max="1500"
          step="50"
          value={settings.latencyMs}
          aria-label="Network latency"
          onChange={(event) => updateChaosSettings({ latencyMs: Number(event.target.value) })}
        />
      </label>
      <button
        className="button button-secondary chaos-reset"
        disabled={!canReset}
        title={canReset ? undefined : "Requires OWNER role (returns 403 Forbidden)"}
        onClick={onReset}
      >
        Reset Demo Sandbox
      </button>
    </section>
  );
}
