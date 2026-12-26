-- The review desk reads audit rows by the thing they are about and by action. Every claim heartbeat adds a row, so without
-- these each read scans the whole history.
CREATE INDEX "AuditEvent_targetType_targetId_idx" ON "AuditEvent"("targetType", "targetId");
CREATE INDEX "AuditEvent_targetType_action_idx" ON "AuditEvent"("targetType", "action");

-- A ship's pay and a project's credit are summed by project.
CREATE INDEX "LedgerEntry_projectId_idx" ON "LedgerEntry"("projectId");
