// Only the three.js classes the ASCII solids are built from: shapes and their placing, no renderer. Importing this file on demand, instead of all of three, lets the build drop the rest.
export { BoxGeometry, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, Object3D, Path, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3 } from "three";
