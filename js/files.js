// Cut and print files made in the browser for the chosen sizes.
import * as THREE from "three";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { zipSync, strToU8 } from "fflate";
import { bbox, bumperQuarter } from "./geom.js";
import { extrude } from "./rig.js";

const f3 = (v) => (Math.round(v * 1000) / 1000).toString();

// rotate a part so its long side is horizontal and move it to (0,0)
export function flat(poly) {
  let b = bbox(poly);
  let p = poly;
  if (b.h > b.w) p = p.map((pg) => pg.map((r) => r.map(([x, y]) => [-y, x])));
  b = bbox(p);
  return p.map((pg) => pg.map((r) => r.map(([x, y]) => [x - b.x0, y - b.y0])));
}
const rings = (items) => items.flatMap(({ poly, dx = 0, dy = 0 }) => poly.flatMap((pg) => pg.map((r) => r.map(([x, y]) => [x + dx, y + dy]))));

export function svg(items, w, h, comment = "") {
  const paths = rings(items).map((r) => `<path d="M${r.slice(0, -1).map(([x, y]) => `${f3(x)},${f3(h - y)}`).join(" L")} Z" fill="none" stroke="#000000" stroke-width="0.1"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${f3(w)}mm" height="${f3(h)}mm" viewBox="0 0 ${f3(w)} ${f3(h)}">\n<!-- ${comment} -->\n${paths.join("\n")}\n</svg>\n`;
}
// minimal R12 DXF (closed polylines, millimetres)
export function dxf(items) {
  const L = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  for (const r of rings(items)) {
    L.push("0", "POLYLINE", "8", "CUT", "66", "1", "70", "1");
    for (const [x, y] of r.slice(0, -1)) L.push("0", "VERTEX", "8", "CUT", "10", f3(x), "20", f3(y));
    L.push("0", "SEQEND");
  }
  L.push("0", "ENDSEC", "0", "EOF");
  return L.join("\n") + "\n";
}
export function partFiles(t, P) {
  const p = flat(t.poly), b = bbox(p), m = 2;
  const items = [{ poly: p, dx: m, dy: m }];
  return { svg: svg(items, b.w + 2 * m, b.h + 2 * m, `${t.name}: cut ${t.qty}. 1:1 mm, ${P.T.toFixed(2)} mm plywood.`), dxf: dxf(items), w: b.w, h: b.h };
}

// shelf packing onto sheets the size of the laser bed
export function nest(templates, P, gap = 4, margin = 5) {
  const W = Math.max(P.bedW, P.bedH), H = Math.min(P.bedW, P.bedH);
  const pieces = [];
  for (const t of templates) for (let i = 0; i < t.qty; i++) pieces.push({ t, poly: flat(t.poly) });
  for (const pc of pieces) { const b = bbox(pc.poly); pc.w = b.w; pc.h = b.h; }
  pieces.sort((a, b) => b.h - a.h || b.w - a.w);
  const sheets = [];
  const place = (pc) => {
    for (const sh of sheets) {
      for (const row of sh.rows) if (pc.h <= row.h && row.x + pc.w <= W - margin) { pc.dx = row.x; pc.dy = row.y; row.x += pc.w + gap; sh.items.push(pc); return true; }
      if (sh.y + pc.h <= H - margin && margin + pc.w <= W - margin) { const row = { y: sh.y, h: pc.h, x: margin + pc.w + gap }; sh.rows.push(row); pc.dx = margin; pc.dy = sh.y; sh.y += pc.h + gap; sh.items.push(pc); return true; }
    }
    return false;
  };
  const skipped = [];
  for (const pc of pieces) {
    if (pc.w > W - 2 * margin || pc.h > H - 2 * margin) { skipped.push(pc); continue; }
    if (!place(pc)) { sheets.push({ rows: [], y: margin, items: [] }); place(pc); }
  }
  return { W, H, sheets: sheets.map((s) => s.items), skipped };
}

// STL for the generated bumper quarters
const exporter = new STLExporter();
export function bumperSTL(P, mirrored) {
  const group = new THREE.Group();
  for (const s of bumperQuarter(P, mirrored)) {
    const g = extrude(s.poly, s.dz);
    g.translate(0, 0, s.z0);
    group.add(new THREE.Mesh(g));
  }
  const box = new THREE.Box3().setFromObject(group);
  group.position.set(-box.min.x, -box.min.y, -box.min.z);
  group.updateMatrixWorld(true);
  const dv = exporter.parse(group, { binary: true });
  return new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
}

export function slug(t) { return t.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
export function save(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function zip(files) {   // files: { "name": string | Uint8Array }
  const o = {};
  for (const [k, v] of Object.entries(files)) o[k] = typeof v === "string" ? strToU8(v) : v;
  return new Blob([zipSync(o, { level: 6 })], { type: "application/zip" });
}
