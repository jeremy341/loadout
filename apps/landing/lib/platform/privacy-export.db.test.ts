import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { buildExport } from "./privacy-data";

const RUN = `privacy-export-${Date.now().toString(36)}`;
// Unique per run: the column is unique, and a run stopped before its cleanup would otherwise block the next one.
const SLACK_ID = `U${Date.now().toString(36).toUpperCase()}`;
const CHANNEL_ID = `C${Date.now().toString(36).toUpperCase()}`;
const MESSAGE_TS = `${Math.floor(Date.now() / 1000)}.100006`;
const NOW = new Date("2026-12-10T12:00:00.000Z");
let personId = "";
let otherPersonId = "";
let formId = "";
let pollId = "";
let eventId = "";
let ideaId = "";
let itemId = "";

describe.skipIf(!process.env.DATABASE_URL)("personal data export records", () => {
  beforeAll(async () => {
    const person = await db().person.create({
      data: {
        email: `${RUN}@example.test`,
        displayName: "Export owner",
        slackId: SLACK_ID,
        avatar: { url: "https://avatars.slack-edge.com/export.png", alt: "Builder avatar" },
      },
    });
    personId = person.id;
    const other = await db().person.create({
      data: { email: `${RUN}-other@example.test`, displayName: "Other builder", handle: `${RUN}-other` },
    });
    otherPersonId = other.id;

    const project = await db().project.create({
      data: { ownerId: otherPersonId, title: "Commented project", track: "Tools" },
    });
    await db().projectComment.create({ data: { projectId: project.id, authorId: personId, body: "A public comment" } });
    const ownProject = await db().project.create({ data: { ownerId: personId, title: "Own project", track: "Systems" } });
    await db().projectExpedition.create({ data: { projectId: ownProject.id, expeditionId: "expedition-one", equippedAt: NOW } });
    await db().projectCollaborator.create({
      data: { projectId: ownProject.id, personId: otherPersonId, status: "invited", invitedById: personId, createdAt: NOW },
    });
    await db().toolbeltUse.create({ data: { projectId: ownProject.id, toolId: project.id, note: "Why I used this tool", createdAt: NOW } });
    // Someone else's note about using this person's project is theirs, not part of this export.
    await db().toolbeltUse.create({ data: { projectId: project.id, toolId: ownProject.id, note: "The other builder's note", createdAt: NOW } });

    itemId = `item-${RUN}`;
    await db().shopItem.create({ data: { id: itemId, name: "Saved item", kind: "sticker", baseOre: 20, tracks: [] } });
    await db().shopSave.create({ data: { personId, itemId, createdAt: NOW } });
    await db().toolbeltBlock.create({ data: { makerId: personId, blockedId: otherPersonId, createdAt: NOW } });
    await db().hackatimeProject.create({ data: { personId, name: "Focus project", totalSeconds: 7200 } });

    formId = `form-${RUN}`;
    await db().formConfig.create({ data: { id: formId, name: "Builder form", fields: [] } });
    // The stored record also holds what staff wrote while deciding it; none of that belongs in the builder's export.
    const decided = { status: "accepted", decided_by: "staff-person-id", decision_note: "Staff-only note", interesting_by: "staff-person-id" };
    await db().formSubmission.create({ data: { formId, personId, createdAt: NOW, data: { answers: { why: "my response" }, ...decided } } });

    pollId = `poll-${RUN}`;
    await db().poll.create({ data: { id: pollId, question: "Which track?", options: ["Tools", "Systems"] } });
    await db().pollVote.create({ data: { pollId, personId, option: 1, votedAt: NOW } });
    await db().guidelinesAck.create({ data: { personId, version: "guidelines-v1", ackedAt: NOW } });
    await db().requisitionUse.create({ data: { personId, track: "Tools", usedAt: NOW } });

    const event = await db().event.create({ data: { title: "Builder meetup", startsAt: NOW } });
    eventId = event.id;
    await db().eventRsvp.create({ data: { eventId, personId, createdAt: NOW } });

    await db().referral.create({ data: { referrerId: personId, referredId: otherPersonId, createdAt: NOW } });
    await db().referral.create({ data: { referrerId: otherPersonId, referredId: personId, createdAt: NOW } });

    const idea = await db().idea.create({ data: { authorId: otherPersonId, title: "Collaboration idea", body: "Idea body" } });
    ideaId = idea.id;
    await db().ideaVote.create({ data: { ideaId, personId, value: 1, votedAt: NOW } });
    await db().ideaCollabApplication.create({ data: { ideaId, personId, message: "I can help", createdAt: NOW } });

    const ticket = await db().ticket.create({
      data: {
        channelId: CHANNEL_ID,
        messageTs: MESSAGE_TS,
        authorSlackId: SLACK_ID,
        authorPersonId: personId,
        title: "Help request",
        text: "Original ticket request",
        createdAt: NOW,
      },
    });
    await db().ticketMessage.createMany({
      data: [
        { ticketId: ticket.id, authorKind: "person", authorSlackId: SLACK_ID, text: "Original ticket message", createdAt: NOW },
        { ticketId: ticket.id, authorKind: "helper", authorSlackId: "U0987654321", text: "Staff reply", createdAt: new Date(NOW.getTime() + 1_000) },
      ],
    });
  });

  afterAll(async () => {
    if (formId) {
      await db().formSubmission.deleteMany({ where: { formId } });
      await db().formConfig.deleteMany({ where: { id: formId } });
    }
    if (pollId) await db().poll.deleteMany({ where: { id: pollId } });
    if (eventId) await db().event.deleteMany({ where: { id: eventId } });
    if (itemId) await db().shopItem.deleteMany({ where: { id: itemId } });
    if (personId) {
      await db().ticket.deleteMany({ where: { authorPersonId: personId } });
      await db().guidelinesAck.deleteMany({ where: { personId } });
      // Accounting rows block a person delete, so they go first.
      await db().requisitionUse.deleteMany({ where: { personId } });
      await db().auditEvent.deleteMany({ where: { actorId: personId } });
      await db().person.deleteMany({ where: { id: { in: [personId, otherPersonId] } } });
    }
  });

  test("returns the person's form, poll, event, comment, and both referral records", async () => {
    const exported = await buildExport(personId, NOW);
    expect(exported).not.toBeNull();
    // Exact, not a subset: a staff note carried along beside the builder's own answers must fail here.
    expect(exported?.formSubmissions).toEqual([{ formKey: formId, formName: "Builder form", answers: { why: "my response" }, status: "accepted", submittedAt: NOW.toISOString() }]);
    expect(exported).toMatchObject({
      profile: { avatar: { url: "https://avatars.slack-edge.com/export.png", alt: "Builder avatar" }, slackId: SLACK_ID },
      projects: [{ title: "Own project", expeditions: [{ expeditionId: "expedition-one", equippedAt: NOW.toISOString(), unequippedAt: null }] }],
      collaboratorInvitations: [{ collaboratorHandle: `${RUN}-other`, projectTitle: "Own project", status: "invited" }],
      shopSaves: [{ itemId, itemName: "Saved item", createdAt: NOW.toISOString() }],
      toolbeltBlocks: [{ handle: `${RUN}-other`, createdAt: NOW.toISOString() }],
      toolbeltUses: [{ projectTitle: "Own project", toolTitle: "Commented project", note: "Why I used this tool", status: "pending", createdAt: NOW.toISOString(), decidedAt: null }],
      hackatimeProjects: [{ name: "Focus project", totalSeconds: 7200 }],
      supportTickets: [{
        title: "Help request",
        text: "Original ticket request",
        messages: [
          { authorKind: "person", text: "Original ticket message" },
          { authorKind: "helper", text: "Staff reply" },
        ],
      }],
      formSubmissions: [{ formKey: formId, formName: "Builder form", answers: { why: "my response" }, status: "accepted", submittedAt: NOW.toISOString() }],
      pollVotes: [{ pollId, question: "Which track?", options: ["Tools", "Systems"], option: 1, votedAt: NOW.toISOString() }],
      eventRsvps: [{ title: "Builder meetup", startsAt: NOW.toISOString(), createdAt: NOW.toISOString() }],
      projectComments: [{ title: "Commented project", body: "A public comment" }],
      ideaVotes: [{ ideaTitle: "Collaboration idea", value: 1, votedAt: NOW.toISOString() }],
      ideaApplications: [{ ideaTitle: "Collaboration idea", message: "I can help", createdAt: NOW.toISOString() }],
      guidelinesAcknowledged: [{ version: "guidelines-v1", ackedAt: NOW.toISOString() }],
      requisitionUses: [{ track: "Tools", usedAt: NOW.toISOString() }],
      referralsReceived: [{ otherHandle: `${RUN}-other`, createdAt: NOW.toISOString() }],
    });
  });

  test("returns the reports the person filed and their MCP tokens, with no secret and nobody else's", async () => {
    const mine = await db().report.create({
      data: { reporterId: personId, targetType: "project", targetId: `${RUN}-target`, reason: "spam", detail: "Why I reported it", anonymous: true, status: "dismissed", resolvedById: "staff-person-id", resolvedAt: NOW, createdAt: NOW },
    });
    // Somebody else's report about this person is that somebody's, and names them.
    const theirs = await db().report.create({ data: { reporterId: otherPersonId, targetType: "project", targetId: `${RUN}-mine`, reason: "spam", detail: "Someone else's words" } });
    await db().mcpToken.create({
      data: { personId, label: "Laptop", prefix: "lmcp_ab12", tokenHash: `${RUN}-hash`, createdAt: NOW, expiresAt: NOW, lastUsedAt: NOW, revokedAt: NOW, revokedById: "staff-person-id" },
    });
    await db().mcpToken.create({ data: { personId: otherPersonId, label: "Their token", prefix: "lmcp_cd34", tokenHash: `${RUN}-other-hash`, expiresAt: NOW } });
    try {
      const exported = JSON.parse(JSON.stringify(await buildExport(personId, NOW)));
      const stamp = NOW.toISOString();
      expect(exported.reportsFiled).toEqual([
        { targetType: "project", targetId: `${RUN}-target`, reason: "spam", detail: "Why I reported it", anonymous: true, status: "dismissed", createdAt: stamp, resolvedAt: stamp },
      ]);
      expect(exported.mcpTokens).toEqual([{ label: "Laptop", prefix: "lmcp_ab12", createdAt: stamp, expiresAt: stamp, lastUsedAt: stamp, revokedAt: stamp }]);
      for (const hidden of ["staff-person-id", `${RUN}-hash`, `${RUN}-other-hash`, "Their token", "Someone else's words", otherPersonId]) {
        expect(JSON.stringify([exported.reportsFiled, exported.mcpTokens])).not.toContain(hidden);
      }
    } finally {
      await db().report.deleteMany({ where: { id: { in: [mine.id, theirs.id] } } });
      await db().mcpToken.deleteMany({ where: { personId: { in: [personId, otherPersonId] } } });
    }
  });

  test("returns the shelf marks, edit time and share of a lowered total, without the staff id behind a rejection", async () => {
    const { id } = await db().project.create({
      data: { ownerId: personId, title: "Shelved project", track: "Tools", archivedAt: NOW, rejectedAt: NOW, rejectReason: "No demo", rejectBy: "staff-person-id", revertedAt: NOW },
      select: { id: true },
    });
    await db().journalEntry.create({ data: { projectId: id, authorId: personId, title: "Cut entry", body: "Soldered.", hours: 2, totalCutMinutes: 30, editedAt: NOW } });
    const exported = JSON.parse(JSON.stringify(await buildExport(personId, NOW)));
    const stamp = NOW.toISOString();
    expect(exported.projects.find((row: { title: string }) => row.title === "Shelved project")).toMatchObject({ archivedAt: stamp, rejectedAt: stamp, rejectReason: "No demo", revertedAt: stamp });
    expect(JSON.stringify(exported)).toContain('"totalCutMinutes":30');
    expect(JSON.stringify(exported)).toContain(`"editedAt":"${stamp}"`);
    expect(JSON.stringify(exported)).not.toContain("staff-person-id");
  });
});
