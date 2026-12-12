// Wires the page together: sizes -> model -> 3D viewer, assembly steps, precautions and downloads.
import { DEFAULTS, LIMITS, build, laserParts, printParts, bbox, bumperQuarter } from "./geom.js";
import { runChecks } from "./checks.js";
import { createViewer } from "./viewer.js";
import { createAssembly } from "./assembly.js";
import { partFiles, nest, svg, dxf, bumperSTL, slug, save, zip } from "./files.js";

const $ = (s, r = document) => r.querySelector(s);
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

const P = { ...DEFAULTS, ...(store.get("dpSizes") || {}) };
let design = store.get("dpDesign") === 2 ? 2 : 1;
let unit = store.get("dpUnit") === "mm" ? "mm" : "in";
let withCradle = store.get("dpCradle") !== false;
let autoFix = store.get("dpAuto") !== false;
let lastEdited = null, pendingNotes = [], editedNow = null;
let info = null, checks = null;

// ---------- size editor ----------
const FIELDS = [
  ["Tray & mini desk", [["W", "Tray width", "Side to side."], ["D", "Tray depth", "Front to back."], ["H", "Mini desk height", "Desk surface to the top of the tray, in desk mode."]]],
  ["Arm", [["L1", "Lower arm", "Shoulder to elbow, bolt to bolt."], ["L2", "Upper arm", "Elbow to wrist, bolt to bolt."]]],
  ["Your setup", [["B", "Shelf board thickness", "What the clamp grips."], ["T", "Plywood thickness", "Measure it: “1/4 inch” is often 5.5–6.1 mm."], ["kg", "Laptop weight", "For the load check only."]]],
  ["Your machines", [["bedW", "Laser bed width", ""], ["bedH", "Laser bed height", ""], ["printBed", "3D printer bed", "Square bed size."]]],
];
const isLen = (k) => k !== "kg";
const toU = (k, v) => (isLen(k) && unit === "in" ? v / 25.4 : v);
const fromU = (k, v) => (isLen(k) && unit === "in" ? v * 25.4 : v);
const uLabel = (k) => (k === "kg" ? "kg" : unit === "in" ? "in" : "mm");
const stepOf = (k) => (k === "kg" ? 0.1 : k === "T" ? (unit === "in" ? 0.005 : 0.05) : unit === "in" ? 0.05 : 1);
const fmtU = (k, v) => { const x = toU(k, v); return k === "kg" ? x.toFixed(1) : unit === "in" ? x.toFixed(k === "T" ? 3 : 2) : x.toFixed(k === "T" ? 2 : 0); };
const mmIn = (v) => (unit === "in" ? `${(v / 25.4).toFixed(2)}″` : `${Math.round(v)} mm`);

const NAMES = Object.fromEntries(FIELDS.flatMap(([, fs]) => fs.map(([k, l]) => [k, l])));
const valTxt = (k, v) => `${fmtU(k, v)}${k === "kg" ? " kg" : unit === "in" ? "″" : " mm"}`;
function renderSizes() {
  document.querySelectorAll(".size-fields").forEach((host) => {
    const compact = host.classList.contains("compact");
    host.innerHTML = `<div class="sizes-head">
        <div class="seg" role="group" aria-label="Units"><button data-unit="in">inches</button><button data-unit="mm">mm</button></div>
        <label class="toggle" title="When a size causes a problem, other sizes change to fix it"><input type="checkbox" data-auto ${autoFix ? "checked" : ""}> Auto-fix problems</label>
        <button class="btn" data-reset-sizes>${compact ? "Reset" : "Back to original sizes"}</button>
      </div>` + FIELDS.map(([g, fs]) => `<fieldset><legend>${g}</legend>${fs.map(([k, label, hint]) => `
      <label class="sz" data-k="${k}"><span class="sz-l" title="${hint}">${label}${hint && !compact ? `<small>${hint}</small>` : ""}</span>
        <input type="range" min="${toU(k, LIMITS[k][0])}" max="${toU(k, LIMITS[k][1])}" step="${stepOf(k)}" value="${toU(k, P[k])}">
        <span class="sz-n"><input type="number" inputmode="decimal" min="${toU(k, LIMITS[k][0])}" max="${toU(k, LIMITS[k][1])}" step="${stepOf(k)}" value="${fmtU(k, P[k])}"><i>${uLabel(k)}</i></span></label>`).join("")}</fieldset>`).join("");
    host.querySelectorAll(".sz").forEach((row) => {
      const k = row.dataset.k, [r, n] = row.querySelectorAll("input");
      const setV = (v) => {
        if (!isFinite(v)) return;
        P[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], fromU(k, v)));
        lastEdited = k; editedNow = k; syncInputs(k, row);
        store.set("dpSizes", P); schedule();
      };
      r.addEventListener("input", () => setV(+r.value));
      n.addEventListener("change", () => setV(+n.value));
    });
    host.querySelectorAll("[data-unit]").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.unit === unit)); b.addEventListener("click", () => { unit = b.dataset.unit; store.set("dpUnit", unit); renderSizes(); renderParts(); renderStats(); viewer.setUnits(mmIn); }); });
    host.querySelector("[data-auto]").addEventListener("change", (e) => { autoFix = e.target.checked; store.set("dpAuto", autoFix); renderSizes(); if (autoFix) { lastEdited = null; update(); } else renderChecks(); });
    host.querySelector("[data-reset-sizes]").addEventListener("click", () => { Object.assign(P, DEFAULTS); store.set("dpSizes", P); lastEdited = null; renderSizes(); pendingNotes.push("Back to the original sizes"); schedule(); });
  });
}
// update every copy of a size input (skipping the row being dragged)
function syncInputs(k, except) {
  document.querySelectorAll(`.sz[data-k="${k}"]`).forEach((row) => {
    const [r, n] = row.querySelectorAll("input");
    if (row !== except || document.activeElement !== r) r.value = toU(k, P[k]);
    if (document.activeElement !== n) n.value = fmtU(k, P[k]);
  });
}
// ---------- design toggle (shared by every toggle on the page) ----------
function setDesign(d) {
  design = d; store.set("dpDesign", d);
  document.querySelectorAll("[data-design]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.design === d)));
  document.body.classList.toggle("is-d2", d === 2);
  update();
}
document.querySelectorAll("[data-design]").forEach((b) => b.addEventListener("click", () => setDesign(+b.dataset.design)));

// ---------- precautions ----------
const ICON = { stop: "✕", warn: "!", info: "i", ok: "✓" };
const ORDER = { stop: 0, warn: 1, info: 2, ok: 3 };
function renderChecks() {
  const list = [...checks.list].sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  $("#checks").innerHTML = (lastNotes.length ? `<li class="ck fixed"><b class="ck-i">↺</b><div><b>Auto-fixed</b><span>${lastNotes.join("<br>")}</span></div></li>` : "") +
    list.map((c, i) => `<li class="ck ${c.level}"><b class="ck-i">${ICON[c.level]}</b><div><b>${c.title}</b><span>${c.text}</span>${c.fix && c.level !== "ok" && !autoFix ? `<button class="btn fixbtn" data-fix="${checks.list.indexOf(c)}">Fix it for me</button>` : ""}</div></li>`).join("");
  $("#checks").querySelectorAll("[data-fix]").forEach((b) => b.addEventListener("click", () => { const n = applyFix(checks.list[+b.dataset.fix]); lastNotes = n; pendingNotes.push(...n); update(true); }));
  const n = { stop: 0, warn: 0 }; for (const c of list) if (n[c.level] !== undefined) n[c.level]++;
  const sum = n.stop ? `${n.stop} problem${n.stop > 1 ? "s" : ""} to fix before cutting` : n.warn ? `${n.warn} thing${n.warn > 1 ? "s" : ""} to watch` : "All checks pass";
  document.querySelectorAll(".ck-summary").forEach((el) => { el.textContent = sum; el.className = "ck-summary " + (n.stop ? "stop" : n.warn ? "warn" : "ok"); });
  viewer.setStatus({ sum, level: n.stop ? "stop" : n.warn ? "warn" : "ok", reach: mmIn(P.L1 + P.L2), desk: mmIn(P.H), tray: `${mmIn(P.W)} × ${mmIn(P.D)}`, sf: checks.sf });
}

// ---------- stats ----------
function renderStats() {
  const reach = P.L1 + P.L2;
  const sheets = nest(laserParts(info).filter((t) => withCradle || !t.optional), P).sheets.length;
  $("#stats").innerHTML = `
    <div class="stat"><b>${mmIn(P.W)} × ${mmIn(P.D)}</b><span>Tray</span></div>
    <div class="stat"><b>${mmIn(reach)}</b><span>Arm reach (joint to wrist)</span></div>
    <div class="stat"><b>${mmIn(P.H)}</b><span>Mini desk height</span></div>
    <div class="stat"><b>${sheets} sheet${sheets > 1 ? "s" : ""}</b><span>on your ${mmIn(Math.max(P.bedW, P.bedH))} × ${mmIn(Math.min(P.bedW, P.bedH))} laser bed</span></div>`;
}

// ---------- parts + downloads ----------
const pre = () => `D${design}_`;
function laserList() { return laserParts(info).filter((t) => withCradle || !t.optional); }
function renderParts() {
  const lp = laserList();
  $("#laser-rows").innerHTML = lp.map((t, i) => {
    const b = bbox(t.poly), w = Math.max(b.w, b.h), h = Math.min(b.w, b.h);
    return `<tr><td class="qty">${t.qty}</td><td><b>${t.name}</b>${t.optional ? ' <span class="tag opt">optional</span>' : ""}<div class="pnote">${t.note}</div></td>
      <td class="dim">${mmIn(w)} × ${mmIn(h)}</td><td class="get"><button data-l="${i}" data-f="svg">SVG</button><button data-l="${i}" data-f="dxf">DXF</button></td></tr>`;
  }).join("");
  $("#laser-rows").querySelectorAll("button").forEach((btn) => btn.addEventListener("click", () => {
    const t = lp[+btn.dataset.l], f = partFiles(t, P), name = `${pre()}Laser_${slug(t.name)}_cut-x${t.qty}`;
    btn.dataset.f === "svg" ? save(name + ".svg", f.svg, "image/svg+xml") : save(name + ".dxf", f.dxf, "application/dxf");
  }));
  const ns = nest(lp, P);
  $("#sheet-links").innerHTML = ns.sheets.map((_, i) => `<span class="sheet">Sheet ${i + 1} <button data-s="${i}" data-f="svg">SVG</button><button data-s="${i}" data-f="dxf">DXF</button></span>`).join("") +
    (ns.skipped.length ? ` <span class="ck-inline stop">${ns.skipped.length} part(s) too big for your bed</span>` : "");
  $("#sheet-links").querySelectorAll("button").forEach((btn) => btn.addEventListener("click", () => {
    const k = +btn.dataset.s, it = ns.sheets[k], name = `${pre()}Laser-Sheet-${k + 1}`;
    btn.dataset.f === "svg" ? save(name + ".svg", svg(it, ns.W, ns.H, `Sheet ${k + 1}, ${ns.W} x ${ns.H} mm`), "image/svg+xml") : save(name + ".dxf", dxf(it), "application/dxf");
  }));
  const pp = printParts(design);
  const q = bbox(bumperQuarter(P, false)[0].poly);
  $("#print-rows").innerHTML = pp.map((p, i) => `<tr><td class="qty">${p.qty}</td><td><b>${p.name}</b><div class="pnote">${p.note}</div></td>
    <td><span class="tag ${p.mat === "TPU" ? "tpu" : "pla"}">${p.mat}</span></td>
    <td class="dim">${p.gen ? `${mmIn(q.w)} × ${mmIn(q.h)}` : p.size}</td><td class="get"><button data-p="${i}">STL</button></td></tr>`).join("");
  $("#print-rows").querySelectorAll("button").forEach((btn) => btn.addEventListener("click", async () => {
    const p = pp[+btn.dataset.p];
    const name = `${pre()}${p.mat}_${slug(p.name)}_print-x${p.qty}.stl`;
    if (p.gen) save(name, bumperSTL(P, p.gen === "bumperM"), "model/stl");
    else { const a = document.createElement("a"); a.href = `files/${pre()}${p.file}`; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  }));
  document.querySelectorAll(".cur-design").forEach((el) => (el.textContent = design === 1 ? "Design 1 · desk base" : "Design 2 · folding legs"));
}
$("#cradle-toggle").checked = withCradle;
$("#cradle-toggle").addEventListener("change", (e) => { withCradle = e.target.checked; store.set("dpCradle", withCradle); renderParts(); renderStats(); });
$("[data-zip=laser]").addEventListener("click", () => {
  const files = {}, lp = laserList();
  for (const t of lp) { const f = partFiles(t, P), n = `one-part-per-file/${pre()}Laser_${slug(t.name)}_cut-x${t.qty}`; files[n + ".svg"] = f.svg; files[n + ".dxf"] = f.dxf; }
  const ns = nest(lp, P);
  ns.sheets.forEach((it, k) => { files[`full-sheets/${pre()}Laser-Sheet-${k + 1}.svg`] = svg(it, ns.W, ns.H, `Sheet ${k + 1}`); files[`full-sheets/${pre()}Laser-Sheet-${k + 1}.dxf`] = dxf(it); });
  files["sizes.txt"] = sizesTxt();
  save(`Design${design}-laser.zip`, zip(files));
});
$("[data-zip=print]").addEventListener("click", async (e) => {
  const btn = e.currentTarget; btn.disabled = true; const old = btn.textContent; btn.textContent = "Packing…";
  try {
    const files = {};
    for (const p of printParts(design)) {
      const name = `${pre()}${p.mat}_${slug(p.name)}_print-x${p.qty}.stl`;
      files[name] = p.gen ? bumperSTL(P, p.gen === "bumperM") : new Uint8Array(await (await fetch(`files/${pre()}${p.file}`)).arrayBuffer());
    }
    files["sizes.txt"] = sizesTxt();
    save(`Design${design}-print.zip`, zip(files));
  } finally { btn.disabled = false; btn.textContent = old; }
});
function sizesTxt() {
  return `Desk Platform, Design ${design}\n` + Object.entries(P).map(([k, v]) => `${k}: ${k === "kg" ? v + " kg" : v.toFixed(2) + " mm"}`).join("\n") + `\n\nChecks:\n` + checks.list.map((c) => `[${c.level}] ${c.title}: ${c.text}`).join("\n") + "\n";
}

// ---------- auto-fix ----------
let lastNotes = [];
function applyFix(c) {
  const r = c.fix(lastEdited);
  const notes = [];
  for (const [k, v0] of Object.entries(r.changes || {})) {
    const v = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v0));
    if (Math.abs(v - P[k]) < 0.01) continue;
    notes.push(`${NAMES[k]} ${valTxt(k, P[k])} → ${valTxt(k, v)} ${r.why}`);
    P[k] = v; syncInputs(k);
  }
  store.set("dpSizes", P);
  return notes;
}

// ---------- update loop ----------
const viewer = createViewer($("#viewer"));
viewer.setUnits(mmIn);
const asm = createAssembly($("#assembly-guide"));
let t = 0;
function schedule() { clearTimeout(t); t = setTimeout(update, 120); }
function update(manualFix) {
  info = build(design, P);
  checks = runChecks(info, P);
  const notes = [];
  if (autoFix) {
    for (let pass = 0; pass < 4; pass++) {
      const c = checks.list.find((x) => x.fix && x.level !== "ok" && x.level !== "info");
      if (!c) break;
      const n = applyFix(c);
      if (!n.length) break;
      notes.push(...n);
      info = build(design, P); checks = runChecks(info, P);
    }
  }
  if (notes.length) lastNotes = notes;
  else if (!manualFix && lastEdited) lastNotes = [];
  viewer.setModel(info, P, [...pendingNotes, ...notes], editedNow ? { k: editedNow, name: NAMES[editedNow], val: valTxt(editedNow, P[editedNow]) } : null);
  pendingNotes = []; editedNow = null;
  asm.setModel(info, P);
  renderChecks(); renderParts(); renderStats();
}
renderSizes();
setDesign(design);
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) viewer.play();
window.__app = { P, viewer, asm, edit(k, v) { P[k] = v; lastEdited = k; editedNow = k; syncInputs(k); update(); }, get info() { return info; }, get checks() { return checks; }, setDesign, update };
