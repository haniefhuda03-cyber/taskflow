"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiGet, apiSend, ApiError } from "@/lib/api/client";
import { ids } from "@/mocks/data";
import type {
  Activity,
  Envelope,
  Label,
  Sprint,
  Subtask,
  Task,
  TaskPriority,
  TaskStatus,
  User,
} from "@/lib/api/types";

const columns: Array<{ status: TaskStatus; label: string }> = [
  { status: "BACKLOG", label: "Backlog" },
  { status: "TODO", label: "To do" },
  { status: "IN_PROGRESS", label: "In progress" },
  { status: "IN_REVIEW", label: "In review" },
  { status: "DONE", label: "Done" },
];

const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Enter a task title."),
  descriptionMd: z.string().default(""),
  status: z.enum(["BACKLOG", "TODO"]),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
  storyPoints: z.number().int().min(1).max(21),
  sprintId: z.string().nullable(),
});

const sprintSchema = z.object({
  name: z.string().trim().min(1, "Enter a sprint name."),
  goal: z.string().default(""),
  startDate: z.string().min(1, "Choose a start date."),
  endDate: z.string().min(1, "Choose an end date."),
});

const labelSchema = z.object({
  name: z.string().trim().min(1, "Enter a label name."),
  colorHex: z.string().regex(/^#[0-9a-f]{6}$/i, "Enter a valid six-digit hex color."),
});

type DialogType = "task" | "sprint" | "label" | "complete" | null;
type BoardTask = Task & {
  subtaskStats: { completed: number; total: number };
};
type SprintResponse = Sprint & {
  storyPointsTotal?: number;
  storyPointsDone?: number;
  inProgressCount?: number;
};
type TaskDetail = Task & {
  labels: Label[];
  subtasks: Subtask[];
  subtaskStats: { completed: number; total: number };
  activities: Activity[];
};

function isTaskStatus(value: unknown): value is TaskStatus {
  return columns.some((column) => column.status === value);
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) return `${error.code}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return "The request could not be completed.";
}

function readData<T>(result: Envelope<T>): T {
  return result.data;
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header className="modal-heading">
          <div>
            <span className="eyebrow">TASKFLOW WORKSPACE</span>
            <h2 id="modal-title">{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">×</button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function BoardView() {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<DialogType>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedSprintId, setSelectedSprintId] = useState<string>(ids.sprint04);
  const [mobileStatus, setMobileStatus] = useState<TaskStatus>("IN_PROGRESS");
  const [pageError, setPageError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [plannedSprintPrompt, setPlannedSprintPrompt] = useState(false);

  const tasksQuery = useQuery({
    queryKey: ["tasks", "board"],
    queryFn: async () => readData(await apiGet<BoardTask[]>("/tasks?limit=100")),
  });
  const sprintsQuery = useQuery({
    queryKey: ["sprints"],
    queryFn: async () => readData(await apiGet<SprintResponse[]>("/sprints")),
  });
  const labelsQuery = useQuery({
    queryKey: ["labels"],
    queryFn: async () => readData(await apiGet<Label[]>("/labels")),
  });
  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: async () => readData(await apiGet<User[]>("/users")),
  });
  const tasks = tasksQuery.data ?? [];
  const sprints = sprintsQuery.data ?? [];
  const labels = labelsQuery.data ?? [];
  const users = usersQuery.data ?? [];
  const selectedSprint = sprints.find((sprint) => sprint.id === selectedSprintId) ?? null;
  const completedSprint = selectedSprint?.status === "COMPLETED";
  const plannedSprints = sprints.filter((sprint) => sprint.status === "PLANNED");
  const activeSprint = sprints.find((sprint) => sprint.status === "ACTIVE");
  const visibleTasks = useMemo(
    () =>
      tasks.filter((task) =>
        task.status === "BACKLOG" ? task.sprintId === null : task.sprintId === selectedSprintId,
      ),
    [tasks, selectedSprintId],
  );
  const inProgressTasks = visibleTasks.filter((task) => task.status === "IN_PROGRESS");
  const activeTasks = tasks.filter((task) => task.sprintId === selectedSprintId && !task.deletedAt);
  const pointsDone = activeTasks
    .filter((task) => task.status === "DONE")
    .reduce((sum, task) => sum + task.storyPoints, 0);
  const totalPoints = activeTasks.reduce((sum, task) => sum + task.storyPoints, 0);
  const wipLimit = selectedSprint?.wipLimitInProgress ?? 3;
  const wipExceeded = warnings.includes("WIP_LIMIT_EXCEEDED") || inProgressTasks.length > wipLimit;

  useEffect(() => {
    if (activeSprint && selectedSprintId === ids.sprint04) {
      setSelectedSprintId(activeSprint.id);
    }
  }, [activeSprint, selectedSprintId]);

  const invalidateWorkspace = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["tasks"] }),
      queryClient.invalidateQueries({ queryKey: ["sprints"] }),
      queryClient.invalidateQueries({ queryKey: ["labels"] }),
    ]);
  };

  const moveTask = useMutation({
    mutationFn: async ({
      taskId,
      status,
      beforeTaskId,
    }: {
      taskId: string;
      status: TaskStatus;
      beforeTaskId?: string;
    }) => {
      const task = tasks.find((item) => item.id === taskId);
      if (!task) throw new Error("Task was not found in the board.");
      const sprintId = status === "BACKLOG" ? null : task.sprintId ?? selectedSprintId;
      return apiSend<{ status: TaskStatus; sprintId: string | null }>(
        `/tasks/${taskId}/status`,
        "PATCH",
        { status, sprintId, ...(beforeTaskId ? { beforeTaskId } : {}) },
      );
    },
    onMutate: async ({ taskId, status }) => {
      setPageError(null);
      setWarnings([]);
      await queryClient.cancelQueries({ queryKey: ["tasks", "board"] });
      const previous = queryClient.getQueryData<BoardTask[]>(["tasks", "board"]);
      queryClient.setQueryData<BoardTask[]>(["tasks", "board"], (current = []) =>
        current.map((task) =>
          task.id === taskId
            ? {
                ...task,
                status,
                sprintId: status === "BACKLOG" ? null : task.sprintId ?? selectedSprintId,
                subtaskStats: task.subtaskStats,
              }
            : task,
        ),
      );
      return { previous };
    },
    onSuccess: async (result) => {
      setWarnings(result.meta?.warnings ?? []);
      await invalidateWorkspace();
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(["tasks", "board"], context.previous);
      setPageError(errorText(error));
    },
  });

  useEffect(
    () =>
      monitorForElements({
        onDrop({ source, location }) {
          const taskId = source.data.taskId;
          const target = location.current.dropTargets[0]?.data;
          if (typeof taskId !== "string" || !target || !isTaskStatus(target.status)) return;
          const beforeTaskId =
            typeof target.beforeTaskId === "string" ? target.beforeTaskId : undefined;
          const task = tasks.find((item) => item.id === taskId);
          if (!task || (task.sprintId === selectedSprintId && completedSprint)) return;
          if (task.status === "BACKLOG" && target.status !== "BACKLOG") {
            moveTask.mutate({ taskId, status: target.status });
            return;
          }
          moveTask.mutate({ taskId, status: target.status, beforeTaskId });
        },
      }),
    [tasks, selectedSprintId, completedSprint, moveTask],
  );

  const createTask = useMutation({
    mutationFn: async (input: z.infer<typeof createTaskSchema>) =>
      apiSend<Task>("/tasks", "POST", {
        ...input,
        sprintId: input.status === "BACKLOG" ? null : input.sprintId,
      }),
    onSuccess: async () => {
      setDialog(null);
      await invalidateWorkspace();
    },
    onError: (error) => setPageError(errorText(error)),
  });
  const createSprint = useMutation({
    mutationFn: async (input: z.infer<typeof sprintSchema>) =>
      apiSend<Sprint>("/sprints", "POST", { ...input, wipLimitInProgress: 3 }),
    onSuccess: async () => {
      await invalidateWorkspace();
      setDialog(null);
    },
    onError: (error) => setPageError(errorText(error)),
  });
  const createLabel = useMutation({
    mutationFn: async (input: z.infer<typeof labelSchema>) =>
      apiSend<Label>("/labels", "POST", input),
    onSuccess: async () => {
      await invalidateWorkspace();
      setDialog(null);
    },
    onError: (error) => setPageError(errorText(error)),
  });
  const completeSprint = useMutation({
    mutationFn: async (input: { carryOverTarget: "BACKLOG" | "NEXT_SPRINT"; targetSprintId?: string }) =>
      apiSend<Sprint>(`/sprints/${selectedSprintId}/complete`, "POST", input),
    onSuccess: async () => {
      setDialog(null);
      await invalidateWorkspace();
    },
    onError: (error) => setPageError(errorText(error)),
  });

  const handleCreateTask = (formData: FormData) => {
    const parsed = createTaskSchema.safeParse({
      title: formData.get("title"),
      descriptionMd: formData.get("descriptionMd") ?? "",
      status: formData.get("status"),
      priority: formData.get("priority"),
      storyPoints: Number(formData.get("storyPoints")),
      sprintId: formData.get("sprintId") || null,
    });
    if (!parsed.success) {
      setPageError(`400 VALIDATION_ERROR: ${parsed.error.issues[0]?.message ?? "Check the form fields."}`);
      return;
    }
    if (parsed.data.status === "TODO" && !parsed.data.sprintId) {
      setPageError("400 VALIDATION_ERROR: Choose a sprint for TODO tasks.");
      return;
    }
    createTask.mutate(parsed.data);
  };

  const handleCreateSprint = (formData: FormData) => {
    const parsed = sprintSchema.safeParse({
      name: formData.get("name"),
      goal: formData.get("goal") ?? "",
      startDate: formData.get("startDate"),
      endDate: formData.get("endDate"),
    });
    if (!parsed.success) {
      setPageError(`400 VALIDATION_ERROR: ${parsed.error.issues[0]?.message ?? "Check the form fields."}`);
      return;
    }
    createSprint.mutate(parsed.data);
  };

  const handleCreateLabel = (formData: FormData) => {
    const parsed = labelSchema.safeParse({
      name: formData.get("name"),
      colorHex: formData.get("colorHex"),
    });
    if (!parsed.success) {
      setPageError(`400 VALIDATION_ERROR: ${parsed.error.issues[0]?.message ?? "Check the form fields."}`);
      return;
    }
    createLabel.mutate(parsed.data);
  };

  const changeStatus = (taskId: string, status: TaskStatus) => {
    moveTask.mutate({ taskId, status });
  };

  if (tasksQuery.isLoading || sprintsQuery.isLoading || labelsQuery.isLoading) {
    return (
      <section className="board-page">
        <div className="skeleton-line skeleton-wide" />
        <div className="skeleton-board">{columns.map((column) => <div className="skeleton-column" key={column.status} />)}</div>
      </section>
    );
  }
  if (tasksQuery.error || sprintsQuery.error) {
    return (
      <section className="error-state" role="alert">
        <p className="eyebrow">API REQUEST FAILED</p>
        <h1>Board could not be loaded</h1>
        <p>{errorText(tasksQuery.error ?? sprintsQuery.error)}</p>
        <button className="button button-secondary" onClick={() => void invalidateWorkspace()}>
          Retry
        </button>
      </section>
    );
  }

  return (
    <section className="board-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">SPRINT WORKSPACE / BOARD</span>
          <h1>Scrum Board</h1>
          <p className="page-subtitle">Track delivery with live API-backed task transitions.</p>
        </div>
        <div className="toolbar-actions">
          <button className="button button-secondary" onClick={() => setDialog("sprint")}>
            + Create Sprint
          </button>
          <button className="button button-secondary" onClick={() => setDialog("label")}>
            Manage Labels
          </button>
          <button className="button button-primary" onClick={() => setDialog("task")}>
            + New Task
          </button>
        </div>
      </div>
      <section className="sprint-panel">
        <div className="sprint-main">
          <div className="sprint-heading">
            <div className="sprint-title-wrap">
              <span className={`sprint-status status-${selectedSprint?.status.toLowerCase() ?? "empty"}`}>
                <span className="online-dot" />
                {selectedSprint?.status ?? "NO ACTIVE SPRINT"}
              </span>
              <label className="sprint-selector">
                <span className="visually-hidden">Select sprint</span>
                <select
                  aria-label="Select sprint"
                  value={selectedSprintId}
                  onChange={(event) => setSelectedSprintId(event.target.value)}
                >
                  {sprints.map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>
                      {sprint.name}{sprint.status === "COMPLETED" ? " · COMPLETED" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <span className="sprint-dates">
              {selectedSprint ? `${selectedSprint.startDate} — ${selectedSprint.endDate}` : "No active sprint"}
            </span>
          </div>
          <p className="sprint-goal">{selectedSprint?.goal ?? "Create and activate a sprint to start planning work."}</p>
          <div className="sprint-progress">
            <div className="progress-track"><span style={{ width: `${totalPoints ? (pointsDone / totalPoints) * 100 : 0}%` }} /></div>
            <span>{pointsDone} / {totalPoints} pts done</span>
          </div>
        </div>
        <div className="sprint-actions">
          <button className="button button-secondary" onClick={() => setDialog("sprint")}>Create Sprint</button>
          <button
            className="button button-secondary"
            disabled={!selectedSprint || selectedSprint.status !== "ACTIVE"}
            title={selectedSprint?.status === "COMPLETED" ? "Completed sprints are read-only." : undefined}
            onClick={() => setDialog("complete")}
          >
            Complete Sprint
          </button>
        </div>
      </section>

      {completedSprint ? (
        <div className="readonly-banner">
          <span>▣</span>
          <div><strong>Read-Only · Completed Sprint</strong><span>Tasks in this sprint cannot be changed.</span></div>
        </div>
      ) : null}
      {!activeSprint && !completedSprint ? (
        <div className="empty-sprint">
          <h2>No active sprint</h2>
          <p>Create a planned sprint and activate it to begin work.</p>
          <button className="button button-primary" onClick={() => setDialog("sprint")}>Create Sprint</button>
        </div>
      ) : null}
      {pageError ? (
        <div className="inline-error board-error" role="alert">
          <span>{pageError}</span>
          <button onClick={() => setPageError(null)} aria-label="Dismiss error">×</button>
        </div>
      ) : null}
      {wipExceeded ? (
        <div className="wip-notice" title="WIP_LIMIT_EXCEEDED">
          <span className="warning-icon">!</span>
          <span><strong>WIP_LIMIT_EXCEEDED</strong> · {inProgressTasks.length}/{wipLimit} in progress</span>
        </div>
      ) : null}

      <nav className="mobile-status-tabs" aria-label="Board status filters">
        {columns.map((column) => (
          <button
            className={mobileStatus === column.status ? "mobile-status-active" : ""}
            key={column.status}
            onClick={() => setMobileStatus(column.status)}
          >
            {column.label}
            <span>{visibleTasks.filter((task) => task.status === column.status).length}</span>
          </button>
        ))}
      </nav>

      <div className="kanban-board">
        {columns.map((column) => {
          const columnTasks = visibleTasks
            .filter((task) => task.status === column.status)
            .sort((left, right) => left.position - right.position);
          return (
            <BoardColumn
              column={column}
              key={column.status}
              tasks={columnTasks}
              labels={labels}
              users={users}
              selectedSprintId={selectedSprintId}
              readOnly={completedSprint}
              mobileActive={mobileStatus === column.status}
              onSelectTask={setSelectedTaskId}
              onQuickMove={changeStatus}
              onDropTarget={dropTargetForElements}
            />
          );
        })}
      </div>

      {dialog === "task" ? (
        <Modal title="Create Task" onClose={() => setDialog(null)}>
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              handleCreateTask(new FormData(event.currentTarget));
            }}
          >
            <label>Title<input name="title" autoFocus maxLength={200} required placeholder="Write a concise task title" /></label>
            <label>Description<textarea name="descriptionMd" rows={3} placeholder="Add implementation context" /></label>
            <div className="form-grid">
              <label>Initial status<select name="status" defaultValue="BACKLOG">
                <option value="BACKLOG">BACKLOG</option>
                <option value="TODO">TODO</option>
              </select></label>
              <label>Priority<select name="priority" defaultValue="MEDIUM">
                {(["LOW", "MEDIUM", "HIGH", "URGENT"] as TaskPriority[]).map((priority) => <option key={priority}>{priority}</option>)}
              </select></label>
            </div>
            <div className="form-grid">
              <label>Story points<input name="storyPoints" type="number" min="1" max="21" defaultValue="3" /></label>
              <label>Sprint<select name="sprintId" defaultValue={selectedSprintId}>
                <option value="">Select a sprint</option>
                {sprints.filter((sprint) => sprint.status !== "COMPLETED").map((sprint) => <option value={sprint.id} key={sprint.id}>{sprint.name}</option>)}
              </select></label>
            </div>
            <p className="form-hint">BACKLOG tasks are automatically assigned to no sprint. TODO tasks require an active or planned sprint.</p>
            <FormError error={createTask.error ?? pageError} />
            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={() => setDialog(null)}>Cancel</button>
              <button className="button button-primary" disabled={createTask.isPending}>{createTask.isPending ? "Creating…" : "Create Task"}</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {dialog === "sprint" ? (
        <Modal title="Create Sprint" onClose={() => setDialog(null)}>
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              handleCreateSprint(new FormData(event.currentTarget));
            }}
          >
            <label>Sprint name<input name="name" autoFocus required placeholder="Sprint 05 — Delivery" /></label>
            <label>Sprint goal<textarea name="goal" rows={3} placeholder="Describe the outcome for this sprint" /></label>
            <div className="form-grid">
              <label>Start date<input name="startDate" type="date" defaultValue="2026-12-21" required /></label>
              <label>End date<input name="endDate" type="date" defaultValue="2027-01-03" required /></label>
            </div>
            <FormError error={createSprint.error ?? pageError} />
            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={() => setDialog(null)}>Cancel</button>
              <button className="button button-primary" disabled={createSprint.isPending}>{createSprint.isPending ? "Creating…" : "Create Planned Sprint"}</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {dialog === "label" ? (
        <Modal title="Create Label" onClose={() => setDialog(null)}>
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              handleCreateLabel(new FormData(event.currentTarget));
            }}
          >
            <label>Label name<input name="name" autoFocus required placeholder="Platform" /></label>
            <label>Color<input name="colorHex" type="color" defaultValue="#10B981" /></label>
            <FormError error={createLabel.error ?? pageError} />
            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={() => setDialog(null)}>Cancel</button>
              <button className="button button-primary" disabled={createLabel.isPending}>{createLabel.isPending ? "Saving…" : "Create Label"}</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {dialog === "complete" && selectedSprint ? (
        <Modal title="Complete Sprint" onClose={() => setDialog(null)}>
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const carryOverTarget = form.get("carryOverTarget");
              completeSprint.mutate({
                carryOverTarget: carryOverTarget === "NEXT_SPRINT" ? "NEXT_SPRINT" : "BACKLOG",
                ...(typeof form.get("targetSprintId") === "string" && form.get("targetSprintId")
                  ? { targetSprintId: String(form.get("targetSprintId")) }
                  : {}),
              });
            }}
          >
            <p className="modal-copy">Choose where unfinished tasks should move when {selectedSprint.name} is completed.</p>
            <label className="radio-card">
              <input type="radio" name="carryOverTarget" value="BACKLOG" defaultChecked />
              <span><strong>Move to BACKLOG</strong><small>System sets sprintId to null and status to BACKLOG.</small></span>
            </label>
            <label className={`radio-card ${plannedSprints.length === 0 ? "radio-disabled" : ""}`}>
              <input type="radio" name="carryOverTarget" value="NEXT_SPRINT" disabled={plannedSprints.length === 0} />
              <span><strong>Move to NEXT_SPRINT</strong><small>Active work resets to TODO in the selected planned sprint.</small></span>
            </label>
            {plannedSprints.length ? (
              <label>Planned sprint<select name="targetSprintId" defaultValue={plannedSprints[0].id}>
                {plannedSprints.map((sprint) => <option value={sprint.id} key={sprint.id}>{sprint.name}</option>)}
              </select></label>
            ) : (
              <button type="button" className="text-link" onClick={() => {
                setPlannedSprintPrompt(true);
                setDialog("sprint");
              }}>
                Create planned sprint first
              </button>
            )}
            {plannedSprintPrompt ? <p className="form-hint">Create the sprint, then reopen Complete Sprint to select it.</p> : null}
            <FormError error={completeSprint.error ?? pageError} />
            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={() => setDialog(null)}>Cancel</button>
              <button className="button button-primary" disabled={completeSprint.isPending}>{completeSprint.isPending ? "Completing…" : "Complete Sprint"}</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {selectedTaskId ? (
        <TaskDetailSheet
          taskId={selectedTaskId}
          labels={labels}
          onClose={() => setSelectedTaskId(null)}
          onUpdated={invalidateWorkspace}
          onError={setPageError}
        />
      ) : null}
    </section>
  );
}

function BoardColumn({
  column,
  tasks,
  labels,
  users,
  selectedSprintId,
  readOnly,
  mobileActive,
  onSelectTask,
  onQuickMove,
  onDropTarget,
}: {
  column: { status: TaskStatus; label: string };
  tasks: BoardTask[];
  labels: Label[];
  users: User[];
  selectedSprintId: string;
  readOnly: boolean;
  mobileActive: boolean;
  onSelectTask: (id: string) => void;
  onQuickMove: (id: string, status: TaskStatus) => void;
  onDropTarget: typeof dropTargetForElements;
}) {
  const columnRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!columnRef.current) return;
    return onDropTarget({
      element: columnRef.current,
      canDrop: ({ source }) => typeof source.data.taskId === "string" && !readOnly,
      getData: () => ({ status: column.status }),
    });
  }, [column.status, onDropTarget, readOnly]);

  return (
    <section
      className={`kanban-column ${mobileActive ? "mobile-column-active" : ""}`}
      ref={columnRef}
      aria-label={`${column.label} tasks`}
      data-status={column.status}
    >
      <header className="column-heading">
        <div>
          <span className={`column-dot dot-${column.status.toLowerCase()}`} />
          <h2>{column.label}</h2>
          <span className="column-count">{tasks.length}</span>
        </div>
        {column.status === "IN_PROGRESS" && tasks.length > 3 ? (
          <span className="column-wip" title="WIP_LIMIT_EXCEEDED">{tasks.length}/3</span>
        ) : null}
      </header>
      <div className="column-task-list">
        {tasks.length === 0 ? (
          <div className="column-empty">Drop a task here</div>
        ) : (
          tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              labels={labels}
              users={users}
              readOnly={readOnly && task.sprintId === selectedSprintId}
              onSelect={() => onSelectTask(task.id)}
              onMove={onQuickMove}
              onDropTarget={onDropTarget}
            />
          ))
        )}
      </div>
    </section>
  );
}

function TaskCard({
  task,
  labels,
  users,
  readOnly,
  onSelect,
  onMove,
  onDropTarget,
}: {
  task: BoardTask;
  labels: Label[];
  users: User[];
  readOnly: boolean;
  onSelect: () => void;
  onMove: (id: string, status: TaskStatus) => void;
  onDropTarget: typeof dropTargetForElements;
}) {
  const cardRef = useRef<HTMLElement>(null);
  const assignedUser = users.find((user) => user.id === task.assigneeId);
  const taskLabels = labels.filter((label) => task.labelIds.includes(label.id));
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const element = cardRef.current;
    if (!element || readOnly) return;
    const cleanupDrag = draggable({
      element,
      canDrag: () => !readOnly,
      getInitialData: () => ({ taskId: task.id, status: task.status }),
      onDragStart: () => setDragging(true),
      onDrop: () => setDragging(false),
    });
    const cleanupDrop = onDropTarget({
      element,
      canDrop: ({ source }) => source.data.taskId !== task.id,
      getData: () => ({ status: task.status, beforeTaskId: task.id }),
    });
    return () => {
      cleanupDrag();
      cleanupDrop();
    };
  }, [task.id, task.status, readOnly, onDropTarget]);

  const statusIndex = columns.findIndex((column) => column.status === task.status);
  const previousStatus = columns[Math.max(0, statusIndex - 1)].status;
  const nextStatus = columns[Math.min(columns.length - 1, statusIndex + 1)].status;

  return (
    <article
      className={`task-card ${dragging ? "task-dragging" : ""} ${readOnly ? "task-readonly" : ""}`}
      ref={cardRef}
      onClick={onSelect}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      aria-label={`${task.code}: ${task.title}`}
    >
      <div className="task-card-top">
        <span className="task-code mono">{task.code}</span>
        <span className={`priority priority-${task.priority.toLowerCase()}`}>
          <span />{task.priority}
        </span>
      </div>
      <h3>{task.title}</h3>
      <div className="task-label-row">
        {taskLabels.slice(0, 2).map((label) => (
          <span className="task-label" style={{ "--label-color": label.colorHex } as React.CSSProperties} key={label.id}>
            {label.name}
          </span>
        ))}
      </div>
      <div className="task-card-footer">
        <span className="task-points">{task.storyPoints} pts</span>
        <span className="subtask-count">
          {task.subtaskStats.completed}/{task.subtaskStats.total}
        </span>
        {assignedUser ? (
          <span className="assignee-avatar" title={assignedUser.name}>{assignedUser.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</span>
        ) : <span className="assignee-empty">Unassigned</span>}
      </div>
      {!readOnly ? (
        <div className="quick-move" onClick={(event) => event.stopPropagation()}>
          <button
            title="Move up one status"
            aria-label={`Move ${task.code} to ${previousStatus}`}
            disabled={statusIndex === 0}
            onClick={() => onMove(task.id, previousStatus)}
          >↑</button>
          <button
            title="Move down one status"
            aria-label={`Move ${task.code} to ${nextStatus}`}
            disabled={statusIndex === columns.length - 1}
            onClick={() => onMove(task.id, nextStatus)}
          >↓</button>
        </div>
      ) : null}
    </article>
  );
}

function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="form-error" role="alert">{errorText(error)}</p>;
}

function TaskDetailSheet({
  taskId,
  labels,
  onClose,
  onUpdated,
  onError,
}: {
  taskId: string;
  labels: Label[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onError: (message: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const detailQuery = useQuery({
    queryKey: ["task", taskId],
    queryFn: async () => readData(await apiGet<TaskDetail>(`/tasks/${taskId}`)),
  });
  const detail = detailQuery.data;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [storyPoints, setStoryPoints] = useState(1);
  const [newSubtask, setNewSubtask] = useState("");
  const [pendingLabel, setPendingLabel] = useState("");
  const [confirmHardDelete, setConfirmHardDelete] = useState(false);
  const sessionQuery = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => (await import("@/lib/api/auth-adapter")).getSession().then((result) => result.data),
    enabled: false,
  });

  useEffect(() => {
    if (detail) {
      setTitle(detail.title);
      setDescription(detail.descriptionMd);
      setPriority(detail.priority);
      setStoryPoints(detail.storyPoints);
    }
  }, [detail]);
  useEffect(() => {
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", keyHandler);
    return () => window.removeEventListener("keydown", keyHandler);
  }, [onClose]);

  const runMutation = async (path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) => {
    try {
      await apiSend(path, method, body);
      await Promise.all([onUpdated(), queryClient.invalidateQueries({ queryKey: ["task", taskId] })]);
      onError(null);
    } catch (error) {
      onError(errorText(error));
    }
  };
  const saveMetadata = () =>
    runMutation(`/tasks/${taskId}`, "PATCH", {
      title,
      descriptionMd: description,
      priority,
      storyPoints,
    });
  const addSubtask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newSubtask.trim()) return;
    await runMutation(`/tasks/${taskId}/subtasks`, "POST", { title: newSubtask.trim() });
    setNewSubtask("");
  };
  const attachLabel = async () => {
    if (!pendingLabel) return;
    await runMutation(`/tasks/${taskId}/labels/${pendingLabel}`, "POST");
    setPendingLabel("");
  };

  if (!detail) {
    return (
      <div className="detail-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}>
        <section className="task-detail-sheet">
          <button className="icon-button detail-close" onClick={onClose} aria-label="Close task details">×</button>
          {detailQuery.isLoading ? <p className="muted">Loading task details…</p> : (
            <div className="error-state"><h2>Task details unavailable</h2><p>{errorText(detailQuery.error)}</p></div>
          )}
        </section>
      </div>
    );
  }

  const taskLabels = labels.filter((label) => detail.labelIds.includes(label.id));
  const availableLabels = labels.filter((label) => !detail.labelIds.includes(label.id));
  const isDeleted = Boolean(detail.deletedAt);
  const taskSprintCompleted = Boolean(
    queryClient
      .getQueryData<SprintResponse[]>(["sprints"])
      ?.some((sprint) => sprint.id === detail.sprintId && sprint.status === "COMPLETED"),
  );
  const currentUser = sessionQuery.data?.user;
  const isOwner = currentUser?.role === "OWNER";

  return (
    <div className="detail-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="task-detail-sheet" role="dialog" aria-modal="true" aria-label={`${detail.code} task details`}>
        <header className="detail-heading">
          <div>
            <span className="task-code mono">{detail.code}</span>
            <span className={`priority priority-${detail.priority.toLowerCase()}`}><span />{detail.priority}</span>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close task details">×</button>
        </header>
        <div className="detail-scroll">
          <span className="eyebrow">TASK DETAIL</span>
          <h2>{detail.title}</h2>
          {isDeleted ? <span className="deleted-pill">DELETED</span> : null}
          <div className="detail-status-row">
            <label>Status<select
              value={detail.status}
              disabled={isDeleted || taskSprintCompleted}
              onChange={(event) => void runMutation(`/tasks/${taskId}/status`, "PATCH", { status: event.target.value })}
            >
              {columns.map((column) => <option value={column.status} key={column.status}>{column.status}</option>)}
            </select></label>
            <span className="task-points">{detail.storyPoints} pts</span>
          </div>
          <section className="detail-section">
            <div className="section-title"><h3>Metadata</h3><button className="text-link" onClick={() => void saveMetadata()}>Save changes</button></div>
            <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} disabled={isDeleted} /></label>
            <label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} disabled={isDeleted} /></label>
            <div className="form-grid">
              <label>Priority<select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)} disabled={isDeleted}>
                {(["LOW", "MEDIUM", "HIGH", "URGENT"] as TaskPriority[]).map((item) => <option key={item}>{item}</option>)}
              </select></label>
              <label>Story points<input type="number" min="1" max="21" value={storyPoints} onChange={(event) => setStoryPoints(Number(event.target.value))} disabled={isDeleted} /></label>
            </div>
            <p className="form-hint">Status, position, sprintId, and ownerId are not included in metadata updates.</p>
          </section>
          <section className="detail-section">
            <div className="section-title"><h3>Labels</h3></div>
            <div className="detail-label-list">
              {taskLabels.map((label) => (
                <span className="task-label" style={{ "--label-color": label.colorHex } as React.CSSProperties} key={label.id}>
                  {label.name}
                  <button disabled={isDeleted} onClick={() => void runMutation(`/tasks/${taskId}/labels/${label.id}`, "DELETE")} aria-label={`Remove ${label.name} label`}>×</button>
                </span>
              ))}
            </div>
            <div className="inline-form">
              <select aria-label="Choose a label" value={pendingLabel} disabled={isDeleted || !availableLabels.length} onChange={(event) => setPendingLabel(event.target.value)}>
                <option value="">Attach a label</option>
                {availableLabels.map((label) => <option value={label.id} key={label.id}>{label.name}</option>)}
              </select>
              <button className="button button-secondary" disabled={!pendingLabel || isDeleted} onClick={() => void attachLabel()}>Attach</button>
            </div>
          </section>
          <section className="detail-section">
            <div className="section-title">
              <h3>Subtasks <span className="muted">{detail.subtaskStats.completed}/{detail.subtaskStats.total}</span></h3>
            </div>
            <ul className="subtask-list">
              {detail.subtasks.map((subtask) => (
                <li key={subtask.id}>
                  <input
                    type="checkbox"
                    checked={subtask.isCompleted}
                    disabled={isDeleted}
                    onChange={(event) => void runMutation(`/tasks/${taskId}/subtasks/${subtask.id}`, "PATCH", { isCompleted: event.target.checked })}
                    aria-label={`Mark ${subtask.title} ${subtask.isCompleted ? "incomplete" : "complete"}`}
                  />
                  <span className={subtask.isCompleted ? "subtask-completed" : ""}>{subtask.title}</span>
                  <button disabled={isDeleted} onClick={() => void runMutation(`/tasks/${taskId}/subtasks/${subtask.id}`, "DELETE")} aria-label={`Delete ${subtask.title}`}>×</button>
                </li>
              ))}
            </ul>
            <form className="inline-form" onSubmit={(event) => void addSubtask(event)}>
              <input value={newSubtask} onChange={(event) => setNewSubtask(event.target.value)} placeholder="Add a subtask" disabled={isDeleted || detail.subtaskStats.total >= 20} />
              <button className="button button-secondary" disabled={isDeleted || !newSubtask.trim() || detail.subtaskStats.total >= 20}>Add</button>
            </form>
            {detail.subtaskStats.total >= 20 ? <p className="form-hint">SUBTASK_LIMIT_EXCEEDED · Maximum 20 subtasks.</p> : null}
          </section>
          <section className="detail-section">
            <div className="section-title"><h3>Activity Trail</h3><span className="eyebrow">APPEND-ONLY</span></div>
            <ol className="activity-list">
              {detail.activities.map((activity) => (
                <li key={activity.id}>
                  <span className="activity-dot" />
                  <div><strong>{activity.action}</strong><p>{activity.actorNameSnapshot} · {new Date(activity.createdAt).toLocaleString("en-US")}</p><code>{activity.requestId}</code></div>
                </li>
              ))}
            </ol>
          </section>
          <section className="detail-section detail-danger-zone">
            <h3>Task actions</h3>
            {!isDeleted ? (
              <div className="toolbar-actions">
                <button className="button button-danger" onClick={() => void runMutation(`/tasks/${taskId}`, "DELETE")}>Soft Delete</button>
                {isOwner ? (
                  confirmHardDelete ? (
                    <div className="confirm-inline">
                      <span>Audit history keeps the task code and title snapshot.</span>
                      <button className="button button-danger" onClick={() => void runMutation(`/tasks/${taskId}?permanent=true`, "DELETE")}>Confirm Hard Delete</button>
                      <button className="text-link" onClick={() => setConfirmHardDelete(false)}>Cancel</button>
                    </div>
                  ) : (
                    <button className="button button-danger" onClick={() => setConfirmHardDelete(true)}>Hard Delete</button>
                  )
                ) : null}
              </div>
            ) : (
              <div className="toolbar-actions">
                <button className="button button-secondary" onClick={() => void runMutation(`/tasks/${taskId}/restore`, "POST")}>Restore</button>
                {isOwner ? (
                  confirmHardDelete ? (
                    <div className="confirm-inline">
                      <span>Audit snapshot will remain available.</span>
                      <button className="button button-danger" onClick={() => void runMutation(`/tasks/${taskId}?permanent=true`, "DELETE")}>Confirm Hard Delete</button>
                      <button className="text-link" onClick={() => setConfirmHardDelete(false)}>Cancel</button>
                    </div>
                  ) : (
                    <button className="button button-danger" onClick={() => setConfirmHardDelete(true)}>Hard Delete</button>
                  )
                ) : null}
              </div>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}
