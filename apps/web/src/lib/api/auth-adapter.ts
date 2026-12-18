import { siteConfig } from "@/config/site";
import { apiRequest } from "@/lib/api/client";
import { mockDemoPassword } from "@/mocks/credentials";
import type { Envelope, User, UserRole } from "@/lib/api/types";

export interface AuthSession {
  user: User;
  token: string | null;
}

export function captureAuthResponse(response: Response): void {
  const token =
    response.headers.get("set-auth-token") ??
    response.headers.get("x-auth-token");
  if (!token || typeof window === "undefined") return;

  try {
    window.localStorage.setItem(siteConfig.authTokenStorageKey, token);
  } catch (error) {
    console.warn("Bearer token could not be persisted.", error);
  }
}

export function clearAuthToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(siteConfig.authTokenStorageKey);
  } catch (error) {
    console.warn("Bearer token could not be removed.", error);
  }
}

export async function getSession(): Promise<Envelope<AuthSession | null>> {
  return normalizeAuthResponse<AuthSession | null>(
    await apiRequest<AuthSession | null>("/auth/get-session"),
  );
}

export async function signIn(
  email: string,
  password: string,
): Promise<Envelope<AuthSession>> {
  return normalizeAuthResponse<AuthSession>(
    await apiRequest<AuthSession>("/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  );
}

export async function signInDemoRole(
  role: UserRole,
): Promise<Envelope<AuthSession>> {
  const emails: Record<UserRole, string> = {
    OWNER: "hanif@taskflow.dev",
    MEMBER: "raka@taskflow.dev",
    VIEWER: "recruiter@guest.dev",
  };
  return signIn(emails[role], mockDemoPassword);
}

export async function signOut(): Promise<Envelope<{ signedOut: true }>> {
  const response = await apiRequest<{ success?: boolean; signedOut?: true }>("/auth/sign-out", {
    method: "POST",
  });
  clearAuthToken();
  return {
    data: { signedOut: true },
    requestId: "requestId" in response ? response.requestId : "native-auth-response",
  };
}

function normalizeAuthResponse<T>(
  response: Envelope<T> | (T & { requestId?: string }) | null,
): Envelope<T> {
  if (response === null) {
    return { data: null as T, requestId: "native-auth-response" };
  }
  if ("data" in response) return response as Envelope<T>;

  const nativeResponse = response as T & {
    requestId?: string;
    user?: User | null;
    session?: { token?: string } | null;
  };
  if ("user" in nativeResponse) {
    return {
      data: {
        user: nativeResponse.user,
        token: nativeResponse.session?.token ?? null,
      } as T,
      requestId: nativeResponse.requestId ?? "native-auth-response",
    };
  }
  return {
    data: response as T,
    requestId: nativeResponse.requestId ?? "native-auth-response",
  };
}
