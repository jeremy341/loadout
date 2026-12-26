// A returning builder whose Hack Club email moved to an address another account holds. Needs a database.
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import type { HcaIdentity } from "./hca";
import { bindIdentity } from "./hca-actions";

const RUN = `mail-${Date.now().toString(36)}`;
const ids: string[] = [];

async function account(name: string, hcaId: string | null): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}@example.org`, displayName: name, hcaId }, select: { id: true } });
  ids.push(row.id);
  return row.id;
}

const identity = (hcaId: string, email: string): HcaIdentity => ({ id: hcaId, email, displayName: "Builder", slackId: null, verificationStatus: "verified", shipTo: null, hasAddress: false });

describe.skipIf(!process.env.DATABASE_URL)("signing in after the Hack Club email moved", () => {
  afterAll(async () => {
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("an address another account holds does not lock the builder out, and neither row changes address", async () => {
    const builder = await account("builder", `${RUN}-builder`);
    const other = await account("other", `${RUN}-other`);

    expect(await bindIdentity(identity(`${RUN}-builder`, `${RUN}-other@example.org`))).toEqual({ personId: builder });

    const rows = await db().person.findMany({ where: { id: { in: [builder, other] } }, select: { id: true, email: true, verificationStatus: true } });
    expect(rows.find((row) => row.id === builder)).toMatchObject({ email: `${RUN}-builder@example.org`, verificationStatus: "verified" });
    expect(rows.find((row) => row.id === other)).toMatchObject({ email: `${RUN}-other@example.org` });
  });

  test("a free address is still followed", async () => {
    const builder = await account("moving", `${RUN}-moving`);
    expect(await bindIdentity(identity(`${RUN}-moving`, `${RUN}-new@example.org`))).toEqual({ personId: builder });
    expect((await db().person.findUnique({ where: { id: builder }, select: { email: true } }))?.email).toBe(`${RUN}-new@example.org`);
  });
});
