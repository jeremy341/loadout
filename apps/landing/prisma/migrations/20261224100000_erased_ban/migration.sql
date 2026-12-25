-- What account erasure keeps of a banned account: a keyed hash of the Hack Club Auth id and the tombstone holding the ban.
CREATE TABLE "ErasedBan" (
    "identityHash" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ErasedBan_pkey" PRIMARY KEY ("identityHash")
);

CREATE INDEX "ErasedBan_personId_idx" ON "ErasedBan"("personId");
