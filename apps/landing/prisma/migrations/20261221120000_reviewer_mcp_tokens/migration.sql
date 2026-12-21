-- Personal tokens for the reviewer site's MCP endpoint (/api/mcp on the review host), ported from Pixl's staff MCP (migration 0249 there).
-- A token belongs to one staff member and carries no power of its own: every call re-reads that person's roles. Only the SHA-256 of a
-- token is stored; the token is shown once. McpConfirmUse makes each confirm token single-use and gives the daily cap on MCP changes.

-- CreateTable
CREATE TABLE "McpToken" (
    "id" SERIAL NOT NULL,
    "personId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,

    CONSTRAINT "McpToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpConfirmUse" (
    "tag" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "McpConfirmUse_pkey" PRIMARY KEY ("tag")
);

-- CreateIndex
CREATE UNIQUE INDEX "McpToken_tokenHash_key" ON "McpToken"("tokenHash");

-- CreateIndex
CREATE INDEX "McpToken_personId_createdAt_idx" ON "McpToken"("personId", "createdAt");

-- CreateIndex
CREATE INDEX "McpConfirmUse_actorId_action_createdAt_idx" ON "McpConfirmUse"("actorId", "action", "createdAt");

-- AddForeignKey
ALTER TABLE "McpToken" ADD CONSTRAINT "McpToken_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
