// A small three.js scene drawn as text: a solid turns, the scene is rendered a few pixels per character, and each character cell is
// picked from a ramp by how bright and how covered it is. The three solids stand in for the section drawings they replace
// (a crate, the Track XP star, a ringed globe). Everything is created in the browser, on demand, and disposed with the field.
export type SolidShape = "crate" | "star" | "globe" | "gear" | "planet" | "chip" | "gift" | "builder";
export type Solid = { frame: (angle: number) => string; dispose: () => void };

// Light to dense. The first character is a space: an empty cell.
const RAMP = " .,:;!ixo%&@";
// Pixels per character cell, each way. More means smoother edges.
const SS = 3;
// A character cell is about twice as tall as it is wide.
const CELL_ASPECT = 2;

type Three = typeof import("./three-parts");
type Geometry = import("three").BufferGeometry;
type Material = import("three").Material;
type Mesh = import("three").Mesh;
// Makes a mesh from a geometry, in the bright material unless another is given, and keeps the geometry for dispose().
type MeshMaker = (geometry: Geometry, using?: Material) => Mesh;
type Parts = { THREE: Three; mesh: MeshMaker; dim: Material };

// How far back the camera stands for each solid, so each fills the field about the same.
const CAMERA_Z: Record<SolidShape, number> = { crate: 9.6, star: 8, globe: 11, gear: 8, planet: 8, chip: 8, gift: 8, builder: 8 };

type Vec3 = [number, number, number];

// The twelve edges of a cube with corners at ±half: four along each axis, each placed by its two fixed coordinates.
type Edge = { size: Vec3; at: Vec3 };
function crateEdges(half: number, long: number, bar: number): Edge[] {
  const corners = [-half, half].flatMap((a) => [-half, half].map((b): [number, number] => [a, b]));
  return [
    ...corners.map(([y, z]): Edge => ({ size: [long, bar, bar], at: [0, y, z] })),
    ...corners.map(([x, z]): Edge => ({ size: [bar, long, bar], at: [x, 0, z] })),
    ...corners.map(([x, y]): Edge => ({ size: [bar, bar, long], at: [x, y, 0] })),
  ];
}

// A crate: a bright frame round dim panels, with a brace across the front and back, so every face looks different as it turns.
function buildCrate({ THREE, mesh, dim }: Parts, solid: import("three").Group) {
  solid.add(mesh(new THREE.BoxGeometry(2.1, 2.1, 2.1), dim));
  const bar = 0.3;
  for (const edge of crateEdges(1.1, 2.1 + bar, bar)) {
    const part = mesh(new THREE.BoxGeometry(...edge.size));
    part.position.set(...edge.at);
    solid.add(part);
  }
  for (const z of [-1.06, 1.06]) {
    const brace = mesh(new THREE.BoxGeometry(0.24, 2.9, 0.12));
    brace.position.z = z;
    brace.rotation.z = Math.PI / 4;
    solid.add(brace);
  }
}

// The Track XP star: five points, extruded with a small bevel.
function buildStar({ THREE, mesh }: Parts, solid: import("three").Group) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? 2.1 : 0.95;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    return new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius);
  });
  const star = new THREE.Shape(points);
  star.closePath();
  const geometry = new THREE.ExtrudeGeometry(star, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.14, bevelSegments: 1 });
  geometry.center();
  solid.add(mesh(geometry));
}

// A ringed globe.
function buildGlobe({ THREE, mesh }: Parts, solid: import("three").Group) {
  solid.add(mesh(new THREE.IcosahedronGeometry(1.7, 1)));
  const ring = mesh(new THREE.TorusGeometry(2.7, 0.16, 5, 36));
  ring.rotation.x = Math.PI / 2.3;
  solid.add(ring);
}

function buildGear({ THREE, mesh }: Parts, solid: import("three").Group) {
    const wheel = new THREE.Shape();
    for (let i = 0; i < 32; i += 1) {
      const a = i * Math.PI / 16;
      const radius = i % 4 === 1 || i % 4 === 2 ? 2 : 1.6;
      if (i === 0) wheel.moveTo(Math.cos(a) * radius, Math.sin(a) * radius);
      else wheel.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
    }
    wheel.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.6, 0, Math.PI * 2, true);
    wheel.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(wheel, { depth: 0.55, bevelEnabled: false });
    geometry.center();
    solid.add(mesh(geometry));

}

function buildChip({ THREE, mesh, dim }: Parts, solid: import("three").Group) {
    solid.add(mesh(new THREE.BoxGeometry(2.6, 2.6, 0.5), dim));
    solid.add(mesh(new THREE.BoxGeometry(1.4, 1.4, 0.62)));
    for (let i = -2; i <= 2; i += 1) {
      for (const sign of [-1, 1]) {
        const horizontal = mesh(new THREE.BoxGeometry(0.65, 0.18, 0.18));
        horizontal.position.set(sign * 1.55, i * 0.45, 0);
        solid.add(horizontal);
        const vertical = mesh(new THREE.BoxGeometry(0.18, 0.65, 0.18));
        vertical.position.set(i * 0.45, sign * 1.55, 0);
        solid.add(vertical);
      }
    }

}

function buildGift({ THREE, mesh, dim }: Parts, solid: import("three").Group) {
    solid.add(mesh(new THREE.BoxGeometry(2.3, 2, 1.8), dim));
    const lid = mesh(new THREE.BoxGeometry(2.55, 0.35, 2));
    lid.position.y = 1.1; solid.add(lid);
    solid.add(mesh(new THREE.BoxGeometry(0.32, 2.4, 2.04)));
    for (const sign of [-1, 1]) {
      const bow = mesh(new THREE.TorusGeometry(0.45, 0.13, 6, 16));
      bow.position.set(sign * 0.42, 1.55, 0); bow.rotation.z = sign * 0.55;
      solid.add(bow);
    }

}

function buildBuilder({ THREE, mesh, dim }: Parts, solid: import("three").Group) {
    const body = mesh(new THREE.BoxGeometry(1.9, 1.4, 0.8), dim);
    body.position.y = -0.75; solid.add(body);
    const head = mesh(new THREE.SphereGeometry(0.75, 12, 8));
    head.position.y = 0.55; solid.add(head);
    const helmet = mesh(new THREE.SphereGeometry(0.82, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2));
    helmet.position.y = 0.7; solid.add(helmet);
    const brim = mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 12));
    brim.position.y = 0.72; solid.add(brim);

}

function buildPlanet({ THREE, mesh }: Parts, solid: import("three").Group) {
  solid.add(mesh(new THREE.IcosahedronGeometry(1.7, 1)));
}

const BUILDERS: Record<SolidShape, (parts: Parts, solid: import("three").Group) => void> = { crate: buildCrate, star: buildStar, globe: buildGlobe, gear: buildGear, chip: buildChip, gift: buildGift, builder: buildBuilder, planet: buildPlanet };

type Image = { pixels: Uint8Array; w: number; h: number };

// How many of a cell's SS × SS pixels are covered, and their summed brightness. The target is read bottom-up.
function sampleCell({ pixels, w, h }: Image, row: number, col: number) {
  let cover = 0;
  let light = 0;
  for (let j = 0; j < SS; j += 1) {
    const y = h - 1 - (row * SS + j);
    for (let i = 0; i < SS; i += 1) {
      const at = (y * w + col * SS + i) * 4;
      const seen = pixels[at + 3] >= 128;
      cover += seen ? 1 : 0;
      light += seen ? (pixels[at] * 0.3 + pixels[at + 1] * 0.59 + pixels[at + 2] * 0.11) / 255 : 0;
    }
  }
  return { cover, light };
}

// The ramp character for a cell: empty when barely covered, denser the brighter and fuller it is.
function cellChar({ cover, light }: { cover: number; light: number }) {
  const share = cover / (SS * SS);
  if (share < 0.12) return " ";
  const tone = Math.max(0, Math.min(1, ((light / cover) - 0.05) / 0.85)) ** 0.8;
  return RAMP[Math.max(1, Math.round(tone * (RAMP.length - 1) * (0.45 + 0.55 * share)))];
}

function toText(image: Image, cols: number, rows: number) {
  const lines: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    let line = "";
    for (let col = 0; col < cols; col += 1) line += cellChar(sampleCell(image, row, col));
    lines.push(line);
  }
  return lines.join("\n");
}

export async function createSolid(shape: SolidShape, cols: number, rows: number): Promise<Solid> {
  const THREE = await import("./three-parts");
  const w = cols * SS;
  const h = rows * SS;
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
  renderer.setSize(w, h, false);
  renderer.setClearColor(0x000000, 0);
  const target = new THREE.WebGLRenderTarget(w, h);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, cols / (rows * CELL_ASPECT), 0.1, 60);
  camera.position.set(0, 0, CAMERA_Z[shape]);
  scene.add(new THREE.AmbientLight(0xffffff, 0.2));
  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(-3, 4, 6);
  scene.add(key);

  // Two tones, so edges and frames read against the panels they hold: the turn is easier to see when the surfaces differ.
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const dim = new THREE.MeshLambertMaterial({ color: 0x777777, flatShading: true });
  const geometries: { dispose: () => void }[] = [];
  const mesh: MeshMaker = (geometry, using = material) => {
    geometries.push(geometry);
    return new THREE.Mesh(geometry, using);
  };
  const solid = new THREE.Group();
  BUILDERS[shape]({ THREE, mesh, dim }, solid);
  scene.add(solid);

  const image: Image = { pixels: new Uint8Array(w * h * 4), w, h };
  const globe = shape === "globe";

  return {
    frame(angle: number) {
      solid.rotation.y = angle;
      solid.rotation.x = globe ? 0.25 : 0.35 + Math.sin(angle * 0.5) * 0.12;
      solid.rotation.z = globe ? 0.3 : 0;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, w, h, image.pixels);
      renderer.setRenderTarget(null);
      return toText(image, cols, rows);
    },
    dispose() {
      geometries.forEach((geometry) => geometry.dispose());
      material.dispose();
      dim.dispose();
      target.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
