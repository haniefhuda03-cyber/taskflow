export const mockDemoPassword = "taskflow-local-demo";

// Only seeded accounts use the shared demo password. Keep new accounts local.
import { ids } from "@/mocks/data";

async function deriveKey(id: string, password: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: encoder.encode(id), iterations: 600000, hash: "SHA-256" },
    key,
    256,
  );
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

export async function savePassword(id: string, password: string) {
  localStorage.setItem("taskflow_mock_key_" + id, await deriveKey(id, password));
}

export async function matchesPassword(id: string, password: string) {
  if ([ids.owner, ids.member, ids.viewer].some((seedId) => id === seedId)) {
    return password === mockDemoPassword;
  }
  return localStorage.getItem("taskflow_mock_key_" + id) === await deriveKey(id, password);
}
