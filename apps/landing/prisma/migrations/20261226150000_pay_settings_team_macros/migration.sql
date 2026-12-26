CREATE TABLE "PaySetting" (
  "id" TEXT NOT NULL DEFAULT 'pay',
  "settings" JSONB NOT NULL,
  "updatedById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaySetting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TeamMacro" (
  "id" TEXT NOT NULL,
  "trigger" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TeamMacro_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TeamMacro_trigger_key" ON "TeamMacro"("trigger");
