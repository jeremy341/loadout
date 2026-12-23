-- Staff can remove an idea from the builders' board and restore it. The row stays.
ALTER TABLE "Idea" ADD COLUMN "removedAt" TIMESTAMP(3), ADD COLUMN "removedBy" TEXT, ADD COLUMN "removeReason" TEXT;
