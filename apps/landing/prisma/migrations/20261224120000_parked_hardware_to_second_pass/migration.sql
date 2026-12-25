-- Hardware ships are never sent to Telescreen, so one parked at fraud-review by a first pass given before approvals went straight to
-- the second pass would wait for a score forever. Move it on. Its first-pass record and pending Ore stay as they are.
UPDATE "Project" SET "status" = 'second-pass', "statusChangedAt" = (now() AT TIME ZONE 'UTC') WHERE "status" = 'fraud-review' AND "track" = 'Hardware';
