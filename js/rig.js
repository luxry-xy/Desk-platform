// Turns the parametric parts into three.js meshes and a jointed rig (swivel, shoulder, elbow, wrist, leg hinges).
import * as THREE from "three";

export const COLORS = { wood: 0xcc9e66, wood2: 0xb38552, red: 0xcc1f24, dark: 0x38383c, petg: 0x8c9099, steel: 0xb9bbbf, rubber: 0x1c1c1c };
const MATS = {};
export function mat(col) {
  if (!MATS[col]) MATS[col] = new THREE.MeshStandardMaterial({ color: COLORS[col], roughness: col === "steel" ? 0.35 : 0.8, metalness: col === "steel" ? 0.6 : 0 });
  return MATS[col];
}
export const GHOST = new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.9, transparent: true, opacity: 0.35, depthWrite: false });

// MultiPolygon -> extruded geometry on a plane
export function extrude(poly, depth, plane) {
  const shapes = [];
  for (const pg of poly) {
    const pts = (r) => r.slice(0, -1).map(([x, y]) => new THREE.Vector2(x, y));
    const s = new THREE.Shape(pts(pg[0]));
    for (const h of pg.slice(1)) s.holes.push(new THREE.Path(pts(h)));
    shapes.push(s);
  }
  const g = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 1 });
  if (plane) {
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...plane.x), new THREE.Vector3(...plane.y), new THREE.Vector3(...plane.n));
    m.setPosition(...plane.o);
    g.applyMatrix4(m);
  }
  g.computeVertexNormals();
  return g;
}

// Builds every part as a mesh, grouped under pivots. Returns the rig with a setPose(state) function.
export function buildRig(info, { cradle = false } = {}) {
  const { ZS, P3, TY, TZ, J, N } = info;
  const root = new THREE.Group();
  const pivot = (parent, parentWorld, world) => { const p = new THREE.Group(); p.position.copy(world).sub(parentWorld); p.userData.world = world.clone(); parent.add(p); return p; };
  const O = new THREE.Vector3();
  const swivel = pivot(root, O, new THREE.Vector3(0, 50, 25));
  // one pivot per joint: shoulder, elbow(s), then the wrist
  const joints = [];
  let parent = swivel;
  for (let k = 0; k < N; k++) { const p = pivot(parent, parent.userData.world, new THREE.Vector3(0, J[k], ZS)); joints.push(p); parent = p; }
  const wrist = pivot(parent, parent.userData.world, new THREE.Vector3(0, J[N], ZS));
  const shoulder = joints[0], elbow = joints[1];
  const trayNode = new THREE.Group(); trayNode.matrixAutoUpdate = false; root.add(trayNode);
  const legL = info.design === 2 ? pivot(trayNode, O, new THREE.Vector3(-info.xa, TY, info.za)) : null;
  const legR = info.design === 2 ? pivot(trayNode, O, new THREE.Vector3(info.xa, TY, info.za)) : null;
  const baseNode = new THREE.Group(); root.add(baseNode);
  const fixed = new THREE.Group(); root.add(fixed);
  const cradleNode = new THREE.Group(); root.add(cradleNode); cradleNode.visible = cradle;
  const holders = { clamp: fixed, yoke: swivel, ...Object.fromEntries(joints.map((j, i) => ["arm" + (i + 1), j])), tray: trayNode, legL, legR, base: baseNode, cradle: cradleNode };
  const meshes = [];
  for (const p of info.parts) {
    const h = holders[p.group]; if (!h) continue;
    const m = new THREE.Mesh(extrude(p.poly, p.depth, p.plane), mat(p.color));
    const off = h.userData.world || O;
    m.position.copy(off).negate();
    m.castShadow = m.receiveShadow = true;
    m.userData = { group: p.group, tag: p.tag, color: p.color, tpl: p.tpl };
    h.add(m); meshes.push(m);
  }
  const rig = { root, swivel, shoulder, elbow, joints, wrist, trayNode, legL, legR, baseNode, cradleNode, meshes, info, desk: new THREE.Vector3(), deskLift: 0 };
  rig.setDesk = (x, y) => { rig.desk.set(x, y, 0); baseNode.position.set(x, y - TY, 0); rig.deskLift = info.design === 1 ? info.baseTop - TZ : -info.legFoot; };
  const D2R = Math.PI / 180, ease = (t) => t * t * (3 - 2 * t);
  const mA = new THREE.Matrix4(), tmp = new THREE.Matrix4(), pA = new THREE.Vector3(), pB = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), sc = new THREE.Vector3();
  rig.setPose = (s) => {
    swivel.rotation.z = s.sw * D2R;
    // CAD convention: a positive angle moves the child down
    const ang = [s.sh, s.el, s.el2 || 0, s.el3 || 0];
    joints.forEach((j, k) => (j.rotation.x = -ang[k] * D2R));
    wrist.rotation.x = -s.wr * D2R;
    root.updateMatrixWorld(true);
    const o = s.off || 0;
    const lift = 45 * ease(Math.min(o / 0.15, 1));
    mA.copy(wrist.matrixWorld).multiply(tmp.makeTranslation(0, -P3, -ZS)).multiply(tmp.makeTranslation(0, 0, lift));
    mA.premultiply(tmp.copy(root.matrixWorld).invert());
    if (o <= 0.15) trayNode.matrix.copy(mA);
    else {
      const t = ease(Math.min((o - 0.15) / 0.7, 1)), drop = o > 0.85 ? ease((o - 0.85) / 0.15) : 0;
      mA.decompose(pA, qA, sc);
      pB.set(rig.desk.x, rig.desk.y - TY, rig.deskLift + 60 * (1 - drop)); qB.identity();
      pA.lerp(pB, t); pA.z += Math.sin(Math.PI * t) * 160;
      qA.slerp(qB, t);
      trayNode.matrix.compose(pA, qA, sc.set(1, 1, 1));
    }
    trayNode.matrixWorldNeedsUpdate = true;
    if (legL) { legL.rotation.y = (-Math.PI / 2) * (1 - (s.leg || 0)); legR.rotation.y = (Math.PI / 2) * (1 - (s.leg || 0)); }
    root.updateMatrixWorld(true);
  };
  rig.dispose = () => { for (const m of meshes) m.geometry.dispose(); };
  return rig;
}
