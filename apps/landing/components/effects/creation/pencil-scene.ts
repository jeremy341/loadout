// The 3D pencil: one six-sided pencil on a clear canvas, matte and flat-shaded so it reads as cut card. Only this file imports
// three, and it is only loaded after a project has been created.
import {
  AmbientLight,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from "three";

export type PencilColours = Readonly<{ body: string; wood: string; graphite: string; ferrule: string; eraser: string }>;
export type PencilScene = Readonly<{ write: (ms: number) => void; dispose: () => void }>;

// The canvas is 96px square and one world unit is one CSS pixel, with the tip at (12, 84) like the flat pencil.
const SIZE = 96;
const TIP_X = 12;
const TIP_Y = 84;
const LEAN = (-40 * Math.PI) / 180;
const SCRIBBLE_HZ = 7;
const LIFT_MS = 160;

// Radius at the top, radius at the bottom, length, height of the middle above the tip, sides, colour.
const PARTS: readonly (readonly [number, number, number, number, number, keyof PencilColours])[] = [
  [2.4, 0.2, 7, 3.5, 6, "graphite"],
  [7.4, 2.4, 14, 14, 6, "wood"],
  [7.4, 7.4, 61, 51.5, 6, "body"],
  [7.8, 7.8, 8, 86, 18, "ferrule"],
  [6.4, 7.2, 9, 94.5, 18, "eraser"],
];

// Throws when the browser has no WebGL 2, so the caller can keep the flat pencil. The context is asked for here so a missing
// one is an ordinary exception and nothing is written to the console.
export function mountPencil(host: HTMLElement, colours: PencilColours): PencilScene {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!context) throw new Error("WebGL is not available");
  try {
    return buildPencil(host, canvas, context, colours);
  } catch (error) {
    // A half built scene has no dispose to call, so its context is given back here.
    context.getExtension("WEBGL_lose_context")?.loseContext();
    throw error;
  }
}

function buildPencil(host: HTMLElement, canvas: HTMLCanvasElement, context: WebGL2RenderingContext, colours: PencilColours): PencilScene {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(SIZE, SIZE);

  const camera = new OrthographicCamera(-TIP_X, SIZE - TIP_X, TIP_Y, TIP_Y - SIZE, 1, 600);
  camera.position.z = 300;

  const scene = new Scene();
  const sun = new DirectionalLight(0xffffff, 1.7);
  sun.position.set(-0.6, 0.5, 1);
  scene.add(new AmbientLight(0xffffff, 1.9), sun);

  const lean = new Group();
  const tilt = new Group();
  const roll = new Group();
  lean.rotation.z = LEAN;
  tilt.rotation.x = 0.32;
  lean.add(tilt);
  tilt.add(roll);
  scene.add(lean);

  const owned: { dispose: () => void }[] = [];
  for (const [top, bottom, length, middle, sides, colour] of PARTS) {
    const geometry = new CylinderGeometry(top, bottom, length, sides);
    const material = new MeshLambertMaterial({ color: new Color(colours[colour]), flatShading: sides === 6 });
    const mesh = new Mesh(geometry, material);
    mesh.position.y = middle;
    roll.add(mesh);
    owned.push(geometry, material);
  }

  let frame = 0;
  // The pose at a moment of the writing: small strokes that die away, a slow roll that catches the light, then a short lift.
  const pose = (elapsed: number, ms: number) => {
    const progress = Math.min(1, elapsed / ms);
    const strength = 1 - progress * progress;
    const stroke = Math.sin((elapsed / 1000) * SCRIBBLE_HZ * Math.PI * 2);
    const lift = Math.min(1, Math.max(0, elapsed - ms) / LIFT_MS);
    lean.rotation.z = LEAN + stroke * 0.07 * strength;
    lean.position.set(lift * 2, Math.abs(stroke) * 1.6 * strength + (1 - (1 - lift) ** 2) * 4, 0);
    roll.rotation.y = 0.35 + progress * 1.4;
    renderer.render(scene, camera);
  };

  pose(0, 1);
  host.appendChild(canvas);

  return {
    write(ms) {
      const start = performance.now();
      const step = (now: number) => {
        const elapsed = Math.max(0, now - start);
        pose(elapsed, ms);
        if (elapsed < ms + LIFT_MS) frame = requestAnimationFrame(step);
      };
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(step);
    },
    dispose() {
      cancelAnimationFrame(frame);
      owned.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
