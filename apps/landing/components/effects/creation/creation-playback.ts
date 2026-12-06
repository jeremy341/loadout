import type { RefObject } from "react";
import { clearCreation, type Creation } from "./creation-store";
import type { PencilScene } from "./pencil-scene";
import { loadScene } from "./scene-loader";
import { fitName, FONT_WAIT_MS, HOLD_MS, LEAVE_MS, NAME_MAX_PX, NAME_MIN_PX, SCENE_WAIT_MS, within, WRITE_MS } from "./timing";

// What the creation slip does once it is on the page: measure the name, start the pencil (the 3D one only if it is ready in time) and
// leave again. The component owns the elements and the state; this module owns the order of events.
export type Phase = "measuring" | "writing" | "still" | "leaving";
// Where the pencil's tip starts and how far it travels, in pixels from the slip's corner. Null: no pencil (a wrapped name).
export type Path = Readonly<{ left: number; top: number; travel: number }>;

type SceneModule = typeof import("./pencil-scene");
type Later = (ms: number, run: () => void) => unknown;
type Elements = Readonly<{ stage: HTMLElement; line: HTMLElement; name: HTMLElement }>;
type Prepared = Readonly<{ measured: Path | null; three: SceneModule | null }>;
// Whether the slip is still on the page, and the 3D scene once it has started.
type Run = { live: boolean; scene: PencilScene | null };

export type Playback = Readonly<{
  creation: Creation;
  // Motion is reduced or paused: show the finished name and leave without the pencil moving.
  still: boolean;
  refs: Readonly<{
    stage: RefObject<HTMLElement | null>;
    line: RefObject<HTMLElement | null>;
    name: RefObject<HTMLElement | null>;
    canvasHost: RefObject<HTMLElement | null>;
  }>;
  set: Readonly<{ phase: (phase: Phase) => void; path: (path: Path | null) => void; solid: (solid: boolean) => void }>;
}>;

function coloursFrom(element: HTMLElement) {
  const styles = getComputedStyle(element);
  const read = (part: string) => styles.getPropertyValue(`--pf-pencil-${part}`).trim();
  return { body: read("body"), wood: read("wood"), graphite: read("graphite"), ferrule: read("ferrule"), eraser: read("eraser") };
}

// Sizes the name to one line where it can, and says where the pencil must run to follow its edge.
function measure(stage: HTMLElement, line: HTMLElement, name: HTMLElement): Path | null {
  name.style.fontSize = "";
  name.style.whiteSpace = "nowrap";
  const max = Number.parseFloat(getComputedStyle(name).fontSize) || NAME_MAX_PX;
  const fit = fitName(name.scrollWidth, line.clientWidth, max, (max * NAME_MIN_PX) / NAME_MAX_PX);
  name.style.fontSize = `${fit.size}px`;
  name.style.whiteSpace = fit.oneLine ? "nowrap" : "normal";
  if (!fit.oneLine) return null;
  const outer = stage.getBoundingClientRect();
  const box = name.getBoundingClientRect();
  return { left: box.left - outer.left, top: box.top - outer.top + box.height * 0.72, travel: box.width };
}

// The three elements the slip measures, or null while any of them is not on the page yet.
function elementsOf(found: Readonly<{ stage: HTMLElement | null; line: HTMLElement | null; name: HTMLElement | null }>): Elements | null {
  const { stage, line, name } = found;
  if (!stage || !line) return null;
  if (!name) return null;
  return { stage, line, name };
}

// The 3D pencil is used only if it is ready before the writing starts; it is never swapped in half way. Null keeps the flat pencil,
// also when the scene cannot start.
function mountPencil(three: SceneModule | null, measured: Path | null, host: HTMLElement | null, stage: HTMLElement | null): PencilScene | null {
  if (!three || !measured) return null;
  if (!host || !stage) return null;
  try {
    return three.mountPencil(host, coloursFrom(stage));
  } catch {
    return null;
  }
}

// Timers, not animation events: the site's "reduce motion" setting removes animations, and the slip must still leave.
function scheduleExit(still: boolean, later: Later, setPhase: (phase: Phase) => void, close: () => void) {
  later(WRITE_MS + HOLD_MS, () => {
    if (still) {
      close();
      return;
    }
    setPhase("leaving");
    later(LEAVE_MS, close);
  });
}

// Waits for the name's font, measures the name and waits for the 3D part. Null once the slip has left the page.
async function prepare(playback: Playback, run: Run, els: Elements): Promise<Prepared | null> {
  const family = getComputedStyle(els.name).fontFamily;
  const loadingScene = playback.still ? null : within(loadScene(), SCENE_WAIT_MS);
  await within(document.fonts.load(`600 ${NAME_MAX_PX}px ${family}`, playback.creation.title), FONT_WAIT_MS);
  if (!run.live) return null;
  const measured = measure(els.stage, els.line, els.name);
  playback.set.path(measured);
  const three = await loadingScene;
  return run.live ? { measured, three } : null;
}

function begin(playback: Playback, run: Run, later: Later, close: () => void, prepared: Prepared) {
  const { refs, set, still } = playback;
  run.scene = mountPencil(prepared.three, prepared.measured, refs.canvasHost.current, refs.stage.current);
  if (run.scene) set.solid(true);
  set.phase(still ? "still" : "writing");
  run.scene?.write(WRITE_MS);
  scheduleExit(still, later, set.phase, close);
}

// Starts the slip's playback and returns what to call when it leaves the page.
export function startPlayback(playback: Playback): () => void {
  const run: Run = { live: true, scene: null };
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later: Later = (ms, work) => timers.push(setTimeout(work, ms));
  const close = () => clearCreation(playback.creation.id);

  void (async () => {
    const { stage, line, name } = playback.refs;
    const els = elementsOf({ stage: stage.current, line: line.current, name: name.current });
    const prepared = els && (await prepare(playback, run, els));
    if (prepared) begin(playback, run, later, close, prepared);
  })();

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") close();
  };
  window.addEventListener("keydown", onKey);
  return () => {
    run.live = false;
    timers.forEach(clearTimeout);
    window.removeEventListener("keydown", onKey);
    run.scene?.dispose();
    playback.set.solid(false);
  };
}
