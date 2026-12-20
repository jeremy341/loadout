// A small three.js scene drawn as text: a solid turns, the scene is rendered a few pixels per character, and each character cell is
// picked from a ramp by how bright and how covered it is. The three solids stand in for the section drawings they replace
// (a crate, the Track XP star, a ringed globe). Everything is created in the browser, on demand, and disposed with the field.
export type SolidShape = "crate" | "star" | "globe";
export type Solid = { frame: (angle: number) => string; dispose: () => void };

// Light to dense. The first character is a space: an empty cell.
const RAMP = " .,:;!ixo%&@";
// Pixels per character cell, each way. More means smoother edges.
const SS = 3;
// A character cell is about twice as tall as it is wide.
const CELL_ASPECT = 2;

export async function createSolid(shape: SolidShape, cols: number, rows: number): Promise<Solid> {
  const THREE = await import("three");
  const w = cols * SS;
  const h = rows * SS;
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
  renderer.setSize(w, h, false);
  renderer.setClearColor(0x000000, 0);
  const target = new THREE.WebGLRenderTarget(w, h);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, cols / (rows * CELL_ASPECT), 0.1, 60);
  camera.position.set(0, 0, shape === "globe" ? 11 : shape === "crate" ? 9.6 : 8);
  scene.add(new THREE.AmbientLight(0xffffff, 0.2));
  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(-3, 4, 6);
  scene.add(key);

  // Two tones, so edges and frames read against the panels they hold: the turn is easier to see when the surfaces differ.
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const dim = new THREE.MeshLambertMaterial({ color: 0x777777, flatShading: true });
  const geometries: { dispose: () => void }[] = [];
  const mesh = (geometry: import("three").BufferGeometry, using = material) => {
    geometries.push(geometry);
    return new THREE.Mesh(geometry, using);
  };
  const solid = new THREE.Group();

  if (shape === "crate") {
    // A crate: a bright frame round dim panels, with a brace across the front and back, so every face looks different as it turns.
    solid.add(mesh(new THREE.BoxGeometry(2.1, 2.1, 2.1), dim));
    const half = 1.1;
    const bar = 0.3;
    const long = 2.1 + bar;
    for (const y of [-half, half]) {
      for (const z of [-half, half]) {
        const along = mesh(new THREE.BoxGeometry(long, bar, bar));
        along.position.set(0, y, z);
        solid.add(along);
      }
    }
    for (const x of [-half, half]) {
      for (const z of [-half, half]) {
        const up = mesh(new THREE.BoxGeometry(bar, long, bar));
        up.position.set(x, 0, z);
        solid.add(up);
      }
      for (const y of [-half, half]) {
        const depth = mesh(new THREE.BoxGeometry(bar, bar, long));
        depth.position.set(x, y, 0);
        solid.add(depth);
      }
    }
    for (const z of [-1.06, 1.06]) {
      const brace = mesh(new THREE.BoxGeometry(0.24, 2.9, 0.12));
      brace.position.z = z;
      brace.rotation.z = Math.PI / 4;
      solid.add(brace);
    }
  } else if (shape === "star") {
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 === 0 ? 2.1 : 0.95;
      const angle = Math.PI / 2 + (i * Math.PI) / 5;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) star.moveTo(x, y);
      else star.lineTo(x, y);
    }
    star.closePath();
    const geometry = new THREE.ExtrudeGeometry(star, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.14, bevelSegments: 1 });
    geometry.center();
    solid.add(mesh(geometry));
  } else {
    solid.add(mesh(new THREE.IcosahedronGeometry(1.7, 1)));
    const ring = mesh(new THREE.TorusGeometry(2.7, 0.16, 5, 36));
    ring.rotation.x = Math.PI / 2.3;
    solid.add(ring);
  }
  scene.add(solid);

  const pixels = new Uint8Array(w * h * 4);

  return {
    frame(angle: number) {
      solid.rotation.y = angle;
      solid.rotation.x = shape === "globe" ? 0.25 : 0.35 + Math.sin(angle * 0.5) * 0.12;
      solid.rotation.z = shape === "globe" ? 0.3 : 0;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
      renderer.setRenderTarget(null);
      const lines: string[] = [];
      for (let row = 0; row < rows; row += 1) {
        let line = "";
        for (let col = 0; col < cols; col += 1) {
          let cover = 0;
          let light = 0;
          for (let j = 0; j < SS; j += 1) {
            // The target is read bottom-up.
            const y = h - 1 - (row * SS + j);
            for (let i = 0; i < SS; i += 1) {
              const at = (y * w + col * SS + i) * 4;
              if (pixels[at + 3] < 128) continue;
              cover += 1;
              light += (pixels[at] * 0.3 + pixels[at + 1] * 0.59 + pixels[at + 2] * 0.11) / 255;
            }
          }
          const share = cover / (SS * SS);
          if (share < 0.12) { line += " "; continue; }
          const tone = Math.max(0, Math.min(1, ((light / cover) - 0.05) / 0.85)) ** 0.8;
          const index = Math.max(1, Math.round(tone * (RAMP.length - 1) * (0.45 + 0.55 * share)));
          line += RAMP[index];
        }
        lines.push(line);
      }
      return lines.join("\n");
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
