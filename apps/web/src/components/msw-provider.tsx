"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Brand } from "@/components/icon";
import { siteConfig } from "@/config/site";
import { usePathname } from "next/navigation";
import { PublicGuide } from "./public-guide";

let workerStartPromise: Promise<void> | null = null;

function startMockWorker(): Promise<void> {
  // MSW's browser export is deliberately unavailable in the server graph.
  if (typeof window === "undefined") return Promise.resolve();
  if (!workerStartPromise) {
    workerStartPromise = import("@/mocks/browser")
      .then(({ worker }) =>
        worker.start({
          onUnhandledFrame: "bypass",
          serviceWorker: { url: "/mockServiceWorker.js" },
        }),
      )
      .then(() => undefined)
      .catch((error: unknown) => {
        workerStartPromise = null;
        throw error;
      });
  }
  return workerStartPromise;
}

export function MswProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, refetchOnWindowFocus: siteConfig.apiMode === 'live', retry: 1 },
          mutations: { retry: 0 },
        },
      }),
  );
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (siteConfig.apiMode === "live") {
      setReady(true);
      return () => {
        active = false;
      };
    }

    startMockWorker()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((error: unknown) => {
        console.error("The MSW sandbox could not start.", error);
        if (active) {
          setBootError(
            error instanceof Error ? error.message : "The mock service worker failed to start.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  if (bootError) {
    return (
      <main className="boot-screen" role="alert">
        <div className="boot-card">
          <span className="eyebrow">SANDBOX INITIALIZATION FAILED</span>
          <h1>MSW could not start</h1>
          <p>{bootError}</p>
          <button className="button button-primary" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </main>
    );
  }

  if (!ready) {
    return (
      <>
        <div className="boot-screen" id="sign-in" aria-label="Starting TaskFlow">
          <Brand />
        </div>
        <PublicGuide path={pathname} />
      </>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}
