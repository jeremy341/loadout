-- Pixl's archive, reject and send back to review. archivedAt and rejectedAt are flags beside status. revertedAt puts a sent-back
-- ship at the front of the first-pass queue until it gets a verdict.
ALTER TABLE "Project" ADD COLUMN "archivedAt" TIMESTAMP(3),
ADD COLUMN "rejectedAt" TIMESTAMP(3),
ADD COLUMN "rejectReason" TEXT,
ADD COLUMN "rejectBy" TEXT,
ADD COLUMN "revertedAt" TIMESTAMP(3);
