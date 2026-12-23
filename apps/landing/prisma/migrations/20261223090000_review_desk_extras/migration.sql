-- Review desk extras: the Flagship mark, the second-pass checklist and the per-project submission extension. Additive only.
ALTER TABLE "Project" ADD COLUMN "flagshipAt" TIMESTAMP(3);
ALTER TABLE "Project" ADD COLUMN "flagshipBy" TEXT;
ALTER TABLE "Project" ADD COLUMN "secondPassChecks" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Project" ADD COLUMN "deadlineExtendedUntil" TIMESTAMP(3);
