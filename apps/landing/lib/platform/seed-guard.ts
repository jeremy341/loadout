// Guard for the seed scripts (scripts/seed-*.ts), which write test accounts, staff grants, sample data and the shop catalog. Pure.
//
// seedRefusal(env) -> string | null   null when seeding may run; otherwise the reason to print before exiting.
//
// The database host must be exactly localhost, 127.0.0.1 or ::1, or the one host named in LOADOUT_SEED_ALLOW_HOST (the CI browser
// job names its Postgres service, "postgres"). Unlike isLoopbackHost (lib/platform/local-accounts.ts) it accepts no private range: a
// production database on a private network would match one. LOADOUT_SEED_DATABASE must repeat the database name from DATABASE_URL,
// so a seed cannot write into another database on an allowed host by accident. A host or hostaddr query parameter is refused, since
// the Postgres client would connect there instead.
type Env = Record<string, string | undefined>;

const SEED_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export function seedRefusal(env: Env = process.env): string | null {
  let url: URL;
  try {
    url = new URL(env.DATABASE_URL ?? "");
  } catch {
    return "Set DATABASE_URL to the local database before seeding.";
  }
  // The Postgres client also takes the host from ?host= or ?hostaddr=, which would override the loopback host checked below.
  const params = [...url.searchParams.keys()].map((key) => key.toLowerCase());
  if (params.includes("host") || params.includes("hostaddr")) {
    return "Refusing to seed: DATABASE_URL names a host in its query string (host or hostaddr). Put the host in the URL itself.";
  }
  const host = url.hostname.replace(/^\[(.*)\]$/, "$1").toLowerCase();
  const allowed = env.LOADOUT_SEED_ALLOW_HOST?.trim().toLowerCase();
  if (!SEED_HOSTS.has(host) && host !== allowed) {
    return `Refusing to seed: the database host "${host}" is not localhost, 127.0.0.1 or ::1. Name it in LOADOUT_SEED_ALLOW_HOST only if it is a throwaway database.`;
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!database || env.LOADOUT_SEED_DATABASE?.trim() !== database) {
    return `Refusing to seed: set LOADOUT_SEED_DATABASE to the database name in DATABASE_URL${database ? ` ("${database}")` : ""} to confirm it.`;
  }
  return null;
}
