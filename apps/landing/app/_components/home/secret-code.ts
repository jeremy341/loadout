// Pure triggers for the homepage shift stamp (.ulpi/design/mine-marker-pass.md). ShiftStamp.tsx is the thin host that
// feeds them real events. Nothing here calls preventDefault, stores anything or reads the clock itself.

export const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"] as const;

/** Five activations of the header logo within three seconds is the touch path to the same stamp. */
export const LOGO_TAPS = { count: 5, windowMs: 3000 } as const;

type KeyTarget = { tagName?: string; isContentEditable?: boolean } | null;
export type SecretKeyEvent = {
  key: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: KeyTarget | EventTarget;
};

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** True for keys typed into a field: inputs, text areas, selects and anything content-editable. */
export function isTypingTarget(target: SecretKeyEvent["target"]): boolean {
  if (!target || typeof target !== "object") return false;
  const node = target as { tagName?: unknown; isContentEditable?: unknown };
  if (node.isContentEditable === true) return true;
  return typeof node.tagName === "string" && TYPING_TAGS.has(node.tagName.toUpperCase());
}

/** Held keys and shortcut chords are never part of a secret sequence. */
function isShortcutOrRepeat(event: SecretKeyEvent): boolean {
  if (event.repeat) return true;
  return [event.ctrlKey, event.metaKey, event.altKey].some(Boolean);
}

/** The key a sequence should see, or null when the event must be ignored (held keys, shortcuts, typing in a field). */
export function secretKey(event: SecretKeyEvent): string | null {
  if (isShortcutOrRepeat(event)) return null;
  if (isTypingTarget(event.target)) return null;
  if (!event.key) return null;
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

/** Matches a key sequence against the most recent keys, so a wrong key never needs a pause before starting again. */
export function createSequenceMatcher(sequence: readonly string[]) {
  let recent: string[] = [];
  return {
    push(key: string): boolean {
      recent = [...recent, key].slice(-sequence.length);
      if (recent.length < sequence.length || recent.some((value, index) => value !== sequence[index])) return false;
      recent = [];
      return true;
    },
  };
}

/** Counts taps inside a sliding window; fires on the count-th tap and starts again from zero. */
export function createTapCounter({ count, windowMs }: { count: number; windowMs: number }) {
  let taps: number[] = [];
  return {
    tap(now: number): boolean {
      taps = [...taps.filter((time) => now - time < windowMs), now];
      if (taps.length < count) return false;
      taps = [];
      return true;
    },
  };
}
