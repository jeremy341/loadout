-- CreateTable
CREATE TABLE "BotFact" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "addedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotFact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotMemoryConsent" (
    "slackId" TEXT NOT NULL,
    "optedIn" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BotMemoryConsent_pkey" PRIMARY KEY ("slackId")
);

-- CreateTable
CREATE TABLE "BotMemoryFact" (
    "id" TEXT NOT NULL,
    "slackId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sourceTs" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BotMemoryFact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotStyleNote" (
    "id" TEXT NOT NULL,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BotStyleNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotStyleOptOut" (
    "slackId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotStyleOptOut_pkey" PRIMARY KEY ("slackId")
);

-- CreateTable
CREATE TABLE "BotChannelSummary" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "bullets" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotChannelSummary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BotMemoryFact_slackId_createdAt_idx" ON "BotMemoryFact"("slackId", "createdAt");

-- CreateIndex
CREATE INDEX "BotMemoryFact_updatedAt_idx" ON "BotMemoryFact"("updatedAt");

-- CreateIndex
CREATE INDEX "BotChannelSummary_day_idx" ON "BotChannelSummary"("day");

-- CreateIndex
CREATE UNIQUE INDEX "BotChannelSummary_channelId_day_key" ON "BotChannelSummary"("channelId", "day");
