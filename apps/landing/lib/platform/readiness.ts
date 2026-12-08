const REQUIRED_AUTH_ENV_NAMES = ["HCA_CLIENT_ID", "HCA_CLIENT_SECRET", "HCA_REDIRECT_URI", "LOADOUT_REVIEW_HOST", "CRON_SECRET"] as const;

export type ReadinessProbes = { database: boolean; migrations: boolean; docs: boolean };

export function migrationsApplied(expected: readonly string[], applied: readonly string[]): boolean {
  if (!expected.length || expected.length !== applied.length) return false;
  const expectedNames = new Set(expected);
  const appliedNames = new Set(applied);
  return expectedNames.size === expected.length && appliedNames.size === applied.length && applied.every((name) => expectedNames.has(name));
}

export function createReadinessResponse(probes: ReadinessProbes, env: Record<string, string | undefined> = process.env): Response {
  const missing = REQUIRED_AUTH_ENV_NAMES.filter((name) => !env[name]?.trim());
  const ready = probes.database && probes.migrations && probes.docs && missing.length === 0;
  return Response.json(
    {
      ok: ready,
      checks: {
        database: probes.database ? "ok" : "unavailable",
        migrations: probes.migrations ? "ok" : "pending",
        auth: { status: missing.length ? "missing" : "ok", missing },
        docs: probes.docs ? "ok" : "unavailable",
      },
    },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}

export function livenessResponse(): Response {
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
