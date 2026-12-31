// The address rules for journal Markdown. Pure, no framework. A link may be https, http or mailto; an image must be https or one of
// this site's own journal photos. Anything else (javascript:, data:, file:, any other relative path) is dropped, so the element
// renders without an address.
import { isOwnMediaPath } from "./media-url";

export function safeLinkUrl(url: string, kind: "link" | "image"): string {
  const value = url.trim();
  if (kind === "image" && isOwnMediaPath(value)) return value;
  try {
    const parsed = new URL(value);
    if (kind === "image") return parsed.protocol === "https:" ? value : "";
    return parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:" ? value : "";
  } catch {
    return "";
  }
}
