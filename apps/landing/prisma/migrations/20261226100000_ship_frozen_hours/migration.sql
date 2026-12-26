-- AlterTable
ALTER TABLE "Project" ADD COLUMN "hoursFrozenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ShipHoursDay" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "hackatimeName" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "seconds" INTEGER NOT NULL,

    CONSTRAINT "ShipHoursDay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShipHoursDay_projectId_personId_hackatimeName_day_key" ON "ShipHoursDay"("projectId", "personId", "hackatimeName", "day");

-- CreateIndex
CREATE INDEX "ShipHoursDay_personId_idx" ON "ShipHoursDay"("personId");

-- AddForeignKey
ALTER TABLE "ShipHoursDay" ADD CONSTRAINT "ShipHoursDay_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipHoursDay" ADD CONSTRAINT "ShipHoursDay_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
