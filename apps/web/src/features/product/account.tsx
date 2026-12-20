"use client";
import { Choice } from "@/features/product/choice";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, Check, Trash2, LifeBuoy, ImagePlus, X } from "lucide-react";
import {
  Disclosure,
  Heading,
  useProduct,
  useData,
  useAction,
  form,
  pretty,
  friendly,
  Skeleton,
  Failed,
  problem,
} from "./common";
import { Photo, Zone, encodeScreenshot } from "./photo";
import { apiGet, apiSend } from "@/lib/api/client";

export function ProfilePage() {
  const { profile: p, confirm } = useProduct();
  const { run, pending } = useAction();
  return (
    <div className="tf">
      <Heading
        kicker="Account settings"
        title="My account"
        sub={"Server time zone · " + p.serverZone.replaceAll("_", " ")}
      />
      <div className="tf-split">
        <div className="tf-stack">
          <section className="tf-panel">
            <h2>Profile</h2>
            <Photo src={p.image} url="/me" />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(
                  "/me",
                  "PATCH",
                  form(e.currentTarget),
                  "Profile updated.",
                );
              }}
            >
              <label>
                Full name
                <input
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={p.name}
                />
              </label>
              <Zone value={p.timeZone ?? p.serverZone} />
              <button className="primary" disabled={pending}>
                Save profile
              </button>
            </form>
          </section>
          <section className="tf-panel">
            <h2>Email address</h2>
            <p>
              {p.email} · {p.emailVerified ? "Verified" : "Unverified"}
            </p>
            {p.mailTestMode && <p role="status">Email testing is limited to the Resend account. A verified domain is required for other recipients.</p>}
            {!p.mailEnabled ? (
              <p>
                Email changes and password resets require server email
                configuration.
              </p>
            ) : (
              <>
                {!p.emailVerified && (
                  <button
                    onClick={() =>
                      run(
                        "/auth/send-verification-email",
                        "POST",
                        {
                          email: p.email,
                          callbackURL: location.origin + "/profile",
                        },
                        "Check your email to verify your account.",
                      )
                    }
                  >
                    Send verification email
                  </button>
                )}
                {!p.mailTestMode && <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(
                      "/auth/change-email",
                      "POST",
                      {
                        ...form(e.currentTarget),
                        callbackURL: location.origin + "/profile",
                      },
                      "Check your email to confirm this change.",
                    );
                  }}
                >
                  <label>
                    New email
                    <input name="newEmail" type="email" required />
                  </label>
                  <button disabled={pending}>Change email</button>
                </form>}
              </>
            )}
          </section>
        </div>
        <div className="tf-stack">
          <section className="tf-panel">
            <h2>Password</h2>
            <p>Changing your password signs out other devices.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const el = e.currentTarget;
                void run(
                  "/auth/change-password",
                  "POST",
                  { ...form(el), revokeOtherSessions: true },
                  "Password updated.",
                  () => el.reset(),
                );
              }}
            >
              <label>
                Current password
                <input
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <label>
                New password
                <input
                  name="newPassword"
                  minLength={8}
                  maxLength={128}
                  type="password"
                  autoComplete="new-password"
                  required
                />
              </label>
              <button disabled={pending}>Change password</button>
            </form>
            <button
              className="red"
              onClick={async () => {
                if (
                  await confirm(
                    "Sign out other sessions?",
                    "Other devices will need to sign in again.",
                    "Sign out",
                  )
                )
                  await run(
                    "/auth/revoke-other-sessions",
                    "POST",
                    {},
                    "Other sessions signed out.",
                  );
              }}
            >
              Sign out other devices
            </button>
          </section>
          <Disclosure title="Delete my account" deletionWarning="Permanently remove your personal tasks, logbooks and memberships.">
            <p>Transfer or delete owned workspaces first.</p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const data = form(e.currentTarget);
                if (
                  await confirm(
                    "Permanently delete account?",
                    "Your personal tasks, logbooks and memberships will be erased.",
                    "Delete account",
                    p.email,
                  )
                )
                  await run("/me", "DELETE", data, "Account deleted.", () => {
                    sessionStorage.removeItem("tf.workspace");
                    sessionStorage.setItem("tf.closed", "true");
                    location.replace("/");
                  });
              }}
            >
              <label>
                Current password
                <input name="password" type="password" required />
              </label>
              <button className="destructive" disabled={pending}>
                Delete account
              </button>
            </form>
          </Disclosure>
        </div>
      </div>
    </div>
  );
}
type Alert = {
  id: string;
  workspaceId?: string;
  read: boolean;
  title: string;
  category: string;
  createdAt: string;
};
const options = {
  enabled: "Enable reminders",
  personal: "Personal tasks",
  team: "Assigned team tasks",
  sprint: "Sprint deadlines",
  logbook: "Daily logbook",
  access: "Access changes",
  quiet: "Quiet hours · 22:00 – 07:00",
  push: "Browser push",
};
type Setting = keyof typeof options;
type Settings = Partial<Record<Setting, boolean>>;
type Feed = {
  entries: Alert[];
  preferences: { scope: string; settings: Settings }[];
};
export function Inbox() {
  const { profile, notify, confirm } = useProduct();
  const { run, pending } = useAction();
  const [filter, setFilter] = useState("All");
  const [scope, setScope] = useState("all");
  // The frame owns the timer. Opening this page also refreshes stale inbox data.
  const query = useData<Feed>("/me/notifications");
  if (query.isPending) return <Skeleton />;
  if (query.error) return <Failed error={query.error} retry={query.refetch} />;
  const current =
    query.data.preferences.find((s) => s.scope === scope)?.settings ?? {};
  const items = query.data.entries.filter(
    (i) =>
      filter === "All" ||
      (filter === "Unread" ? !i.read : i.category === filter),
  );
  async function toggle(key: Setting, value: boolean) {
    try {
      if (key === "push" && scope === "all") {
        if (!("serviceWorker" in navigator) || !profile.pushKey)
          throw Error(
            "Browser push is unavailable. Check server keys and browser support.",
          );
        const reg = await navigator.serviceWorker.register("/taskflow-push.js");
        await navigator.serviceWorker.ready;
        const active = await reg.pushManager.getSubscription();
        if (value) {
          if ((await Notification.requestPermission()) !== "granted")
            throw Error("Allow browser notifications to continue.");
          const sub =
            active ??
            (await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: profile.pushKey,
            }));
          await apiSend("/me/push-subscriptions", "POST", sub.toJSON());
        } else if (active) {
          await apiSend("/me/push-subscriptions", "DELETE", {
            endpoint: active.endpoint,
          });
          await active.unsubscribe();
        }
      }
      await run(
        "/me/preferences",
        "PATCH",
        { scope, settings: { ...current, [key]: value } },
        "Notification settings saved.",
      );
    } catch (e) {
      notify(problem(e), "error");
    }
  }
  return (
    <div className="tf">
      <Heading
        title="Notifications"
        kicker="Inbox"
        sub="Important reminders and workspace updates."
      />
      <div className="tf-split">
        <section className="tf-panel">
          <div className="tf-row">
            <Choice
              label="Filter notifications"
              value={filter}
              onChange={(nextValue) => setFilter(nextValue)}
            >
              {[
                "All",
                "Unread",
                "personal",
                "team",
                "sprint",
                "logbook",
                "access",
              ].map((f) => (
                <option key={f} value={f}>
                  {friendly(f)}
                </option>
              ))}
            </Choice>
            <button
              disabled={pending}
              onClick={() =>
                run("/me/notifications/all", "PATCH", {}, "All marked as read.")
              }
            >
              Mark all read
            </button>
          </div>
          {!items.length && (
            <div className="tf-empty">
              <Bell />
              <h2>All caught up</h2>
            </div>
          )}
          {items.map((i) => (
            <div className="tf-row line" key={i.id}>
              <div>
                <small>
                  {profile.memberships.find(
                    (m) => m.workspace.id === i.workspaceId,
                  )?.workspace.name ?? "Personal"}{" "}
                  ·{" "}
                  {pretty(i.createdAt, profile.timeZone ?? profile.serverZone)}
                </small>
                {i.read ? <p>{i.title}</p> : <strong>{i.title}</strong>}
              </div>
              <div className="tf-inline">
                {!i.read && (
                  <button
                    aria-label="Mark read"
                    onClick={() =>
                      run(
                        "/me/notifications/" + i.id,
                        "PATCH",
                        {},
                        "Marked as read.",
                      )
                    }
                  >
                    <Check />
                  </button>
                )}
                <button
                  className="red"
                  aria-label="Delete notification"
                  onClick={async () => {
                    if (await confirm("Delete notification?", i.title))
                      await run(
                        "/me/notifications/" + i.id,
                        "DELETE",
                        undefined,
                        "Notification deleted.",
                      );
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}
        </section>
        <section className="tf-panel">
          <h2>Preferences</h2>
          <Choice
            label="Notification scope"
            value={scope}
            onChange={(nextValue) => setScope(nextValue)}
          >
            <option value="all">All reminders</option>
            {profile.memberships.map(({ workspace: w }) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Choice>
          {(Object.keys(options) as Setting[])
            .filter(
              (k) => scope === "all" || !["personal", "quiet"].includes(k),
            )
            .map((key) => (
              <label key={key} className="tf-check line">
                <input
                  disabled={pending}
                  type="checkbox"
                  checked={current[key] ?? (key !== "push" || scope !== "all")}
                  onChange={(e) => toggle(key, e.target.checked)}
                />
                {options[key]}
              </label>
            ))}
          <p>
            Tasks · 24 hours and 1 hour before. Sprints · 24 hours before.
            Logbooks · 17:00 local time. Global preferences apply to every
            workspace.
          </p>
          {!profile.pushKey && (
            <p>Push requires server keys. In-app reminders are available.</p>
          )}
        </section>
      </div>
    </div>
  );
}
type Receipt = { id: string; state: string; mailEnabled: boolean; retrying?: boolean };
function ReportReceipt({ initial }: { initial: Receipt }) {
  const result = useQuery({
    queryKey: ["product", "receipt", initial.id],
    queryFn: async () => (await apiGet<Receipt>("/support/bugs/" + initial.id)).data,
    initialData: initial,
    staleTime: 60_000,
    refetchInterval: (query) =>
      query.state.data?.state === "pending" && query.state.data.mailEnabled ? 2 * 60_000 : false,
    retry: false,
  });
  const ticket = result.data;
  const message = ticket.state === "sent" ? "Accepted by the email provider."
    : result.isError ? "Report saved. Delivery status is temporarily unavailable."
    : !ticket.mailEnabled ? "Saved. Waiting for email configuration."
    : ticket.retrying ? "Delivery delayed. We’ll retry automatically."
    : "Queued for delivery.";
  return (
    <div className="tf-fields">
      <p role="status">Ticket {ticket.id} · {message}</p>
      {ticket.state !== "sent" && (
        <button type="button" onClick={() => void result.refetch()} disabled={result.isFetching}>
          Check delivery status
        </button>
      )}
    </div>
  );
}

export function Support() {
  const attachment = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const { notify, profile } = useProduct();
  const { run, pending } = useAction();
  const [receipt, setReceipt] = useState<Receipt>();
  const link =
    process.env.NEXT_PUBLIC_DONATE_URL ||
    "https://sociabuzz.com/haniefufuda/tribe";
  return (
    <div className="tf">
      <Heading
        title="Help & support"
        kicker="Feedback"
        sub="Report an issue with your account or workspace."
      />
      <div className="tf-split">
        <section className="tf-panel">
          <h2>Report a bug</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const el = e.currentTarget;
              try {
                const data = form(el);
                const file = attachment.current?.files?.[0];
                if (file) data.screenshot = await encodeScreenshot(file);
                await run<Receipt>(
                  "/support/bugs",
                  "POST",
                  data,
                  "Report saved.",
                  (ticket) => {
                    el.reset();
                    setFileName("");
                    setReceipt(ticket);
                  },
                );
              } catch (e) {
                notify(problem(e), "error");
              }
            }}
          >
            <label>
              Title
              <input required maxLength={160} name="title" />
            </label>
            <div className="tf-fields">
              <label>
                Category
                <Choice name="category">
                  <option>Interface</option>
                  <option>Account</option>
                  <option>Workspace</option>
                  <option>Other</option>
                </Choice>
              </label>
              <label>
                Severity
                <Choice name="severity" defaultValue="Normal">
                  <option>Low</option>
                  <option>Normal</option>
                  <option>High</option>
                  <option>Critical</option>
                </Choice>
              </label>
            </div>
            <label>
              What happened?
              <textarea name="description" required maxLength={4000} />
            </label>
            <label>
              Steps to reproduce
              <textarea name="steps" required maxLength={4000} />
            </label>
            <label>
              What did you expect?
              <textarea name="expected" required maxLength={4000} />
            </label>
            <div className="screenshot-field">
              <span>Screenshot <small>Optional</small></span>
              <div className="attachment-row">
                <label className="upload">
                  <ImagePlus size={17} aria-hidden="true" />
                  {fileName ? "Change image" : "Choose image"}
                  <input ref={attachment} type="file" accept="image/jpeg,image/webp,image/png"
                    aria-label="Screenshot" aria-describedby="screenshot-help"
                    onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")} />
                </label>
                <span role="status">{fileName || "No image selected"}</span>
                {fileName && (
                  <button type="button" className="red" aria-label="Remove screenshot" onClick={() => {
                    if (attachment.current) attachment.current.value = "";
                    setFileName("");
                    attachment.current?.focus();
                  }}><X size={16} /></button>
                )}
              </div>
              <small id="screenshot-help">PNG, JPEG or WebP up to 5 MB</small>
            </div>
            <p style={{ overflowWrap: "anywhere" }}>
              Your name and account email <strong>{profile.email}</strong> will
              be shared with TaskFlow support.{" "}
              {profile.emailVerified
                ? "Support can reply directly to this address."
                : "Your email will be marked as unverified."}
            </p>
            <button className="primary" disabled={pending}>
              Submit report
            </button>
            {receipt && <ReportReceipt initial={receipt} />}
          </form>
        </section>
        <aside className="tf-panel">
          <LifeBuoy />
          <h2>Before sending</h2>
          <p>
            Remove credentials, private task details and personal information
            from your report and screenshot. Reports are addressed to
            haniefhuda03@gmail.com.
          </p>
          {link &&
            URL.canParse(link) &&
            new URL(link).protocol === "https:" && (
              <a
                className="tf-donate"
                aria-label="Donate via SociaBuzz ↗ (opens in new tab)"
                href={link}
                target="_blank"
                rel="noopener noreferrer"
              >
                Donate via SociaBuzz ↗
              </a>
            )}
        </aside>
      </div>
    </div>
  );
}
