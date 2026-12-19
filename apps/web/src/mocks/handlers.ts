import { http, HttpResponse } from "msw";
import { createSeedDatabase } from "@/mocks/data";
import { matchesPassword, savePassword } from "@/mocks/credentials";
import { getChaosSettings } from "@/mocks/chaos";
import {
  getDatabase,
  replaceDatabase,
  updateDatabase,
} from "@/mocks/database";
import type {
  Activity,
  Label,
  SandboxDatabase,
  Subtask,
  Task,
  TaskPriority,
  TaskStatus,
  User,
  UserRole,
} from "@/lib/api/types";

const pipeline = [
  "CORS",
  "Helmet",
  "RequestID",
  "RateLimit",
  "AuthGuard",
  "CASL",
  "ZodPipe",
  "Service",
  "Serializer",
  "Response",
];

const transitions: Record<TaskStatus, TaskStatus[]> = {
  BACKLOG: ["BACKLOG", "TODO"],
  TODO: ["BACKLOG", "TODO", "IN_PROGRESS"],
  IN_PROGRESS: ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"],
  IN_REVIEW: ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"],
  DONE: ["TODO", "IN_PROGRESS", "DONE"],
};

function requestId(request: Request): string {
  return request.headers.get("x-request-id") ?? `req_mock_${crypto.randomUUID()}`;
}

function responseHeaders(request: Request, extra?: Record<string, string>): Headers {
  return new Headers({
    "x-request-id": requestId(request),
    "x-ratelimit-limit": "100",
    "x-ratelimit-remaining": "94",
    "x-ratelimit-reset": String(Math.ceil(Date.now() / 1000) + 60),
    "x-taskflow-pipeline": JSON.stringify(pipeline),
    "access-control-expose-headers":
      "X-Request-ID, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After, set-auth-token",
    ...extra,
  });
}

function ok<T>(
  request: Request,
  data: T,
  meta?: Record<string, unknown>,
  status = 200,
): Response {
  return new HttpResponse(
    JSON.stringify({
      data,
      requestId: requestId(request),
      ...(meta ? { meta } : {}),
    }),
    {
      status,
      headers: responseHeaders(request, { "content-type": "application/json" }),
    },
  );
}

function native<T>(
  request: Request,
  data: T,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new HttpResponse(JSON.stringify(data), {
    status,
    headers: responseHeaders(request, {
      "content-type": "application/json",
      ...extraHeaders,
    }),
  });
}

function fail(
  request: Request,
  status: number,
  code: string,
  message: string,
  details?: unknown,
  extraHeaders?: Record<string, string>,
): Response {
  return new HttpResponse(
    JSON.stringify({
      error: {
        code,
        message,
        statusCode: status,
        requestId: requestId(request),
        ...(details ? { details } : {}),
      },
    }),
    {
      status,
      headers: responseHeaders(request, {
        "content-type": "application/json",
        ...extraHeaders,
      }),
    },
  );
}

function requireSession(request: Request): User | Response {
  const database = getDatabase();
  const user = database.users.find(
    (candidate) => candidate.id === database.session?.userId,
  );
  return user ?? fail(request, 401, "AUTH_UNAUTHORIZED", "Sign in to continue.");
}

function requireOwner(request: Request): User | Response {
  const user = requireSession(request);
  if (user instanceof Response) return user;
  return user.role === "OWNER"
    ? user
    : fail(request, 403, "FORBIDDEN_RESOURCE", "This action requires the OWNER role.");
}

function taskById(id: string): Task | undefined {
  return getDatabase().tasks.find((task) => task.id === id);
}

function taskError(request: Request, task: Task | undefined): Response | null {
  if (!task) return fail(request, 404, "TASK_NOT_FOUND", "Task was not found.");
  if (task.deletedAt) {
    return fail(request, 409, "TASK_ALREADY_DELETED", "Task has already been deleted.");
  }
  const sprint = getDatabase().sprints.find((item) => item.id === task.sprintId);
  if (sprint?.status === "COMPLETED") {
    return fail(
      request,
      409,
      "SPRINT_ALREADY_COMPLETED",
      "Tasks in a completed sprint are read-only.",
    );
  }
  return null;
}

function canEditTask(user: User, task: Task): boolean {
  return (
    user.role === "OWNER" ||
    (user.role === "MEMBER" &&
      (task.ownerId === user.id || task.assigneeId === user.id))
  );
}

function appendActivity(
  database: SandboxDatabase,
  task: Task,
  actor: User,
  action: string,
  beforeJson: unknown,
  afterJson: unknown,
): Activity {
  const activity: Activity = {
    id: crypto.randomUUID(),
    taskId: task.id,
    taskCodeSnapshot: task.code,
    taskTitleSnapshot: task.title,
    actorId: actor.id,
    actorNameSnapshot: actor.name,
    action,
    beforeJson,
    afterJson,
    requestId: `req_mock_${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
  };
  database.activities.unshift(activity);
  return activity;
}

function taskView(task: Task) {
  const database = getDatabase();
  const subtasks = database.subtasks.filter((item) => item.taskId === task.id);
  return {
    ...task,
    labels: database.labels.filter((label) => task.labelIds.includes(label.id)),
    subtasks,
    subtaskStats: {
      completed: subtasks.filter((item) => item.isCompleted).length,
      total: subtasks.length,
    },
  };
}

function paginated<T>(items: T[], url: URL, defaultLimit = 10) {
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const limit = Math.min(
    100,
    Math.max(1, Number(url.searchParams.get("limit") ?? defaultLimit)),
  );
  const start = (page - 1) * limit;
  return {
    rows: items.slice(start, start + limit),
    meta: {
      page,
      limit,
      totalItems: items.length,
      totalPages: Math.ceil(items.length / limit),
    },
  };
}

function parseJson<T>(request: Request): Promise<T> {
  return request.json() as Promise<T>;
}

export const handlers = [
  http.all("*/api/v1/*", async ({ request }) => {
    const url = new URL(request.url);
    if (
      url.pathname.startsWith("/api/v1/auth/") ||
      url.pathname === "/api/v1/demo/reset"
    ) {
      return undefined;
    }

    const chaos = getChaosSettings();
    if (chaos.latencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, chaos.latencyMs));
    }
    if (!chaos.injectedStatus) return undefined;

    if (chaos.injectedStatus === 429) {
      return fail(
        request,
        429,
        "RATE_LIMIT_EXCEEDED",
        "The sandbox rate limit was triggered by the Chaos Simulator.",
        undefined,
        { "retry-after": "30" },
      );
    }
    if (chaos.injectedStatus === 503) {
      return fail(
        request,
        503,
        "SERVICE_UNAVAILABLE",
        "The sandbox dependency outage was triggered by the Chaos Simulator.",
      );
    }
    return fail(
      request,
      500,
      "INTERNAL_SERVER_ERROR",
      "The sandbox server error was triggered by the Chaos Simulator.",
    );
  }),
  http.get("*/health/live", ({ request }) => ok(request, { status: "ok" })),
  http.get("*/health/ready", ({ request }) =>
    ok(request, {
      status: "ok",
      components: { postgres: "ok", redis: "ok" },
    }),
  ),
  http.get("*/api/v1/users/me", ({ request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    return ok(request, { ...user, permissions: user.role });
  }),
  http.get("*/api/v1/users", ({ request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    if (user.role === "VIEWER") {
      return ok(request, [user]);
    }
    return ok(request, getDatabase().users);
  }),
  http.get("*/api/v1/sprints", ({ request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const database = getDatabase();
    return ok(
      request,
      database.sprints.map((sprint) => {
        const tasks = database.tasks.filter(
          (task) => task.sprintId === sprint.id && !task.deletedAt,
        );
        return {
          ...sprint,
          taskCount: tasks.length,
          storyPointsTotal: tasks.reduce((sum, task) => sum + task.storyPoints, 0),
          storyPointsDone: tasks
            .filter((task) => task.status === "DONE")
            .reduce((sum, task) => sum + task.storyPoints, 0),
          inProgressCount: tasks.filter((task) => task.status === "IN_PROGRESS").length,
        };
      }),
    );
  }),
  http.post("*/api/v1/sprints", async ({ request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const body = await parseJson<Partial<SandboxDatabase["sprints"][number]>>(request);
    if (!body.name?.trim()) {
      return fail(request, 400, "VALIDATION_ERROR", "Sprint name is required.");
    }
    const sprint = updateDatabase((database) => {
      const item = {
        id: crypto.randomUUID(),
        name: body.name!.trim(),
        goal: body.goal ?? "",
        status: "PLANNED" as const,
        wipLimitInProgress: Number(body.wipLimitInProgress ?? 3),
        startDate: body.startDate ?? new Date().toISOString().slice(0, 10),
        endDate: body.endDate ?? new Date().toISOString().slice(0, 10),
      };
      database.sprints.push(item);
      return item;
    });
    return ok(request, sprint.sprints[sprint.sprints.length - 1], undefined, 201);
  }),
  http.patch("*/api/v1/sprints/:id", async ({ params, request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const body = await parseJson<Record<string, unknown>>(request);
    const allowedFields = new Set(["name", "goal", "startDate", "endDate", "wipLimitInProgress"]);
    if (Object.keys(body).some((field) => !allowedFields.has(field))) {
      return fail(request, 400, "VALIDATION_ERROR", "Sprint update contains unsupported fields.");
    }
    const sprint = getDatabase().sprints.find((item) => item.id === params.id);
    if (!sprint) return fail(request, 404, "SPRINT_NOT_FOUND", "Sprint was not found.");
    if (sprint.status === "COMPLETED") {
      return fail(request, 409, "SPRINT_ALREADY_COMPLETED", "Completed sprints are read-only.");
    }
    updateDatabase((database) => {
      Object.assign(
        database.sprints.find((item) => item.id === params.id)!,
        body,
      );
    });
    return ok(request, getDatabase().sprints.find((item) => item.id === params.id));
  }),
  http.post("*/api/v1/sprints/:id/activate", ({ params, request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const database = getDatabase();
    const sprint = database.sprints.find((item) => item.id === params.id);
    if (!sprint) return fail(request, 404, "SPRINT_NOT_FOUND", "Sprint was not found.");
    if (sprint.status === "COMPLETED") {
      return fail(request, 409, "SPRINT_ALREADY_COMPLETED", "Completed sprints are read-only.");
    }
    if (database.sprints.some((item) => item.status === "ACTIVE" && item.id !== sprint.id)) {
      return fail(request, 409, "SPRINT_ACTIVE_CONFLICT", "Another sprint is already active.");
    }
    updateDatabase((current) => {
      current.sprints.find((item) => item.id === params.id)!.status = "ACTIVE";
    });
    return ok(request, getDatabase().sprints.find((item) => item.id === params.id));
  }),
  http.post("*/api/v1/sprints/:id/complete", async ({ params, request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const body = await parseJson<{
      carryOverTarget?: "BACKLOG" | "NEXT_SPRINT";
      targetSprintId?: string;
    }>(request);
    const database = getDatabase();
    const sprint = database.sprints.find((item) => item.id === params.id);
    if (!sprint) return fail(request, 404, "SPRINT_NOT_FOUND", "Sprint was not found.");
    if (sprint.status === "COMPLETED") {
      return fail(request, 409, "SPRINT_ALREADY_COMPLETED", "Completed sprints are read-only.");
    }
    const target = database.sprints.find((item) => item.id === body.targetSprintId);
    if (
      body.carryOverTarget === "NEXT_SPRINT" &&
      (!target || target.status !== "PLANNED")
    ) {
      return fail(
        request,
        422,
        "SPRINT_CARRY_OVER_INVALID",
        "Choose a planned sprint for carry-over.",
      );
    }
    updateDatabase((current) => {
      for (const task of current.tasks) {
        if (task.sprintId !== params.id || task.status === "DONE") continue;
        const before = { status: task.status, sprintId: task.sprintId };
        if (body.carryOverTarget === "NEXT_SPRINT" && target) {
          task.sprintId = target.id;
          if (task.status === "IN_PROGRESS" || task.status === "IN_REVIEW") {
            task.status = "TODO";
          }
        } else {
          task.sprintId = null;
          task.status = "BACKLOG";
        }
        const actor = current.users.find((item) => item.id === user.id)!;
        appendActivity(current, task, actor, "SPRINT_CARRY_OVER", before, {
          status: task.status,
          sprintId: task.sprintId,
        });
      }
      current.sprints.find((item) => item.id === params.id)!.status = "COMPLETED";
    });
    return ok(request, getDatabase().sprints.find((item) => item.id === params.id));
  }),
  http.get("*/api/v1/labels", ({ request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    return ok(request, getDatabase().labels);
  }),
  http.post("*/api/v1/labels", async ({ request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const body = await parseJson<{ name?: string; colorHex?: string }>(request);
    if (Object.keys(body).some((field) => !["name", "colorHex"].includes(field))) {
      return fail(request, 400, "VALIDATION_ERROR", "Label update contains unsupported fields.");
    }
    const name = body.name?.trim();
    if (!name || !/^#[0-9a-f]{6}$/i.test(body.colorHex ?? "")) {
      return fail(request, 400, "VALIDATION_ERROR", "Provide a label name and valid color.");
    }
    if (getDatabase().labels.some((label) => label.name.toLowerCase() === name.toLowerCase())) {
      return fail(request, 409, "LABEL_NAME_CONFLICT", "A label with this name already exists.");
    }
    let created: Label | undefined;
    updateDatabase((database) => {
      created = { id: crypto.randomUUID(), name, colorHex: body.colorHex! };
      database.labels.push(created);
    });
    return ok(request, created, undefined, 201);
  }),
  http.patch("*/api/v1/labels/:id", async ({ params, request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const body = await parseJson<{ name?: string; colorHex?: string }>(request);
    const label = getDatabase().labels.find((item) => item.id === params.id);
    if (!label) return fail(request, 404, "LABEL_NOT_FOUND", "Label was not found.");
    const name = body.name?.trim();
    if (
      name &&
      getDatabase().labels.some(
        (item) => item.id !== label.id && item.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      return fail(request, 409, "LABEL_NAME_CONFLICT", "A label with this name already exists.");
    }
    updateDatabase((database) => {
      Object.assign(database.labels.find((item) => item.id === params.id)!, body);
    });
    return ok(request, getDatabase().labels.find((item) => item.id === params.id));
  }),
  http.delete("*/api/v1/labels/:id", ({ params, request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const label = getDatabase().labels.find((item) => item.id === params.id);
    if (!label) return fail(request, 404, "LABEL_NOT_FOUND", "Label was not found.");
    updateDatabase((database) => {
      database.labels = database.labels.filter((item) => item.id !== params.id);
      database.tasks.forEach((task) => {
        task.labelIds = task.labelIds.filter((id) => id !== params.id);
      });
    });
    return new HttpResponse(null, { status: 204, headers: responseHeaders(request) });
  }),
  http.get("*/api/v1/tasks", ({ request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const url = new URL(request.url);
    const includeDeleted = url.searchParams.get("includeDeleted") === "true";
    if (includeDeleted && user.role !== "OWNER") {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "Only the OWNER can view deleted tasks.");
    }
    let tasks = getDatabase().tasks.filter((task) => includeDeleted || !task.deletedAt);
    const status = url.searchParams.get("status");
    const priority = url.searchParams.get("priority");
    const sprintId = url.searchParams.get("sprintId");
    const assigneeId = url.searchParams.get("assigneeId");
    const label = url.searchParams.get("label")?.toLowerCase();
    const search = url.searchParams.get("search")?.toLowerCase();
    if (status) {
      const statuses = status.split(",") as TaskStatus[];
      tasks = tasks.filter((task) => statuses.includes(task.status));
    }
    if (priority) {
      const priorities = priority.split(",") as TaskPriority[];
      tasks = tasks.filter((task) => priorities.includes(task.priority));
    }
    if (sprintId) tasks = tasks.filter((task) => task.sprintId === (sprintId === "null" ? null : sprintId));
    if (assigneeId) tasks = tasks.filter((task) => task.assigneeId === assigneeId);
    if (label) {
      const labelRecord = getDatabase().labels.find(
        (item) => item.name.toLowerCase() === label || item.id === label,
      );
      tasks = tasks.filter((task) => labelRecord && task.labelIds.includes(labelRecord.id));
    }
    if (search) {
      tasks = tasks.filter(
        (task) =>
          task.code.toLowerCase().includes(search) ||
          task.title.toLowerCase().includes(search),
      );
    }
    const sort = url.searchParams.get("sort") ?? "position:asc";
    const [sortKey, direction] = sort.split(":");
    tasks.sort((left, right) => {
      let difference = 0;
      if (sortKey === "priority") {
        const order: TaskPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
        difference = order.indexOf(left.priority) - order.indexOf(right.priority);
      } else if (sortKey === "dueDate") {
        if (!left.dueDate) return 1;
        if (!right.dueDate) return -1;
        difference = left.dueDate.localeCompare(right.dueDate);
      } else if (sortKey === "updatedAt") {
        difference = left.updatedAt.localeCompare(right.updatedAt);
      } else {
        difference = left.position - right.position;
      }
      return direction === "desc" ? -difference : difference;
    });
    const { rows, meta } = paginated(tasks.map(taskView), url);
    const active = getDatabase().sprints.find((item) => item.status === "ACTIVE");
    const inProgressCount = active
      ? getDatabase().tasks.filter(
          (task) =>
            task.sprintId === active.id &&
            task.status === "IN_PROGRESS" &&
            !task.deletedAt,
        ).length
      : 0;
    return ok(
      request,
      rows,
      {
        ...meta,
        warnings:
          active && inProgressCount > active.wipLimitInProgress
            ? ["WIP_LIMIT_EXCEEDED"]
            : [],
      },
    );
  }),
  http.post("*/api/v1/tasks", async ({ request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    if (user.role === "VIEWER") {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "VIEWER cannot create tasks.");
    }
    const body = await parseJson<Partial<Task>>(request);
    if ("ownerId" in body) {
      return fail(request, 400, "VALIDATION_ERROR", "ownerId is assigned from the active session.");
    }
    if (!body.title?.trim()) {
      return fail(request, 400, "VALIDATION_ERROR", "Task title is required.");
    }
    if (body.status && body.status !== "BACKLOG" && body.status !== "TODO") {
      return fail(
        request,
        422,
        "INVALID_STATUS_TRANSITION",
        "New tasks can start only in BACKLOG or TODO.",
      );
    }
    const status = body.status ?? "BACKLOG";
    const sprintId = status === "BACKLOG" ? null : body.sprintId ?? null;
    if (status === "TODO" && !sprintId) {
      return fail(request, 400, "VALIDATION_ERROR", "Choose a sprint for TODO tasks.");
    }
    const targetSprint = getDatabase().sprints.find((item) => item.id === sprintId);
    if (targetSprint?.status === "COMPLETED") {
      return fail(request, 409, "SPRINT_ALREADY_COMPLETED", "Completed sprints are read-only.");
    }
    let created: Task | undefined;
    updateDatabase((database) => {
      database.taskCodeSequence += 1;
      const now = new Date().toISOString();
      created = {
        id: crypto.randomUUID(),
        code: `TSK-${database.taskCodeSequence}`,
        title: body.title!.trim(),
        descriptionMd: body.descriptionMd ?? "",
        status,
        priority: body.priority ?? "MEDIUM",
        position: body.position ?? 1000,
        storyPoints: body.storyPoints ?? 1,
        dueDate: body.dueDate ?? null,
        sprintId,
        ownerId: user.id,
        assigneeId: body.assigneeId ?? null,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
        labelIds: body.labelIds ?? [],
      };
      database.tasks.push(created);
      appendActivity(database, created, user, "TASK_CREATED", null, taskView(created));
    });
    return ok(request, taskView(created!), undefined, 201);
  }),
  http.get("*/api/v1/tasks/:id", ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const task = taskById(String(params.id));
    if (!task || (task.deletedAt && user.role !== "OWNER")) {
      return fail(request, 404, "TASK_NOT_FOUND", "Task was not found.");
    }
    return ok(request, {
      ...taskView(task),
      activities: getDatabase().activities.filter((item) => item.taskCodeSnapshot === task.code).slice(0, 8),
    });
  }),
  http.patch("*/api/v1/tasks/:id/status", async ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const body = await parseJson<{
      status?: TaskStatus;
      sprintId?: string | null;
      beforeTaskId?: string;
      afterTaskId?: string;
      position?: number;
    }>(request);
    const allowedFields = new Set([
      "status",
      "sprintId",
      "beforeTaskId",
      "afterTaskId",
      "position",
    ]);
    if (Object.keys(body).some((field) => !allowedFields.has(field))) {
      return fail(request, 400, "VALIDATION_ERROR", "Status updates contain unsupported fields.");
    }
    const task = taskById(String(params.id));
    const error = taskError(request, task);
    if (error) return error;
    if (user.role === "VIEWER") {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "VIEWER cannot move tasks.");
    }
    const currentTask = task!;
    if (!canEditTask(user, currentTask)) {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "Task ownership policy denied this action.");
    }
    const nextStatus = body.status ?? currentTask.status;
    if (!transitions[currentTask.status].includes(nextStatus)) {
      return fail(
        request,
        422,
        "INVALID_STATUS_TRANSITION",
        `Cannot move a ${currentTask.status} task to ${nextStatus}.`,
      );
    }
    const nextSprintId =
      nextStatus === "BACKLOG"
        ? null
        : body.sprintId === undefined
          ? currentTask.sprintId ?? getDatabase().sprints.find((item) => item.status === "ACTIVE")?.id ?? null
          : body.sprintId;
    if (nextStatus !== "BACKLOG" && !nextSprintId) {
      return fail(request, 422, "VALIDATION_ERROR", "Active task statuses require a sprint.");
    }
    const targetSprint = getDatabase().sprints.find((item) => item.id === nextSprintId);
    if (targetSprint?.status === "COMPLETED") {
      return fail(request, 409, "SPRINT_ALREADY_COMPLETED", "Completed sprints are read-only.");
    }
    let updated: Task | undefined;
    updateDatabase((database) => {
      const item = database.tasks.find((candidate) => candidate.id === currentTask.id)!;
      const before = { status: item.status, sprintId: item.sprintId, position: item.position };
      item.status = nextStatus;
      item.sprintId = nextSprintId;
      item.updatedAt = new Date().toISOString();
      if (typeof body.position === "number") item.position = body.position;
      if (body.beforeTaskId || body.afterTaskId) {
        const siblings = database.tasks
          .filter(
            (candidate) =>
              candidate.id !== item.id &&
              candidate.sprintId === item.sprintId &&
              candidate.status === item.status &&
              !candidate.deletedAt,
          )
          .sort((a, b) => a.position - b.position);
        const anchorId = body.beforeTaskId ?? body.afterTaskId;
        const anchorIndex = siblings.findIndex((candidate) => candidate.id === anchorId);
        const insertionIndex =
          anchorIndex < 0
            ? siblings.length
            : body.afterTaskId
              ? anchorIndex + 1
              : anchorIndex;
        const leftPosition =
          insertionIndex > 0 ? siblings[insertionIndex - 1].position : 0;
        const rightPosition =
          insertionIndex < siblings.length
            ? siblings[insertionIndex].position
            : leftPosition + 2000;
        if (rightPosition - leftPosition < 2) {
          siblings.splice(insertionIndex, 0, item);
          siblings.forEach((sibling, siblingIndex) => {
            sibling.position = (siblingIndex + 1) * 1000;
          });
        } else {
          item.position = Math.floor((leftPosition + rightPosition) / 2);
        }
      } else if (before.status !== item.status || before.sprintId !== item.sprintId) {
        const lastPosition = database.tasks
          .filter(
            (candidate) =>
              candidate.id !== item.id &&
              candidate.sprintId === item.sprintId &&
              candidate.status === item.status &&
              !candidate.deletedAt,
          )
          .reduce((maximum, candidate) => Math.max(maximum, candidate.position), 0);
        item.position = lastPosition + 1000;
      }
      appendActivity(
        database,
        item,
        user,
        before.status === item.status && before.position !== item.position
          ? "TASK_REORDERED"
          : "STATUS_CHANGED",
        before,
        { status: item.status, sprintId: item.sprintId, position: item.position },
      );
      updated = item;
    });
    const active = getDatabase().sprints.find((item) => item.status === "ACTIVE");
    const inProgressCount = active
      ? getDatabase().tasks.filter(
          (item) => item.sprintId === active.id && item.status === "IN_PROGRESS" && !item.deletedAt,
        ).length
      : 0;
    return ok(
      request,
      {
        id: updated!.id,
        code: updated!.code,
        status: updated!.status,
        sprintId: updated!.sprintId,
        position: updated!.position,
        updatedAt: updated!.updatedAt,
      },
      {
        warnings:
          active && inProgressCount > active.wipLimitInProgress
            ? ["WIP_LIMIT_EXCEEDED"]
            : [],
      },
    );
  }),
  http.patch("*/api/v1/tasks/:id", async ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const body = await parseJson<Record<string, unknown>>(request);
    const forbiddenFields = ["ownerId", "status", "position", "sprintId"];
    if (forbiddenFields.some((field) => field in body)) {
      return fail(
        request,
        400,
        "VALIDATION_ERROR",
        "Metadata updates cannot include ownerId, status, position, or sprintId.",
      );
    }
    const allowedFields = new Set([
      "title",
      "descriptionMd",
      "priority",
      "storyPoints",
      "dueDate",
      "assigneeId",
    ]);
    if (Object.keys(body).some((field) => !allowedFields.has(field))) {
      return fail(request, 400, "VALIDATION_ERROR", "Metadata update contains unsupported fields.");
    }
    const task = taskById(String(params.id));
    const error = taskError(request, task);
    if (error) return error;
    if (user.role === "VIEWER") {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "VIEWER cannot update tasks.");
    }
    if (!canEditTask(user, task!)) {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "Task ownership policy denied this action.");
    }
    const before = { title: task!.title, descriptionMd: task!.descriptionMd, priority: task!.priority };
    updateDatabase((database) => {
      const item = database.tasks.find((candidate) => candidate.id === task!.id)!;
      Object.assign(item, body, { updatedAt: new Date().toISOString() });
      appendActivity(database, item, user, "TASK_UPDATED", before, body);
    });
    return ok(request, taskView(taskById(task!.id)!));
  }),
  http.delete("*/api/v1/tasks/:id", ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const url = new URL(request.url);
    const task = taskById(String(params.id));
    if (!task) return fail(request, 404, "TASK_NOT_FOUND", "Task was not found.");
    if (
      getDatabase().sprints.find((item) => item.id === task.sprintId)?.status === "COMPLETED"
    ) {
      return fail(request, 409, "SPRINT_ALREADY_COMPLETED", "Completed sprints are read-only.");
    }
    if (url.searchParams.get("permanent") === "true") {
      if (user.role !== "OWNER") {
        return fail(request, 403, "FORBIDDEN_HARD_DELETE", "Only the OWNER can permanently delete tasks.");
      }
      updateDatabase((database) => {
        database.activities
          .filter((activity) => activity.taskId === task.id)
          .forEach((activity) => {
            activity.taskId = null;
          });
        const before = { code: task.code, deletedAt: task.deletedAt };
        database.tasks = database.tasks.filter((item) => item.id !== task.id);
        database.subtasks = database.subtasks.filter((item) => item.taskId !== task.id);
        database.activities.unshift({
          id: crypto.randomUUID(),
          taskId: null,
          taskCodeSnapshot: task.code,
          taskTitleSnapshot: task.title,
          actorId: user.id,
          actorNameSnapshot: user.name,
          action: "TASK_HARD_DELETED",
          beforeJson: before,
          afterJson: null,
          requestId: requestId(request),
          createdAt: new Date().toISOString(),
        });
      });
      return new HttpResponse(null, { status: 204, headers: responseHeaders(request) });
    }
    if (task.deletedAt) {
      return fail(request, 409, "TASK_ALREADY_DELETED", "Task has already been deleted.");
    }
    if (getDatabase().sprints.find((item) => item.id === task.sprintId)?.status === "COMPLETED") {
      return fail(request, 409, "SPRINT_ALREADY_COMPLETED", "Completed sprints are read-only.");
    }
    if (
      user.role === "VIEWER" ||
      (user.role === "MEMBER" && task.ownerId !== user.id)
    ) {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "Only the task owner or OWNER can delete it.");
    }
    const deletedAt = new Date().toISOString();
    updateDatabase((database) => {
      const item = database.tasks.find((candidate) => candidate.id === task.id)!;
      item.deletedAt = deletedAt;
      appendActivity(database, item, user, "TASK_SOFT_DELETED", null, { deletedAt });
    });
    return ok(request, { id: task.id, code: task.code, deletedAt });
  }),
  http.post("*/api/v1/tasks/:id/restore", ({ params, request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const task = taskById(String(params.id));
    if (!task) return fail(request, 404, "TASK_NOT_FOUND", "Task was not found.");
    if (!task.deletedAt) return fail(request, 409, "TASK_NOT_DELETED", "Task is not deleted.");
    const originalSprint = getDatabase().sprints.find((item) => item.id === task.sprintId);
    const restoredToBacklog = originalSprint?.status === "COMPLETED";
    updateDatabase((database) => {
      const item = database.tasks.find((candidate) => candidate.id === task.id)!;
      item.deletedAt = null;
      if (restoredToBacklog) {
        item.sprintId = null;
        item.status = "BACKLOG";
      }
      item.updatedAt = new Date().toISOString();
      appendActivity(database, item, user, "TASK_RESTORED", null, { restoredToBacklog });
    });
    return ok(
      request,
      taskView(taskById(task.id)!),
      { warnings: restoredToBacklog ? ["RESTORED_TO_BACKLOG_FROM_COMPLETED_SPRINT"] : [] },
    );
  }),
  http.post("*/api/v1/tasks/:taskId/labels/:labelId", ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const task = taskById(String(params.taskId));
    const error = taskError(request, task);
    if (error) return error;
    if (!canEditTask(user, task!)) {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "VIEWER cannot change task labels.");
    }
    const label = getDatabase().labels.find((item) => item.id === params.labelId);
    if (!label) return fail(request, 404, "LABEL_NOT_FOUND", "Label was not found.");
    if (task!.labelIds.includes(label.id)) return ok(request, taskView(task!));
    updateDatabase((database) => {
      const item = database.tasks.find((candidate) => candidate.id === task!.id)!;
      item.labelIds.push(label.id);
      appendActivity(database, item, user, "LABEL_ATTACHED", null, { labelId: label.id });
    });
    return ok(request, taskView(taskById(task!.id)!));
  }),
  http.delete("*/api/v1/tasks/:taskId/labels/:labelId", ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const task = taskById(String(params.taskId));
    const error = taskError(request, task);
    if (error) return error;
    if (!canEditTask(user, task!)) {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "VIEWER cannot change task labels.");
    }
    if (!getDatabase().labels.some((item) => item.id === params.labelId)) {
      return fail(request, 404, "LABEL_NOT_FOUND", "Label was not found.");
    }
    updateDatabase((database) => {
      const item = database.tasks.find((candidate) => candidate.id === task!.id)!;
      item.labelIds = item.labelIds.filter((labelId) => labelId !== params.labelId);
      appendActivity(database, item, user, "LABEL_DETACHED", { labelId: params.labelId }, null);
    });
    return ok(request, taskView(taskById(task!.id)!));
  }),
  http.post("*/api/v1/tasks/:taskId/subtasks", async ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const task = taskById(String(params.taskId));
    const error = taskError(request, task);
    if (error) return error;
    if (!canEditTask(user, task!)) {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "VIEWER cannot update subtasks.");
    }
    const body = await parseJson<{ title?: string }>(request);
    if (!body.title?.trim()) return fail(request, 400, "VALIDATION_ERROR", "Subtask title is required.");
    const existing = getDatabase().subtasks.filter((item) => item.taskId === task!.id);
    if (existing.length >= 20) {
      return fail(request, 422, "SUBTASK_LIMIT_EXCEEDED", "A task can have at most 20 subtasks.");
    }
    let created: Subtask | undefined;
    updateDatabase((database) => {
      created = {
        id: crypto.randomUUID(),
        taskId: task!.id,
        title: body.title!.trim(),
        isCompleted: false,
        position: (existing.length + 1) * 1000,
        createdAt: new Date().toISOString(),
      };
      database.subtasks.push(created);
      appendActivity(database, task!, user, "SUBTASK_ADDED", null, created);
    });
    return ok(request, created, undefined, 201);
  }),
  http.patch("*/api/v1/tasks/:taskId/subtasks/:subId", async ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const task = taskById(String(params.taskId));
    const error = taskError(request, task);
    if (error) return error;
    if (!canEditTask(user, task!)) {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "VIEWER cannot update subtasks.");
    }
    const subtask = getDatabase().subtasks.find(
      (item) => item.id === params.subId && item.taskId === task!.id,
    );
    if (!subtask) return fail(request, 404, "SUBTASK_NOT_FOUND", "Subtask was not found.");
    const body = await parseJson<Partial<Pick<Subtask, "title" | "isCompleted">>>(request);
    if (Object.keys(body).some((field) => !["title", "isCompleted"].includes(field))) {
      return fail(request, 400, "VALIDATION_ERROR", "Subtask update contains unsupported fields.");
    }
    const before = { title: subtask.title, isCompleted: subtask.isCompleted };
    updateDatabase((database) => {
      const item = database.subtasks.find((candidate) => candidate.id === params.subId)!;
      Object.assign(item, body);
      appendActivity(database, task!, user, "SUBTASK_UPDATED", before, body);
    });
    return ok(request, getDatabase().subtasks.find((item) => item.id === params.subId));
  }),
  http.delete("*/api/v1/tasks/:taskId/subtasks/:subId", ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const task = taskById(String(params.taskId));
    const error = taskError(request, task);
    if (error) return error;
    if (!canEditTask(user, task!)) {
      return fail(request, 403, "FORBIDDEN_RESOURCE", "VIEWER cannot update subtasks.");
    }
    const subtask = getDatabase().subtasks.find(
      (item) => item.id === params.subId && item.taskId === task!.id,
    );
    if (!subtask) return fail(request, 404, "SUBTASK_NOT_FOUND", "Subtask was not found.");
    updateDatabase((database) => {
      database.subtasks = database.subtasks.filter((item) => item.id !== params.subId);
      appendActivity(database, task!, user, "SUBTASK_DELETED", subtask, null);
    });
    return new HttpResponse(null, { status: 204, headers: responseHeaders(request) });
  }),
  http.get("*/api/v1/tasks/:id/activities", ({ params, request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const task = taskById(String(params.id));
    if (!task) return fail(request, 404, "TASK_NOT_FOUND", "Task was not found.");
    const url = new URL(request.url);
    const pageResult = paginated(
      getDatabase().activities.filter((item) => item.taskCodeSnapshot === task.code),
      url,
      20,
    );
    return ok(request, pageResult.rows, pageResult.meta);
  }),
  http.get("*/api/v1/activities", ({ request }) => {
    const user = requireSession(request);
    if (user instanceof Response) return user;
    const url = new URL(request.url);
    let activities = [...getDatabase().activities];
    const taskCode = url.searchParams.get("taskCode");
    const taskId = url.searchParams.get("taskId");
    const actorId = url.searchParams.get("actorId");
    const action = url.searchParams.get("action");
    if (taskCode) activities = activities.filter((item) => item.taskCodeSnapshot === taskCode);
    if (taskId) activities = activities.filter((item) => item.taskId === taskId);
    if (actorId) activities = activities.filter((item) => item.actorId === actorId);
    if (action) activities = activities.filter((item) => item.action === action);
    const pageResult = paginated(activities, url, 20);
    return ok(request, pageResult.rows, pageResult.meta);
  }),
  http.post("*/api/v1/demo/reset", ({ request }) => {
    const user = requireOwner(request);
    if (user instanceof Response) return user;
    const current = getDatabase();
    const sequenceFromTasks = current.tasks.reduce(
      (maximum, task) => Math.max(maximum, Number(task.code.match(/TSK-(\d+)$/)?.[1] ?? 0)),
      0,
    );
    const sequenceFromActivity = current.activities.reduce(
      (maximum, activity) =>
        Math.max(
          maximum,
          Number(activity.taskCodeSnapshot.match(/TSK-(\d+)$/)?.[1] ?? 0),
        ),
      0,
    );
    const reset = createSeedDatabase();
    reset.session = current.session;
    reset.taskCodeSequence = Math.max(114, sequenceFromTasks, sequenceFromActivity);
    replaceDatabase(reset);
    return ok(request, reset);
  }),
  http.post("*/api/v1/auth/sign-in/email", async ({ request }) => {
    const body = await parseJson<{ email?: string; password?: string }>(request);
    const database = getDatabase();
    const user = database.users.find((item) => item.email === body.email);
    if (!user || !body.password || !(await matchesPassword(user.id, body.password))) {
      return fail(request, 401, "AUTH_UNAUTHORIZED", "Invalid email or password.");
    }
    const token = `mock-${user.role.toLowerCase()}-${crypto.randomUUID()}`;
    updateDatabase((current) => {
      current.session = { userId: user.id, token };
    });
    return native(
      request,
      { user, session: { token } },
      200,
      { "set-auth-token": token },
    );
  }),
  http.get("*/api/v1/auth/get-session", ({ request }) => {
    const database = getDatabase();
    const user = database.users.find((item) => item.id === database.session?.userId);
    if (!user) return native(request, null);
    return native(request, {
      user,
      session: { token: database.session?.token },
    });
  }),
  http.post("*/api/v1/auth/sign-out", ({ request }) => {
    updateDatabase((database) => {
      database.session = null;
    });
    return native(request, { success: true });
  }),
  http.post("*/api/v1/auth/sign-up/email", async ({ request }) => {
    const body = await parseJson<{ name?: string; email?: string; password?: string }>(request);
    if (!body.name?.trim() || !body.email?.includes("@")) {
      return fail(request, 400, "VALIDATION_ERROR", "Provide a name and valid email address.");
    }
    if (getDatabase().users.some((item) => item.email === body.email)) {
      return fail(request, 400, "VALIDATION_ERROR", "Email address is already registered.");
    }
    if (!body.password || body.password.length < 8) {
      return fail(request, 400, "VALIDATION_ERROR", "Use at least 8 characters.");
    }
    const id = crypto.randomUUID();
    await savePassword(id, body.password);
    let created: User | undefined;
    updateDatabase((database) => {
      created = {
        id,
        name: body.name!.trim(),
        email: body.email!,
        role: "VIEWER" as UserRole,
        image: null,
      };
      database.users.push(created);
    });
    return native(request, { user: created }, 201);
  }),
];
