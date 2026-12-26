-- AlterTable
ALTER TABLE "CommunityGoal" ADD COLUMN "metric" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN "track" TEXT,
ADD COLUMN "startsAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CommunityGoalLevel" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "reward" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityGoalLevel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CommunityGoalLevel_goalId_threshold_key" ON "CommunityGoalLevel"("goalId", "threshold");

-- AddForeignKey
ALTER TABLE "CommunityGoalLevel" ADD CONSTRAINT "CommunityGoalLevel_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "CommunityGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
