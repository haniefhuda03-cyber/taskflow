import { siteConfig } from "@/config/site";
import { createSeedDatabase } from "@/mocks/data";
import type { SandboxDatabase } from "@/lib/api/types";

let database: SandboxDatabase | null = null;
let storageAvailable = true;

export function getDatabase(): SandboxDatabase {
  if (database) return database;

  if (typeof window !== "undefined" && storageAvailable) {
    try {
      const saved = window.localStorage.getItem(siteConfig.sandboxStorageKey);
      if (saved) {
        database = JSON.parse(saved) as SandboxDatabase;
        // Older snapshots opened with an automatic OWNER session.
        if (database.session?.token === "mock-owner-session") {
          database.session = null;
          persistDatabase();
        }
        return database;
      }
    } catch (error) {
      storageAvailable = false;
      console.warn("Sandbox storage is unavailable; using in-memory data.", error);
    }
  }

  database = createSeedDatabase();
  persistDatabase();
  return database;
}

export function persistDatabase(): void {
  if (typeof window === "undefined" || !storageAvailable || !database) return;

  try {
    window.localStorage.setItem(
      siteConfig.sandboxStorageKey,
      JSON.stringify(database),
    );
  } catch (error) {
    storageAvailable = false;
    console.warn("Sandbox storage quota reached; continuing in memory.", error);
  }
}

export function replaceDatabase(next: SandboxDatabase): SandboxDatabase {
  database = next;
  persistDatabase();
  return database;
}

export function updateDatabase(
  update: (current: SandboxDatabase) => void,
): SandboxDatabase {
  const current = getDatabase();
  update(current);
  persistDatabase();
  return current;
}

export function clearPersistedDatabase(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(siteConfig.sandboxStorageKey);
    } catch (error) {
      storageAvailable = false;
      console.warn("Sandbox storage could not be cleared.", error);
    }
  }
  database = createSeedDatabase();
  persistDatabase();
}
