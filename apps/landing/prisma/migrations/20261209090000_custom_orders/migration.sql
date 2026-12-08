CREATE TABLE "CustomOrder" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "itemName" TEXT,
    "supplierUrl" TEXT,
    "specifications" TEXT,
    "technicalUse" TEXT,
    "projectUrl" TEXT,
    "country" TEXT,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "currentQuoteId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CustomOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomOrderQuote" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "exactItem" TEXT NOT NULL,
    "baseOre" INTEGER NOT NULL,
    "tracks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "discountPercent" DOUBLE PRECISION NOT NULL,
    "priceWithoutRequisitionOre" INTEGER NOT NULL,
    "requisitionEligible" BOOLEAN NOT NULL DEFAULT false,
    "priceWithRequisitionOre" INTEGER NOT NULL,
    "discountNote" TEXT NOT NULL,
    "requisitionNote" TEXT NOT NULL,
    "deliveryTerms" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomOrderQuote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomOrderEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "note" TEXT,
    "quoteVersion" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomOrderEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomOrderAcceptance" (
    "id" TEXT NOT NULL,
    "customOrderId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "totalOre" INTEGER NOT NULL,
    "requisitionTrack" TEXT,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomOrderAcceptance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomOrderAcceptance_customOrderId_key" ON "CustomOrderAcceptance"("customOrderId");
CREATE UNIQUE INDEX "CustomOrderAcceptance_quoteId_key" ON "CustomOrderAcceptance"("quoteId");
CREATE UNIQUE INDEX "CustomOrder_currentQuoteId_key" ON "CustomOrder"("currentQuoteId");
CREATE INDEX "CustomOrder_personId_status_createdAt_idx" ON "CustomOrder"("personId", "status", "createdAt");
CREATE INDEX "CustomOrder_status_createdAt_idx" ON "CustomOrder"("status", "createdAt");
CREATE UNIQUE INDEX "CustomOrderQuote_orderId_version_key" ON "CustomOrderQuote"("orderId", "version");
CREATE INDEX "CustomOrderQuote_orderId_createdAt_idx" ON "CustomOrderQuote"("orderId", "createdAt");
CREATE INDEX "CustomOrderEvent_orderId_createdAt_idx" ON "CustomOrderEvent"("orderId", "createdAt");
CREATE INDEX "CustomOrderAcceptance_personId_acceptedAt_idx" ON "CustomOrderAcceptance"("personId", "acceptedAt");

ALTER TABLE "CustomOrderQuote" ADD CONSTRAINT "CustomOrderQuote_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "CustomOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomOrderEvent" ADD CONSTRAINT "CustomOrderEvent_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "CustomOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomOrderAcceptance" ADD CONSTRAINT "CustomOrderAcceptance_customOrderId_fkey"
    FOREIGN KEY ("customOrderId") REFERENCES "CustomOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomOrderAcceptance" ADD CONSTRAINT "CustomOrderAcceptance_quoteId_fkey"
    FOREIGN KEY ("quoteId") REFERENCES "CustomOrderQuote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomOrder" ADD CONSTRAINT "CustomOrder_currentQuoteId_fkey"
    FOREIGN KEY ("currentQuoteId") REFERENCES "CustomOrderQuote"("id") ON DELETE SET NULL ON UPDATE CASCADE;
