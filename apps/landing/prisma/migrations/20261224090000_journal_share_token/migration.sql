-- The secret in a project's public, no-login journal link. Null until a reviewer creates the link; cleared when it is revoked.
ALTER TABLE "Project" ADD COLUMN "journalShareToken" TEXT;
