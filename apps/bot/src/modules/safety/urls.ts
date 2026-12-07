export type UrlContext = { siteBaseUrl: string; knownDocPaths: ReadonlySet<string>; retrievedText: string };
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>|]+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>|]*)?/gi;

function cleanUrl(raw: string): string {
  return raw.replace(/[),.!?]+$/, "").replace(/^www\./i, "https://www.");
}

function hostAllowed(hostname: string, base: string): boolean {
  const siteHost = new URL(base).hostname.toLowerCase();
  const host = hostname.toLowerCase();
  return host === siteHost || host.endsWith(`.${siteHost}`);
}

// The only labels a Slack link may carry: the host or the path of the address it opens.
function honestLabels(url: URL): string[] {
  const lastSegment = `${url.pathname.slice(url.pathname.lastIndexOf("/") + 1)}${url.hash}`;
  return [url.hostname, lastSegment, `${url.pathname.slice(1)}${url.hash}`, `${url.pathname}${url.hash}`];
}

// An address that cannot be parsed counts as disguised.
function isDisguisedLink(target: string, label: string): boolean {
  try {
    return !honestLabels(new URL(cleanUrl(target))).includes(label.replace(/^\//, ""));
  } catch {
    return true;
  }
}

function hasCredentials(url: URL): boolean {
  return Boolean(url.username || url.password);
}

// Https, on the site's host, without credentials, and a Docs path only when it is a known page. Unparsable is not safe.
function isSafeSiteUrl(raw: string, context: UrlContext): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || hasCredentials(url)) return false;
    if (!hostAllowed(url.hostname, context.siteBaseUrl)) return false;
    return !url.pathname.startsWith("/docs/") || context.knownDocPaths.has(url.pathname);
  } catch {
    return false;
  }
}

export function isAllowedUrl(value: string, context: UrlContext): boolean {
  const links = [...value.matchAll(/<([^<>|]+)\|([^<>]+)>/g)];
  if (links.some(([, target, label]) => isDisguisedLink(target ?? "", label ?? ""))) return false;
  return [...value.matchAll(URL_PATTERN)].every((match) => isSafeSiteUrl(cleanUrl(match[0] ?? ""), context));
}
