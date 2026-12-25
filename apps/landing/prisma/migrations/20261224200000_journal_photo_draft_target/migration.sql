-- A photo added while editing an entry remembers that entry until Save puts it there.
ALTER TABLE "JournalMedia" ADD COLUMN "draftForEntryId" TEXT;
