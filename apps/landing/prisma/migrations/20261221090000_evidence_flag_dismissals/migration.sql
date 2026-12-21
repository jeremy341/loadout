-- A reviewer's dismissal of one evidence flag on one ship (lib/platform/fraud/evidence-flags-data.ts).
CREATE TABLE "EvidenceFlagDismissal" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "dismissedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvidenceFlagDismissal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EvidenceFlagDismissal_projectId_key_key" ON "EvidenceFlagDismissal"("projectId", "key");

ALTER TABLE "EvidenceFlagDismissal" ADD CONSTRAINT "EvidenceFlagDismissal_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
