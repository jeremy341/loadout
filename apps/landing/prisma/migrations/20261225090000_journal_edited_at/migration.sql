-- When the builder last edited a journal entry. Null until they do; a review decision never sets it.
ALTER TABLE "JournalEntry" ADD COLUMN "editedAt" TIMESTAMP(3);
