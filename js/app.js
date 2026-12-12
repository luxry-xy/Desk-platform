// Wires the page together: sizes -> model -> 3D viewer, assembly steps, precautions and downloads.
import { DEFAULTS, LIMITS, build, laserParts, printParts, bbox, bumperQuarter, secNames, lengths } from "./geom.js";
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
// "enter your own size": lets a field go past its slider, up to a sanity cap
const custom = store.get("dpCustom") || {};
const HARD = { W: 3000, D: 3000, H: 1500, L1: 3000, L2: 3000, L3: 3000, L4: 3000, B: 200, T: 25, kg: 50, bedW: 5000, bedH: 5000, printBed: 2000 };
const maxOf = (k) => (custom[k] ? HARD[k] : LIMITS[k][1]);
// sizes saved earlier above a slider's end count as custom
for (const k of Object.keys(HARD)) if (P[k] > LIMITS[k][1] + 1e-6) custom[k] = true;
let lastEdited = null, pendingNotes = [], editedNow = null;
let info = null, checks = null;

// ---------- size editor ----------
const FIELDS = [
  ["Tray & mini desk", [["W", "Tray width", "Side to side."], ["D", "Tray depth", "Front to back."], ["H", "Mini desk height", "Desk surface to the top of the tray, in desk mode."]]],
  ["Arm", [["L1", "Lower arm", "Bolt to bolt."], ["L2", "Upper arm", "Bolt to bolt."], ["L3", "Section 3", "Bolt to bolt."], ["L4", "Section 4", "Bolt to bolt."]]],
  ["Your setup", [["B", "Shelf board thickness", "What the clamp grips."], ["T", "Plywood thickness", "Measure it: “1/4 inch” is often 5.5–6.1 mm."], ["kg", "Laptop weight", "For the load check only."]]],
  ["Your machines", [["bedW", "Laser bed width", ""], ["bedH", "Laser bed height", ""], ["printBed", "3D printer bed", "Square bed size."]]],
];
const isLen = (k) => k !== "kg" && k !== "N";
const armName = (k) => secNames(P.N)[+k[1] - 1];
const toU = (k, v) => (isLen(k) && unit === "in" ? v / 25.4 : v);
const fromU = (k, v) => (isLen(k) && unit === "in" ? v * 25.4 : v);
const uLabel = (k) => (k === "kg" ? "kg" : unit === "in" ? "in" : "mm");
const stepOf = (k) => (k === "kg" ? 0.1 : k === "T" ? (unit === "in" ? 0.005 : 0.05) : unit === "in" ? 0.05 : 1);
const fmtU = (k, v) => { const x = toU(k, v); return k === "kg" ? x.toFixed(1) : unit === "in" ? x.toFixed(k === "T" ? 3 : 2) : x.toFixed(k === "T" ? 2 : 0); };
const mmIn = (v) => (unit === "in" ? `${(v / 25.4).toFixed(2)}″` : `${Math.round(v)} mm`);

const NAMES_BASE = Object.fromEntries(FIELDS.flatMap(([, fs]) => fs.map(([k, l]) => [k, l])));
const NAMES = new Proxy({}, { get: (_, k) => (k === "N" ? "Arm sections" : /^L\d$/.test(k) ? armName(k) : NAMES_BASE[k]) });
const valTxt = (k, v) => (k === "N" ? String(v) : `${fmtU(k, v)}${k === "kg" ? " kg" : unit === "in" ? "″" : " mm"}`);
function renderSizes() {
  document.querySelectorAll(".size-fields").forEach((host) => {
    const compact = host.classList.contains("compact");
    host.innerHTML = `<div class="sizes-head">
        <div class="seg" role="group" aria-label="Units"><button data-unit="in">inches</button><button data-unit="mm">mm</button></div>
        <label class="toggle" title="When a size causes a problem, other sizes change to fix it"><input type="checkbox" data-auto ${autoFix ? "checked" : ""}> Auto-fix problems</label>
        <button class="btn" data-reset-sizes>${compact ? "Reset" : "Back to original sizes"}</button>
      </div>` + FIELDS.map(([g, fs]) => `<fieldset><legend>${g}</legend>${g === "Arm" ? `
      <div class="sz sz-sec"><span class="sz-l" title="More sections reach further with shorter pieces">Arm sections</span>
        <div class="seg" role="group" aria-label="Arm sections">${[2, 3, 4].map((n) => `<button data-n="${n}" aria-pressed="${P.N === n}">${n}</button>`).join("")}</div></div>` : ""}${fs.filter(([k]) => !/^L[34]$/.test(k) || +k[1] <= P.N).map(([k, label, hint]) => `
      <div class="sz" data-k="${k}"><span class="sz-l" title="${hint}">${/^L\d$/.test(k) ? armName(k) : label}${hint && !compact ? `<small>${hint}</small>` : ""}</span>
        <input type="range" min="${toU(k, LIMITS[k][0])}" max="${toU(k, LIMITS[k][1])}" step="${stepOf(k)}" value="${toU(k, P[k])}">
        <span class="sz-n"><input type="number" inputmode="decimal" min="${toU(k, LIMITS[k][0])}" max="${toU(k, maxOf(k))}" step="${stepOf(k)}" value="${fmtU(k, P[k])}"><i>${uLabel(k)}</i></span>
        <label class="sz-own"><input type="checkbox" ${custom[k] ? "checked" : ""}> Enter your own size (no limit)</label></div>`).join("")}</fieldset>`).join("");
    host.querySelectorAll(".sz[data-k]").forEach((row) => {
      row.classList.toggle("atmax", !!custom[row.dataset.k] || P[row.dataset.k] >= LIMITS[row.dataset.k][1] - 0.01);
      row.classList.toggle("custom", !!custom[row.dataset.k]);
      const k = row.dataset.k, [r, n, own] = row.querySelectorAll("input");
      own.addEventListener("change", () => {
        custom[k] = own.checked; store.set("dpCustom", custom);
        n.max = toU(k, maxOf(k));
        if (own.checked) { n.focus(); n.select(); }
        else setV(Math.min(toU(k, P[k]), toU(k, LIMITS[k][1])));
        syncInputs(k);
      });
      const setV = (v) => {
        if (!isFinite(v)) return;
        P[k] = Math.min(maxOf(k), Math.max(LIMITS[k][0], fromU(k, v)));
        lastEdited = k; editedNow = k; syncInputs(k, row);
        store.set("dpSizes", P); schedule();
      };
      r.addEventListener("input", () => { if (custom[k] && +r.value < +r.max) { custom[k] = false; own.checked = false; store.set("dpCustom", custom); n.max = toU(k, LIMITS[k][1]); } setV(+r.value >= +r.max - stepOf(k) ? toU(k, LIMITS[k][1]) : +r.value); });
      n.addEventListener("change", () => setV(+n.value));
    });
    host.querySelectorAll("[data-unit]").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.unit === unit)); b.addEventListener("click", () => { unit = b.dataset.unit; store.set("dpUnit", unit); renderSizes(); renderParts(); renderStats(); viewer.setUnits(mmIn); }); });
    host.querySelectorAll("[data-n]").forEach((b) => b.addEventListener("click", () => {
      const n = +b.dataset.n; if (n === P.N) return;
      // keep the total reach about the same when switching
      const total = lengths(P).reduce((a, c) => a + c, 0);
      P.N = n; for (let i = 1; i <= n; i++) P["L" + i] = Math.max(LIMITS.L1[0], Math.min(maxOf("L" + i), Math.round(total / n / 5) * 5));
      lastEdited = "N"; editedNow = "N"; store.set("dpSizes", P); renderSizes(); schedule();
    }));
    host.querySelector("[data-auto]").addEventListener("change", (e) => { autoFix = e.target.checked; store.set("dpAuto", autoFix); renderSizes(); if (autoFix) { lastEdited = null; update(); } else renderChecks(); });
    host.querySelector("[data-reset-sizes]").addEventListener("click", () => { for (const k in custom) delete custom[k]; store.set("dpCustom", custom); Object.assign(P, DEFAULTS); store.set("dpSizes", P); lastEdited = null; renderSizes(); pendingNotes.push("Back to the original sizes"); schedule(); });
  });
}
// update every copy of a size input (skipping the row being dragged)
function syncInputs(k, except) {
  document.querySelectorAll(`.sz[data-k="${k}"]`).forEach((row) => {
    const [r, n] = row.querySelectorAll("input");
    if (row !== except || document.activeElement !== r) r.value = toU(k, P[k]);
    if (document.activeElement !== n) n.value = fmtU(k, P[k]);
    // show "enter your own size" once the slider is all the way up
    row.classList.toggle("atmax", !!custom[k] || P[k] >= LIMITS[k][1] - 0.01);
    row.classList.toggle("custom", !!custom[k]);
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
  viewer.setStatus({ sum, level: n.stop ? "stop" : n.warn ? "warn" : "ok", reach: mmIn(lengths(P).reduce((a, b) => a + b, 0)), desk: mmIn(P.H), tray: `${mmIn(P.W)} × ${mmIn(P.D)}`, sf: checks.sf });
}

// ---------- stats ----------
function renderStats() {
  const reach = lengths(P).reduce((a, b) => a + b, 0);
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
  const pp = printParts(design, P.N);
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
  document.querySelectorAll(".cur-design").forEach((el) => (el.textContent = (design === 1 ? "Design 1 · desk base" : "Design 2 · folding legs") + (P.N > 2 ? ` · ${P.N} arm sections` : "")));
  const ex = P.N - 2, hw = $("#hw-extra");
  if (hw) { hw.hidden = ex <= 0; hw.querySelector("span").textContent = ex > 0 ? `Your ${P.N}-section arm needs ${2 * ex} more M8 × 40 bolts, ${2 * ex} more M8 nuts, ${4 * ex} more steel washers and ${4 * ex} more rubber washers than the list above (one more joint per extra section).` : ""; }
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
    for (const p of printParts(design, P.N)) {
      const name = `${pre()}${p.mat}_${slug(p.name)}_print-x${p.qty}.stl`;
      files[name] = p.gen ? bumperSTL(P, p.gen === "bumperM") : new Uint8Array(await (await fetch(`files/${pre()}${p.file}`)).arrayBuffer());
    }
    files["sizes.txt"] = sizesTxt();
    save(`Design${design}-print.zip`, zip(files));
  } finally { btn.disabled = false; btn.textContent = old; }
});
function sizesTxt() {
  return `Desk Platform, Design ${design}\n` + Object.entries(P).filter(([k]) => !/^L[34]$/.test(k) || +k[1] <= P.N).map(([k, v]) => `${k}: ${k === "kg" ? v + " kg" : k === "N" ? v + " arm sections" : v.toFixed(2) + " mm"}`).join("\n") + `\n\nChecks:\n` + checks.list.map((c) => `[${c.level}] ${c.title}: ${c.text}`).join("\n") + "\n";
}

// ---------- auto-fix ----------
let lastNotes = [];
function applyFix(c) {
  const r = c.fix(lastEdited);
  const notes = [];
  for (const [k, v0] of Object.entries(r.changes || {})) {
    const v = Math.min(maxOf(k), Math.max(LIMITS[k][0], v0));
    if (Math.abs(v - P[k]) < 0.01) continue;
    if (k === "N" || !/^L\d$/.test(k) || +k[1] <= (r.changes.N || P.N)) notes.push(`${NAMES[k]} ${valTxt(k, P[k])} → ${valTxt(k, v)} ${r.why}`);
    P[k] = v; syncInputs(k);
  }
  if (r.changes && r.changes.N) renderSizes();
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
