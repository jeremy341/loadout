-- Staff pay (reviewing and fulfilment) is counted in tenths of an Ore. Additive only, so the previous release keeps working
-- against this schema: "amountOre" stays, and a row written without tenths gets them from it.

ALTER TABLE "ReviewPayout" ALTER COLUMN "amountOre" SET DEFAULT 0;
ALTER TABLE "ReviewPayout" ADD COLUMN "amountTenths" INTEGER;
UPDATE "ReviewPayout" SET "amountTenths" = "amountOre" * 10;

CREATE FUNCTION "review_payout_tenths"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."amountTenths" IS NULL THEN
    NEW."amountTenths" := NEW."amountOre" * 10;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "review_payout_tenths" BEFORE INSERT ON "ReviewPayout" FOR EACH ROW EXECUTE FUNCTION "review_payout_tenths"();

-- A ledger row reads ("amountOre" * 10 + "partTenths") / 10. "amountOre" stays the whole Ore that can be spent.
ALTER TABLE "LedgerEntry" ADD COLUMN "partTenths" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "StaffPay" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "amountTenths" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffPay_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StaffPay_personId_idx" ON "StaffPay"("personId");

-- Fulfilment pay that already reached a ledger, so a fulfiller's history stays complete. Whole Ore, so nothing carries over.
INSERT INTO "StaffPay" ("id", "personId", "source", "amountTenths", "reason", "createdAt")
SELECT 'ledger-' || "id", "personId", 'fulfilment', "amountOre" * 10, "reason", "createdAt"
FROM "LedgerEntry"
WHERE "status" = 'confirmed'
  AND ("kind" = 'fulfilment_payout' OR ("kind" = 'adjustment' AND "reason" LIKE 'Shipment of % undone'));
