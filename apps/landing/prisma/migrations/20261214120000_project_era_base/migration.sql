-- Era Points count only the minutes approved in the current Era (lib/platform/era-points.ts eraBaseForApproval).
ALTER TABLE "Project"
  ADD COLUMN "eraBaseMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "eraBaseStartedAt" TIMESTAMP(3);
