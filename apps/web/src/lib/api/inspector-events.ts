import type { InspectorExchange } from "@/lib/api/types";

type Listener = (exchange: InspectorExchange) => void;

const listeners = new Set<Listener>();
const recent: InspectorExchange[] = [];

export function publishExchange(exchange: InspectorExchange): void {
  recent.unshift(exchange);
  recent.splice(50);
  listeners.forEach((listener) => listener(exchange));
}

export function subscribeToExchanges(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getRecentExchanges(): InspectorExchange[] {
  return [...recent];
}

export function clearExchanges() {
  recent.length = 0;
}
