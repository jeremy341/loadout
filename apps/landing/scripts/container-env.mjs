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

const CALLBACK_PATH = "/api/auth/hackclub/callback";

// The review site's own callback: https, on a host listed in LOADOUT_REVIEW_HOST (lib/platform/hca.ts reviewHcaConfig).
function reviewCallbackFits(value, hosts) {
  try {
    const url = new URL(value);
    const allowed = (hosts ?? "").split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);
    return url.protocol === "https:" && url.pathname === CALLBACK_PATH && !url.search && !url.hash && !url.username && !url.password && allowed.includes(url.host);
  } catch {
    return false;
  }
}

/**
 * Settings the site starts without, but which leave a feature off in a way that is easy to miss. Warnings, not problems, so a server
 * that runs today keeps deploying. Names only, never values.
 * @param {Record<string, string | undefined>} env
 */
export function envWarnings(env) {
  const warnings = [];
  // In production lib/platform/hca.ts offers sign-in only when the scopes are written out.
  if (!env.HCA_SCOPES?.trim()) warnings.push("HCA_SCOPES is not set; Hack Club Auth sign-in stays unavailable");
  // Owners come from this list alone (lib/reviewer/access.ts).
  if (!(env.LOADOUT_OWNER_EMAILS ?? "").includes("@")) warnings.push("LOADOUT_OWNER_EMAILS names no address; nobody is an owner, so no staff role can be given");
  const review = env.HCA_REVIEW_REDIRECT_URI?.trim();
  if (review && !reviewCallbackFits(review, env.LOADOUT_REVIEW_HOST)) {
    warnings.push(`HCA_REVIEW_REDIRECT_URI must be an https ${CALLBACK_PATH} address on the LOADOUT_REVIEW_HOST host; staff cannot sign in on the review site with it`);
  }
  return warnings;
}
