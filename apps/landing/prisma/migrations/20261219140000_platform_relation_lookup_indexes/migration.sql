CREATE INDEX "Block_blockedId_idx" ON "Block"("blockedId");
CREATE INDEX "ErasureRequest_personId_status_idx" ON "ErasureRequest"("personId", "status");
CREATE INDEX "IdeaCollabApplication_personId_status_idx" ON "IdeaCollabApplication"("personId", "status");
CREATE INDEX "ProjectCollaborator_personId_status_createdAt_idx" ON "ProjectCollaborator"("personId", "status", "createdAt");
CREATE INDEX "Impersonation_actorId_endedAt_idx" ON "Impersonation"("actorId", "endedAt");
