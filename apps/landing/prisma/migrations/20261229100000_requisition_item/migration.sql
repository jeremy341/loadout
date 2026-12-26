-- The item a Field Requisition went on and the Ore it took off. Both are null on earlier rows; a Custom Order has no shop item.
ALTER TABLE "RequisitionUse" ADD COLUMN "itemId" TEXT, ADD COLUMN "savedOre" INTEGER;
ALTER TABLE "RequisitionUse" ADD CONSTRAINT "RequisitionUse_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShopItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
