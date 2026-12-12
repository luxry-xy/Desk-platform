// Click-through assembly guide. Each step has a 3D picture: new parts in colour, earlier parts ghosted.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildRig, GHOST, mat } from "./rig.js";
import { secNames } from "./geom.js";

const ARM = { sw: 0, sh: -35, el: 35, wr: 0, off: 0, leg: 0 };
function steps(d, n = 2) {
  const tray = ["tray", "fin", "rails", "bumper"];
  const s = [
    { t: "Test fit", show: ["tray", "fin"], hi: ["fin"], pose: { ...ARM, leg: 1 },
      x: "Cut one tray fin layer and the tray plate first. Push a fin tab into its tray slot: it should be snug, not loose. If it's loose or won't go in, change the plywood thickness in <b>Change sizes</b> (under the 3D model) to what you measured and download fresh files." },
    { t: "Glue the clamp", show: ["clamp"], hi: ["clamp"],
      x: "Stack the layers: outer, outer, inner, inner, outer, outer. Drop the M6 nut into its pocket in the inner layers first, and line the inner pieces up with the outer edges. Clamp overnight." },
    { t: "Glue the arms", show: ["arm"], hi: ["arm"],
      x: n === 2 ? "Lower arm layers in pairs. Slide the lower rung through both lower arms and glue. Glue a spacer pair between each pair of upper plates, then glue the upper rung through the two inner plates. Keep a lower arm between each pair of plates while it dries so the gaps come out right."
        : `Your arm has ${n} sections that alternate: the ${secNames(n).filter((_, i) => i % 2 === 0).join(" and ").toLowerCase()} are solid (glue their layers in pairs, then glue the rung through both), and the ${secNames(n).filter((_, i) => i % 2 === 1).join(" and ").toLowerCase()} are plate pairs (glue a spacer pair between each pair of plates, then the rung through the two inner plates). Keep the next section between each pair of plates while it dries so the gaps come out right.` },
    { t: "Build the tray", show: tray, hi: ["fin", "rails", "bumper"], pose: { ...ARM, leg: 1 },
      x: (n % 2 ? "Glue the 4 fin plates into the tray one by one (they're not glued in pairs: each pair straddles the last arm section), open slots pointing down." : "Glue the fin layers in pairs, then glue both fins (open slots pointing down) into the tray plate.") + " Then glue in both guardrails, the back rail and the front lip. Press the 4 TPU bumper pieces onto the edge." },
  ];
  if (d === 1) s.push({ t: "Build the desk base", show: ["base", "feet"], hi: ["base", "feet"], baseHome: true,
    x: "Slide the brace's end tabs through the two sides and glue. The brace goes on the back, behind where the fins hang. Push a TPU foot cap onto each end. Don't glue the top tabs: they just drop into the tray." });
  else s.push({ t: "Fit the folding legs", show: [...tray, "legs", "legHw", "feet"], hi: ["legs", "legHw", "feet"], pose: { ...ARM, leg: 1 },
    x: "Glue a knuckle onto each leg top tab and push foot caps onto the bottom ends. Bolt the 4 brackets under the tray with M3 flat-heads (mirrored ones on the left). At each hinge: M5 bolt, washer, bracket ear, rubber washer, knuckle, rubber washer, bracket ear, washer, M5 knob." });
  s.push(
    { t: "Prep the knobs", show: ["clampKnob", "swivelHw", "jointHw", ...(d === 2 ? ["legHw"] : [])], hi: ["clampKnob", "swivelHw", "jointHw", "legHw"], only: true,
      x: "Press an M8 nut into every M8 knob (a vise or a bolt and washer works), and the M6 bolt head into the M6 knob. A dab of super glue keeps them put." },
    { t: "Clamp it on", show: ["clamp", "clampKnob"], hi: ["clamp", "clampKnob"], board: true,
      x: "Slide the clamp onto the shelf board, opening toward the board. Screw the M6 knob up until it bites the board. Make sure the shelf itself is screwed down." },
    { t: "Add the swivel", show: ["clamp", "clampKnob", "yoke", "swivelHw"], hi: ["yoke", "swivelHw"], board: true,
      x: "Drop the flat-head M8 bolt down through the yoke and the clamp's front jaw. Add a washer and an M8 knob underneath." },
    { t: "Mount both arms", show: ["clamp", "clampKnob", "yoke", "swivelHw", "arm", "jointHw"], hi: ["arm", "jointHw"], board: true,
      x: "At each joint: bolt from the inside, steel washer, plate or yoke ear, 1 mm rubber washer, the part in the middle, 1 mm rubber washer, plate or ear, steel washer, knob on the outside. The wrist bolts stay in the upper arms." },
    { t: "Drop the tray on", show: ["clamp", "clampKnob", "yoke", "swivelHw", "arm", "jointHw", ...tray, "legs", "legHw", "feet"], hi: [...tray, "legs", "legHw", "feet"], board: true,
      x: (n % 2 ? "Lower both fin pairs onto the wrist bolts, one fin each side of the last arm section." : "Lower both fin slots onto the wrist bolts, between the arm plates.") + " Tighten the wrist knobs." + (d === 2 ? " Fold the legs flat first and tighten their knobs." : "") },
    { t: "Adjust and load", show: "all", hi: "all", board: true, pose: { sw: 20, sh: -60, el: 60, wr: -5, off: 0, leg: 0 },
      x: "Loosen a knob, move, tighten. Work both knobs of a joint together. Snug everything before the laptop goes on, and check the <b>Precautions</b> for your sizes." },
    { t: "HDMI cradle (optional)", show: ["cradle"], hi: ["cradle"], cradle: true, only: true,
      x: "Glue back → spacer → spacer → front. Screw it to the shelf upright, then drop the hub in, USB ports up." },
  );
  return s;
}

export function createAssembly(root) {
  const box = root.querySelector(".a-canvas"), title = root.querySelector(".a-title"), text = root.querySelector(".a-text");
  const count = root.querySelector(".a-count"), dots = root.querySelector(".a-dots");
  const prev = root.querySelector("[data-prev]"), next = root.querySelector("[data-next]");
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  box.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(-500, 900, 1500); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, 1, 5, 20000); camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  let dirty = true; controls.addEventListener("change", () => (dirty = true));
  const board = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.9 }));
  scene.add(board);

  let rig = null, info = null, list = [], i = 0, P = null;
  function setModel(inf, p) {
    info = inf; P = p;
    if (rig) { scene.remove(rig.root); rig.dispose(); }
    rig = buildRig(info, { cradle: true });
    rig.setDesk(0, 0);
    scene.add(rig.root);
    list = steps(info.design, info.N);
    i = Math.min(i, list.length - 1);
    dots.innerHTML = list.map((s, k) => `<button aria-label="Step ${k + 1}: ${s.t}"></button>`).join("");
    [...dots.children].forEach((b, k) => b.addEventListener("click", () => go(k)));
    go(i, true);
  }
  function go(k, keepCam) {
    i = Math.max(0, Math.min(list.length - 1, k));
    const s = list[i];
    title.textContent = s.t; text.innerHTML = s.x;
    count.textContent = `Step ${i + 1} of ${list.length}`;
    prev.disabled = i === 0; next.disabled = i === list.length - 1;
    [...dots.children].forEach((b, k2) => b.setAttribute("aria-current", k2 === i ? "step" : "false"));
    rig.setPose(s.pose || ARM);
    rig.baseNode.position.set(0, 0, 0);
    rig.cradleNode.visible = !!s.cradle;
    const all = s.show === "all";
    const bb = new THREE.Box3();
    for (const m of rig.meshes) {
      const tag = m.userData.tag;
      let vis = s.cradle ? tag === "cradle" : all ? tag !== "cradle" : s.show.includes(tag);
      if (m.userData.group === "base") vis = vis && !!s.baseHome;   // the desk base is a separate piece
      m.visible = vis;
      if (!vis) continue;
      const hi = all || s.hi.includes(tag);
      m.material = hi ? mat(m.userData.color) : GHOST;
      m.updateWorldMatrix(true, false);
      if (hi || !s.only) bb.expandByObject(m);
    }
    board.visible = !!s.board;
    if (s.board) { board.scale.set(380, 240, P.B); board.position.set(0, -120, -P.B / 2); }
    frame(bb);
    dirty = true;
  }
  function frame(bb) {
    const c = bb.getCenter(new THREE.Vector3()), r = bb.getSize(new THREE.Vector3()).length() / 2 || 200;
    const dir = new THREE.Vector3(0.85, 1.0, 0.7).normalize();
    const dist = (r / Math.sin((camera.fov * Math.PI) / 360)) * (camera.aspect < 1 ? 1.25 / camera.aspect : 1.05);
    camera.position.copy(c).addScaledVector(dir, dist);
    camera.near = dist / 50; camera.far = dist * 20; camera.updateProjectionMatrix();
    controls.target.copy(c);
    lastBB = bb;
  }
  let lastBB = null;
  prev.addEventListener("click", () => go(i - 1));
  next.addEventListener("click", () => go(i + 1));
  root.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") go(i + 1); if (e.key === "ArrowLeft") go(i - 1); });
  function resize() {
    const w = box.clientWidth, h = box.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (lastBB) frame(lastBB);
    dirty = true;
  }
  new ResizeObserver(resize).observe(box);
  let visible = false;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; dirty = true; }).observe(box);
  renderer.setAnimationLoop(() => { if (!visible) return; controls.update(); if (dirty) { renderer.render(scene, camera); dirty = false; } });
  resize();
  return { setModel, go };
}
