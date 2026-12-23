-- Additive only: staff-managed shop items, no-parcel delivery, buyer notes, cancel reasons and Custom Order fulfilment.
ALTER TABLE "ShopItem" ADD COLUMN "delivery" TEXT NOT NULL DEFAULT 'parcel',
ADD COLUMN "reservedForId" TEXT,
ADD COLUMN "editedAt" TIMESTAMP(3),
ADD COLUMN "deletedAt" TIMESTAMP(3);

ALTER TABLE "ShopOrder" ADD COLUMN "note" TEXT,
ADD COLUMN "cancelReason" TEXT,
ADD COLUMN "deliveryCode" TEXT;

ALTER TABLE "CustomOrder" ADD COLUMN "claimedById" TEXT,
ADD COLUMN "orderedAt" TIMESTAMP(3),
ADD COLUMN "shippedAt" TIMESTAMP(3),
ADD COLUMN "deliveredAt" TIMESTAMP(3),
ADD COLUMN "trackingNumber" TEXT,
ADD COLUMN "carrier" TEXT,
ADD COLUMN "shipTo" TEXT;

-- Existing rows for the catalogue's grants, credits, licences and registrations have nothing to post.
UPDATE "ShopItem" SET "delivery" = 'digital' WHERE "id" IN (
  'conference-grant', 'book-grant', 'domain', 'api-credits', 'pico-8', 'aseprite', 'ide-license', 'apple-developer', 'google-play',
  'vps-year', 'hosting-grant', 'server-grant', 'cloud-db-credits', 'hdd-grant', 'gpu-cloud-credits', 'cpu-cloud-credits',
  'pc-upgrade-grant', 'laptop-grant', 'thinkpad-refurb', 'mac-grant', 'pcb-grant', 'pcba-grant', 'parts-grant'
);
