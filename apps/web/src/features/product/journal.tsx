"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle,
  Trash2,
  ListChecks,
  Plus,
  NotebookPen,
} from "lucide-react";
import { apiSend } from "@/lib/api/client";
import {
  useProduct,
  useData,
  Heading,
  Failed,
  Skeleton,
  dateKey,
  problem,
  friendly,
} from "./common";

const prompts = {
  title: "Entry title",
  accomplishments: "What did you accomplish?",
  blockers: "Blockers",
  plans: "Next steps",
  notes: "Notes",
};
type Fields = Record<keyof typeof prompts, string>;
type Entry = Fields & {
  id: string;
  day: string;
  submitted: boolean;
  taskIds: string[];
  userId: string;
  user: { name: string };
  version: number;
  revisions: (Fields & { version: number; at: string })[];
};
type Choice = { id: string; title: string; code?: string; status?: string };
type Data = {
  linked: Choice[];
  entries: Entry[];
  roster: { userId: string; user: { name: string } }[];
};
const keys = Object.keys(prompts) as (keyof Fields)[];
export function TeamJournal() {
  return <Journal team />;
}
export function Journal({ team = false }: { team?: boolean }) {
  const { selected, profile } = useProduct();
  const zone = team
    ? selected!.workspace.timeZone
    : (profile.timeZone ?? profile.serverZone);
  const [day, setDay] = useState(dateKey(new Date(profile.serverTime), zone));
  const [search, setSearch] = useState("");
  const root = team ? "/workspaces/" + selected!.workspace.id : "/me";
  const url = root + "/logbooks";
  const query = useData<Data>(url);
  if (query.isPending) return <Skeleton kind="/journal" />;
  if (query.error) return <Failed error={query.error} retry={query.refetch} />;
  const { entries, roster } = query.data;
  const matching = entries.filter((entry) =>
    entry.userId === profile.id && [entry.day, entry.title, ...keys.map((key) => entry[key])]
      .join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const today = entries.filter((e) => e.day === day);
  const mine = today.find((e) => e.userId === profile.id);
  return (
    <div className="tf">
      <Heading
        title={team ? "Team logbook" : "My logbook"}
        kicker={team ? selected!.workspace.name : "Personal · Private"}
        sub={
          team
            ? "Only you and the workspace owner can read submitted entries. Drafts stay private."
            : "Your notes are private to your account."
        }
      >
        <label>
          {zone.replaceAll("_", " ")}
          <input
            type="date"
            value={day}
            onChange={(e) => {
              if (e.target.value) setDay(e.target.value);
            }}
          />
        </label>
      </Heading>
      <div className="tf-split">
        <Editor
          key={day}
          initial={mine}
          tasks={query.data.linked}
          url={url}
          day={day}
          refresh={() => void query.refetch()}
        />
        <aside className="tf-stack">
          {roster.length > 0 && (
            <section className="tf-panel">
              <h2>Daily check-in</h2>
              {roster.map((r) => {
                const entry = today.find(
                  (e) => e.userId === r.userId && e.submitted,
                );
                return (
                  <div key={r.userId} className="line">
                    <div className="tf-row">
                      <strong>{r.user.name}</strong>
                      <span className={entry ? "tf-pill" : ""}>
                        {entry ? "Submitted" : "Missing"}
                      </span>
                    </div>
                    {entry && (
                      <details>
                        <summary>{entry.title || "Read entry"}</summary>
                        <Summary item={entry} />
                        {entry.taskIds.map((id) => (
                          <p key={id}>
                            {query.data.linked.find((t) => t.id === id)
                              ?.title ?? "Task unavailable"}
                          </p>
                        ))}
                      </details>
                    )}
                  </div>
                );
              })}
            </section>
          )}
          <section className="tf-panel">
            <h2>My entries</h2>
            <input
              aria-label="Search entries"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your notes"
            />
            {matching.map((e) => (
                <button
                  className="tf-row line"
                  aria-current={e.day === day ? "date" : undefined}
                  key={e.id}
                  onClick={() => setDay(e.day)}
                >
                  <span>
                    {e.title || "Untitled draft"}
                    <small>{new Date(e.day + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</small>
                  </span>
                  <small className={e.submitted ? "tf-pill" : "tf-pill draft"}>{e.submitted ? "Submitted" : "Draft"}</small>
                </button>
              ))}
            {!matching.length && <div className="tf-empty">
              <strong>{search ? "No results found" : "No entries yet"}</strong>
              {search && <button type="button" onClick={() => setSearch("")}>Clear search</button>}
            </div>}
          </section>
        </aside>
      </div>
    </div>
  );
}
function Summary({ item }: { item: Fields }) {
  return (
    <>
      {keys.map(
        (k) =>
          item[k] && (
            <div key={k}>
              <strong>{prompts[k]}</strong>
              <p>{item[k]}</p>
            </div>
          ),
      )}
    </>
  );
}
function Editor({
  initial,
  tasks,
  url,
  day,
  refresh,
}: {
  initial?: Entry;
  tasks: Choice[];
  url: string;
  day: string;
  refresh: () => void;
}) {
  const { notify, confirm } = useProduct();
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(filter.trim()), 250);
    return () => clearTimeout(timer);
  }, [filter]);
  const team = url.startsWith("/workspaces/");
  const choices = useData<Choice[]>(
    url.replace(/logbooks$/, "logbook-tasks") +
      "?search=" +
      encodeURIComponent(search),
  );
  const [picked, setPicked] = useState<Choice[]>(tasks);
  const [fields, setFields] = useState<Fields>({
    title: initial?.title ?? "",
    accomplishments: initial?.accomplishments ?? "",
    plans: initial?.plans ?? "",
    notes: initial?.notes ?? "",
    blockers: initial?.blockers ?? "",
  });
  const [taskIds, setTaskIds] = useState(initial?.taskIds ?? []);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const edits = useRef(0);
  const edit = () => {
    edits.current++;
    setDirty(true);
    setError("");
  };
  async function save(submitted: boolean) {
    if (lock.current) return;
    const editing = edits.current;
    lock.current = true;
    setBusy(true);
    try {
      const { data } = await apiSend<Entry>(url, "POST", {
        ...fields,
        taskIds,
        day,
        version: saved?.version ?? 0,
        submitted,
      });
      setSaved(data);
      setDirty(editing !== edits.current);
      setError("");
      refresh();
      if (submitted) notify("Logbook submitted.");
    } catch (e) {
      setError(problem(e));
      notify(problem(e), "error");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    if (!dirty || busy || error || saved?.submitted) return;
    const timer = setTimeout(() => void save(false), 1200);
    return () => clearTimeout(timer);
  });
  async function remove() {
    if (
      !saved ||
      !(await confirm(
        "Delete logbook entry?",
        day + " and its saved versions will be permanently deleted.",
        "Delete",
        day,
      ))
    )
      return;
    setBusy(true);
    try {
      await apiSend(url + "/" + saved.id, "DELETE");
      setSaved(undefined);
      setFields({
        title: "",
        accomplishments: "",
        blockers: "",
        plans: "",
        notes: "",
      });
      setTaskIds([]);
      setDirty(false);
      notify("Entry deleted.");
      refresh();
    } catch (e) {
      notify(problem(e), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tf-panel">
      <div className="tf-row">
        <h2 className="tf-inline">
          <NotebookPen size={19} />
          {new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </h2>
        <small role="status">
          {busy
            ? "Saving…"
            : error ||
              (dirty
                ? "Unsaved changes"
                : saved?.submitted
                  ? "Submitted"
                  : saved
                    ? "Draft saved"
                    : "New entry")}
        </small>
      </div>
      <fieldset aria-busy={busy}>
        <legend className="visually-hidden">Daily entry</legend>
        <label>
          Entry title
          <input
            value={fields.title}
            required
            maxLength={160}
            placeholder="Give today’s work a title"
            onChange={(e) => {
              setFields({ ...fields, title: e.target.value });
              edit();
            }}
          />
        </label>
        {keys
          .filter((k) => k !== "title")
          .map((k) => (
            <label key={k}>
              {prompts[k]}
              <textarea
                rows={k === "accomplishments" ? 4 : 2}
                value={fields[k]}
                maxLength={5000}
                onChange={(e) => {
                  setFields({ ...fields, [k]: e.target.value });
                  edit();
                }}
              />
            </label>
          ))}
        <section className="tf-linked" aria-labelledby="linked-heading">
          <div className="tf-row wrap">
            <h3 className="tf-inline" id="linked-heading">
              <ListChecks size={18} />
              Linked tasks <span className="tf-pill">{taskIds.length}</span>
            </h3>
            <Link
              className="tf-link"
              href={team ? "/board" : "/personal?new=1"}
              target="_blank"
              rel="noopener"
            >
              <Plus size={16} />
              {team ? "Open board" : "New task"}
            </Link>
          </div>
          <p>
            {team
              ? "Choose tasks from this workspace."
              : "Choose tasks from your private list."}
          </p>
          <input
            type="search"
            aria-label="Find tasks to link"
            placeholder="Find a task"
            maxLength={200}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {choices.isPending ? (
            <div className="ghost row" aria-label="Loading tasks" />
          ) : choices.error ? (
            <Failed layout="inline" error={choices.error} retry={choices.refetch} />
          ) : !choices.data.length && !taskIds.length ? (
            <div className="tf-no-links">
              <strong>{search ? "No matching tasks" : "No tasks yet"}</strong>
              <p>
                {search
                  ? "Try another task title."
                  : "Create a task, then refresh this list to link it."}
              </p>
              <button type="button" onClick={() => choices.refetch()}>
                Refresh tasks
              </button>
            </div>
          ) : null}
          <div className="tf-linked-scroll">
            {[
              ...taskIds.map(
                (id) =>
                  choices.data?.find((t) => t.id === id) ??
                  picked.find((t) => t.id === id) ?? {
                    id,
                    title: "Unavailable task",
                    status: undefined,
                    code: undefined,
                  },
              ),
              ...(choices.data ?? []).filter((t) => !taskIds.includes(t.id)),
            ].map((t) => (
              <label className="tf-check" key={t.id}>
                <input
                  type="checkbox"
                  checked={taskIds.includes(t.id)}
                  disabled={taskIds.length >= 50 && !taskIds.includes(t.id)}
                  onChange={(e) => {
                    if (e.target.checked)
                      setPicked((old) => [
                        ...old.filter((o) => o.id !== t.id),
                        t,
                      ]);
                    setTaskIds(
                      e.target.checked
                        ? [...taskIds, t.id]
                        : taskIds.filter((id) => id !== t.id),
                    );
                    edit();
                  }}
                />
                <span>
                  {t.code ? t.code + " · " : ""}
                  {t.title}
                </span>
                {t.status && <small>{friendly(t.status)}</small>}
              </label>
            ))}
          </div>
        </section>
        <div className="tf-actions">
          {saved && (
            <button
              disabled={busy}
              aria-label="Delete entry"
              className="red"
              onClick={remove}
            >
              <Trash2 />
            </button>
          )}
          {!saved?.submitted && (
            <button disabled={busy} onClick={() => void save(false)}>
              Save draft
            </button>
          )}
          <button
            className="primary"
            onClick={() => void save(true)}
            disabled={
              busy || !fields.title.trim() || !fields.accomplishments.trim()
            }
          >
            <CheckCircle />
            {saved?.submitted ? "Update entry" : "Submit entry"}
          </button>
        </div>
      </fieldset>
      {saved?.revisions
        .slice()
        .reverse()
        .map((r) => (
          <details key={r.version}>
            <summary>Version {r.version}</summary>
            <Summary item={r} />
          </details>
        ))}
    </section>
  );
}
