ALTER TABLE "ShopOrder" ADD COLUMN "requestKey" TEXT;

CREATE UNIQUE INDEX "ShopOrder_personId_requestKey_key" ON "ShopOrder"("personId", "requestKey");
