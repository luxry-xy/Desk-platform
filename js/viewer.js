// Main interactive 3D viewer: drag parts to move joints, sliders, Start/Pause showcase.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { buildRig, mat } from "./rig.js";
import { bbox, secNames, lengths } from "./geom.js";

const JOINTS = {
  sw:  { label: "Swivel",   min: -90, max: 90,  unit: "°" },
  sh:  { label: "Shoulder", min: -80, max: 10,  unit: "°" },
  el:  { label: "Elbow",    min: -60, max: 145, unit: "°" },
  el2: { label: "Elbow 2",  min: -60, max: 145, unit: "°", n: 3 },
  el3: { label: "Elbow 3",  min: -60, max: 145, unit: "°", n: 4 },
  wr:  { label: "Wrist",    min: -26, max: 100, unit: "°" },
  off: { label: "Tray on arm ⇄ mini desk", min: 0, max: 1, unit: "" },
  leg: { label: "Legs folded ⇄ down", min: 0, max: 1, unit: "", d2: true },
};
const WRIST_MIN = { 1: -26, 2: -20 };
const HOME = { sw: 0, sh: -35, el: 35, el2: 0, el3: 0, wr: 0, off: 0, leg: 0 };

export function createViewer(root) {
  const canvasBox = root.querySelector(".v-canvas");
  const caption = root.querySelector(".v-caption");
  const playBtn = root.querySelector("[data-play]");
  const loading = root.querySelector(".v-loading");
  const state = { ...HOME };
  let design = 1, rig = null, reachCm = 44, nSec = 2, lastN = 0;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  canvasBox.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.className = "v-labels";
  canvasBox.appendChild(labels.domElement);
  const statusEl = root.querySelector(".v-status"), toastEl = root.querySelector(".v-toasts");
  let fmt = (v) => `${Math.round(v)} mm`, P = null;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 10, 20000);
  camera.up.set(0, 0, 1);
  camera.position.set(1050, 1150, 760);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(260, 60, 90);
  controls.enableDamping = true;
  controls.minDistance = 300; controls.maxDistance = 30000;
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.addEventListener("change", () => (dirty = true));

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-600, 900, 1700); sun.target.position.set(250, 100, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -1100, right: 1400, top: 1100, bottom: -1100, near: 100, far: 5000 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.9 }));
  board.receiveShadow = true; scene.add(board);

  // ---------- live labels ----------
  const mkLabel = (cls) => { const d = document.createElement("div"); d.className = "v-lbl " + cls; const o = new CSS2DObject(d); scene.add(o); return o; };
  const L = { arm: [1, 2, 3, 4].map(() => mkLabel("arm")), tray: mkLabel("tray"), desk: mkLabel("desk") };
  const V = new THREE.Vector3();
  function placeLabels() {
    if (!rig || !P) return;
    const i = rig.info, S2 = 55 + 55;
    const Ls = lengths(P);
    L.arm.forEach((l, k) => { l.visible = k < rig.joints.length; if (l.visible) l.position.copy(rig.joints[k].localToWorld(V.set(k % 2 ? S2 : -S2, Ls[k] / 2, 0))); });
    L.tray.position.copy(V.set(0, i.TY + P.D / 2 + 30, i.TZ + 40).applyMatrix4(rig.trayNode.matrixWorld));
    if (design === 1) L.desk.position.copy(rig.baseNode.localToWorld(V.set(P.W / 2 + 10, i.TY + P.D / 2 - 15, P.H / 2)));
    else L.desk.position.copy(V.set(P.W / 2 + 15, i.TY + P.D / 2 - 15, i.TZ + P.T - P.H / 2).applyMatrix4(rig.trayNode.matrixWorld));
    L.desk.visible = design === 1 || (state.off > 0.97 && state.leg > 0.97);
  }
  function labelText() {
    const nm = secNames(P.N || 2), Ls = lengths(P);
    L.arm.forEach((l, k) => { if (k < Ls.length) l.element.innerHTML = `${nm[k]} <b>${fmt(Ls[k])}</b>`; });
    L.tray.element.innerHTML = `Tray <b>${fmt(P.W)} × ${fmt(P.D)}</b>`;
    L.desk.element.innerHTML = `Desk height <b>${fmt(P.H)}</b>`;
  }
  const PULSE_OF = { L1: () => [L.arm[0]], L2: () => [L.arm[1]], L3: () => [L.arm[2]], L4: () => [L.arm[3]], N: () => L.arm, W: () => [L.tray], D: () => [L.tray], H: () => [L.desk] };
  function pulse(keys) {
    for (const k of keys) for (const o of PULSE_OF[k]?.() || []) { const e = o.element; e.classList.remove("pulse"); void e.offsetWidth; e.classList.add("pulse"); }
  }

  // ---------- change notes ----------
  function toast(text, kind = "edit", key) {
    let el = key && toastEl.querySelector(`[data-key="${key}"]`);
    if (!el) { el = document.createElement("div"); el.className = "v-toast " + kind; if (key) el.dataset.key = key; toastEl.prepend(el); }
    el.innerHTML = text;
    clearTimeout(el._t); el._t = setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 400); }, kind === "fix" ? 6500 : 3000);
    while (toastEl.children.length > 4) toastEl.lastChild.remove();
  }

  // ---------- flash the parts that changed shape ----------
  let prevSig = null, prevDesign = 0, flash = null;
  const sigOf = (info) => { const m = {}; for (const p of info.parts) if (p.tpl) { const b = bbox(p.poly); m[p.tpl] = `${b.w.toFixed(1)}x${b.h.toFixed(1)}`; } return m; };
  const FLASH = {};
  const flashMat = (col) => (FLASH[col] ||= (() => { const m = mat(col).clone(); m.emissive = new THREE.Color(0xff7a1a); return m; })());
  function startFlash(tpls) {
    const list = rig.meshes.filter((m) => tpls.has(m.userData.tpl) || (m.userData.tag === "bumper" && tpls.has("trayPlate")));
    if (!list.length) return;
    for (const m of list) m.material = flashMat(m.userData.color);
    flash = { list, t0: performance.now() };
  }
  function stepFlash(now) {
    if (!flash) return;
    const u = (now - flash.t0) / 1400;
    for (const m of Object.values(FLASH)) m.emissiveIntensity = Math.max(0, 0.9 * (1 - u)) * (0.6 + 0.4 * Math.cos(u * 12));
    if (u >= 1) { for (const m of flash.list) m.material = mat(m.userData.color); flash = null; }
    dirty = true;
  }

  // ---------- model ----------
  function setModel(info, P_, notes = [], edited = null) {
    P = P_;
    if (rig) { scene.remove(rig.root); rig.dispose(); }
    design = info.design;
    rig = buildRig(info);
    scene.add(rig.root);
    const deskX = P.W / 2 + 230, deskY = -(P.D / 2 + 15);
    rig.setDesk(deskX, deskY);
    rig.baseNode.visible = design === 1;
    const depth = Math.max(320, P.D + 50), x0 = -P.W / 2 - 250, x1 = deskX + P.W / 2 + 120;
    board.scale.set(x1 - x0, depth, P.B); board.position.set((x0 + x1) / 2, -depth / 2, -P.B / 2);
    reachCm = Math.round(lengths(P).reduce((a, b) => a + b, 0) / 10);
    nSec = info.N;
    root.classList.toggle("n3", nSec >= 3); root.classList.toggle("n4", nSec >= 4);
    // re-aim the camera when the number of sections changes
    if (lastN && lastN !== nSec) {
      const reach = reachCm * 10, k = Math.max(1, (reach + 450) / 890);
      controls.target.set(260, Math.max(60, reach / 2 - 160), 90);
      camera.position.copy(controls.target).add(new THREE.Vector3(790, 1090, 670).multiplyScalar(k * fitK));
    }
    lastN = nSec;
    root.classList.toggle("is-d2", design === 2);
    loading.hidden = true;
    clampState(); apply();
    if (playing) { timeline = showcase(design); }
    // what changed?
    const sig = sigOf(info);
    if (prevSig && prevDesign === design) {
      const changed = new Set(Object.keys(sig).filter((k) => sig[k] !== prevSig[k]));
      if (changed.size) startFlash(changed);
    }
    prevSig = sig; prevDesign = design;
    labelText();
    if (edited) { toast(`<b>${edited.name}</b> → ${edited.val}`, "edit", "edit"); pulse([edited.k]); }
    if (notes.length) toast(`<b>Auto-fix:</b> ${notes.length > 1 ? "<br>" : ""}${notes.join("<br>")}`, "fix");
    if (notes.length) pulse(notes.some((n) => n.startsWith("Arm sections")) ? ["N"] : ["L1", "L2", "L3", "L4", "W", "D", "H"].filter((k) => notes.some((n) => n.includes(k === "W" ? "Tray width" : k === "D" ? "Tray depth" : k === "H" ? "Mini desk height" : secNames(P.N || 2)[+k[1] - 1] || "~"))));
  }
  function setStatus(st) {
    statusEl.innerHTML = `<span>Reach <b>${st.reach}</b></span><span>Desk <b>${st.desk}</b></span><span>Holds <b>${st.sf.toFixed(1)}×</b> the load</span><a href="#precautions" class="v-chip ${st.level}">${st.sum}</a>`;
  }
  function setUnits(f) { fmt = f; if (P) labelText(); dirty = true; }

  // ---------- pose ----------
  function clampState() {
    JOINTS.wr.min = WRIST_MIN[design];
    for (const [k, j] of Object.entries(JOINTS)) state[k] = Math.min(j.max, Math.max(j.min, state[k]));
    if (design === 1) state.leg = 0;
    if (nSec < 3) state.el2 = 0;
    if (nSec < 4) state.el3 = 0;
  }
  let dirty = true;
  function apply() { if (rig) rig.setPose(state); syncSliders(); dirty = true; }

  // ---------- bottom tabs: move it / sizes ----------
  root.querySelectorAll("[data-vtab]").forEach((b) => b.addEventListener("click", () => {
    root.querySelectorAll("[data-vtab]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    root.querySelectorAll("[data-vpane]").forEach((p) => (p.hidden = p.dataset.vpane !== b.dataset.vtab));
  }));

  // ---------- sliders ----------
  const sliderBox = root.querySelector(".v-sliders");
  const sliders = {};
  for (const [k, j] of Object.entries(JOINTS)) {
    const row = document.createElement("label");
    row.className = "v-row" + (j.d2 ? " d2only" : "") + (j.n ? ` n${j.n}only` : "");
    const frac = j.max === 1;
    row.innerHTML = `<span>${j.label}</span><input type="range" min="${j.min}" max="${j.max}" step="${frac ? 0.01 : 1}"><output></output>`;
    const input = row.querySelector("input"), out = row.querySelector("output");
    input.addEventListener("input", () => { pause(); state[k] = +input.value; clampState(); apply(); });
    sliders[k] = { input, out, frac };
    sliderBox.appendChild(row);
  }
  function syncSliders() {
    for (const [k, s] of Object.entries(sliders)) {
      s.input.min = JOINTS[k].min; s.input.value = state[k];
      s.out.textContent = s.frac ? Math.round(state[k] * 100) + "%" : Math.round(state[k]) + JOINTS[k].unit;
    }
  }

  // ---------- drag a part to move its joint ----------
  const JOINT_OF = { yoke: "sw", arm1: "sh", arm2: "el", arm3: "el2", arm4: "el3", tray: "wr", legL: "leg", legR: "leg" };
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let drag = null;
  const pick = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    return rig ? ray.intersectObjects(rig.root.children, true).find((h) => h.object.visible && JOINT_OF[h.object.userData.group]) : null;
  };
  renderer.domElement.addEventListener("pointerdown", (e) => {
    const hit = pick(e); if (!hit) return;
    const k = JOINT_OF[hit.object.userData.group];
    if (k === "wr" && state.off > 0.01) return;
    if (k === "leg" && design === 1) return;
    pause();
    drag = { k, x: e.clientX, y: e.clientY, v: state[k] };
    controls.enabled = false;
    renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (!drag) { renderer.domElement.style.cursor = pick(e) ? "grab" : ""; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, k = drag.k;
    state[k] = k === "sw" ? drag.v + dx * 0.4 : k === "leg" ? drag.v + dy * 0.006 : drag.v + dy * 0.4;
    clampState(); apply();
  });
  const endDrag = () => { if (drag) { drag = null; controls.enabled = true; } };
  renderer.domElement.addEventListener("pointerup", endDrag);
  renderer.domElement.addEventListener("pointercancel", endDrag);

  // ---------- showcase ----------
  function showcase(d) {
    const k = [
      { t: 1.2, to: HOME, cap: "Arm mode: the tray rides on a twin friction arm" },
      { t: 2.2, to: { sw: -65 }, cap: "Swings side to side on the swivel (±90°)" },
      { t: 2.6, to: { sw: 55 }, cap: "Swings side to side on the swivel (±90°)" },
      { t: 2.6, to: { sw: 0, sh: -70, el: 70 }, cap: "Raises up to standing height, tray stays level" },
      { t: 2.6, to: { sh: 0, el: 0 }, cap: `Reaches out about ${reachCm} cm from the shelf` },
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
    let cur = { ...HOME };
    return k.map((s) => { const from = cur; cur = { ...cur, ...s.to }; return { ...s, from, to: cur }; });
  }
  let timeline = showcase(1), playing = false, clock = 0, last = 0;
  function play() {
    if (playing) return;
    timeline = showcase(design);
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
  root.querySelector("[data-reset]").addEventListener("click", () => { pause(); Object.assign(state, HOME); apply(); });
  const ease = (t) => t * t * (3 - 2 * t);
  function step(now) {
    clock += Math.min((now - last) / 1000, 0.1); last = now;
    const total = timeline.reduce((a, s) => a + s.t, 0);
    if (clock >= total) { clock -= total; timeline[0] = { ...timeline[0], from: { ...timeline.at(-1).to } }; }
    let t = clock;
    for (const s of timeline) {
      if (t <= s.t) { const u = ease(t / s.t); for (const key of Object.keys(state)) state[key] = s.from[key] + (s.to[key] - s.from[key]) * u; caption.textContent = s.cap; break; }
      t -= s.t;
    }
    clampState(); apply();
  }

  // ---------- loop ----------
  let fitK = 1;
  function resize() {
    const w = canvasBox.clientWidth, h = canvasBox.clientHeight;
    renderer.setSize(w, h, false);
    labels.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const k = Math.max(1, Math.pow(1.9 / camera.aspect, 0.85));
    if (Math.abs(k - fitK) > 0.02) { camera.position.sub(controls.target).multiplyScalar(k / fitK).add(controls.target); fitK = k; }
    dirty = true;
  }
  new ResizeObserver(resize).observe(canvasBox);
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = performance.now(); }).observe(canvasBox);
  renderer.setAnimationLoop((now) => {
    if (!visible) return;
    if (playing) step(now);
    stepFlash(now);
    controls.update();
    if (dirty || playing) { placeLabels(); renderer.render(scene, camera); labels.render(scene, camera); dirty = false; }
  });
  resize();
  return { setModel, setStatus, setUnits, toast, play, pause, state, apply, camera, get rig() { return rig; } };
}
