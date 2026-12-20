"use client";
import { Choice } from "@/features/product/choice";
import { useState } from "react";
import { Copy, Plus, Users } from "lucide-react";
import type { Sprint, UserRole } from "@/lib/api/types";
import { Photo, Zone } from "./photo";
import {
  Disclosure,
  Heading,
  Modal,
  useProduct,
  useData,
  useAction,
  friendly,
  go,
  form,
  Skeleton,
  Failed,
} from "./common";

type Member = {
  userId: string;
  suspended: boolean;
  user: { name: string; email?: string };
  role: UserRole;
};
type Invitation = {
  id: string;
  email: string;
  role: UserRole;
  expiresAt: string;
};
export function Team() {
  const { profile, selected, notify } = useProduct();
  const [dialog, setDialog] = useState(
    typeof window !== "undefined" && location.hash.startsWith("#join=")
      ? "join"
      : "",
  );
  const { run, pending } = useAction();
  const token =
    typeof window !== "undefined" ? location.hash.split("#join=")[1] : "";
  const start = dialog === "create";
  return (
    <div className="tf">
      <Heading
        kicker="Workspace directory"
        title="Workspaces"
        sub="Your personal tasks and notes always stay private."
      >
        <div className="tf-inline">
          <button onClick={() => setDialog("join")}>Join with code</button>
          <button className="primary" onClick={() => setDialog("create")}>
            <Plus />
            Create workspace
          </button>
        </div>
      </Heading>
      {!selected ? (
        <section className="tf-panel tf-empty">
          <Users />
          <h2>
            {profile.memberships.length
              ? "Choose a workspace"
              : "Start a shared board"}
          </h2>
          <p>
            Create a workspace as its owner, or enter a code from another owner.
          </p>
          {profile.memberships.map(({ workspace }) => (
            <button
              key={workspace.id}
              onClick={() => go(workspace.id, "/members")}
            >
              {workspace.name}
            </button>
          ))}
        </section>
      ) : (
        <Manage key={selected.workspace.id} />
      )}
      {dialog && (
        <Modal
          title={start ? "Create workspace" : "Join workspace"}
          description={
            start
              ? "You will own this workspace. Join codes start disabled."
              : "Shared codes give Viewer access. Personal invitations require a verified email."
          }
          close={() => setDialog("")}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = form(e.currentTarget);
              if (!data.password) delete data.password;
              void run<{ id: string }>(
                start ? "/workspaces" : "/workspaces/join",
                "POST",
                data,
                "Workspace ready.",
                (w) => {
                  if (!w?.id) {
                    notify("Could not select workspace.", "error");
                    return;
                  }
                  go(
                    w.id,
                    "/members",
                    start ? "Workspace created." : "Workspace joined.",
                  );
                },
              );
            }}
          >
            {start ? (
              <>
                <label>
                  Workspace name
                  <input name="name" required maxLength={80} />
                </label>
                <label>
                  Description
                  <textarea name="description" maxLength={400} />
                </label>
                <Zone value={profile.timeZone ?? profile.serverZone} />
              </>
            ) : (
              <>
                <label>
                  Join code or invitation token
                  <input
                    name="code"
                    required
                    autoComplete="off"
                    minLength={8}
                    defaultValue={token}
                  />
                </label>
                {token?.length === 43 && !profile.emailVerified && (
                  <p role="status">Verify the email address on your invitation, then return here to join.</p>
                )}
                <label>
                  Password for ownership transfers only
                  <input
                    type="password"
                    autoComplete="current-password"
                    name="password"
                  />
                </label>
              </>
            )}
            <button disabled={pending} className="primary">
              {start ? "Create" : "Join workspace"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
function Manage() {
  const { profile, selected, notify, confirm } = useProduct();
  const workspace = selected!.workspace,
    owner = selected!.role === "OWNER";
  const path = "/workspaces/" + workspace.id;
  const [code, setCode] = useState("");
  const [transfer, setTransfer] = useState("");
  const { pending, run } = useAction();
  const members = useData<Member[]>(path + "/members");
  const invitations = useData<Invitation[]>(
    path + "/invitations",
    undefined,
    owner,
  );
  const sprints = useData<Sprint[]>(path + "/sprints", undefined, owner);
  if (members.isPending) return <Skeleton kind="/members" />;
  if (members.error)
    return <Failed error={members.error} retry={members.refetch} />;
  async function change(m: Member, action: string) {
    if (!action) return;
    const leave = m.userId === profile.id;
    const remove = action === "Remove" || leave;
    const target = leave ? workspace.name : m.user.name;
    if (action === "Transfer") {
      setTransfer(m.user.email!);
      return;
    }
    const info = leave
      ? "You will lose access to this workspace."
      : remove
        ? "This revokes access, clears assignments and disables the shared code."
        : action === "Suspend"
          ? "Workspace access stops and assignments are cleared."
          : "Access changes immediately.";
    if (await confirm(action + " · " + target + "?", info, action)) {
      await run(
        path + "/members/" + m.userId,
        remove ? "DELETE" : "PATCH",
        remove
          ? undefined
          : ["Member", "Viewer"].includes(action)
            ? { role: action.toUpperCase() }
            : { suspended: action === "Suspend" },
        "Membership updated.",
        () => {
          if (leave) go("", "/members", "You left the workspace.");
        },
      );
    }
  }
  async function updateCode(action: string) {
    if (
      action !== "enable" &&
      !(await confirm(
        action === "reset" ? "Replace code?" : "Disable code?",
        action === "reset"
          ? "The previous code will stop working immediately."
          : "Nobody can join with the shared code until enabled.",
        action === "reset" ? "Replace" : "Disable",
      ))
    )
      return;
    await run<{ code: string | null }>(
      path + "/join-code",
      "POST",
      { action },
      "Access code updated.",
      (r) => setCode(r.code ?? ""),
    );
  }
  async function copy(link: boolean) {
    try {
      await navigator.clipboard.writeText(
        (link ? location.origin + "/members#join=" : "") + code,
      );
      notify("Copied to clipboard.");
    } catch {
      notify("Copy failed. Select the code manually.", "error");
    }
  }
  return (
    <div className="tf-stack">
      <section className="tf-panel">
        <div className="tf-row">
          <h2>{workspace.name}</h2>
          <span className="tf-pill">{friendly(selected!.role)}</span>
        </div>
        <p>
          {workspace.description || "Shared workspace"} ·{" "}
          {workspace.timeZone.replaceAll("_", " ")}
        </p>
        <div className="tf-table-wrap">
          <table className="member-list">
            <thead>
              <tr>
                <th>Person</th>
                <th>Role</th>
                <th>Access</th>
                <th>Manage</th>
              </tr>
            </thead>
            <tbody>
              {members.data.map((m) => (
                <tr key={m.userId}>
                  <td>
                    {m.user.name}
                    {m.userId === profile.id && " (you)"}
                    <small>{m.user.email}</small>
                  </td>
                  <td>{friendly(m.role)}</td>
                  <td>{m.suspended ? "Suspended" : "Active"}</td>
                  <td>
                    {owner && m.role !== "OWNER" ? (
                      <Choice
                        value=""
                        label={"Manage " + m.user.name}
                        disabled={pending}
                        onChange={(nextValue) => void change(m, nextValue)}
                      >
                        <option value="">Actions</option>
                        <option>
                          {m.role === "MEMBER" ? "Viewer" : "Member"}
                        </option>
                        <option data-danger={!m.suspended}>{m.suspended ? "Resume" : "Suspend"}</option>
                        {!m.suspended && <option>Transfer</option>}
                        <option data-danger>Remove</option>
                      </Choice>
                    ) : !owner && m.userId === profile.id ? (
                      <button className="red" onClick={() => change(m, "Leave")}>Leave</button>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {owner && (
        <>
          <div className="tf-split">
            <section className="tf-panel">
              <h2>Workspace identity</h2>
              <Photo url={path} src={workspace.image} />
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(
                    path,
                    "PATCH",
                    form(e.currentTarget),
                    "Workspace saved.",
                  );
                }}
              >
                <label>
                  Name
                  <input
                    name="name"
                    defaultValue={workspace.name}
                    maxLength={80}
                    required
                  />
                </label>
                <label>
                  Short description
                  <textarea
                    name="description"
                    maxLength={400}
                    defaultValue={workspace.description}
                  />
                </label>
                <Zone value={workspace.timeZone} />
                <button className="primary" disabled={pending}>
                  Save workspace
                </button>
              </form>
            </section>
            <aside className="tf-stack">
              <section className="tf-panel">
                <h2>
                  Join code · {workspace.codeEnabled ? "Enabled" : "Disabled"}
                </h2>
                <p>
                  Shared codes grant Viewer access. Copy a new code now. Only
                  its hash is stored.
                </p>
                {code && (
                  <>
                    <code>{code}</code>
                    <div className="tf-inline">
                      <button onClick={() => copy(false)}>
                        <Copy />
                        Copy code
                      </button>
                      <button onClick={() => copy(true)}>Copy link</button>
                    </div>
                  </>
                )}
                <div className="tf-inline">
                  <button
                    disabled={pending}
                    onClick={() =>
                      updateCode(workspace.codeEnabled ? "disable" : "enable")
                    }
                  >
                    {workspace.codeEnabled ? "Disable code" : "Enable code"}
                  </button>
                  <button
                    disabled={pending}
                    onClick={() => updateCode("reset")}
                  >
                    Generate new code
                  </button>
                </div>
              </section>
              <section className="tf-panel">
                <h2>Email invitation</h2>
                {profile.mailTestMode && <p role="status">Test email is limited to the Resend account. Use a join code or configure a verified sender for invitations.</p>}
                {!profile.mailEnabled && !profile.mailTestMode && (
                  <p>
                    Email delivery is not configured. Use a join code and update
                    the role after joining.
                  </p>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(
                      path + "/invitations",
                      "POST",
                      form(e.currentTarget),
                      "Invitation sent.",
                    );
                  }}
                >
                  <label>
                    Email
                    <input name="email" type="email" required />
                  </label>
                  <label>
                    Role
                    <Choice name="role">
                      <option value="VIEWER">Viewer</option>
                      <option value="MEMBER">Member</option>
                    </Choice>
                  </label>
                  <button disabled={pending || !profile.mailEnabled || profile.mailTestMode}>
                    Send invitation
                  </button>
                </form>
                {invitations.data?.map((i) => (
                  <div className="tf-row line" key={i.id}>
                    <span>
                      {i.email} · {friendly(i.role)}
                    </span>
                    <button
                      className="red"
                      onClick={async () => {
                        if (
                          await confirm("Revoke invitation?", i.email, "Revoke")
                        )
                          await run(
                            path + "/invitations/" + i.id,
                            "DELETE",
                            undefined,
                            "Invitation revoked.",
                          );
                      }}
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </section>
            </aside>
          </div>
          <section className="tf-panel">
            <h2>Sprint archive</h2>
            {!sprints.data?.length && <p>No sprints to archive.</p>}
            {sprints.data?.map((s) => (
              <div key={s.id} className="tf-row line">
                <span>
                  {s.name} · {friendly(s.status)}
                </span>
                <button
                  className="red"
                  onClick={async () => {
                    if (
                      await confirm(
                        "Archive " + s.name + "?",
                        "Open tasks return to the backlog. Completed work stays in history.",
                        "Archive",
                      )
                    )
                      await run(
                        path + "/sprints/" + s.id,
                        "DELETE",
                        undefined,
                        "Sprint archived.",
                      );
                  }}
                >
                  Archive
                </button>
              </div>
            ))}
          </section>
          <Disclosure title="Delete workspace" deletionWarning="Permanently remove this workspace and its data for all members.">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const data = form(e.currentTarget);
                if (
                  await confirm(
                    "Delete " + workspace.name + "?",
                    "All team tasks, logbooks and memberships will be permanently deleted.",
                    "Delete workspace",
                    workspace.name,
                  )
                )
                  await run(
                    path,
                    "DELETE",
                    { ...data, name: workspace.name },
                    "Workspace deleted.",
                    () => go("", "/members", "Workspace deleted."),
                  );
              }}
            >
              <label>
                Current password
                <input name="password" type="password" required />
              </label>
              <button disabled={pending} className="destructive">
                Delete workspace
              </button>
            </form>
          </Disclosure>
          {transfer && (
            <Modal
              title="Transfer ownership"
              description={
                "After " +
                transfer +
                " accepts, you will become a member. All join codes and invitations will be revoked."
              }
              close={() => setTransfer("")}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(
                    path + "/invitations",
                    "POST",
                    {
                      ...form(e.currentTarget),
                      email: transfer,
                      role: "OWNER",
                    },
                    "Ownership invitation sent.",
                    () => setTransfer(""),
                  );
                }}
              >
                <label>
                  Current password
                  <input name="password" type="password" required />
                </label>
                <button disabled={pending} className="destructive">
                  Invite new owner
                </button>
              </form>
            </Modal>
          )}
        </>
      )}
    </div>
  );
}
