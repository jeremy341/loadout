import { heroCopy } from "./site-content";

const DEFAULT_SHARE_ORIGIN = "https://loadout.dino.icu";

export const DEFAULT_RSVP_URL = "https://rsvp.soon.it/loadout";
export const DEFAULT_COMMUNITY_URL = "https://app.slack.com/client/E09V59WQY1E/C0C5XUDMRH9";
export const LOADOUT_HELP_URL = "https://app.slack.com/client/E09V59WQY1E/C0C6XBLM0M7";

type PublicSiteInputs = {
  siteUrl?: string;
  joinUrl?: string;
  loginUrl?: string;
  communityUrl?: string;
  allowIndexing?: boolean;
};

function httpsUrl(value?: string) {
  if (!value?.trim()) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function createSiteConfig(inputs: PublicSiteInputs = {}) {
  const siteUrl = httpsUrl(inputs.siteUrl);
  const origin = siteUrl ? new URL(siteUrl).origin : undefined;
  return {
    name: "LOADOUT",
    title: `LOADOUT: ${heroCopy.tagline}`,
    description: "Build your own technical stack. Explore LOADOUT, a technical builder program for tools, systems, compute, and hardware.",
    origin,
    // Self-hosted builds have no platform URL for resolving the checked-in share images.
    metadataOrigin: origin ?? DEFAULT_SHARE_ORIGIN,
    joinUrl: inputs.joinUrl === undefined ? DEFAULT_RSVP_URL : httpsUrl(inputs.joinUrl),
    loginUrl: httpsUrl(inputs.loginUrl),
    communityUrl: inputs.communityUrl === undefined ? DEFAULT_COMMUNITY_URL : httpsUrl(inputs.communityUrl),
    githubUrl: "https://github.com/jeremy341/loadout",
    allowIndexing: Boolean(siteUrl && inputs.allowIndexing),
  };
}

export const siteConfig = createSiteConfig({
  siteUrl: process.env.NEXT_PUBLIC_LOADOUT_SITE_URL,
  joinUrl: process.env.NEXT_PUBLIC_LOADOUT_JOIN_URL,
  loginUrl: process.env.NEXT_PUBLIC_LOADOUT_LOGIN_URL,
  communityUrl: process.env.NEXT_PUBLIC_LOADOUT_COMMUNITY_URL,
  allowIndexing: process.env.LOADOUT_ALLOW_INDEXING === "true" && process.env.VERCEL_ENV !== "preview",
});
