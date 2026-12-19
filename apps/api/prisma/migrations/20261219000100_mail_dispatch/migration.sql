BEGIN;
ALTER TABLE "bug_reports"
    ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "provider_id" TEXT;
CREATE INDEX "bug_reports_state_next_attempt_at_idx"
    ON "bug_reports"("state", "next_attempt_at");
COMMIT;
