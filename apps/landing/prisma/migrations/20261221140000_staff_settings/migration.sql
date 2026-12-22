-- CreateTable
CREATE TABLE "StaffSetting" (
    "personId" TEXT NOT NULL,
    "settings" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffSetting_pkey" PRIMARY KEY ("personId")
);
