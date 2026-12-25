-- The part of a verdict's lowered "Credited hours" total that this entry carries, so progress takes the cut from each author in
-- proportion instead of all from the builder. 0 for every entry approved before.
ALTER TABLE "JournalEntry" ADD COLUMN "totalCutMinutes" INTEGER NOT NULL DEFAULT 0;
