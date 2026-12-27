-- Unsent verdict notes of real ships, so a reviewer finds them on another device.
CREATE TABLE "ReviewDraft" (
    "projectId" TEXT NOT NULL,
    "byId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "data" JSONB NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReviewDraft_pkey" PRIMARY KEY ("projectId")
);
ALTER TABLE "ReviewDraft" ADD CONSTRAINT "ReviewDraft_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
