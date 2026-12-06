// Timing and sizing for the pencil that writes a new project's name.
export const WRITE_MS = 1100;
export const HOLD_MS = 600;
export const LEAVE_MS = 160;
// A steady hand that slows as it reaches the end: ease-out with no overshoot. The reveal edge and the pencil share it.
export const WRITE_EASE = "cubic-bezier(0.25, 0.46, 0.45, 0.94)";
// How long the effect waits for the name's font, and for the 3D pencil, before it goes on without them.
export const FONT_WAIT_MS = 300;
export const SCENE_WAIT_MS = 350;
// The sizes at the standard reading size; the reading-size setting scales both through the stylesheet.
export const NAME_MAX_PX = 28;
export const NAME_MIN_PX = 18;

export type NameFit = Readonly<{ size: number; oneLine: boolean }>;

// A pencil can only follow one line. The name shrinks to fit one; a name that would need to go below the smallest size wraps
// instead, and is uncovered without a pencil.
export function fitName(widthAtMax: number, available: number, max = NAME_MAX_PX, min = NAME_MIN_PX): NameFit {
  if (widthAtMax <= available || widthAtMax <= 0) return { size: max, oneLine: true };
  const size = Math.floor((max * Math.max(available, 0)) / widthAtMax);
  return size >= min ? { size, oneLine: true } : { size: min, oneLine: false };
}

export function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}
