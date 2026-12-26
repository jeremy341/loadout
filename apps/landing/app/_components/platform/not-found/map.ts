// How the address that was asked for is written out on the participant 404.

const MAX_PATH = 80;
// Control characters, format characters (zero width, direction overrides) and line separators could make the printed address read
// as something else. Built from a string because the build target predates property escapes in a literal.
const HIDDEN = new RegExp("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]", "gu");

// The address as a person would write it. React escapes it when it is printed.
export function displayPath(pathname: string): string {
  let text = pathname;
  try {
    text = decodeURIComponent(pathname);
  } catch {
    // A broken escape stays as it was typed.
  }
  const points = Array.from(text.replace(HIDDEN, ""));
  return points.length > MAX_PATH ? `${points.slice(0, MAX_PATH - 1).join("")}…` : points.join("");
}
