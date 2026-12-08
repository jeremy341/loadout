// Checks the Hack Club Auth setup without signing anyone in. It prints configuration names and statuses, never configured values.
import { HCA_BASE_URL, validateHcaEnvironment } from "../lib/platform/hca";

type Line = { ok: boolean; warn?: boolean; text: string };
const lines: Line[] = [];
const ok = (text: string) => lines.push({ ok: true, text });
const warn = (text: string) => lines.push({ ok: true, warn: true, text });
const bad = (text: string) => lines.push({ ok: false, text });

const env = process.env;

const configIssues = validateHcaEnvironment(env);
for (const issue of configIssues) {
  if (issue.issue === "missing") bad(`${issue.name} is missing.`);
  else if (issue.issue === "host_mismatch") bad(`${issue.name} host does not match NEXT_PUBLIC_LOADOUT_SITE_URL.`);
  else bad(`${issue.name} has an invalid format.`);
}
for (const name of ["HCA_CLIENT_ID", "HCA_CLIENT_SECRET", "HCA_REDIRECT_URI", "HCA_SCOPES"] as const) {
  if (!configIssues.some((issue) => issue.name === name)) ok(`${name} is configured and valid.`);
}

if (!env.DATABASE_URL) bad("DATABASE_URL is not set: sign-in stores the login attempt and the session in the database.");
else ok("DATABASE_URL is set.");

if (!env.SLACK_BOT_TOKEN) warn("SLACK_BOT_TOKEN is not set: sign-in works, builders just keep the letter plate instead of their Slack picture.");
else ok("SLACK_BOT_TOKEN is set.");

if (env.HCA_PKCE_ENABLED?.trim().toLowerCase() === "true") {
  warn("HCA_PKCE_ENABLED is on; confirm HCA supports PKCE S256 and the nonce parameter before live use.");
} else {
  ok("HCA_PKCE_ENABLED is off by default; enable it only after HCA support is confirmed.");
}

try {
  const response = await fetch(new URL("/.well-known/openid-configuration", HCA_BASE_URL), { signal: AbortSignal.timeout(10000) });
  if (!response.ok) bad(`Hack Club Auth discovery answered ${response.status}.`);
  else {
    const doc = (await response.json()) as { authorization_endpoint?: string; token_endpoint?: string; claims_supported?: string[] };
    ok("Hack Club Auth discovery is reachable.");
    const claims = new Set(doc.claims_supported ?? []);
    for (const claim of ["birthdate", "slack_id", "verification_status", "ysws_eligible"]) {
      if (claims.has(claim)) ok(`HCA offers the ${claim} claim.`);
      else warn(`HCA discovery does not list the ${claim} claim.`);
    }
  }
} catch {
  bad("Could not reach Hack Club Auth (network or timeout).");
}

console.log("Register the exact configured redirect URI and requested scopes on the HCA app page.");
console.log("");
for (const line of lines) console.log(`${line.ok ? (line.warn ? "WARN" : "ok  ") : "FAIL"}  ${line.text}`);
const failed = lines.filter((line) => !line.ok).length;
console.log(failed === 0 ? "\nNothing blocks sign-in." : `\n${failed} problem${failed === 1 ? "" : "s"} block sign-in.`);
process.exit(failed === 0 ? 0 : 1);
