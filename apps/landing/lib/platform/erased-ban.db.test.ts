// Erasing a banned account must not lift the ban (docs/development/erasure-inventory.md).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { patientErasureClient } from "./erasure-client.test-helper";
import { bindIdentity } from "./hca-actions";
import type { HcaIdentity } from "./hca";
import { banPerson, liftBans } from "./moderation-data";
import { completeErasureRequest } from "./privacy-erasure";
import { scrubIdentity } from "./scrub-identity";
import { sealShipTo } from "./ship-to";

const RUN = `erased-ban-${Date.now().toString(36)}`;
const env: Record<string, string | undefined> = process.env;
const savedKey = env.LOADOUT_BAN_HASH_KEY;
const savedPiiKey = env.LOADOUT_PII_KEY;
const KEY = "test-only-ban-hash-key-0123456789abcdef";
const DAY = 86_400_000;
const past = () => new Date(Date.now() - 60 * DAY);
const people: string[] = [];
let ownerId = "";

const OWNER = () => ({ personId: ownerId, isOwner: true, isReviewer: true, canSecondPass: true }) as never;

function identity(name: string): HcaIdentity {
  return { id: `ident!${RUN}-${name}`, email: `${RUN}-${name}@example.test.invalid`, displayName: `Real ${name}`, verificationStatus: "verified", slackId: null, shipTo: null, hasAddress: null };
}

async function signUp(name: string): Promise<string> {
  const bound = await bindIdentity(identity(name));
  if (!("personId" in bound)) throw new Error(`sign-in failed: ${bound.error}`);
  people.push(bound.personId);
  return bound.personId;
}

async function ban(personId: string, days: number | null = null): Promise<void> {
  expect((await banPerson({ access: OWNER(), actorId: ownerId, personId, ownerEmails: [], reason: "Copied another builder's project.", days })).ok).toBe(true);
}

// A request made 60 days ago, so it is due now.
async function request(personId: string): Promise<string> {
  const row = await db().erasureRequest.create({ data: { personId, status: "requested", requestedAt: past(), scheduledFor: past() } });
  return row.id;
}

const erase = async (personId: string) => completeErasureRequest({ requestId: await request(personId), now: new Date() }, { client: patientErasureClient });

describe.skipIf(!process.env.DATABASE_URL)("erasing a banned account", () => {
  beforeAll(async () => {
    env.LOADOUT_BAN_HASH_KEY = KEY;
    env.LOADOUT_PII_KEY = "a".repeat(64);
    ownerId = (await db().person.create({ data: { email: `${RUN}-owner@example.test`, displayName: "Owner" } })).id;
    people.push(ownerId);
  });

  afterAll(async () => {
    if (savedKey === undefined) delete env.LOADOUT_BAN_HASH_KEY;
    else env.LOADOUT_BAN_HASH_KEY = savedKey;
    if (savedPiiKey === undefined) delete env.LOADOUT_PII_KEY;
    else env.LOADOUT_PII_KEY = savedPiiKey;
    const where = { personId: { in: people } };
    await db().erasedBan.deleteMany({ where });
    await db().erasureRequest.deleteMany({ where });
    await db().shopOrder.deleteMany({ where });
    await db().ban.deleteMany({ where });
    await db().modAction.deleteMany({ where });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("the same identity cannot sign up clean, and nothing that names the person is kept", async () => {
    const personId = await signUp("banned");
    await ban(personId);
    expect(await erase(personId)).toBe(true);

    const tombstone = await db().person.findUniqueOrThrow({ where: { id: personId } });
    expect(tombstone).toMatchObject({ displayName: "Deleted account", hcaId: null, handle: null, birthday: null, slackId: null });
    expect(tombstone.email).toEndWith("@invalid.invalid");
    expect(tombstone.bannedAt).not.toBeNull();

    const kept = await db().erasedBan.findMany({ where: { personId } });
    expect(kept).toHaveLength(1);
    expect(JSON.stringify(kept)).not.toContain(identity("banned").id);
    expect(JSON.stringify(kept)).not.toContain(RUN);
    // The reason and the dates stay, so whoever handles an appeal can see what was decided.
    expect((await db().ban.findMany({ where: { personId } })).map((row) => row.reason)).toEqual(["Copied another builder's project."]);

    // With the same address, and with a new one: the identity is what is refused.
    expect(await bindIdentity(identity("banned"))).toEqual({ error: "account_closed" });
    expect(await bindIdentity({ ...identity("banned"), email: `${RUN}-other@example.test.invalid` })).toEqual({ error: "account_closed" });
    expect(await db().person.count({ where: { hcaId: identity("banned").id } })).toBe(0);
  });

  test("the kept ban reason no longer names the person", async () => {
    const personId = await signUp("named");
    const tag = RUN.replace(/[^a-z0-9]/g, "");
    const handle = `zor-${tag}`;
    const slackId = `U${tag.toUpperCase()}`;
    const email = identity("named").email!;
    await db().person.update({ where: { id: personId }, data: { displayName: "Zorblatt Quimby", handle, slackId } });
    // An open order still holds the name Hack Club Auth gave with the address, which can differ from the name on the account.
    const shipTo = sealShipTo({ name: "Quentin Ferrule", line1: "1 Test Way", line2: null, city: "Testville", region: null, postcode: null, country: "DE" });
    expect(shipTo).not.toBeNull();
    await db().shopOrder.create({ data: { number: `LO-${tag}`, personId, totalOre: 0, shipTo } });
    const reason = `zorblatt quimby (@${handle}, ${email}, <@${slackId}>) copied another builder's project. Zorblatt's parcel name: Quentin Ferrule.`;
    expect((await banPerson({ access: OWNER(), actorId: ownerId, personId, ownerEmails: [], reason, days: null })).ok).toBe(true);
    expect(await erase(personId)).toBe(true);

    const kept = "[removed] (@[removed], [removed], <@[removed]>) copied another builder's project. [removed]'s parcel name: [removed].";
    expect((await db().ban.findMany({ where: { personId } })).map((row) => row.reason)).toEqual([kept]);
    expect((await db().person.findUniqueOrThrow({ where: { id: personId } })).banReason).toBe(kept);
  });

  test("scrubbing takes whole words only, and leaves the stand-in name's ordinary word", () => {
    expect(scrubIdentity("Ann planned to annoy ANN.", { names: ["Ann Lee"], exact: [] })).toBe("[removed] planned to annoy [removed].");
    // Letters outside ASCII are still letters, and a name is matched however its accents were typed.
    expect(scrubIdentity("Zoë and Zoëlle.", { names: ["Zoë".normalize("NFD")], exact: [] })).toBe("[removed] and Zoëlle.");
    // An account with no name at Hack Club Auth is called "Builder abc123": the word "builder" is not their name.
    expect(scrubIdentity("Builder abc123 harassed a builder.", { names: ["Builder abc123"], exact: [] })).toBe("[removed] harassed a builder.");
  });

  test("lifting the ban on the deleted account lets the identity sign up again", async () => {
    const personId = await signUp("lifted");
    await ban(personId);
    await erase(personId);
    expect((await liftBans({ access: OWNER(), actorId: ownerId, personId, reason: "Appeal accepted after checking the evidence." })).ok).toBe(true);

    const fresh = await signUp("lifted");
    expect(fresh).not.toBe(personId);
    expect(await db().erasedBan.count({ where: { personId } })).toBe(0);
  });

  test("a temporary ban that has run out no longer refuses the identity", async () => {
    const personId = await signUp("temporary");
    await ban(personId, 7);
    await erase(personId);
    expect(await bindIdentity(identity("temporary"))).toEqual({ error: "account_closed" });

    await db().ban.updateMany({ where: { personId }, data: { expiresAt: new Date(Date.now() - DAY) } });
    expect(await signUp("temporary")).not.toBe(personId);
    expect(await db().erasedBan.count({ where: { personId } })).toBe(0);
  });

  test("an account that is not banned keeps nothing and signs up again", async () => {
    const personId = await signUp("clean");
    expect(await erase(personId)).toBe(true);
    expect(await db().erasedBan.count({ where: { personId } })).toBe(0);
    expect(await signUp("clean")).not.toBe(personId);
  });

  test("without the key, a banned account waits instead of being erased", async () => {
    const personId = await signUp("nokey");
    await ban(personId);
    delete env.LOADOUT_BAN_HASH_KEY;
    try {
      expect(await erase(personId)).toBe(false);
      expect((await db().person.findUniqueOrThrow({ where: { id: personId } })).hcaId).toBe(identity("nokey").id);
      expect(await db().erasureRequest.count({ where: { personId, status: "requested" } })).toBe(1);
    } finally {
      env.LOADOUT_BAN_HASH_KEY = KEY;
    }
  });

  test("a missing key opens no new account while a ban is on record", async () => {
    const personId = await signUp("keyless-signin");
    await ban(personId);
    await erase(personId);
    delete env.LOADOUT_BAN_HASH_KEY;
    try {
      expect(await bindIdentity(identity("keyless-signin"))).toEqual({ error: "server_error" });
    } finally {
      env.LOADOUT_BAN_HASH_KEY = KEY;
    }
  });
});
