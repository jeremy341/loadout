// Joins class names, skipping anything falsy. The primitives use it so a caller's className is added, never replaces.
export function cx(...parts: ReadonlyArray<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
