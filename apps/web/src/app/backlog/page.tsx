"use client";

import { Choice } from "@/features/product/choice";
import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  createColumnHelper,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { parseAsBoolean, parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { TaskDetailSheet } from "@/features/board/board-view";
import { Failed } from "@/components/status-card";
import { explainError as describeError, label as displayLabel } from "@/lib/ui-text";
import { apiGet, apiSend } from "@/lib/api/client";
import { getSession } from "@/lib/api/auth-adapter";
import type { Activity, Label, Sprint, Task, TaskPriority, TaskStatus } from "@/lib/api/types";

type TaskRow = Task & {
  labels: Label[];
  subtaskStats: { completed: number; total: number };
};
const tableFeaturesV9 = tableFeatures({ rowSortingFeature, rowPaginationFeature });
const columnHelper = createColumnHelper<typeof tableFeaturesV9, TaskRow>();
const columns = columnHelper.columns([
  columnHelper.accessor("code", { header: "Task" }),
  columnHelper.accessor("title", { header: "Title" }),
  columnHelper.accessor("status", { header: "Status" }),
  columnHelper.accessor("priority", { header: "Priority" }),
  columnHelper.accessor("dueDate", { header: "Due date" }),
]);

const statuses: TaskStatus[] = ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];
const priorities: TaskPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const sortFields = new Set(["dueDate", "priority"]);
const queryParsers = {
  tab: parseAsString.withDefault("tasks"),
  status: parseAsString.withDefault("BACKLOG"),
  priority: parseAsString.withDefault(""),
  label: parseAsString.withDefault(""),
  sprintId: parseAsString.withDefault("null"),
  search: parseAsString.withDefault(""),
  includeDeleted: parseAsBoolean.withDefault(false),
  sort: parseAsString.withDefault("dueDate:asc"),
  page: parseAsInteger.withDefault(1),
  limit: parseAsInteger.withDefault(10),
  taskCode: parseAsString.withDefault(""),
  actorId: parseAsString.withDefault(""),
  action: parseAsString.withDefault(""),
};


function queryString(values: Record<string, string | number | boolean>): string {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== "" && value !== false && value !== 0) params.set(key, String(value));
  });
  return params.toString();
}

function AuditId({ id, label }: { id: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  if (state === "manual") return <span className="manual-id">{id}</span>;
  return (
    <button type="button" className="copy-audit-id" title={id}
      aria-label={state === "copied" ? label + " copied" : "Copy " + label + " " + id}
      onBlur={() => setState("idle")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(id);
          setState("copied");
        } catch {
          setState("manual");
        }
      }}
    >
      {state === "copied" ? <>Copied <Check size={14} /></> :
        <>{id.length > 16 ? id.slice(0, 8) + "…" + id.slice(-4) : id} <Copy size={14} /></>}
    </button>
  );
}

export default function BacklogPage() {
  const router = useRouter();
  const [query, setQuery] = useQueryStates(queryParsers);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const sessionQuery = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => (await getSession()).data,
    retry: false,
  });
  const isOwner = sessionQuery.data?.user.role === "OWNER";

  const sprints = useQuery({
    queryKey: ["sprints"],
    queryFn: async () => (await apiGet<Sprint[]>("/sprints")).data,
  });
  const taskParams = useMemo(() => {
    const [sortBy, sortDirection] = query.sort.split(":");
    const values: Record<string, string | number | boolean> = {
      status: query.status,
      priority: query.priority,
      label: query.label,
      sprintId: query.sprintId,
      search: query.search,
      includeDeleted: query.includeDeleted && isOwner,
      sort: `${sortBy}:${sortDirection === "desc" ? "desc" : "asc"}`,
      page: query.page,
      limit: query.limit,
    };
    return queryString(values);
  }, [isOwner, query]);
  const tasksQuery = useQuery({
    queryKey: ["tasks", "backlog", taskParams],
    queryFn: () => apiGet<TaskRow[]>(`/tasks?${taskParams}`),
    enabled: query.tab === "tasks",
  });
  const labelsQuery = useQuery({
    queryKey: ["labels"],
    queryFn: async () => (await apiGet<Label[]>("/labels")).data,
  });
  const auditParams = useMemo(
    () =>
      queryString({
        taskCode: query.taskCode.trim(),
        actorId: query.actorId.trim(),
        action: query.action,
        page: query.page,
        limit: query.limit,
      }),
    [query.action, query.actorId, query.limit, query.page, query.taskCode],
  );
  const auditQuery = useQuery({
    queryKey: ["activities", "global", auditParams],
    queryFn: () => apiGet<Activity[]>(`/activities?${auditParams}`),
    enabled: query.tab === "audit",
  });

  const result = tasksQuery.data;
  const rows = result?.data ?? [];
  const totalPages = Math.max(1, result?.meta?.totalPages ?? 1);
  const [sortBy, sortDirection] = query.sort.split(":");
  const table = useTable({
    features: tableFeaturesV9,
    columns,
    data: rows,
    manualSorting: true,
    manualPagination: true,
    pageCount: Math.max(1, totalPages),
    state: {
      sorting: sortFields.has(sortBy)
        ? [{ id: sortBy, desc: sortDirection === "desc" }]
        : [],
      pagination: { pageIndex: query.page - 1, pageSize: query.limit },
    },
    onSortingChange: (updater) => {
      const current = sortFields.has(sortBy)
        ? [{ id: sortBy, desc: sortDirection === "desc" }]
        : [];
      const next = typeof updater === "function" ? updater(current) : updater;
      const sort = next[0];
      if (sort && sortFields.has(sort.id)) {
        void setQuery({ sort: sort.id === "priority" ? "priority:desc" : `dueDate:${sort.desc ? "desc" : "asc"}`, page: 1 });
      }
    },
    onPaginationChange: (updater) => {
      const current = { pageIndex: query.page - 1, pageSize: query.limit };
      const next = typeof updater === "function" ? updater(current) : updater;
      void setQuery({ page: next.pageIndex + 1, limit: next.pageSize });
    },
  });

  const restoreTask = async (task: TaskRow) => {
    setNotice(null);
    try {
      const response = await apiSend<TaskRow>(`/tasks/${task.id}/restore`, "POST");
      await queryClient.invalidateQueries({ queryKey: ["tasks", "backlog"] });
      await queryClient.invalidateQueries({ queryKey: ["activities"] });
      if (response.meta?.warnings?.includes("RESTORED_TO_BACKLOG_FROM_COMPLETED_SPRINT")) {
        setNotice("Restored to the backlog because the original sprint is complete.");
      } else {
        setNotice(`${task.code} restored successfully.`);
      }
    } catch (error) {
      setNotice(describeError(error));
    }
  };

  const resetFilters = () =>
    setQuery({
      status: "BACKLOG",
      priority: "",
      label: "",
      sprintId: "null",
      search: "",
      includeDeleted: false,
      sort: "dueDate:asc",
      page: 1,
    });

  return (
    <section className="backlog-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Workspace</span>
          <h1>Backlog & Activity</h1>
          <p className="page-subtitle">Find tasks and see what changed across your workspace.</p>
        </div>
        <div className="toolbar-actions">
          <button
            className="button button-primary"
            disabled={sessionQuery.data?.user.role === "VIEWER"}
            title={sessionQuery.data?.user.role === "VIEWER" ? "Requires MEMBER or OWNER role" : undefined}
            onClick={() => {
              router.push("/board");
              window.setTimeout(() => window.dispatchEvent(new CustomEvent("taskflow:create-task")), 160);
            }}
          >
            + New Task
          </button>
        </div>
      </div>

      <div className="view-tabs" role="tablist" aria-label="Backlog views">
        <button
          role="tab"
          aria-selected={query.tab === "tasks"}
          className={query.tab === "tasks" ? "view-tab active-view-tab" : "view-tab"}
          onClick={() => void setQuery({ tab: "tasks", page: 1 })}
        >
          Tasks
        </button>
        <button
          role="tab"
          aria-selected={query.tab === "audit"}
          className={query.tab === "audit" ? "view-tab active-view-tab" : "view-tab"}
          onClick={() => void setQuery({ tab: "audit", page: 1 })}
        >
          Audit Log
        </button>
      </div>

      {notice ? <div className="inline-notice" role="status">{notice}</div> : null}
      {query.tab === "tasks" ? (
        <>
          <section className="query-bar">
            <div className="query-bar-heading">
              <span className="eyebrow">Filter tasks</span>
            </div>
            <div className="filter-grid">
              <label>
                Search
                <input
                  aria-label="Search tasks"
                  placeholder="Search code or title"
                  value={query.search}
                  onChange={(event) => void setQuery({ search: event.target.value, page: 1 })}
                />
              </label>
              <label>
                Status
                <Choice
                  value={query.status}
                  onChange={(nextValue) => {
                    const status = nextValue;
                    void setQuery({
                      status,
                      sprintId: status === "BACKLOG" ? "null" : "",
                      page: 1,
                    });
                  }}
                >
                  <option value="">All statuses</option>
                  {statuses.map((status) => <option key={status} value={status}>{displayLabel(status)}</option>)}
                </Choice>
              </label>
              <label>
                Priority
                <Choice
                  value={query.priority}
                  onChange={(nextValue) => void setQuery({ priority: nextValue, page: 1 })}
                >
                  <option value="">All priorities</option>
                  {priorities.map((priority) => <option key={priority} value={priority}>{displayLabel(priority)}</option>)}
                </Choice>
              </label>
              <label>
                Label
                <Choice
                  value={query.label}
                  onChange={(nextValue) => void setQuery({ label: nextValue, page: 1 })}
                >
                  <option value="">All labels</option>
                  {(labelsQuery.data ?? []).map((label) => <option key={label.id} value={label.name}>{label.name}</option>)}
                </Choice>
              </label>
              <label>
                Sprint
                <Choice
                  value={query.sprintId}
                  onChange={(nextValue) => void setQuery({
                    sprintId: nextValue,
                    status: nextValue === "null" ? "BACKLOG" : query.status === "BACKLOG" ? "" : query.status,
                    page: 1,
                  })}
                >
                  <option value="">All sprints</option>
                  <option value="null">No sprint</option>
                  {sprints.data?.map(sprint => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}
                </Choice>
              </label>
              <label className="deleted-filter" title={isOwner ? undefined : "Only owners can view deleted tasks."}>
                <input
                  type="checkbox"
                  checked={query.includeDeleted && isOwner}
                  disabled={!isOwner}
                  onChange={(event) => void setQuery({ includeDeleted: event.target.checked, page: 1 })}
                />
                Include deleted
              </label>
              <label className="board-sort">Sort by
                <Choice value={query.sort} onChange={(nextValue) =>void setQuery({sort:nextValue,page:1})}>
                  <option value="dueDate:asc">Earliest due date</option>
                  <option value="dueDate:desc">Latest due date</option>
                  <option value="priority:desc">Highest priority</option>
                  <option value="position:asc">Board order</option>
                  <option value="updatedAt:desc">Recently updated</option>
                </Choice>
              </label>
              <div className="filter-actions">
                <button className="button button-secondary" onClick={resetFilters}>Reset Filters</button>
              </div>
            </div>
          </section>

          {tasksQuery.error ? <Failed layout="inline" error={tasksQuery.error} retry={tasksQuery.refetch} /> : <>
          <div className="data-table-wrap">
            <table className="data-table backlog-tasks">
              <thead>
                {table.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
                    {group.headers.map((header) => (
                      <th key={header.id} scope="col" aria-sort={header.column.getIsSorted() === "asc" ? "ascending" : header.column.getIsSorted() === "desc" ? "descending" : undefined}>
                        {header.isPlaceholder ? null : !sortFields.has(header.column.id) ? (
                          <table.FlexRender header={header} />
                        ) : (
                          <button
                            className="table-sort"
                            disabled={!header.column.getCanSort()}
                            onClick={header.column.getToggleSortingHandler()}
                          >
                            <table.FlexRender header={header} />
                            {header.column.getIsSorted() === "asc" ? " ↑" : header.column.getIsSorted() === "desc" ? " ↓" : ""}
                          </button>
                        )}
                      </th>
                    ))}
                    <th>Labels</th>
                    <th>Actions</th>
                  </tr>
                ))}
              </thead>
              <tbody>
                {tasksQuery.isLoading ? (
                  Array.from({length:6},(_,row)=><tr key={row} aria-label="Loading task">{Array.from({length:7},(_,col)=><td key={col}><div className="ghost"/></td>)}</tr>)
                ) : table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="table-state">
                      No tasks match these filters. <button className="text-link" onClick={() => void resetFilters()}>Reset Filters</button>
                    </td>
                  </tr>
                ) : table.getRowModel().rows.map((row) => {
                  const task = row.original;
                  return (
                    <tr className={task.deletedAt ? "deleted-row" : ""} key={row.id}>
                      {row.getAllCells().map((cell) => {
                        if (cell.column.id === "code") {
                          return (
                            <td key={cell.id}>
                              <button className="table-task-link" onClick={() => setSelectedTaskId(task.id)}>{task.code}</button>
                              {task.deletedAt ? <span className="deleted-pill">DELETED</span> : null}
                            </td>
                          );
                        }
                        if (cell.column.id === "title") {
                          return (
                            <td key={cell.id}>
                              <button className="table-title-link" onClick={() => setSelectedTaskId(task.id)}>{task.title}</button>
                              <span className="table-subtask">{task.subtaskStats.completed}/{task.subtaskStats.total} subtasks</span>
                            </td>
                          );
                        }
                        if (cell.column.id === "dueDate") {
                          return <td key={cell.id}>{task.dueDate ? new Date(task.dueDate).toLocaleDateString("en-GB", { day:"numeric", month:"short", year:"numeric" }) : "—"}</td>;
                        }
                        if (cell.column.id === "status" || cell.column.id === "priority") {
                          return <td key={cell.id}><span className={cell.column.id === "status" ? "tf-pill" : "readable-status"}>{displayLabel(task[cell.column.id])}</span></td>;
                        }
                        return <td key={cell.id}><table.FlexRender cell={cell} /></td>;
                      })}
                      <td><div className="table-labels">{task.labels.map((label) => <span className="task-label" style={{ "--label-color": label.colorHex } as React.CSSProperties} key={label.id}>{label.name}</span>)}</div></td>
                      <td>
                        {task.deletedAt ? (
                          <button
                            className="button button-secondary"
                            disabled={!isOwner}
                            title={isOwner ? "Restore task" : "Only owners can view deleted tasks."}
                            onClick={() => void restoreTask(task)}
                          >
                            Restore
                          </button>
                        ) : (
                          <button className="button button-secondary" onClick={() => setSelectedTaskId(task.id)}>Details</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <footer className="table-pagination">
            <span>{result?.meta?.totalItems ?? 0} {result?.meta?.totalItems === 1 ? "task" : "tasks"} · Page {query.page} of {totalPages}</span>
            <div>
              <label>
                Rows
                <Choice value={query.limit} onChange={(nextValue) => void setQuery({ limit: Number(nextValue), page: 1 })}>
                  {[10, 20, 50].map((limit) => <option key={limit} value={limit}>{limit}</option>)}
                </Choice>
              </label>
              <button className="button button-secondary" disabled={query.page <= 1} onClick={() => table.previousPage()}>Previous</button>
              <button className="button button-secondary" disabled={query.page >= totalPages} onClick={() => table.nextPage()}>Next</button>
            </div>
          </footer>
          </>}
        </>
      ) : (
        <section className="audit-panel">
          <div className="audit-filters">
            <label>
              Task code
              <input
                placeholder="Task code"
                value={query.taskCode}
                onChange={(event) => void setQuery({ taskCode: event.target.value, page: 1 })}
              />
            </label>
            <label>
              Actor ID
              <input
                placeholder="Filter by actor UUID"
                value={query.actorId}
                onChange={(event) => void setQuery({ actorId: event.target.value, page: 1 })}
              />
            </label>
            <label>
              Action
              <Choice value={query.action} onChange={(nextValue) => void setQuery({ action: nextValue, page: 1 })}>
                <option value="">All actions</option>
                {Array.from(new Set([query.action, ...(auditQuery.data?.data ?? []).map((item) => item.action)].filter(Boolean))).map((action) => <option key={action} value={action}>{displayLabel(action)}</option>)}
              </Choice>
            </label>
          </div>
          {auditQuery.error ? <Failed layout="inline" error={auditQuery.error} retry={auditQuery.refetch} /> : <>
          <div className="data-table-wrap">
            <table className="data-table audit-table">
              <thead><tr><th>Task</th><th>Actor</th><th>Action</th><th>Task ID</th><th>Request ID</th><th>Created</th></tr></thead>
              <tbody>
                {auditQuery.isLoading ? Array.from({length:6},(_,row)=><tr key={row} aria-label="Loading activity">{Array.from({length:6},(_,col)=><td key={col}><div className="ghost"/></td>)}</tr>) : null}
                {!auditQuery.isLoading && !auditQuery.data?.data.length ? <tr><td colSpan={6} className="table-state">No activity matches these filters.</td></tr> : null}
                {auditQuery.data?.data.map((activity) => (
                  <tr key={activity.id}>
                    <td><strong>{activity.taskCodeSnapshot}</strong><span className="snapshot-title">{activity.taskTitleSnapshot}</span></td>
                    <td>{activity.actorNameSnapshot}</td>
                    <td><span className="readable-status">{displayLabel(activity.action)}</span></td>
                    <td className="audit-id">{activity.taskId ? <AuditId id={activity.taskId} label="task ID" /> : <span className="snapshot-null">Permanently deleted</span>}</td>
                    <td className="audit-id"><AuditId id={activity.requestId} label="request ID" /></td>
                    <td>{new Date(activity.createdAt).toLocaleString("en-GB", { day:"numeric", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="table-pagination">
            <span>{auditQuery.data?.meta?.totalItems ?? 0} activity {auditQuery.data?.meta?.totalItems === 1 ? "record" : "records"} · Page {query.page} of {Math.max(1, auditQuery.data?.meta?.totalPages ?? 1)}</span>
            <div>
              <button className="button button-secondary" disabled={query.page <= 1} onClick={() => void setQuery({ page: query.page - 1 })}>Previous</button>
              <button className="button button-secondary" disabled={query.page >= (auditQuery.data?.meta?.totalPages ?? 1)} onClick={() => void setQuery({ page: query.page + 1 })}>Next</button>
            </div>
          </footer>
          </>}
        </section>
      )}

      {selectedTaskId ? (
        <TaskDetailSheet
          taskId={selectedTaskId}
          labels={labelsQuery.data ?? []}
          onClose={() => setSelectedTaskId(null)}
          onUpdated={async () => {
            await queryClient.invalidateQueries({ queryKey: ["tasks"] });
            await queryClient.invalidateQueries({ queryKey: ["activities"] });
          }}
          onError={setNotice}
        />
      ) : null}
    </section>
  );
}
