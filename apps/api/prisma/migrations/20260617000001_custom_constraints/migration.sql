CREATE SEQUENCE IF NOT EXISTS task_code_seq START 101 INCREMENT 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sprints_single_active
  ON sprints (status)
  WHERE status = 'ACTIVE';

ALTER TABLE tasks
  ADD CONSTRAINT chk_tasks_backlog_sprint
  CHECK (
    (status = 'BACKLOG' AND sprint_id IS NULL)
    OR (status <> 'BACKLOG' AND sprint_id IS NOT NULL)
  );

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_desc
  ON task_activity_logs (created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_labels_name_lower
  ON labels (LOWER(name));
