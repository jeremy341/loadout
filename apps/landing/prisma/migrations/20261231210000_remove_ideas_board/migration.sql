-- The Ideas board was removed. Its posts, votes and applications are deleted for good, with the notifications and preferences
-- that only the board used.
DELETE FROM "Notification" WHERE "kind" = 'idea-application';
DELETE FROM "NotificationPref" WHERE "kind" = 'idea-application';

-- DropForeignKey
ALTER TABLE "Idea" DROP CONSTRAINT "Idea_authorId_fkey";

-- DropForeignKey
ALTER TABLE "IdeaVote" DROP CONSTRAINT "IdeaVote_ideaId_fkey";

-- DropForeignKey
ALTER TABLE "IdeaVote" DROP CONSTRAINT "IdeaVote_personId_fkey";

-- DropForeignKey
ALTER TABLE "IdeaCollabApplication" DROP CONSTRAINT "IdeaCollabApplication_ideaId_fkey";

-- DropForeignKey
ALTER TABLE "IdeaCollabApplication" DROP CONSTRAINT "IdeaCollabApplication_personId_fkey";

-- DropTable
DROP TABLE "Idea";

-- DropTable
DROP TABLE "IdeaVote";

-- DropTable
DROP TABLE "IdeaCollabApplication";

