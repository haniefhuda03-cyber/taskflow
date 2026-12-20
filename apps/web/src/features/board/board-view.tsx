"use client";
import { Choice } from "@/features/product/choice";
import {Failed,useFeedback,Skeleton,instant,localStamp,problem} from "@/features/product/common";

import { Icon } from "@/components/icon";
import { Save, Trash2, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiGet, apiSend } from "@/lib/api/client";
import { getSession } from "@/lib/api/auth-adapter";
import { explainError as errorText, label as displayLabel } from "@/lib/ui-text";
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
  assigneeId: z.string().nullable(),
  dueDate: z.string().optional(),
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
type BoardTask = Omit<Task, "descriptionMd" | "createdAt" | "updatedAt"> & {
  subtaskStats: { completed: number; total: number };
};
// The list endpoint expands relations. Local sandbox records also carry raw IDs.
type TaskListItem = Omit<BoardTask, "ownerId" | "assigneeId" | "labelIds"> & {
  labels: Label[];
} & (Pick<Task, "ownerId" | "assigneeId"> | {
  owner: Pick<User, "id">;
  assignee: Pick<User, "id"> | null;
});

function toBoardTask(task: TaskListItem): BoardTask {
  return {
    ...task,
    ownerId: "owner" in task ? task.owner.id : task.ownerId,
    assigneeId: "assignee" in task ? task.assignee?.id ?? null : task.assigneeId,
    labelIds: task.labels.map((label) => label.id),
  };
}
type SprintResponse = Sprint & {
  storyPointsTotal?: number;
  storyPointsDone?: number;
  inProgressCount?: number;
};
type TaskDetail = Omit<Task, "labelIds"> & {
  labels: Label[];
  subtasks: Subtask[];
  subtaskStats: { completed: number; total: number };
  activities: Activity[];
};

function isTaskStatus(value: unknown): value is TaskStatus {
  return columns.some((column) => column.status === value);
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
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector(".tf-dialog, .tf-choice-list")) onClose();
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
  const [dialog, changeDialog] = useState<DialogType>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [chosenSprint, setSelectedSprintId] = useState("");
  const [mobileStatus, setMobileStatus] = useState<TaskStatus>("BACKLOG");
  const [pageError, setPageError] = useState<string | null>(null);
  const setDialog = (next: DialogType) => {
    setPageError(null);
    changeDialog(next);
  };
  const [warnings, setWarnings] = useState<string[]>([]);
  const [plannedSprintPrompt, setPlannedSprintPrompt] = useState(false);
  const sessionQuery = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => (await getSession()).data,
    retry: false,
  });
  const currentUser = sessionQuery.data?.user;
  const isOwner = currentUser?.role === "OWNER";
  const canCreateTask = currentUser?.role === "OWNER" || currentUser?.role === "MEMBER";

  const tasksQuery = useQuery({
    queryKey: ["tasks", "board"],
    queryFn: async ({ signal }) => {
      const first = await apiGet<TaskListItem[]>("/tasks?limit=100", { signal });
      const rows = first.data.map(toBoardTask);
      for (let page = 2; page <= (first.meta?.totalPages ?? 1); page++) {
        const next = await apiGet<TaskListItem[]>(`/tasks?limit=100&page=${page}`, { signal });
        rows.push(...next.data.map(toBoardTask));
      }
      return rows;
    },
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
  const activeSprint = sprints.find((sprint) => sprint.status === "ACTIVE");
  const selectedSprint = sprints.find((sprint) => sprint.id === chosenSprint) ?? activeSprint ?? sprints.find((sprint) => sprint.status === "PLANNED") ?? sprints[0];
  const selectedSprintId = selectedSprint?.id ?? "";
  const completedSprint = selectedSprint?.status === "COMPLETED";
  const plannedSprints = sprints.filter((sprint) => sprint.status === "PLANNED");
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
  const wipExceeded =
    selectedSprint?.status === "ACTIVE" &&
    (warnings.includes("WIP_LIMIT_EXCEEDED") || inProgressTasks.length > wipLimit);


  useEffect(() => {
    const listeners = {
      task: () => setDialog("task"),
      sprint: () => setDialog("sprint"),
      label: () => setDialog("label"),
    };
    const openTask = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === "string") {
        setSelectedTaskId(event.detail);
      }
    };
    window.addEventListener("taskflow:create-task", listeners.task);
    window.addEventListener("taskflow:create-sprint", listeners.sprint);
    window.addEventListener("taskflow:create-label", listeners.label);
    window.addEventListener("taskflow:open-task", openTask);
    return () => {
      window.removeEventListener("taskflow:create-task", listeners.task);
      window.removeEventListener("taskflow:create-sprint", listeners.sprint);
      window.removeEventListener("taskflow:create-label", listeners.label);
      window.removeEventListener("taskflow:open-task", openTask);
    };
  }, []);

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
      if (status !== "BACKLOG" && !sprintId) throw new Error("Select a sprint before moving a task out of the backlog.");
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
    onSuccess: async ({ data }) => {
      await invalidateWorkspace();
      if (!activeSprint) setSelectedSprintId(data.id);
      setDialog(null);
    },
    onError: (error) => setPageError(errorText(error)),
  });
  const activateSprint = useMutation({
    mutationFn: (id: string) => apiSend(`/sprints/${id}/activate`, "POST"),
    onSuccess: async () => { setPageError(null); await invalidateWorkspace(); },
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

  const workspaceZone=sessionQuery.data?.selected?.workspace.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone;
  const handleCreateTask = (formData: FormData) => {
    const due=String(formData.get("dueDate")||"");
    let dueDate:string|undefined;
    try{dueDate=due?instant(due,workspaceZone):undefined;}catch(error){setPageError(problem(error));return;}
    const parsed = createTaskSchema.safeParse({
      dueDate,assigneeId:formData.get("assigneeId")||null,
      title: formData.get("title"),
      descriptionMd: formData.get("descriptionMd") ?? "",
      status: formData.get("status"),
      priority: formData.get("priority"),
      storyPoints: Number(formData.get("storyPoints")),
      sprintId: formData.get("sprintId") || null,
    });
    if (!parsed.success) {
      setPageError(`${parsed.error.issues[0]?.message ?? "Check the form fields."}`);
      return;
    }
    if (parsed.data.status === "TODO" && !parsed.data.sprintId) {
      setPageError("Select a sprint for tasks marked To do.");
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
      setPageError(`${parsed.error.issues[0]?.message ?? "Check the form fields."}`);
      return;
    }
    if (parsed.data.endDate < parsed.data.startDate) {
      setPageError("Choose an end date on or after the start date.");
      return;
    }
    createSprint.mutate({
      ...parsed.data,
      startDate: instant(parsed.data.startDate.slice(0,10)+"T00:00",workspaceZone),
      endDate: instant(parsed.data.endDate.slice(0,10)+"T23:59",workspaceZone),
    });
  };

  const handleCreateLabel = (formData: FormData) => {
    const parsed = labelSchema.safeParse({
      name: formData.get("name"),
      colorHex: formData.get("colorHex"),
    });
    if (!parsed.success) {
      setPageError(`${parsed.error.issues[0]?.message ?? "Check the form fields."}`);
      return;
    }
    createLabel.mutate(parsed.data);
  };

  const changeStatus = (taskId: string, status: TaskStatus) => {
    moveTask.mutate({ taskId, status });
  };

  if (tasksQuery.isLoading || sprintsQuery.isLoading || labelsQuery.isLoading) {
    return <Skeleton kind="/board"/>;
  }
  if (tasksQuery.error || sprintsQuery.error || labelsQuery.error) {
    return <Failed error={tasksQuery.error ?? sprintsQuery.error ?? labelsQuery.error} retry={invalidateWorkspace} />;
  }

  return (
    <section className="board-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Workspace</span>
          <h1>Scrum Board</h1>
          <p className="page-subtitle">Plan work, move tasks and track progress.</p>
        </div>
        <div className="toolbar-actions">
          <button className="button button-secondary" disabled={!isOwner} title={isOwner ? undefined : "Only workspace owners can do this."} onClick={() => setDialog("label")}>
            <Icon name="tag" size={16} /> Manage Labels
          </button>
          <button className="button button-primary" disabled={!canCreateTask} title={canCreateTask ? undefined : "Only members and owners can do this."} onClick={() => setDialog("task")}>
            <Icon name="plus" size={17} /> New Task
          </button>
        </div>
      </div>
      {selectedSprint ? <section className="sprint-panel">
        <div className="sprint-main">
          <div className="sprint-heading">
            <div className="sprint-title-wrap">
              <span className={`sprint-status status-${selectedSprint?.status.toLowerCase() ?? "empty"}`}>
                <span className="online-dot" />
                {displayLabel(selectedSprint.status)}
              </span>
              <label className="sprint-selector">
                <span className="visually-hidden">Select sprint</span>
                <Choice
                  label="Select sprint"
                  value={selectedSprintId}
                  onChange={(nextValue) => setSelectedSprintId(nextValue)}
                >
                  {sprints.map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>
                      {sprint.name}{sprint.status === "COMPLETED" ? " · Completed" : ""}
                    </option>
                  ))}
                </Choice>
              </label>
            </div>
            <span className="sprint-dates">
              {[selectedSprint.startDate, selectedSprint.endDate].map(date => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: workspaceZone })).join(" – ")}
            </span>
          </div>
          <p className="sprint-goal">{selectedSprint?.goal ?? "Create and activate a sprint to start planning work."}</p>
          <div className="sprint-progress">
            <div className="progress-track"><span style={{ width: `${totalPoints ? (pointsDone / totalPoints) * 100 : 0}%` }} /></div>
            <span>{pointsDone} / {totalPoints} pts done</span>
          </div>
        </div>
        <div className="sprint-actions">
          <button className="button button-secondary" disabled={!isOwner} title={isOwner ? undefined : "Only workspace owners can do this."} onClick={() => setDialog("sprint")}><Icon name="plus" size={15} />Create Sprint</button>
          {selectedSprint.status === "PLANNED" && isOwner && !activeSprint && (
            <button className="button button-primary" disabled={activateSprint.isPending} onClick={() => activateSprint.mutate(selectedSprint.id)}>Start Sprint</button>
          )}
          {selectedSprint.status === "ACTIVE" && <button
            className="button button-secondary"
            disabled={!isOwner || !selectedSprint || selectedSprint.status !== "ACTIVE"}
            title={!isOwner ? "Only owners can complete a sprint." : undefined}
            onClick={() => setDialog("complete")}
          >
            <Icon name="check" size={16} /> Complete Sprint
          </button>}
        </div>
      </section> : (
        <section className="sprint-panel empty-board">
          <div><h2>Start with your backlog</h2><p>Use New Task to capture work. {isOwner ? "Create a sprint when you’re ready to plan." : "A workspace owner can start a sprint when the team is ready."}</p></div>
          {isOwner && <button className="button button-secondary" onClick={() => setDialog("sprint")}><Icon name="plus" /> Create Sprint</button>}
        </section>
      )}

      {completedSprint ? (
        <div className="readonly-banner">
          <Icon name="lock" />
          <div><strong>Read-Only · Completed Sprint</strong><span>Tasks in this sprint cannot be changed.</span></div>
        </div>
      ) : null}

      {pageError && !dialog ? (
        <div className="inline-error board-error" role="alert">
          <span>{pageError}</span>
          <button onClick={() => setPageError(null)} aria-label="Dismiss error">×</button>
        </div>
      ) : null}
      {wipExceeded ? (
        <div className="wip-notice" role="status">
          <span className="warning-icon">!</span>
          <span><strong>Work limit exceeded</strong> {inProgressTasks.length} tasks are in progress. The sprint limit is {wipLimit}.</span>
        </div>
      ) : null}

      {selectedSprint && <nav className="mobile-status-tabs" aria-label="Board status filters">
        {columns.map((column) => (
          <button
            className={mobileStatus === column.status ? "mobile-status-active" : ""}
            aria-pressed={mobileStatus === column.status}
            key={column.status}
            onClick={() => setMobileStatus(column.status)}
          >
            {column.label}
            <span>{visibleTasks.filter((task) => task.status === column.status).length}</span>
          </button>
        ))}
      </nav>}

      <div className={selectedSprint ? "kanban-board" : "kanban-board backlog-only"}>
        {columns.filter(column => selectedSprint || column.status === "BACKLOG").map((column) => {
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
              wipLimit={wipLimit}
              selectedSprintId={selectedSprintId}
              readOnly={completedSprint}
              canEditTask={(task) => Boolean(
                currentUser &&
                  (currentUser.role === "OWNER" ||
                    (currentUser.role === "MEMBER" &&
                      (task.ownerId === currentUser.id || task.assigneeId === currentUser.id))),
              )}
              mobileActive={!selectedSprint || mobileStatus === column.status}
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
              <label>Initial status<Choice name="status" defaultValue="BACKLOG">
                <option value="BACKLOG">Backlog</option>
                <option value="TODO">To do</option>
              </Choice></label>
              <label>Priority<Choice name="priority" defaultValue="MEDIUM">
                {(["LOW", "MEDIUM", "HIGH", "URGENT"] as TaskPriority[]).map((priority) => <option key={priority} value={priority}>{displayLabel(priority)}</option>)}
              </Choice></label>
            </div>
            <div className="form-grid">
              <label>Story points<input name="storyPoints" type="number" min="1" max="21" defaultValue="3" /></label>
              <label>Sprint<Choice name="sprintId" defaultValue={selectedSprintId}>
                <option value="">Select a sprint</option>
                {sprints.filter((sprint) => sprint.status !== "COMPLETED").map((sprint) => <option value={sprint.id} key={sprint.id}>{sprint.name}</option>)}
              </Choice></label>
            </div>
            <div className="form-grid">
              <label>Assign to<Choice name="assigneeId"><option value="">Unassigned</option>{users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</Choice></label>
              <label>Due · {workspaceZone.replaceAll("_"," ")}<input type="datetime-local" name="dueDate"/></label>
            </div>
            <p className="form-hint">Backlog tasks have no sprint. Select a sprint for tasks marked To do.</p>
            <FormError error={pageError} />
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
            <label>Sprint name<input name="name" autoFocus required placeholder="Sprint name" /></label>
            <label>Sprint goal<textarea name="goal" rows={3} placeholder="Describe the outcome for this sprint" /></label>
            <div className="form-grid">
              <label>Start date<input name="startDate" type="date" required /></label>
              <label>End date<input name="endDate" type="date" required /></label>
            </div>
            <FormError error={pageError} />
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
            <FormError error={pageError} />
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
              <span><strong>Return to backlog</strong><small>Unfinished tasks will leave this sprint and return to the backlog.</small></span>
            </label>
            <label className={`radio-card ${plannedSprints.length === 0 ? "radio-disabled" : ""}`}>
              <input type="radio" name="carryOverTarget" value="NEXT_SPRINT" disabled={plannedSprints.length === 0} />
              <span><strong>Move to the next sprint</strong><small>Active work moves to To do in the selected planned sprint.</small></span>
            </label>
            {plannedSprints.length ? (
              <label>Planned sprint<Choice name="targetSprintId" defaultValue={plannedSprints[0].id}>
                {plannedSprints.map((sprint) => <option value={sprint.id} key={sprint.id}>{sprint.name}</option>)}
              </Choice></label>
            ) : (
              <button type="button" className="text-link" onClick={() => {
                setPlannedSprintPrompt(true);
                setDialog("sprint");
              }}>
                Create planned sprint first
              </button>
            )}
            {plannedSprintPrompt ? <p className="form-hint">Create the sprint, then reopen Complete Sprint to select it.</p> : null}
            <FormError error={pageError} />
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
          sprintId={selectedSprintId}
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
  wipLimit,
  selectedSprintId,
  readOnly,
  canEditTask,
  mobileActive,
  onSelectTask,
  onQuickMove,
  onDropTarget,
}: {
  column: { status: TaskStatus; label: string };
  tasks: BoardTask[];
  labels: Label[];
  users: User[];
  wipLimit: number;
  selectedSprintId: string;
  readOnly: boolean;
  canEditTask: (task: BoardTask) => boolean;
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
        {column.status === "IN_PROGRESS" && tasks.length > wipLimit ? (
          <span className="column-wip" title="Work limit exceeded">{tasks.length}/{wipLimit}</span>
        ) : null}
      </header>
      <div className="column-task-list">
        {tasks.length === 0 ? (
          <div className="column-empty">{!selectedSprintId ? "Your backlog is empty. Create your first task to get started." : readOnly ? "No tasks" : "Drop a task here"}</div>
        ) : (
          tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              labels={labels}
              users={users}
              readOnly={!selectedSprintId || (readOnly && task.sprintId === selectedSprintId)}
              canEdit={canEditTask(task)}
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
  canEdit,
  onSelect,
  onMove,
  onDropTarget,
}: {
  task: BoardTask;
  labels: Label[];
  users: User[];
  readOnly: boolean;
  canEdit: boolean;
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
    if (!element || readOnly || !canEdit) return;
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
  }, [task.id, task.status, readOnly, canEdit, onDropTarget]);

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
          <span />{displayLabel(task.priority)}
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
        <span className="task-points">{task.storyPoints} {task.storyPoints === 1 ? "pt" : "pts"}</span>
        <span className="subtask-count">
          {task.subtaskStats.completed}/{task.subtaskStats.total}
        </span>
        {assignedUser ? (
          <span className="assignee-avatar" title={assignedUser.name}>{assignedUser.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</span>
        ) : <span className="assignee-empty">Unassigned</span>}
      </div>
      {!readOnly && canEdit ? (
        <div className="quick-move" onClick={(event) => event.stopPropagation()}>
          <button
            title="Move up one status"
            aria-label={`Move ${task.code} to ${displayLabel(previousStatus)}`}
            disabled={statusIndex === 0}
            onClick={() => onMove(task.id, previousStatus)}
          >↑</button>
          <button
            title="Move down one status"
            aria-label={`Move ${task.code} to ${displayLabel(nextStatus)}`}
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

export function TaskDetailSheet({
  taskId,
  sprintId,
  labels,
  onClose,
  onUpdated,
  onError,
}: {
  taskId: string;
  sprintId?: string;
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
  const [deadline,setDeadline]=useState("");
  const [assignee,setAssignee]=useState("");
  const people=useQuery({queryKey:["users"],queryFn:async()=>readData(await apiGet<User[]>("/users"))});
  const [storyPoints, setStoryPoints] = useState(1);
  const [newSubtask, setNewSubtask] = useState("");
  const [pendingLabel, setPendingLabel] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<"soft" | "hard" | null>(null);
  const [detailError, setDetailError] = useState("");
  const sessionQuery = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => (await import("@/lib/api/auth-adapter")).getSession().then((result) => result.data),
  });

  const zone=sessionQuery.data?.selected?.workspace.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone;
  useEffect(() => {
    if (detail) {
      setDeadline(detail.dueDate?localStamp(detail.dueDate,zone):"");
      setAssignee(detail.assigneeId??"");
      setTitle(detail.title);
      setDescription(detail.descriptionMd ?? "");
      setPriority(detail.priority);
      setStoryPoints(detail.storyPoints);
    }
  }, [detail,zone]);
  useEffect(() => {
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector(".tf-dialog, .tf-choice-list")) onClose();
    };
    window.addEventListener("keydown", keyHandler);
    return () => window.removeEventListener("keydown", keyHandler);
  }, [onClose]);

  const feedback=useFeedback();
  const runMutation = async (path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) => {
    const permanent=path.includes("permanent=true");
    const subject=path.includes("/labels/")?"label":path.includes("/subtasks/")?"subtask":"task";
    if(method==="DELETE" && feedback && !(await feedback.confirm(
      (permanent?"Permanently delete ":"Remove ")+subject+"?",
      (detail?.title ?? title)+(permanent?" will be permanently deleted. The audit log keeps the task code and title.":subject==="task"?" will move to the deleted tasks list.":" will be updated."),
      permanent?"Delete permanently":"Remove",permanent?(detail?.title ?? title):undefined)))return false;
    setDetailError("");
    try {
      await apiSend(path, method, body);
      if(method==="DELETE"&&subject==="task")onClose();
      await Promise.all([onUpdated(), queryClient.invalidateQueries({ queryKey: ["task", taskId] })]);
      onError(null);
    } catch (error) {
      setDetailError(errorText(error));
    }
  };
  const saveMetadata = () => {
    let dueDate:string|null;
    try{dueDate=deadline?instant(deadline,zone):null;}catch(error){setDetailError(problem(error));return;}
    return runMutation(`/tasks/${taskId}`, "PATCH", {
      title,
      descriptionMd: description,
      priority,
      storyPoints, dueDate, assigneeId:assignee||null,
    });
  };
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
          {detailQuery.isLoading ? <Skeleton kind="detail"/> : (
            <Failed layout="inline" error={detailQuery.error} retry={detailQuery.refetch} />
          )}
        </section>
      </div>
    );
  }

  const taskLabels = detail.labels;
  const availableLabels = labels.filter((label) => !taskLabels.some((item) => item.id === label.id));
  const isDeleted = Boolean(detail.deletedAt);
  const sprints = queryClient.getQueryData<SprintResponse[]>(["sprints"]) ?? [];
  const taskSprintCompleted = sprints.some(sprint => sprint.id === detail.sprintId && sprint.status === "COMPLETED");
  const targetSprint = detail.sprintId || sprintId || sprints.find(sprint => sprint.status === "ACTIVE")?.id;
  const currentUser = sessionQuery.data?.user;
  const isOwner = currentUser?.role === "OWNER";
  const canEdit = Boolean(
    currentUser &&
      (isOwner ||
        (currentUser.role === "MEMBER" &&
          (detail.ownerId === currentUser.id || detail.assigneeId === currentUser.id))),
  );
  const canSoftDelete = Boolean(
    currentUser &&
      (isOwner || (currentUser.role === "MEMBER" && detail.ownerId === currentUser.id)),
  );
  const mutationDisabled = isDeleted || taskSprintCompleted;
  const roleTooltip = "Only workspace owners can do this.";

  const deleteTask = (mode: "soft" | "hard") => {
    if (!feedback && confirmDelete !== mode) {
      setConfirmDelete(mode);
      return;
    }
    void runMutation("/tasks/" + taskId + (mode === "hard" ? "?permanent=true" : ""), "DELETE");
  };

  return (
    <div className="detail-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="task-detail-sheet" role="dialog" aria-modal="true" aria-label={`${detail.code} task details`}>
        <header className="detail-heading">
          <div>
            <span className="task-code mono">{detail.code}</span>
            <span className={`priority priority-${detail.priority.toLowerCase()}`}><span />{displayLabel(detail.priority)}</span>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close task details">×</button>
        </header>
        <div className="detail-scroll">
          <span className="eyebrow">TASK DETAIL</span>
          <h2>{detail.title}</h2>
          {detailError && <p className="inline-error" role="alert">{detailError}</p>}
          {isDeleted ? <span className="deleted-pill">DELETED</span> : null}
          <div className="detail-status-row">
            <label><span>Status</span><Choice
              value={detail.status}
              disabled={!canEdit || mutationDisabled}
              title={!canEdit ? roleTooltip : taskSprintCompleted ? "Completed sprints are read-only." : undefined}
              onChange={(nextValue) => void runMutation(`/tasks/${taskId}/status`, "PATCH", {
                status: nextValue,
                sprintId: nextValue === "BACKLOG" ? null : targetSprint,
              })}
            >
              {columns.map((column) => <option disabled={!targetSprint && column.status !== "BACKLOG"} value={column.status} key={column.status}>{column.label}</option>)}
            </Choice></label>
            <span className="task-points">{detail.storyPoints} {detail.storyPoints === 1 ? "pt" : "pts"}</span>
          </div>
          <section className="detail-section">
            <h3>Task information</h3>
            <label>Title
              <textarea className="task-title-input" rows={2} maxLength={200} value={title}
                onChange={(event) => setTitle(event.target.value.replace(/[\r\n]+/g, " "))}
                onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); }}
                disabled={!canEdit || mutationDisabled} />
            </label>
            <label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} disabled={!canEdit || mutationDisabled} /></label>
            <div className="form-grid">
              <label>Priority<Choice value={priority} onChange={(nextValue) => setPriority(nextValue as TaskPriority)} disabled={!canEdit || mutationDisabled}>
                {(["LOW", "MEDIUM", "HIGH", "URGENT"] as TaskPriority[]).map((item) => <option key={item} value={item}>{displayLabel(item)}</option>)}
              </Choice></label>
              <label>Story points<input type="number" min="1" max="21" value={storyPoints} onChange={(event) => setStoryPoints(Number(event.target.value))} disabled={!canEdit || mutationDisabled} /></label>
            </div>
            <div className="form-grid">
              <label>Assigned to<Choice value={assignee} disabled={!canEdit||mutationDisabled} onChange={(nextValue) =>setAssignee(nextValue)}><option value="">Unassigned</option>{people.data?.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</Choice></label>
              <label>Due · {zone.replaceAll("_"," ")}<input disabled={!canEdit||mutationDisabled} type="datetime-local" value={deadline} onChange={e=>setDeadline(e.target.value)}/></label>
            </div>
            <button className="button button-primary save-task" disabled={!canEdit || mutationDisabled}
              title={!canEdit ? roleTooltip : undefined} onClick={() => void saveMetadata()}>
              <Save size={16} aria-hidden="true" />Save changes
            </button>
          </section>
          <section className="detail-section">
            <div className="section-title"><h3>Labels</h3></div>
            <div className="detail-label-list">
              {taskLabels.map((label) => (
                <span className="task-label" style={{ "--label-color": label.colorHex } as React.CSSProperties} key={label.id}>
                  {label.name}
                  <button className="red" disabled={!canEdit || mutationDisabled} title={!canEdit ? roleTooltip : undefined} onClick={() => void runMutation(`/tasks/${taskId}/labels/${label.id}`, "DELETE")} aria-label={`Remove ${label.name} label`}>×</button>
                </span>
              ))}
            </div>
            <div className="inline-form">
              <Choice label="Choose a label" value={pendingLabel} disabled={!canEdit || mutationDisabled || !availableLabels.length} onChange={(nextValue) => setPendingLabel(nextValue)}>
                <option value="">Attach a label</option>
                {availableLabels.map((label) => <option value={label.id} key={label.id}>{label.name}</option>)}
              </Choice>
              <button className="button button-secondary" disabled={!canEdit || !pendingLabel || mutationDisabled} title={!canEdit ? roleTooltip : undefined} onClick={() => void attachLabel()}>Attach</button>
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
                    disabled={!canEdit || mutationDisabled}
                    onChange={(event) => void runMutation(`/tasks/${taskId}/subtasks/${subtask.id}`, "PATCH", { isCompleted: event.target.checked })}
                    aria-label={`Mark ${subtask.title} ${subtask.isCompleted ? "incomplete" : "complete"}`}
                  />
                  <span className={subtask.isCompleted ? "subtask-completed" : ""}>{subtask.title}</span>
                  <button className="red" disabled={!canEdit || mutationDisabled} title={!canEdit ? roleTooltip : undefined} onClick={() => void runMutation(`/tasks/${taskId}/subtasks/${subtask.id}`, "DELETE")} aria-label={`Delete ${subtask.title}`}>×</button>
                </li>
              ))}
            </ul>
            <form className="inline-form" onSubmit={(event) => void addSubtask(event)}>
              <input value={newSubtask} onChange={(event) => setNewSubtask(event.target.value)} placeholder="Add a subtask" disabled={!canEdit || mutationDisabled || detail.subtaskStats.total >= 20} />
              <button className="button button-secondary" disabled={!canEdit || mutationDisabled || !newSubtask.trim() || detail.subtaskStats.total >= 20}>Add</button>
            </form>
            {detail.subtaskStats.total >= 20 ? <p className="form-hint">This task has reached the limit of 20 subtasks.</p> : null}
          </section>
          <section className="detail-section">
            <h3>Activity trail</h3>
            <ol className="activity-list">
              {detail.activities.map((activity) => (
                <li key={activity.id}>
                  <strong><span className="activity-dot" aria-hidden="true" />{displayLabel(activity.action)}</strong>
                  <p>{activity.actorNameSnapshot} · <time dateTime={activity.createdAt}>{new Date(activity.createdAt).toLocaleString("en-GB", {
                    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zone,
                  })}</time></p>
                  <code>Request ID · {activity.requestId}</code>
                </li>
              ))}
            </ol>
          </section>
          <section className="detail-section detail-danger-zone">
            <h3>Task actions</h3>
            {confirmDelete ? (
              <div className="confirm-inline" role="group" aria-label="Confirm task deletion">
                <p>{confirmDelete === "hard"
                  ? "This cannot be undone. The audit log keeps the task code and title."
                  : "The task will move to the deleted tasks list. An owner can restore it."}</p>
                <div className="task-action-buttons">
                  <button className="button button-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
                  <button className="button button-danger"
                    disabled={taskSprintCompleted || (confirmDelete === "hard" ? !isOwner : !canSoftDelete)}
                    onClick={() => deleteTask(confirmDelete)}>
                    {confirmDelete === "hard" ? "Delete permanently" : "Move to trash"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="task-action-buttons">
                {isDeleted ? (
                  <button className="button button-secondary" disabled={!isOwner}
                    title={!isOwner ? roleTooltip : undefined}
                    onClick={() => void runMutation("/tasks/" + taskId + "/restore", "POST")}>
                    <RotateCcw size={16} aria-hidden="true" />Restore
                  </button>
                ) : (
                  <button className="button button-secondary red" disabled={!canSoftDelete || mutationDisabled}
                    title={!canSoftDelete ? "Only the task creator or workspace owner can remove this task." : undefined}
                    onClick={() => deleteTask("soft")}>
                    <Trash2 size={16} aria-hidden="true" />Move to trash
                  </button>
                )}
                {(!isDeleted || isOwner) && (
                  <button className="button button-danger" disabled={!isOwner || taskSprintCompleted}
                    title={!isOwner ? roleTooltip : taskSprintCompleted ? "Completed sprints are read-only." : undefined}
                    onClick={() => deleteTask("hard")}>
                    Delete permanently
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}
