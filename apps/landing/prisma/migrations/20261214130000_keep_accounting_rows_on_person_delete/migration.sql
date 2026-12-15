-- Accounting and order rows are kept when an account is erased (docs/development/erasure-inventory.md): erasure keeps the Person as
-- a tombstone and never deletes it. These five foreign keys cascaded, so a hard delete of a Person (or of a Fulfiller) would have
-- removed ledger, order, requisition, fulfiller and commitment history silently. RESTRICT refuses such a delete instead. Only the
-- delete action changes: no row, column or data is touched, and ON UPDATE CASCADE stays.
ALTER TABLE "LedgerEntry" DROP CONSTRAINT "LedgerEntry_personId_fkey";
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ShopOrder" DROP CONSTRAINT "ShopOrder_personId_fkey";
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RequisitionUse" DROP CONSTRAINT "RequisitionUse_personId_fkey";
ALTER TABLE "RequisitionUse" ADD CONSTRAINT "RequisitionUse_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Fulfiller" DROP CONSTRAINT "Fulfiller_personId_fkey";
ALTER TABLE "Fulfiller" ADD CONSTRAINT "Fulfiller_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FulfillmentCommitment" DROP CONSTRAINT "FulfillmentCommitment_fulfillerId_fkey";
ALTER TABLE "FulfillmentCommitment" ADD CONSTRAINT "FulfillmentCommitment_fulfillerId_fkey" FOREIGN KEY ("fulfillerId") REFERENCES "Fulfiller"("personId") ON DELETE RESTRICT ON UPDATE CASCADE;
