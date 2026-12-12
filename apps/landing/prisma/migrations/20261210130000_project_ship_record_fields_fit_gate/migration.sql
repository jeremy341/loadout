ALTER TABLE "Project"
  ADD COLUMN "capabilityStatement" TEXT,
  ADD COLUMN "openSourceLicense" TEXT,
  ADD COLUMN "researchMode" BOOLEAN,
  ADD COLUMN "fitGateOutcome" TEXT,
  ADD COLUMN "fitGateAt" TIMESTAMP(3),
  ADD COLUMN "aiUseCategories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "aiEstimatedPercent" INTEGER,
  ADD COLUMN "aiGeneratedDescription" TEXT;
