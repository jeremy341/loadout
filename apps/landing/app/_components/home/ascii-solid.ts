// A small 3D solid drawn as text: it turns, it is rendered a few pixels per character, and each character cell is picked from a
// ramp by how bright and how covered it is. three.js only builds the shapes, once. The picture is about a hundred pixels wide, so
// it is filled in plain JavaScript: drawing it with WebGL meant reading every frame back from the graphics card, which stops the
// page until the card has finished all its other work, and one WebGL context per drawing.
export type SolidShape = "crate" | "star" | "globe" | "gear" | "planet" | "chip" | "gift" | "builder";
export type Solid = { frame: (angle: number) => string };

// Light to dense. The first character is a space: an empty cell.
const RAMP = " .,:;!ixo%&@";
// Pixels per character cell, each way. More means smoother edges.
const SS = 3;
// A character cell is about twice as tall as it is wide.
const CELL_ASPECT = 2;

type Three = typeof import("./three-parts");
type Geometry = import("three").BufferGeometry;
type Object3D = import("three").Object3D;
// Makes a part from a geometry, in the bright tone unless another is given. The caller places it.
type MeshMaker = (geometry: Geometry, tone?: number) => Object3D;
type Parts = { THREE: Three; mesh: MeshMaker; dim: number };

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
function buildCrate({ THREE, mesh, dim }: Parts, solid: Object3D) {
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
function buildStar({ THREE, mesh }: Parts, solid: Object3D) {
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
function buildGlobe({ THREE, mesh }: Parts, solid: Object3D) {
  solid.add(mesh(new THREE.IcosahedronGeometry(1.7, 1)));
  const ring = mesh(new THREE.TorusGeometry(2.7, 0.16, 5, 36));
  ring.rotation.x = Math.PI / 2.3;
  solid.add(ring);
}

function buildGear({ THREE, mesh }: Parts, solid: Object3D) {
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

function buildChip({ THREE, mesh, dim }: Parts, solid: Object3D) {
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

function buildGift({ THREE, mesh, dim }: Parts, solid: Object3D) {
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

function buildBuilder({ THREE, mesh, dim }: Parts, solid: Object3D) {
    const body = mesh(new THREE.BoxGeometry(1.9, 1.4, 0.8), dim);
    body.position.y = -0.75; solid.add(body);
    const head = mesh(new THREE.SphereGeometry(0.75, 12, 8));
    head.position.y = 0.55; solid.add(head);
    const helmet = mesh(new THREE.SphereGeometry(0.82, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2));
    helmet.position.y = 0.7; solid.add(helmet);
    const brim = mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 12));
    brim.position.y = 0.72; solid.add(brim);

}

function buildPlanet({ THREE, mesh }: Parts, solid: Object3D) {
  solid.add(mesh(new THREE.IcosahedronGeometry(1.7, 1)));
}

const BUILDERS: Record<SolidShape, (parts: Parts, solid: Object3D) => void> = { crate: buildCrate, star: buildStar, globe: buildGlobe, gear: buildGear, chip: buildChip, gift: buildGift, builder: buildBuilder, planet: buildPlanet };

// Two tones, so edges and frames read against the panels they hold: the turn is easier to see when the surfaces differ. The dim one is
// #777 as linear light.
const BRIGHT = 1;
const DIM = 0.184;
const AMBIENT = 0.2;
const LAMP = 2.6;
const LAMP_FROM: Vec3 = [-3, 4, 6];
const FIELD_OF_VIEW = 32;

// The solid as loose triangles in its own space: nine numbers a triangle for the corners, three for the way it faces, one for its tone.
type Triangles = { corners: Float32Array; facing: Float32Array; tone: Float32Array; count: number };

function toTriangles(THREE: Three, parts: { geometry: Geometry; part: Object3D; tone: number }[]): Triangles {
  const corners: number[] = [];
  const facing: number[] = [];
  const tones: number[] = [];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [ab, ac] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const { geometry, part, tone } of parts) {
    part.updateMatrix();
    const at = geometry.getAttribute("position");
    const index = geometry.getIndex();
    const total = index ? index.count : at.count;
    for (let i = 0; i < total; i += 3) {
      [a, b, c].forEach((corner, k) => corner.fromBufferAttribute(at, index ? index.getX(i + k) : i + k).applyMatrix4(part.matrix));
      const normal = ab.subVectors(b, a).cross(ac.subVectors(c, a));
      if (normal.lengthSq() < 1e-12) continue; // the slivers at a sphere's poles
      normal.normalize();
      corners.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      facing.push(normal.x, normal.y, normal.z);
      tones.push(tone);
    }
    geometry.dispose();
  }
  return { corners: new Float32Array(corners), facing: new Float32Array(facing), tone: new Float32Array(tones), count: tones.length };
}

// The solid's turn as the nine numbers of a rotation matrix, row by row (three.js's XYZ order).
function turn(x: number, y: number, z: number) {
  const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
}

// What the solid is drawn into: per pixel, how near the nearest surface is (0 where there is none) and how bright.
type Picture = { near: Float32Array; light: Float32Array; w: number; h: number };
// Three corners on the picture: across, down and nearness for each.
type Face = Float32Array;

// Fills one triangle, keeping the nearest surface at each pixel. Triangles facing away are skipped.
function fill({ near, light, w, h }: Picture, face: Face, shade: number) {
  const [ax, ay, an, bx, by, bn, cx, cy, cn] = face;
  const area = (cx - ax) * (by - ay) - (bx - ax) * (cy - ay);
  if (area <= 0) return;
  const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
  const right = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
  const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
  const bottom = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
  for (let row = top; row <= bottom; row += 1) {
    const y = row + 0.5;
    for (let col = left; col <= right; col += 1) {
      const x = col + 0.5;
      const u = (cx - bx) * (y - by) - (cy - by) * (x - bx);
      const v = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
      const t = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      if (u > 0 || v > 0 || t > 0) continue;
      const nearness = -(u * an + v * bn + t * cn) / area;
      const at = row * w + col;
      if (nearness <= near[at]) continue;
      near[at] = nearness;
      light[at] = shade;
    }
  }
}

// How many of a cell's SS × SS pixels are covered, and their summed brightness.
function sampleCell({ near, light, w }: Picture, row: number, col: number) {
  const cell = { cover: 0, light: 0 };
  for (let j = 0; j < SS; j += 1) {
    for (let i = 0; i < SS; i += 1) {
      const at = (row * SS + j) * w + col * SS + i;
      if (near[at] === 0) continue;
      cell.cover += 1;
      cell.light += light[at];
    }
  }
  return cell;
}

// The ramp character for a cell: empty when barely covered, denser the brighter and fuller it is.
function cellChar({ cover, light }: { cover: number; light: number }) {
  const share = cover / (SS * SS);
  if (share < 0.12) return " ";
  const tone = Math.max(0, Math.min(1, ((light / cover) - 0.05) / 0.85)) ** 0.8;
  return RAMP[Math.max(1, Math.round(tone * (RAMP.length - 1) * (0.45 + 0.55 * share)))];
}

function toText(picture: Picture, cols: number, rows: number) {
  const lines: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    let line = "";
    for (let col = 0; col < cols; col += 1) line += cellChar(sampleCell(picture, row, col));
    lines.push(line);
  }
  return lines.join("\n");
}

export async function createSolid(shape: SolidShape, cols: number, rows: number): Promise<Solid> {
  const THREE = await import("./three-parts");
  const parts: Parameters<typeof toTriangles>[1] = [];
  const mesh: MeshMaker = (geometry, tone = BRIGHT) => {
    const part = new THREE.Object3D();
    parts.push({ geometry, part, tone });
    return part;
  };
  BUILDERS[shape]({ THREE, mesh, dim: DIM }, new THREE.Object3D());
  const { corners, facing, tone, count } = toTriangles(THREE, parts);

  const w = cols * SS;
  const h = rows * SS;
  const picture: Picture = { near: new Float32Array(w * h), light: new Float32Array(w * h), w, h };
  const face: Face = new Float32Array(9);
  const lamp = LAMP_FROM.map((value) => value / Math.hypot(...LAMP_FROM));
  const zoomY = 1 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
  const zoomX = zoomY / (cols / (rows * CELL_ASPECT));
  const globe = shape === "globe";

  return {
    frame(angle: number) {
      const m = turn(globe ? 0.25 : 0.35 + Math.sin(angle * 0.5) * 0.12, angle, globe ? 0.3 : 0);
      // The lamp stays put while the solid turns: turning the lamp the other way instead saves turning every face.
      const lx = m[0] * lamp[0] + m[3] * lamp[1] + m[6] * lamp[2];
      const ly = m[1] * lamp[0] + m[4] * lamp[1] + m[7] * lamp[2];
      const lz = m[2] * lamp[0] + m[5] * lamp[1] + m[8] * lamp[2];
      picture.near.fill(0);
      for (let i = 0; i < count; i += 1) {
        for (let k = 0; k < 9; k += 3) {
          const x = corners[i * 9 + k];
          const y = corners[i * 9 + k + 1];
          const z = corners[i * 9 + k + 2];
          const nearness = 1 / (CAMERA_Z[shape] - (m[6] * x + m[7] * y + m[8] * z));
          face[k] = (zoomX * (m[0] * x + m[1] * y + m[2] * z) * nearness * 0.5 + 0.5) * w;
          face[k + 1] = (0.5 - zoomY * (m[3] * x + m[4] * y + m[5] * z) * nearness * 0.5) * h;
          face[k + 2] = nearness;
        }
        const lit = Math.max(0, facing[i * 3] * lx + facing[i * 3 + 1] * ly + facing[i * 3 + 2] * lz);
        fill(picture, face, (tone[i] * (AMBIENT + LAMP * lit)) / Math.PI);
      }
      return toText(picture, cols, rows);
    },
  };
}
