export type UserRole = "OWNER" | "MEMBER" | "VIEWER";
export type SprintStatus = "PLANNED" | "ACTIVE" | "COMPLETED";
export type TaskStatus =
  | "BACKLOG"
  | "TODO"
  | "IN_PROGRESS"
  | "IN_REVIEW"
  | "DONE";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  image: string | null;
}

export interface Sprint {
  id: string;
  name: string;
  goal: string;
  status: SprintStatus;
  wipLimitInProgress: number;
  startDate: string;
  endDate: string;
}

export interface Label {
  id: string;
  name: string;
  colorHex: string;
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  isCompleted: boolean;
  position: number;
  createdAt: string;
}

export interface Task {
  id: string;
  code: string;
  title: string;
  descriptionMd: string;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  storyPoints: number;
  dueDate: string | null;
  sprintId: string | null;
  ownerId: string;
  assigneeId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  labelIds: string[];
}

export interface Activity {
  id: string;
  taskId: string | null;
  taskCodeSnapshot: string;
  taskTitleSnapshot: string;
  actorId: string | null;
  actorNameSnapshot: string;
  action: string;
  beforeJson: unknown;
  afterJson: unknown;
  requestId: string;
  createdAt: string;
}

export interface SandboxDatabase {
  users: User[];
  sprints: Sprint[];
  labels: Label[];
  tasks: Task[];
  subtasks: Subtask[];
  activities: Activity[];
  session: { userId: string; token: string } | null;
  taskCodeSequence: number;
}

export interface Envelope<T> {
  data: T;
  requestId: string;
  meta?: {
    page?: number;
    limit?: number;
    totalItems?: number;
    totalPages?: number;
    warnings?: string[];
  };
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    statusCode: number;
    requestId?: string;
    details?: unknown;
  };
}

export interface InspectorExchange {
  id: string;
  method: string;
  path: string;
  url: string;
  status: number;
  latencyMs: number;
  requestId: string;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  requestBody: unknown;
  responseBody: unknown;
  isMock: boolean;
  pipeline: string[] | null;
  errorCode: string | null;
}
