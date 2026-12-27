-- Additive only. The plain "birthday" column stays: SQL has no key to seal it with, so the app seals each value at the person's next
-- sign-in and clears the plain one then.
ALTER TABLE "Person" ADD COLUMN "sealedBirthday" TEXT;
ALTER TABLE "Person" ADD COLUMN "sealedAddress" TEXT;

CREATE TABLE "AirtableSubmission" (
    "projectId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "recordId" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AirtableSubmission_pkey" PRIMARY KEY ("projectId","personId","cycle")
);

CREATE INDEX "AirtableSubmission_personId_idx" ON "AirtableSubmission"("personId");
