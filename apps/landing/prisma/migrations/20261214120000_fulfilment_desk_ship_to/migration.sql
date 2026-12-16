-- The fulfilment desk's shipping address from Hack Club Auth (lib/platform/ship-to.ts). Additive and nullable: existing rows keep
-- no address and render as "address not available".
ALTER TABLE "Session" ADD COLUMN "shipTo" TEXT;
ALTER TABLE "ShopOrder" ADD COLUMN "shipTo" TEXT;
