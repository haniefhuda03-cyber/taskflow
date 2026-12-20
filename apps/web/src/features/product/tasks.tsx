"use client";
import { Choice } from "./choice";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleX,
  ArrowUpRight,
  Clock3,
  Inbox,
  List,
  LockKeyhole,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  useAction,
  useData,
  useProduct,
  Heading,
  Skeleton,
  Failed,
  Modal,
  form,
  friendly,
  pretty,
  dateKey,
  localStamp,
  instant,
  problem,
  go,
} from "./common";

type Task = {
  id: string;
  title: string;
  description: string;
  category: string;
  status: string;
  priority: string;
  dueDate: string | null;
  remind: boolean;
  deletedAt: string | null;
  checklist: { title: string; done: boolean }[];
};
const path = "/me/tasks";
const priorities = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const statuses = ["TODO", "IN_PROGRESS", "DONE"];
const views = ["All", "Today", "Upcoming", "Overdue", "Completed", "Trash"];
function matches(t: Task, view: string, zone: string, now: Date) {
  if (view === "Trash") return !!t.deletedAt;
  if (t.deletedAt) return false;
  if (view === "All") return true;
  if (t.status === "DONE") return view === "Completed";
  if (!t.dueDate) return false;
  const date = new Date(t.dueDate);
  if (view === "Overdue") return date < now;
  return view === "Upcoming"
    ? dateKey(date, zone) > dateKey(now, zone)
    : dateKey(date, zone) === dateKey(now, zone);
}
function useTasks() {
  const { profile } = useProduct();
  const query = useData<Task[]>(path);
  const zone = profile.timeZone ?? profile.serverZone;
  const now = new Date(profile.serverTime);
  const filter = (view: string) =>
    (query.data ?? []).filter((t) => matches(t, view, zone, now));
  return { query, zone, now, filter };
}
export function Overview() {
  const { query, zone, now, filter } = useTasks();
  const { profile } = useProduct();
  const daily = useData<{ entries: { submitted: boolean }[] }>(
    "/me/logbooks?day=" + dateKey(now, zone),
  );
  if (query.isPending) return <Skeleton kind="/" />;
  if (query.error) return <Failed error={query.error} retry={query.refetch} />;
  const due = filter("All")
    .filter((t) => t.dueDate && t.status !== "DONE")
    .slice(0, 5);
  const total = filter("All").length,
    done = filter("Completed").length;
  return (
    <div className="tf">
      <Heading
        kicker={now.toLocaleDateString("en-GB", {
          timeZone: zone,
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
        title={"Hello, " + profile.name.split(" ")[0]}
        sub="Your private overview. Only you can see these tasks."
      >
        <Link className="primary" href="/personal?new=1">
          <Plus />
          New task
        </Link>
      </Heading>
      <div className="tf-metrics">
        {(
          [
            ["Today", Clock3],
            ["Upcoming", CalendarDays],
            ["Overdue", CircleX],
            ["Completed", CheckCircle2],
          ] as const
        ).map(([label, Icon]) => (
          <Link
            className="tf-panel"
            key={String(label)}
            href={"/personal?view=" + label}
          >
            <div className="tf-row">
              {String(label)}
              <Icon />
            </div>
            <strong>{filter(String(label)).length}</strong>
          </Link>
        ))}
      </div>
      <div className="tf-split">
        <section className="tf-panel">
          <div className="tf-row">
            <h2>Next deadlines</h2>
            <Link href="/personal">
              All tasks <ArrowUpRight size={16} />
            </Link>
          </div>
          {due.map((t) => (
            <Link
              key={t.id}
              className="tf-row line task-deadline"
              href={"/personal?edit=" + t.id}
            >
              <span>{t.title}</span>
              <time>{pretty(t.dueDate!, zone)}</time>
            </Link>
          ))}
          {!due.length && (
            <div className="tf-empty">
              <Inbox />
              <h3>No upcoming deadlines</h3>
              <p>Add a due date to see a task here.</p>
            </div>
          )}
          <div className="tf-row">
            <strong>Progress</strong>
            {done} of {total} completed
          </div>
          <progress max={total || 1} value={done} />
        </section>
        <div className="tf-stack">
          <section className="tf-panel">
            <h2>Daily logbook</h2>
            <p>
              {daily.data?.entries[0]?.submitted
                ? "Your entry is complete."
                : "What did you accomplish today?"}
            </p>
            <Link href="/journal">
              Open logbook <ArrowUpRight size={16} />
            </Link>
          </section>
          <section className="tf-panel">
            <h2>Your workspaces</h2>
            {profile.memberships.map((m) => (
              <button
                className="tf-row line"
                key={m.workspace.id}
                onClick={() => go(m.workspace.id)}
              >
                {m.workspace.name}
                <small>{friendly(m.role)}</small>
              </button>
            ))}
            <Link href="/members">
              Create or join <ArrowUpRight size={16} />
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
function Editor({
  task,
  close,
  zone,
}: {
  task?: Task;
  close: () => void;
  zone: string;
}) {
  const { pending, run } = useAction();
  const { notify, confirm } = useProduct();
  const [items, setItems] = useState(task?.checklist ?? []);
  const [text, setText] = useState("");
  return (
    <Modal
      title={task ? "Edit task" : "New private task"}
      description="Only you can view and edit this task."
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = form(e.currentTarget);
          try {
            const data = {
              ...values,
              remind: !!values.remind,
              dueDate: values.dueDate ? instant(values.dueDate, zone) : null,
              checklist: text.trim()
                ? [...items, { title: text.trim(), done: false }]
                : items,
            };
            void run(
              path + (task ? "/" + task.id : ""),
              task ? "PATCH" : "POST",
              data,
              task ? "Task saved." : "Task created.",
              close,
            );
          } catch (error) {
            notify(problem(error), "error");
          }
        }}
      >
        <label>
          Task title
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={task?.title}
            placeholder="What needs to be done?"
          />
        </label>
        <label>
          Description
          <textarea
            name="description"
            defaultValue={task?.description}
            maxLength={5000}
          />
        </label>
        <div className="tf-fields">
          <label>
            Status
            <Choice name="status" defaultValue={task?.status}>
              {statuses.map((p) => (
                <option value={p} key={p}>
                  {friendly(p)}
                </option>
              ))}
            </Choice>
          </label>
          <label>
            Priority
            <Choice name="priority" defaultValue={task?.priority ?? "MEDIUM"}>
              {priorities.map((p) => (
                <option value={p} key={p}>
                  {friendly(p)}
                </option>
              ))}
            </Choice>
          </label>
          <label>
            Category
            <input
              name="category"
              maxLength={48}
              defaultValue={task?.category}
            />
          </label>
          <label>
            Due · {zone.replaceAll("_", " ")}
            <input
              type="datetime-local"
              name="dueDate"
              defaultValue={task?.dueDate ? localStamp(task.dueDate, zone) : ""}
            />
          </label>
        </div>
        <label className="tf-check">
          <input
            type="checkbox"
            name="remind"
            defaultChecked={task?.remind ?? true}
          />
          Remind me 24 hours and 1 hour before
        </label>
        <strong>Checklist</strong>
        {items.map((item, i) => (
          <div className="tf-row" key={i}>
            <label className="tf-check">
              <input
                type="checkbox"
                checked={item.done}
                onChange={() =>
                  setItems(
                    items.map((x, k) =>
                      k === i ? { ...x, done: !x.done } : x,
                    ),
                  )
                }
              />
              {item.title}
            </label>
            <button
              type="button"
              className="red"
              aria-label="Remove checklist item"
              onClick={async () => {
                if (
                  await confirm("Remove checklist item?", item.title, "Remove")
                )
                  setItems(items.filter((_, k) => i !== k));
              }}
            >
              <X />
            </button>
          </div>
        ))}
        <div className="tf-row">
          <input
            aria-label="Checklist item"
            placeholder="Add a step"
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="button"
            disabled={!text.trim()}
            onClick={() => {
              setItems([...items, { title: text.trim(), done: false }]);
              setText("");
            }}
          >
            Add
          </button>
        </div>
        <div className="tf-actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={pending}>
            {task ? "Save changes" : "Create task"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Personal() {
  const { query, zone, now, filter } = useTasks();
  const { confirm } = useProduct();
  const { run, pending } = useAction();
  const params = useSearchParams();
  const [view, setView] = useState(params.get("view") ?? "All");
  const [editing, setEditing] = useState(
    params.get("edit") ?? (params.has("new") ? "new" : ""),
  );
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("Due date");
  const [category, setCategory] = useState("");
  const [calendar, setCalendar] = useState(false);
  const [month, setMonth] = useState(dateKey(now, zone).slice(0, 7));
  if (query.isPending) return <Skeleton kind="/personal" />;
  if (query.error) return <Failed error={query.error} retry={query.refetch} />;
  const tasks = filter(view).filter(
    (t) =>
      (!category || t.category === category) &&
      (t.title + " " + t.description + " " + t.category)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  if (sort === "Priority")
    tasks.sort(
      (a, b) => priorities.indexOf(b.priority) - priorities.indexOf(a.priority),
    );
  if (sort === "Title") tasks.sort((a, b) => a.title.localeCompare(b.title));
  const categories = [
    ...new Set(query.data.map((t) => t.category).filter(Boolean)),
  ];
  const first = new Date(month + "-01T00:00:00Z");
  function move(n: number) {
    first.setUTCMonth(first.getUTCMonth() + n);
    setMonth(first.toISOString().slice(0, 7));
  }
  async function remove(task: Task) {
    const trash = !!task.deletedAt;
    if (
      await confirm(
        trash ? "Permanently delete task?" : "Move to trash?",
        task.title +
          (trash ? " will be lost forever." : " can be restored from Trash."),
        trash ? "Delete forever" : "Move to trash",
        trash ? task.title : undefined,
      )
    )
      await run(
        path + "/" + task.id + (trash ? "?permanent=true" : ""),
        "DELETE",
        undefined,
        trash ? "Task permanently deleted." : "Task moved to trash.",
      );
  }
  return (
    <div className="tf">
      <Heading
        title="My tasks"
        kicker="Personal · Private"
        sub={
          "Only you can see this list. Times shown in " +
          zone.replaceAll("_", " ") +
          "."
        }
      >
        <button className="primary" onClick={() => setEditing("new")}>
          <Plus />
          New task
        </button>
      </Heading>
      <div className="tf-panel">
        <div className="tf-row wrap">
          <div className="tf-tabs">
            {views.map((v) => (
              <button
                key={v}
                aria-pressed={v === view}
                onClick={() => {
                  setView(v);
                  if (v === "Trash") setCalendar(false);
                }}
              >
                {v} <small>{filter(v).length}</small>
              </button>
            ))}
          </div>
          <button
            disabled={view === "Trash"}
            onClick={() => setCalendar(!calendar)}
          >
            {calendar ? <List /> : <CalendarDays />}
            {calendar ? "List" : "Calendar"}
          </button>
        </div>
        <div className="tf-row wrap filters">
          <input
            type="search"
            aria-label="Search tasks"
            placeholder="Search tasks"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Choice
            label="Category"
            value={category || "__all__"}
            onChange={(v) => setCategory(v === "__all__" ? "" : v)}
            options={[
              { value: "__all__", label: "All categories" },
              ...categories.map((c) => ({ label: c, value: c })),
            ]}
          />
          <Choice
            label="Sort by"
            value={sort}
            onChange={setSort}
            options={["Due date", "Priority", "Title"].map((label) => ({
              label,
              value: label,
            }))}
          />
        </div>
        {calendar ? (
          <>
            <div className="tf-row">
              <button aria-label="Previous month" onClick={() => move(-1)}>
                <ChevronLeft />
              </button>
              {first.toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}
              <button aria-label="Next month" onClick={() => move(1)}>
                <ChevronRight />
              </button>
            </div>
            <div className="tf-agenda" aria-label="Tasks this month">
              {tasks
                .filter(
                  (t) =>
                    t.dueDate &&
                    dateKey(new Date(t.dueDate), zone).startsWith(month),
                )
                .map((t) => (
                  <button
                    key={t.id}
                    className="tf-row line"
                    onClick={() => setEditing(t.id)}
                  >
                    <span>{t.title}</span>
                    <time>{pretty(t.dueDate!, zone)}</time>
                  </button>
                ))}
              {!tasks.some(
                (t) =>
                  t.dueDate &&
                  dateKey(new Date(t.dueDate), zone).startsWith(month),
              ) && <p>No deadlines this month.</p>}
            </div>
            <div className="tf-calendar">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <strong key={d}>{d}</strong>
              ))}
              {Array.from({ length: 42 }, (_, i) => {
                const d = new Date(
                  +first + (i - ((first.getUTCDay() + 6) % 7)) * 86400000,
                );
                const key = d.toISOString().slice(0, 10);
                return (
                  <div
                    key={key}
                    className={key === dateKey(now, zone) ? "today" : ""}
                  >
                    {d.getUTCDate()}
                    {tasks
                      .filter(
                        (t) =>
                          t.dueDate &&
                          dateKey(new Date(t.dueDate), zone) === key,
                      )
                      .map((t) => (
                        <button
                          key={t.id}
                          title={t.title}
                          onClick={() => setEditing(t.id)}
                        >
                          {t.title}
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>
          </>
        ) : tasks.length ? (
          <div className="tf-table-wrap">
            <table className="personal-list">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Due date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.id} className={t.deletedAt ? "deleted-row" : undefined}>
                    <td>
                      <div className="tf-inline">
                        <button
                          disabled={!!t.deletedAt || pending}
                          aria-label={"Toggle " + t.title}
                          onClick={() =>
                            run(
                              path + "/" + t.id,
                              "PATCH",
                              { status: t.status === "DONE" ? "TODO" : "DONE" },
                              t.status === "DONE"
                                ? "Task reopened."
                                : "Task completed.",
                            )
                          }
                        >
                          {t.status === "DONE" ? <Check /> : <Circle />}
                        </button>
                        <div>
                          <button
                            className="plain"
                            disabled={!!t.deletedAt}
                            onClick={() => setEditing(t.id)}
                          >
                            {t.title}
                          </button>
                          <small>
                            {t.category}{" "}
                            {t.checklist.length > 0 &&
                              t.checklist.filter((i) => i.done).length +
                                "/" +
                                t.checklist.length +
                                " steps"}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="tf-pill">{friendly(t.status)}</span>
                    </td>
                    <td>{friendly(t.priority)}</td>
                    <td
                      className={matches(t, "Overdue", zone, now) ? "red" : ""}
                    >
                      {t.dueDate ? pretty(t.dueDate, zone) : "No date"}
                    </td>
                    <td>
                      {t.deletedAt && (
                        <button
                          aria-label="Restore task"
                          onClick={() =>
                            run(
                              path + "/" + t.id,
                              "PATCH",
                              { restore: true },
                              "Task restored.",
                            )
                          }
                        >
                          <RotateCcw />
                        </button>
                      )}
                      <button
                        className="red"
                        disabled={pending}
                        aria-label={"Delete " + t.title}
                        onClick={() => remove(t)}
                      >
                        <Trash2 />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="tf-empty">
            <LockKeyhole />
            <h2>{search || category ? "No results found" : "No tasks here"}</h2>
            <p>
              {search || category
                ? "Try another search or filter."
                : "Create a task to start planning."}
            </p>
            {(search || category) && <button type="button" onClick={() => { setSearch(""); setCategory(""); }}>Clear filters</button>}
          </div>
        )}
      </div>
      {editing && (
        <Editor
          task={query.data.find((t) => t.id === editing && !t.deletedAt)}
          zone={zone}
          close={() => {
            setEditing("");
            history.replaceState(null, "", "/personal");
          }}
        />
      )}
    </div>
  );
}
