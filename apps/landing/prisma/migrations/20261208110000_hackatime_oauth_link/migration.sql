ALTER TABLE "HackatimeLink"
ADD COLUMN "accessTokenEncrypted" TEXT,
ADD COLUMN "refreshTokenEncrypted" TEXT,
ADD COLUMN "tokenExpiresAt" TIMESTAMP(3),
ADD COLUMN "consentedAt" TIMESTAMP(3),
ADD COLUMN "consentVersion" TEXT;

CREATE TABLE "HackatimeOAuthAttempt" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "stateHash" TEXT NOT NULL,
    "nonceHash" TEXT NOT NULL,
    "consentedAt" TIMESTAMP(3) NOT NULL,
    "consentVersion" TEXT NOT NULL,
    "pkceEnabled" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HackatimeOAuthAttempt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HackatimeOAuthAttempt_stateHash_key" ON "HackatimeOAuthAttempt"("stateHash");
CREATE INDEX "HackatimeOAuthAttempt_personId_idx" ON "HackatimeOAuthAttempt"("personId");
CREATE INDEX "HackatimeOAuthAttempt_expiresAt_idx" ON "HackatimeOAuthAttempt"("expiresAt");

ALTER TABLE "HackatimeOAuthAttempt"
ADD CONSTRAINT "HackatimeOAuthAttempt_personId_fkey"
FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
