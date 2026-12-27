-- The Airbridge checks are kept per Airtable submission record. The table is a cache that nothing wrote before now.
DELETE FROM "AirbridgePreviewCheck";
ALTER TABLE "AirbridgePreviewCheck" DROP CONSTRAINT "AirbridgePreviewCheck_pkey";
ALTER TABLE "AirbridgePreviewCheck" ADD COLUMN "recordId" TEXT NOT NULL;
ALTER TABLE "AirbridgePreviewCheck" ADD CONSTRAINT "AirbridgePreviewCheck_pkey" PRIMARY KEY ("recordId");
