BEGIN;
CREATE FUNCTION taskflow_scope() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('app.workspace_id',true),'')::uuid, '00000000-0000-4000-8000-000000000001'::uuid)
$$;
-- DropIndex
DROP INDEX "tasks_code_key";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "time_zone" TEXT;

-- AlterTable
ALTER TABLE "sprints" ADD COLUMN     "archived_at" TIMESTAMP(3),
ADD COLUMN     "workspace_id" UUID NOT NULL DEFAULT taskflow_scope();

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "workspace_id" UUID NOT NULL DEFAULT taskflow_scope();

-- AlterTable
ALTER TABLE "labels" ADD COLUMN     "workspace_id" UUID NOT NULL DEFAULT taskflow_scope();

-- AlterTable
ALTER TABLE "task_activity_logs" ADD COLUMN     "workspace_id" UUID NOT NULL DEFAULT taskflow_scope();

-- CreateTable
CREATE TABLE "workspaces" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "image" TEXT,
    "time_zone" TEXT NOT NULL,
    "code_hash" TEXT,
    "code_enabled" BOOLEAN NOT NULL DEFAULT false,
    "counter" INTEGER NOT NULL DEFAULT 100,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'VIEWER',
    "suspended" BOOLEAN NOT NULL DEFAULT false,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("workspace_id","user_id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "user_role" NOT NULL,
    "digest" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "personal_tasks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT '',
    "status" "task_status" NOT NULL DEFAULT 'TODO',
    "priority" "task_priority" NOT NULL DEFAULT 'MEDIUM',
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "due_date" TIMESTAMP(3),
    "remind" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "personal_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logbooks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "workspace_id" UUID,
    "day" TEXT NOT NULL,
    "accomplishments" TEXT NOT NULL,
    "blockers" TEXT NOT NULL,
    "plans" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "task_ids" UUID[],
    "submitted" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "revisions" JSONB NOT NULL DEFAULT '[]',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "logbooks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "workspace_id" UUID,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dedupe" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "dismissed" BOOLEAN NOT NULL DEFAULT false,
    "push_state" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preferences" (
    "user_id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "settings" JSONB NOT NULL,

    CONSTRAINT "preferences_pkey" PRIMARY KEY ("user_id","scope")
);

-- CreateTable
CREATE TABLE "push_devices" (
    "endpoint" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "keys" JSONB NOT NULL,

    CONSTRAINT "push_devices_pkey" PRIMARY KEY ("endpoint")
);

-- CreateTable
CREATE TABLE "bug_reports" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "details" JSONB NOT NULL,
    "digest" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bug_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "workspace_id" UUID,
    "action" TEXT NOT NULL,
    "subject" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspaces_code_hash_key" ON "workspaces"("code_hash");

-- CreateIndex
CREATE INDEX "memberships_user_id_idx" ON "memberships"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_digest_key" ON "invitations"("digest");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_workspace_id_email_key" ON "invitations"("workspace_id", "email");

-- CreateIndex
CREATE INDEX "personal_tasks_user_id_deleted_at_due_date_idx" ON "personal_tasks"("user_id", "deleted_at", "due_date");

-- CreateIndex
CREATE INDEX "logbooks_workspace_id_day_idx" ON "logbooks"("workspace_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "logbooks_user_id_workspace_id_day_key" ON "logbooks"("user_id", "workspace_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupe_key" ON "notifications"("dedupe");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "bug_reports_digest_key" ON "bug_reports"("digest");

-- CreateIndex
CREATE INDEX "audit_events_workspace_id_created_at_idx" ON "audit_events"("workspace_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_workspace_id_code_key" ON "tasks"("workspace_id", "code");

-- Existing users shared one board. Never guess ownership in an ambiguous database.
DO $$ BEGIN
 IF EXISTS(SELECT FROM users WHERE role='OWNER') OR EXISTS(SELECT FROM tasks) OR EXISTS(SELECT FROM sprints) OR EXISTS(SELECT FROM labels) OR EXISTS(SELECT FROM task_activity_logs) THEN
   IF (SELECT count(*) FROM users WHERE role='OWNER') <> 1 THEN
     RAISE EXCEPTION 'Select a single owner for the existing board before migrating';
   END IF;
   INSERT INTO workspaces(id,name,time_zone,counter) SELECT taskflow_scope(),'Original workspace','Asia/Jakarta', greatest(100,(SELECT last_value FROM task_code_seq),max(substring(code from '^TSK-([0-9]+)$')::integer)) FROM tasks;
   INSERT INTO memberships(workspace_id,user_id,role) SELECT taskflow_scope(),id,role FROM users;
 END IF;
END $$;
-- AddForeignKey
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "labels" ADD CONSTRAINT "labels_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_activity_logs" ADD CONSTRAINT "task_activity_logs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal_tasks" ADD CONSTRAINT "personal_tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "logbooks" ADD CONSTRAINT "logbooks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "logbooks" ADD CONSTRAINT "logbooks_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preferences" ADD CONSTRAINT "preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bug_reports" ADD CONSTRAINT "bug_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DROP INDEX uq_sprints_single_active;
DROP INDEX uq_labels_name_lower;
CREATE UNIQUE INDEX uq_sprints_single_active ON sprints(workspace_id) WHERE status='ACTIVE' AND archived_at IS NULL;
CREATE UNIQUE INDEX uq_labels_name_lower ON labels(workspace_id,lower(name));
CREATE UNIQUE INDEX uq_owner ON memberships(workspace_id) WHERE role='OWNER';
ALTER TABLE memberships ADD CHECK (role<>'OWNER' OR NOT suspended);
CREATE UNIQUE INDEX uq_private_day ON logbooks(user_id,day) WHERE workspace_id IS NULL;
ALTER TABLE sprints ADD UNIQUE(workspace_id,id);
ALTER TABLE tasks ADD FOREIGN KEY(workspace_id,sprint_id) REFERENCES sprints(workspace_id,id) DEFERRABLE INITIALLY DEFERRED;

-- SET LOCAL ROLE prevents the application connection's table-owner privileges
-- from bypassing isolation. A pooled connection resets both settings on commit.
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='taskflow_tenant') THEN
 CREATE ROLE taskflow_tenant NOLOGIN NOBYPASSRLS;
 END IF;
END $$;
GRANT taskflow_tenant TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO taskflow_tenant;
GRANT SELECT ON users,memberships,workspaces TO taskflow_tenant;
GRANT UPDATE(counter) ON workspaces TO taskflow_tenant;
GRANT SELECT,INSERT,UPDATE,DELETE ON tasks,sprints,labels,task_labels,subtasks,task_activity_logs,personal_tasks,logbooks TO taskflow_tenant;
CREATE FUNCTION taskflow_actor() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('app.user_id',true),'')::uuid
$$;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
CREATE POLICY membership_scope ON memberships TO taskflow_tenant USING (workspace_id=taskflow_scope() AND NOT suspended);
CREATE FUNCTION taskflow_member() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM memberships WHERE user_id=taskflow_actor() AND workspace_id=taskflow_scope() AND NOT suspended)
$$;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON tasks TO taskflow_tenant USING (workspace_id=taskflow_scope() AND taskflow_member());
ALTER TABLE sprints ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON sprints TO taskflow_tenant USING (workspace_id=taskflow_scope() AND taskflow_member());
ALTER TABLE labels ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON labels TO taskflow_tenant USING (workspace_id=taskflow_scope() AND taskflow_member());
ALTER TABLE task_activity_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON task_activity_logs TO taskflow_tenant USING (workspace_id=taskflow_scope() AND taskflow_member());
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON workspaces TO taskflow_tenant USING (id=taskflow_scope() AND taskflow_member());
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_scope ON users TO taskflow_tenant USING (id=taskflow_actor() OR (taskflow_member() AND EXISTS(SELECT FROM memberships WHERE user_id=users.id)));
ALTER TABLE task_labels ENABLE ROW LEVEL SECURITY;
CREATE POLICY task_labels_scope ON task_labels TO taskflow_tenant USING (EXISTS(SELECT FROM tasks WHERE id=task_id) AND EXISTS(SELECT FROM labels WHERE id=label_id));
ALTER TABLE subtasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY subtasks_scope ON subtasks TO taskflow_tenant USING (EXISTS(SELECT FROM tasks WHERE id=task_id));
ALTER TABLE personal_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal_scope ON personal_tasks TO taskflow_tenant USING (user_id=taskflow_actor());
ALTER TABLE logbooks ENABLE ROW LEVEL SECURITY;
CREATE POLICY journal_scope ON logbooks TO taskflow_tenant USING (
 (workspace_id IS NULL AND user_id=taskflow_actor()) OR
 (workspace_id=taskflow_scope() AND taskflow_member() AND
 (user_id=taskflow_actor() OR (submitted AND EXISTS(SELECT FROM memberships WHERE role='OWNER' AND user_id=taskflow_actor()))))
) WITH CHECK (user_id=taskflow_actor() AND (workspace_id IS NULL OR (workspace_id=taskflow_scope() AND taskflow_member())));
COMMIT;
