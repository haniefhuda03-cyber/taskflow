import { siteConfig } from "@/config/site";
import { apiRequest } from "@/lib/api/client";
import { mockDemoPassword } from "@/mocks/credentials";
import type { Envelope, User, UserRole } from "@/lib/api/types";

export type Membership = {
  role: UserRole;
  workspace: {
    id: string;
    name: string;
    description: string;
    image: string | null;
    timeZone: string;
    codeEnabled: boolean;
  };
};
export type Profile = User & {
  serverZone: string;
  serverTime: string;
  timeZone: string | null;
  emailVerified: boolean;
  memberships: Membership[];
  mailEnabled: boolean;
  mailTestMode: boolean;
  pushKey?: string;
};
export interface AuthSession {
  profile?: Profile;
  selected?: Membership;
  user: User;
  token: string | null;
}

// Live deployments use same-origin HttpOnly cookies. A separate API origin
// may issue a bearer token, kept only in memory for the current document.
let bearer: string | null = null;
export function captureAuthResponse(response: Response): void {
  const token = response.headers.get("set-auth-token") ?? response.headers.get("x-auth-token");
  if (token) bearer = token;
}
export function readAuthToken() {
  return bearer;
}
export function clearAuthToken(): void {
  bearer = null;
  try {
    window.localStorage.removeItem(siteConfig.authTokenStorageKey);
  } catch {
    // Browser settings can block storage entirely.
  }
}

let activeAccount: string | undefined;
let activeMembership: string | undefined;
export async function getSession(): Promise<Envelope<AuthSession | null>> {
  const session = normalizeAuthResponse<AuthSession | null>(
    await apiRequest<AuthSession | null>("/auth/get-session"),
  );
  if (siteConfig.apiMode !== "live") return session;
  if (activeAccount && activeAccount !== session.data?.user?.id) {
    clearAuthToken();
    sessionStorage.removeItem("tf.workspace");
    location.replace("/");
    return { ...session, data: null };
  }
  if (!session.data?.user) return session;
  activeAccount = session.data.user.id;
  const { data: profile } = await apiRequest<Profile>("/me");
  const previous = sessionStorage.getItem("tf.workspace");
  const selected =
    profile.memberships.find((m) => m.workspace.id === previous) ??
    (!previous ? profile.memberships[0] : undefined);
  if (selected) sessionStorage.setItem("tf.workspace", selected.workspace.id);
  else sessionStorage.removeItem("tf.workspace");
  const access = selected ? selected.workspace.id + selected.role : "personal";
  if (activeMembership && access !== activeMembership) {
    // Clear every query and inspector entry after a role change or revocation.
    location.reload();
  }
  activeMembership = access;
  session.data = {
    ...session.data,
    profile,
    selected,
    user: {
      ...session.data.user,
      name: profile.name,
      image: profile.image,
      role: selected?.role ?? "VIEWER",
    },
  };
  return session;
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

function demoPassword() {
  return siteConfig.apiMode === "mock"
    ? mockDemoPassword
    : siteConfig.demoMode
      ? process.env.NEXT_PUBLIC_DEMO_PASSWORD
      : undefined;
}

export const demoSignInAvailable = Boolean(demoPassword());

export async function signInDemoRole(
  role: UserRole,
): Promise<Envelope<AuthSession>> {
  const emails: Record<UserRole, string> = {
    OWNER: "hanif@taskflow.dev",
    MEMBER: "raka@taskflow.dev",
    VIEWER: "recruiter@guest.dev",
  };
  const password = demoPassword();
  if (!password) {
    throw new Error(
      "Demo account sign-in is unavailable in this Live API configuration.",
    );
  }
  return signIn(emails[role], password);
}

export async function signOut(): Promise<Envelope<{ signedOut: true }>> {
  const response = await apiRequest<{ success?: boolean; signedOut?: true }>(
    "/auth/sign-out",
    {
      method: "POST",
    },
  );
  clearAuthToken();
  return {
    data: { signedOut: true },
    requestId:
      "requestId" in response ? response.requestId : "native-auth-response",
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
        token: siteConfig.apiMode === "mock" ? nativeResponse.session?.token ?? null : null,
      } as T,
      requestId: nativeResponse.requestId ?? "native-auth-response",
    };
  }
  return {
    data: response as T,
    requestId: nativeResponse.requestId ?? "native-auth-response",
  };
}
