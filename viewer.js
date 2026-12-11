// Interactive 3D viewer for the laptop arm. Same parts, joints and joint limits as the Onshape assemblies.
// Model units: millimetres, Z up (built by tools/make_web_model.py).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const root = document.getElementById("viewer");
const canvasBox = root.querySelector(".v-canvas");
const caption = root.querySelector(".v-caption");
const playBtn = root.querySelector("[data-play]");
const loading = root.querySelector(".v-loading");

// ---------- sizes (same as DP 0 Settings) ----------
const IN = 25.4, T = 0.25 * IN, S = 110, B = 0.5 * IN, W = 15 * IN, D = 9.25 * IN;
const SWY = 50, JAW = 25, ZS = JAW + 48, P1 = SWY, P2 = P1 + 220, P3 = P2 + 220, TY = P3 + 40, TZ = ZS + 60;
const XA = W / 2 - 25, ZA = TZ - 16;            // folding-leg hinge axis
const DESK = new THREE.Vector3(700, -150, 0);   // where the mini desk sits on the shelf
const DESK_LIFT = 25.75;                         // tray rises this much when it sits on the base / its own legs

// ---------- joints: values in Onshape degrees, with the assembly's limits ----------
const JOINTS = {
  sw:  { label: "Swivel",   min: -90, max: 90,  unit: "°" },
  sh:  { label: "Shoulder", min: -80, max: 10,  unit: "°" },
  el:  { label: "Elbow",    min: -60, max: 145, unit: "°" },
  wr:  { label: "Wrist",    min: -26, max: 100, unit: "°" },
  off: { label: "Tray on arm ⇄ mini desk", min: 0, max: 1, unit: "" },
  leg: { label: "Legs folded ⇄ down", min: 0, max: 1, unit: "", d2: true },
};
const WRIST_MIN = { 1: -26, 2: -20 };
const state = { sw: 0, sh: -35, el: 35, wr: 0, off: 0, leg: 0 };

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
canvasBox.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 10, 20000);
camera.up.set(0, 0, 1);
camera.position.set(1050, 1150, 760);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(260, 60, 90);
controls.enableDamping = true;
controls.minDistance = 300; controls.maxDistance = 4000;
controls.maxPolarAngle = Math.PI * 0.52;

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-600, 900, 1700);
sun.target.position.set(250, 100, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -900, right: 1200, top: 900, bottom: -900, near: 100, far: 4000 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// the shelf board the clamp grips (front edge at y = 0, top at z = 0)
const board = new THREE.Mesh(new THREE.BoxGeometry(1700, 320, B),
  new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.9 }));
board.position.set(220, -160, -B / 2);
board.receiveShadow = true;
scene.add(board);
const wall = new THREE.Mesh(new THREE.PlaneGeometry(1700, 700), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide }));
wall.rotation.x = Math.PI / 2; wall.position.set(220, -320, 330); wall.receiveShadow = true;
scene.add(wall);

// ---------- rig ----------
const rig = new THREE.Group(); scene.add(rig);
function pivot(parent, parentWorld, world) {
  const p = new THREE.Group();
  p.position.copy(world).sub(parentWorld);
  parent.add(p);
  p.userData.world = world.clone();
  return p;
}
const O = new THREE.Vector3();
const swivel = pivot(rig, O, new THREE.Vector3(0, SWY, JAW));
const shoulder = pivot(swivel, swivel.userData.world, new THREE.Vector3(0, P1, ZS));
const elbow = pivot(shoulder, shoulder.userData.world, new THREE.Vector3(0, P2, ZS));
const wrist = pivot(elbow, elbow.userData.world, new THREE.Vector3(0, P3, ZS));
const trayNode = new THREE.Group(); trayNode.matrixAutoUpdate = false; rig.add(trayNode);
const legL = pivot(trayNode, O, new THREE.Vector3(-XA, TY, ZA));
const legR = pivot(trayNode, O, new THREE.Vector3(XA, TY, ZA));
const baseNode = new THREE.Group(); rig.add(baseNode);
baseNode.position.set(DESK.x - 650, DESK.y - TY, 0);
const fixed = new THREE.Group(); rig.add(fixed);
const cradleNode = new THREE.Group(); rig.add(cradleNode);
// stand the HDMI cradle on the shelf against the wall
cradleNode.rotation.z = Math.PI; cradleNode.position.set(-720, -300, -128);

const HOLDERS = { clamp: fixed, yoke: swivel, lower: shoulder, upper: elbow, tray: trayNode, legL, legR, base: baseNode, cradle: cradleNode };
const JOINT_OF = { yoke: "sw", lower: "sh", upper: "el", tray: "wr", legL: "leg", legR: "leg" };

const loader = new GLTFLoader();
const models = {};
let design = 1;

function loadDesign(n) {
  if (models[n]) return Promise.resolve(models[n]);
  return new Promise((res, rej) => loader.load(`models/design${n}.glb`, (gl) => {
    const byGroup = {};
    gl.scene.updateMatrixWorld(true);
    gl.scene.traverse((o) => {
      if (!o.isMesh) return;
      const name = (o.name.includes("__") ? o.name : o.parent?.name || "").split("__")[0];
      const m = new THREE.Mesh(o.geometry, o.material);
      m.applyMatrix4(o.matrixWorld);
      m.castShadow = m.receiveShadow = true;
      m.userData.group = name;
      (byGroup[name] ||= []).push(m);
    });
    models[n] = byGroup; res(byGroup);
  }, undefined, rej));
}

function mount(byGroup) {
  for (const h of Object.values(HOLDERS)) for (const c of [...h.children]) if (c.isMesh) h.remove(c);
  for (const [grp, list] of Object.entries(byGroup)) {
    const h = HOLDERS[grp]; if (!h) continue;
    const off = h.userData.world || O;   // parts are modelled in world coordinates: shift into the pivot's frame
    for (const m of list) { m.position.copy(off).negate(); h.add(m); }
  }
}

// ---------- pose ----------
const D2R = Math.PI / 180;
const ease = (t) => t * t * (3 - 2 * t);
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), tmp = new THREE.Matrix4();
const pA = new THREE.Vector3(), pB = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), sc = new THREE.Vector3();
function applyPose() {
  swivel.rotation.z = state.sw * D2R;
  shoulder.rotation.x = -state.sh * D2R;   // Onshape: positive angle moves the child down
  elbow.rotation.x = -state.el * D2R;
  wrist.rotation.x = -state.wr * D2R;
  rig.updateMatrixWorld(true);
  // tray: riding on the wrist bolts -> lift off -> travel -> set down on the desk
  const o = state.off;
  const lift = 45 * ease(Math.min(o / 0.15, 1));
  mA.copy(wrist.matrixWorld).multiply(tmp.makeTranslation(-0, -P3, -ZS)).multiply(tmp.makeTranslation(0, 0, lift));
  mA.premultiply(tmp.copy(rig.matrixWorld).invert());
  if (o <= 0.15) trayNode.matrix.copy(mA);
  else {
    const t = ease(Math.min((o - 0.15) / 0.7, 1));
    const drop = o > 0.85 ? ease((o - 0.85) / 0.15) : 0;
    mA.decompose(pA, qA, sc);
    pB.set(DESK.x, DESK.y - TY, DESK_LIFT + 60 * (1 - drop)); qB.identity();
    pA.lerp(pB, t); pA.z += Math.sin(Math.PI * t) * 160;
    qA.slerp(qB, t);
    trayNode.matrix.compose(pA, qA, sc.set(1, 1, 1));
  }
  trayNode.matrixWorldNeedsUpdate = true;
  legL.rotation.y = -Math.PI / 2 * (1 - state.leg);   // built unfolded; folded = 90° in towards the middle
  legR.rotation.y = Math.PI / 2 * (1 - state.leg);
  syncSliders();
}

// ---------- sliders ----------
const sliderBox = root.querySelector(".v-sliders");
const sliders = {};
for (const [k, j] of Object.entries(JOINTS)) {
  const row = document.createElement("label");
  row.className = "v-row" + (j.d2 ? " d2only" : "");
  const isFrac = j.max === 1;
  row.innerHTML = `<span>${j.label}</span><input type="range" min="${j.min}" max="${j.max}" step="${isFrac ? 0.01 : 1}"><output></output>`;
  const input = row.querySelector("input"), out = row.querySelector("output");
  input.addEventListener("input", () => { pause(); state[k] = +input.value; clampState(); applyPose(); });
  sliders[k] = { input, out, isFrac };
  sliderBox.appendChild(row);
}
function clampState() {
  JOINTS.wr.min = WRIST_MIN[design];
  for (const [k, j] of Object.entries(JOINTS)) state[k] = Math.min(j.max, Math.max(j.min, state[k]));
  if (design === 1) state.leg = 0;
}
function syncSliders() {
  for (const [k, s] of Object.entries(sliders)) {
    s.input.min = JOINTS[k].min;
    s.input.value = state[k];
    s.out.textContent = s.isFrac ? Math.round(state[k] * 100) + "%" : Math.round(state[k]) + JOINTS[k].unit;
  }
}

// ---------- drag a part to move its joint (like dragging in the Onshape assembly) ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let drag = null;
renderer.domElement.addEventListener("pointerdown", (e) => {
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(rig.children, true).find((h) => JOINT_OF[h.object.userData.group]);
  if (!hit) return;
  let k = JOINT_OF[hit.object.userData.group];
  if (k === "wr" && state.off > 0.01) return;
  if (k === "leg" && design === 1) return;
  pause();
  drag = { k, x: e.clientX, y: e.clientY, v: state[k] };
  controls.enabled = false;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener("pointermove", (e) => {
  if (!drag) { hover(e); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  const k = drag.k;
  state[k] = k === "sw" ? drag.v + dx * 0.4 : k === "leg" ? drag.v + dy * 0.006 : drag.v + dy * 0.4;
  clampState(); applyPose();
});
const endDrag = () => { if (drag) { drag = null; controls.enabled = true; } };
renderer.domElement.addEventListener("pointerup", endDrag);
renderer.domElement.addEventListener("pointercancel", endDrag);
function hover(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(rig.children, true).find((h) => JOINT_OF[h.object.userData.group]);
  renderer.domElement.style.cursor = hit ? "grab" : "";
}

// ---------- showcase (Start / Pause) ----------
const HOME = { sw: 0, sh: -35, el: 35, wr: 0, off: 0, leg: 0 };
function showcase(d) {
  const k = [
    { t: 1.2, to: HOME, cap: "Arm mode: the tray rides on a twin friction arm" },
    { t: 2.2, to: { sw: -65 }, cap: "Swings side to side on the swivel (±90°)" },
    { t: 2.6, to: { sw: 55 }, cap: "Swings side to side on the swivel (±90°)" },
    { t: 2.6, to: { sw: 0, sh: -70, el: 70 }, cap: "Raises up to standing height, tray stays level" },
    { t: 2.6, to: { sh: 0, el: 0 }, cap: "Reaches out about 44 cm from the shelf" },
    { t: 2.2, to: { sh: -45, el: 45, wr: -20 }, cap: "Tilts the laptop back toward you" },
    { t: 2.0, to: { wr: 30 }, cap: "…or forward, for reading or drawing" },
    { t: 3.0, to: { sw: 80, sh: -80, el: 100, wr: -20 }, cap: "Folds out of the way when you're done" },
    { t: 2.4, to: { sw: 0, sh: -40, el: 40, wr: 0 }, cap: "Lift the tray straight off the wrist bolts…" },
  ];
  if (d === 1) k.push(
    { t: 3.6, to: { off: 1 }, cap: "…and set it on the desk base: mini desk mode" },
    { t: 2.2, to: {}, cap: "Mini desk mode" },
    { t: 3.6, to: { off: 0 }, cap: "Drop it back on the arm, no tools" });
  else k.push(
    { t: 1.8, to: { off: 0.5 }, cap: "…the folding legs are built into the tray" },
    { t: 1.8, to: { leg: 1, off: 0.6 }, cap: "Swing both legs down" },
    { t: 1.8, to: { off: 1 }, cap: "Set it down: mini desk mode" },
    { t: 2.0, to: {}, cap: "Mini desk mode" },
    { t: 1.8, to: { off: 0.55 }, cap: "Pick it up, fold the legs flat…" },
    { t: 1.6, to: { leg: 0, off: 0.45 }, cap: "Pick it up, fold the legs flat…" },
    { t: 1.8, to: { off: 0 }, cap: "…and drop it back on the arm" });
  // resolve each key into a full pose
  let cur = { ...HOME };
  return k.map((s) => { const from = cur; cur = { ...cur, ...s.to }; return { ...s, from, to: cur }; });
}
let timeline = showcase(1), playing = false, clock = 0, last = 0;
function play() {
  if (playing) return;
  timeline = showcase(design);
  // start from the nearest moment: blend from wherever the model is now into the first key
  timeline[0] = { ...timeline[0], from: { ...state } };
  playing = true; clock = 0; last = performance.now();
  playBtn.textContent = "Pause"; playBtn.setAttribute("aria-pressed", "true");
}
function pause() {
  if (!playing) return;
  playing = false;
  playBtn.textContent = "Start"; playBtn.setAttribute("aria-pressed", "false");
  caption.textContent = "Paused · drag a part or use the sliders";
}
playBtn.addEventListener("click", () => (playing ? pause() : play()));
function stepShowcase(now) {
  clock += Math.min((now - last) / 1000, 0.1); last = now;
  const total = timeline.reduce((a, s) => a + s.t, 0);
  if (clock >= total) { clock -= total; timeline[0] = { ...timeline[0], from: { ...timeline.at(-1).to } }; }
  let t = clock;
  for (const s of timeline) {
    if (t <= s.t) {
      const u = ease(t / s.t);
      for (const key of Object.keys(state)) state[key] = s.from[key] + (s.to[key] - s.from[key]) * u;
      caption.textContent = s.cap;
      break;
    }
    t -= s.t;
  }
  clampState(); applyPose();
}

// ---------- design switch / reset ----------
const dBtns = root.querySelectorAll("[data-design]");
async function setDesign(n) {
  design = n;
  dBtns.forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.design === n)));
  root.classList.toggle("is-d2", n === 2);
  loading.hidden = false;
  mount(await loadDesign(n));
  loading.hidden = true;
  baseNode.visible = n === 1;
  clampState(); applyPose();
  if (playing) { playing = false; play(); }
}
dBtns.forEach((b) => b.addEventListener("click", () => setDesign(+b.dataset.design)));
root.querySelector("[data-reset]").addEventListener("click", () => { pause(); Object.assign(state, HOME); applyPose(); });

// ---------- loop ----------
function resize() {
  const w = canvasBox.clientWidth, h = canvasBox.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  // pull the camera back on narrow screens so the whole arm + desk stays in frame
  const k = Math.max(1, Math.pow(1.9 / camera.aspect, 0.85));
  if (Math.abs(k - fitK) > 0.02) {
    camera.position.sub(controls.target).multiplyScalar(k / fitK).add(controls.target);
    fitK = k;
  }
}
let fitK = 1;
new ResizeObserver(resize).observe(canvasBox);
let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = performance.now(); }).observe(canvasBox);
renderer.setAnimationLoop((now) => {
  if (!visible) return;
  if (playing) stepShowcase(now);
  controls.update();
  renderer.render(scene, camera);
});

resize();
await setDesign(1);
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) play();
else caption.textContent = "Press Start to see it move";
window.__viewer = { state, applyPose, setDesign, play, pause, camera, controls, elbow };
