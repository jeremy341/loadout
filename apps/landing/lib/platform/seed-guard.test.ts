import { describe, expect, test } from "bun:test";
import { seedRefusal } from "./seed-guard";

// The seed scripts write test accounts, staff grants and the shop catalog. They refuse a database unless its host is exactly a
// loopback name (or the one host named in LOADOUT_SEED_ALLOW_HOST) and its name is repeated in LOADOUT_SEED_DATABASE.
const local = { DATABASE_URL: "postgresql://loadout:pw@localhost:5432/loadout_dev", LOADOUT_SEED_DATABASE: "loadout_dev" };

describe("seedRefusal", () => {
  test("accepts the local database when its name is confirmed", () => {
    expect(seedRefusal(local)).toBeNull();
    expect(seedRefusal({ ...local, DATABASE_URL: "postgresql://loadout:pw@127.0.0.1:5432/loadout_dev" })).toBeNull();
    expect(seedRefusal({ ...local, DATABASE_URL: "postgresql://loadout:pw@[::1]:5432/loadout_dev?schema=public" })).toBeNull();
  });

  test("refuses without a database url, or one that does not parse", () => {
    expect(seedRefusal({ LOADOUT_SEED_DATABASE: "loadout_dev" })).toMatch(/DATABASE_URL/);
    expect(seedRefusal({ ...local, DATABASE_URL: "not a url" })).toMatch(/DATABASE_URL/);
  });

  test("refuses a host that is not exactly loopback, private ranges and lookalikes included", () => {
    for (const host of ["10.0.0.5", "192.168.1.20", "172.16.0.3", "169.254.1.1", "db.internal", "localhost.example.com", "127.0.0.2", "review.localhost"]) {
      expect(seedRefusal({ ...local, DATABASE_URL: `postgresql://loadout:pw@${host}:5432/loadout_dev` })).toMatch(/host/);
    }
  });

  test("refuses a host or hostaddr in the query string, which the Postgres client would connect to instead", () => {
    for (const query of ["host=prod.db", "hostaddr=10.0.0.5", "sslmode=require&HOST=prod.db", "host=/var/run/postgresql"]) {
      expect(seedRefusal({ ...local, DATABASE_URL: `${local.DATABASE_URL}?${query}` })).toMatch(/host/);
    }
    expect(seedRefusal({ ...local, DATABASE_URL: `${local.DATABASE_URL}?schema=public&sslmode=disable` })).toBeNull();
  });

  test("accepts one extra host only when it is named exactly", () => {
    const ci = { DATABASE_URL: "postgresql://loadout:pw@postgres:5432/loadout_dev", LOADOUT_SEED_DATABASE: "loadout_dev" };
    expect(seedRefusal(ci)).toMatch(/host/);
    expect(seedRefusal({ ...ci, LOADOUT_SEED_ALLOW_HOST: "postgres" })).toBeNull();
    expect(seedRefusal({ ...ci, LOADOUT_SEED_ALLOW_HOST: "postgres.example" })).toMatch(/host/);
  });

  test("refuses unless LOADOUT_SEED_DATABASE names the same database", () => {
    expect(seedRefusal({ DATABASE_URL: local.DATABASE_URL })).toMatch(/LOADOUT_SEED_DATABASE/);
    expect(seedRefusal({ ...local, LOADOUT_SEED_DATABASE: "loadout_prod" })).toMatch(/LOADOUT_SEED_DATABASE/);
    expect(seedRefusal({ ...local, DATABASE_URL: "postgresql://loadout:pw@localhost:5432/" })).toMatch(/LOADOUT_SEED_DATABASE/);
  });
});
