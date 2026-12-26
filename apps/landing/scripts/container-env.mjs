// The environment the site container needs before it may start. It mirrors require_release_config in scripts/deploy-nest.sh
// (scripts/container.test.ts keeps the two name lists equal). Only names are ever reported, never values.

export const REQUIRED_NAMES = [
  "DATABASE_URL",
  "HCA_CLIENT_ID",
  "HCA_CLIENT_SECRET",
  "HCA_REDIRECT_URI",
  "CRON_SECRET",
  "LOADOUT_REVIEW_HOST",
  "NEXT_PUBLIC_LOADOUT_SITE_URL",
];

// Values `next build` writes into the image. A different value at run time would be half applied.
export const BUILT_NAMES = ["NEXT_PUBLIC_LOADOUT_SITE_URL", "LOADOUT_REVIEW_HOST"];

/**
 * @param {Record<string, string | undefined>} env
 * @param {Record<string, string | undefined>} [built] the values the image was built with
 * @returns {string[]} one line per problem; empty when the container may start
 */
export function envProblems(env, built = {}) {
  const problems = REQUIRED_NAMES.filter((name) => !env[name]).map((name) => `${name} is not set`);
  // Without the proxy flag every /api/v1 caller shares one rate-limit bucket (see lib/platform/client-ip.ts).
  if (env.LOADOUT_TRUST_PROXY !== "true") problems.push('LOADOUT_TRUST_PROXY must be "true"');
  // Only the erasure job writes the records this key opens, so a deployment that does not run it may start without it.
  if (env.LOADOUT_ERASURE_JOB_ENABLED === "1" && (env.LOADOUT_BAN_HASH_KEY ?? "").trim().length < 32) {
    problems.push("LOADOUT_BAN_HASH_KEY must be 32 characters or more before account erasure is switched on, and must never change once set");
  }
  for (const name of BUILT_NAMES) {
    if (env[name] && built[name] && env[name] !== built[name]) {
      problems.push(`${name} differs from the value this image was built with; rebuild the image or correct the variable`);
    }
  }
  return problems;
}

/** Settings the site starts without, but which leave a feature off in a way that is easy to miss. */
export function envWarnings(env) {
  // In production lib/platform/hca.ts offers sign-in only when the scopes are written out.
  return env.HCA_SCOPES?.trim() ? [] : ["HCA_SCOPES is not set; Hack Club Auth sign-in stays unavailable"];
}
