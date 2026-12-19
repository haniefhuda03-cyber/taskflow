export type InjectedStatus = 429 | 500 | 503;

export interface ChaosSettings {
  latencyMs: number;
  injectedStatus: InjectedStatus | null;
}

type Listener = (settings: ChaosSettings) => void;

let settings: ChaosSettings = { latencyMs: 0, injectedStatus: null };
const listeners = new Set<Listener>();

export function getChaosSettings(): ChaosSettings {
  return settings;
}

export function updateChaosSettings(next: Partial<ChaosSettings>): void {
  settings = { ...settings, ...next };
  listeners.forEach((listener) => listener(settings));
}

export function resetChaosSettings(): void {
  updateChaosSettings({ latencyMs: 0, injectedStatus: null });
}

export function subscribeToChaosSettings(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
