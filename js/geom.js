// Parametric model of the twin laptop arm + mini desk (both designs).
// Every part is a flat outline on a plane, extruded by its thickness: the same way the parts are laser cut.
// Units: millimetres, Z up. Neutral pose: arm straight out, tray level, folding legs built unfolded (the viewer folds them).
// Needs window.polygonClipping (polygon-clipping UMD build).

const PC = () => window.polygonClipping;
const IN = 25.4;

export const DEFAULTS = {
  W: 15 * IN,        // tray width
  D: 9.25 * IN,      // tray depth
  H: 6.5 * IN,       // mini-desk height (desk surface to top of tray)
  N: 2,              // arm sections (2–4)
  L1: 220,           // section 1 (lower arm), joint to joint
  L2: 220,           // section 2
  L3: 220,           // section 3 (only when N ≥ 3)
  L4: 220,           // section 4 (only when N = 4)
  B: 0.5 * IN,       // shelf board thickness the clamp grips
  T: 0.25 * IN,      // plywood thickness (measure yours)
  kg: 1.5,           // laptop weight (for the checks only)
  bedW: 20 * IN, bedH: 12 * IN,   // laser bed
  printBed: 256,     // 3D printer bed (square)
};

export const LIMITS = {
  W: [280, 520], D: [230, 320], H: [100, 220], L1: [150, 360], L2: [150, 360], L3: [150, 360], L4: [150, 360], N: [2, 4], B: [10, 30],
  T: [5.0, 6.6], kg: [0.5, 4], bedW: [300, 1000], bedH: [200, 700], printBed: [150, 400],
};

// fixed design constants (same as the CAD)
export const K = { S: 110, C: 0.15, G: 1, SWY: 50, JAW: 25, ZP: 60, WB: 40, FL: 90, SOLE: 3 };

// ---------- 2D shapes ----------
const N_CIRC = 28;
const ring = (pts) => { const r = pts.map((p) => [p[0], p[1]]); r.push([r[0][0], r[0][1]]); return r; };
function rect(x, y, w, h) { return [ring([[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]])]; }
function circ(x, y, r, n = N_CIRC) { const p = []; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; p.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } return [ring(p)]; }
function rr(x, y, w, h, r) {
  r = Math.max(Math.min(r, w / 2 - 0.01, h / 2 - 0.01), 0.01);
  const p = [], n = 6, cs = [[x + w / 2 - r, y + h / 2 - r, 0], [x - w / 2 + r, y + h / 2 - r, 90], [x - w / 2 + r, y - h / 2 + r, 180], [x + w / 2 - r, y - h / 2 + r, 270]];
  for (const [cx, cy, a0] of cs) for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return [ring(p)];
}
function cap(x0, y0, x1, y1, r) {          // stadium between two points
  const a = Math.atan2(y1 - y0, x1 - x0), p = [], n = 12;
  for (let i = 0; i <= n; i++) { const t = a - Math.PI / 2 + (Math.PI * i) / n; p.push([x1 + r * Math.cos(t), y1 + r * Math.sin(t)]); }
  for (let i = 0; i <= n; i++) { const t = a + Math.PI / 2 + (Math.PI * i) / n; p.push([x0 + r * Math.cos(t), y0 + r * Math.sin(t)]); }
  return [ring(p)];
}
function hexa(x, y, r) { const p = []; for (let k = 0; k < 6; k++) { const a = (60 * k * Math.PI) / 180; p.push([x + r * Math.sin(a), y + r * Math.cos(a)]); } return [ring(p)]; }
function corner(x, y, r, d) {              // rounds a top corner at (x, y); material on side d
  const sq = rect(x + (d * r) / 2, y - r / 2, r, r);
  return PC().difference(sq, circ(x + d * r, y - r, r, 24));
}
const rtc = (u0, u1, v, r) => [corner(u0, v, r, 1), corner(u1, v, r, -1)];
export function shape(adds, cuts) {
  let g = PC().union(...adds);
  if (cuts && cuts.length) g = PC().difference(g, ...cuts);
  return g;   // MultiPolygon
}

// ---------- planes ----------
const plane = (o, n, x) => ({ o, n, x, y: [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]] });
const pX = (x) => plane([x, 0, 0], [1, 0, 0], [0, 1, 0]);
const pZ = (z) => plane([0, 0, z], [0, 0, 1], [1, 0, 0]);
const pY = (y) => plane([0, y, 0], [0, -1, 0], [1, 0, 0]);
function axisPlane(o, n) { const x = Math.abs(n[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0]; return plane(o, n, x); }
const add3 = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

// ---------- catalogue: what each part is ----------
export const CATALOG = {
  trayPlate:   { name: "Tray plate", kind: "laser", note: "Hex vents and every tab slot. Design 1: 4 slots for the base. Design 2: screw holes for the leg hinges." },
  fin:         { name: "Tray fin layer", kind: "laser", note: "One fin per arm (2 layers). The open slot drops over the wrist bolt so the tray lifts off." },
  rail:        { name: "Guardrail", kind: "laser", note: "Left + right, with a long cable slot." },
  backRail:    { name: "Back rail", kind: "laser", note: "Border along the back so the laptop can't slide off. Notch in the middle for the charger cable." },
  lip:         { name: "Front lip", kind: "laser", note: "Stops the laptop sliding forward when the tray tilts." },
  clampOuter:  { name: "Clamp layer, outer", kind: "laser", note: "Glued with the 2 inner layers into one thick C-clamp." },
  clampInner:  { name: "Clamp layer, inner", kind: "laser", note: "Comes out in pieces: the gaps form the bolt channels and the M6 nut pocket." },
  baseSide:    { name: "Desk base side", kind: "laser", d: 1, note: "Mini-desk legs. Top tabs drop into the tray; not glued to it." },
  baseBrace:   { name: "Desk base brace", kind: "laser", d: 1, note: "Glued between the two sides, behind the fins." },
  leg:         { name: "Folding leg", kind: "laser", d: 2, note: "Frame with a big window. Two small top tabs glue into the printed hinge knuckles." },
  cradleBack:  { name: "HDMI cradle back", kind: "laser", optional: true, note: "Optional. 2 screw holes; screws to the shelf upright." },
  cradleSpacer:{ name: "HDMI cradle spacer", kind: "laser", optional: true, note: "Optional. Forms the pocket around the UGREEN CM511 hub." },
  cradleFront: { name: "HDMI cradle front", kind: "laser", optional: true, note: "Optional. Lips hold the hub; ports stay open on top." },

  knobM8:   { name: "Knob, M8", kind: "print", mat: "PETG", qty: 7, file: "PETG_Knob-M8_print-x7.stl", size: "Ø40 × 14", note: "Swivel + shoulder, elbow and wrist on both arms. An M8 nut presses into the hex pocket." },
  knobM6:   { name: "Knob, M6", kind: "print", mat: "PETG", qty: 1, file: "PETG_Knob-M6_print-x1.stl", size: "Ø36 × 14", note: "Clamp screw. The M6 bolt head presses into the hex pocket." },
  yoke:     { name: "Swivel yoke (twin)", kind: "print", mat: "PETG", qty: 1, file: "PETG_Swivel-yoke-twin_print-x1.stl", size: "137 × 50 × 63", note: "Carries both lower arms. Print disk-side down." },
  bumper:   { name: "Edge bumper quarter", kind: "print", mat: "TPU", qty: 2, gen: "bumper", note: "Wraps the tray edge. Made to your tray size." },
  bumperM:  { name: "Edge bumper quarter (mirrored)", kind: "print", mat: "TPU", qty: 2, gen: "bumperM", note: "The other two corners." },
  footCap:  { name: "Foot cap", kind: "print", mat: "TPU", qty: 4, file: "TPU_Foot-cap_print-x4.stl", size: "12 × 43 × 15", note: "Push onto the bottom ends of the legs. Print open end up." },
  knobM5:   { name: "Knob, M5", kind: "print", mat: "PETG", qty: 4, d: 2, file: "PETG_Knob-M5_print-x4.stl", size: "Ø24 × 14", note: "Friction knob on each leg hinge." },
  knuckle:  { name: "Leg hinge knuckle", kind: "print", mat: "PETG", qty: 4, d: 2, file: "PETG_Leg-hinge-knuckle_print-x4.stl", size: "Ø18 × 16", note: "Glue onto the leg top tabs. Print standing up." },
  bracket:  { name: "Leg hinge bracket", kind: "print", mat: "PETG", qty: 2, d: 2, file: "PETG_Leg-hinge-bracket_print-x2.stl", size: "28 × 28 × 40", note: "Bolts under the tray. The outer wall stops the leg at straight down." },
  bracketM: { name: "Leg hinge bracket (mirrored)", kind: "print", mat: "PETG", qty: 2, d: 2, file: "PETG_Leg-hinge-bracket-MIRRORED_print-x2.stl", size: "28 × 28 × 40", note: "For the other side." },
};

// names of the arm sections, shoulder first
export function secNames(N) {
  return { 2: ["Lower arm", "Upper arm"], 3: ["Lower arm", "Middle arm", "Upper arm"], 4: ["Lower arm", "Lower-middle arm", "Upper-middle arm", "Upper arm"] }[N];
}
export const lengths = (P) => [P.L1, P.L2, P.L3, P.L4].slice(0, P.N || 2);

// ---------- the model ----------
export function build(design, P) {
  const { W, D, H, B, T } = P;
  const { S, C, G, SWY, JAW, ZP, WB, FL, SOLE } = K;
  const N = Math.round(P.N || 2), Ls = lengths({ ...P, N }), names = secNames(N);
  const J = [SWY]; for (const L of Ls) J.push(J.at(-1) + L);       // joint positions along y: shoulder … wrist
  const SLOT = T + C, ZS = JAW + 48, P1 = SWY, P3 = J[N], TY = P3 + WB, TZ = ZS + ZP;
  const finStraddle = N % 2 === 1;      // odd number of sections: the fins sit outside the last section instead of inside
  const out = [];   // instances
  const info = { ZS, P1, P3, J, N, TY, TZ, design, finStraddle, notes: [] };
  const part = (tpl, tag, group, pl, adds, cuts, depth, color, meta) => {
    const poly = shape(adds, cuts);
    out.push({ tpl, tag, group, plane: pl, poly, depth, color, meta });
  };
  // hardware helpers
  const washer = (tag, group, o, n, od, id, t, col) => part(null, tag, group, axisPlane(o, n), [circ(0, 0, od / 2, 20)], [circ(0, 0, id / 2, 14)], t, col);
  const bolt = (tag, group, o, n, len, dia, af, ht) => {
    part(null, tag, group, axisPlane(add3(o, n, -ht), n), [hexa(0, 0, af / Math.sqrt(3))], [], ht, "steel");
    part(null, tag, group, axisPlane(o, n), [circ(0, 0, dia / 2, 14)], [], len, "steel");
  };
  const knob = (tpl, tag, group, o, n, af, hole, rad) => {
    const cuts = [0, 1, 2, 3, 4, 5].map((j) => circ((rad + 1) * Math.cos((j * Math.PI) / 3), (rad + 1) * Math.sin((j * Math.PI) / 3), rad / 4, 16));
    part(tpl, tag, group, axisPlane(o, n), [circ(0, 0, rad, 36)], [...cuts, hexa(0, 0, af / Math.sqrt(3) + 0.1)], 7, "dark");
    part(null, tag, group, axisPlane(add3(o, n, 7), n), [circ(0, 0, rad, 36)], [...cuts, circ(0, 0, hole / 2, 16)], 7, "dark");
  };

  // ----- clamp -----
  { const n = 6, J = 155, front = SWY + 25;
    for (let k = 0; k < n; k++) {
      const inner = k === n / 2 - 1 || k === n / 2;
      const cuts = inner ? [rect(SWY, JAW / 2, 8.5, JAW + 2), rect(-45, -B - 22, 6.6, 22), rect(-45, -B - 22, 10.4, 5.4)] : [];
      part(inner ? "clampInner" : "clampOuter", "clamp", "clamp", pX(-n * T / 2 + k * T),
        [rect(front - J / 2, JAW / 2, J, JAW), rect(14, (-B - 32 + JAW) / 2, 22, B + 32 + JAW), rect(-27.5, -B - 22, 105, 20)], cuts, T, "wood2");
    }
    knob("knobM6", "clampKnob", "clamp", [0, -45, -B - 40], [0, 0, -1], 10.1, 6.4, 18);
    bolt("clampKnob", "clamp", [0, -45, -B - 40], [0, 0, 1], 40, 6, 10, 4);
    knob("knobM8", "swivelHw", "clamp", [0, SWY, -1.6], [0, 0, -1], 13.1, 8.4, 20);
    washer("swivelHw", "clamp", [0, SWY, 0], [0, 0, -1], 16, 8.4, 1.6, "steel");
  }
  // ----- yoke (printed) -----
  { const E = 6, BT = 8, hw = S / 2 + T + G + E;
    part("yoke", "yoke", "yoke", pZ(JAW), [rr(0, SWY, 2 * hw, 36, 6), circ(0, SWY, 25)], [circ(0, SWY, 4.2)], BT, "petg");
    for (const s of [-1, 1]) for (const e of [0, 1]) {
      const x0 = e === 0 ? s * S / 2 + T + G : s * S / 2 - T - G - E;
      part(null, "yoke", "yoke", pX(x0), [cap(SWY, JAW + 14, P1, ZS, 15), rect(SWY, JAW + BT + 4, 36, 8)], [circ(P1, ZS, 4.2)], E, "petg");
    }
    bolt("swivelHw", "yoke", [0, SWY, JAW + 8], [0, 0, -1], 45, 8, 16, 0.01);
  }
  // ----- arm sections: odd sections are solid 2-layer cores, even sections are plate pairs that sandwich them -----
  const straddleX = (s, e) => (e === 0 ? s * S / 2 + T + G : s * S / 2 - 2 * T - G);   // e=0 outer plate, e=1 inner plate
  const ri = S / 2 - 2 * T - G;
  for (let i = 1; i <= N; i++) {
    const a0 = J[i - 1], a1 = J[i], grp = "arm" + i, nm = names[i - 1], sec = { section: i };
    if (i % 2 === 1) {
      const yr = a0 + 60;
      const meta = { ...sec, name: `${nm} layer`, note: `Glue in pairs: two 1/2″ thick ${nm.toLowerCase()}s.` };
      for (const s of [-1, 1]) for (const L of [0, 1])
        part("core" + i, "arm", grp, pX(s * S / 2 - T + L * T), [cap(a0, ZS, a1, ZS, 15)], [circ(a0, ZS, 4.2), circ(a1, ZS, 4.2), rect(yr, ZS, SLOT, 20 + C)], T, "wood", meta);
      part("rung" + i, "arm", grp, pY(yr + T / 2), [rect(0, ZS, S - 2 * T, 30), rect(-S / 2, ZS, 2 * T, 20), rect(S / 2, ZS, 2 * T, 20)], [], T, "wood2",
        { ...sec, name: `${nm} rung`, note: `Ties the two ${nm.toLowerCase()}s together.` });
    } else {
      const yr = a1 - 70, Pm = (a0 + a1) / 2;
      for (const s of [-1, 1]) for (const e of [0, 1]) {
        const inner = (s > 0) === (e === 1);
        part((inner ? "inner" : "outer") + i, "arm", grp, pX(straddleX(s, e)), [cap(a0, ZS, a1, ZS, 15)],
          [circ(a0, ZS, 4.2), circ(a1, ZS, 4.2), ...(inner ? [rect(yr, ZS, SLOT, 20 + C)] : [])], T, "wood",
          { ...sec, name: `${nm} plate, ${inner ? "inner" : "outer"}`, note: inner ? `Has the slot for the ${nm.toLowerCase()} rung.` : "Each outer + inner pair sandwiches the section before it and the one after it." });
      }
      for (const s of [-1, 1]) for (const L of [0, 1])
        part("spacer" + i, "arm", grp, pX(s * S / 2 - T + L * T), [cap(Pm - 15, ZS, Pm + 15, ZS, 15)], [], T, "wood2", { ...sec, name: `${nm} spacer layer`, note: "Glued between each pair of plates at the middle." });
      part("rung" + i, "arm", grp, pY(yr + T / 2), [rect(0, ZS, 2 * ri, 30), rect(-(ri + T / 2), ZS, T, 20), rect(ri + T / 2, ZS, T, 20)], [], T, "wood2",
        { ...sec, name: `${nm} rung`, note: `Ties the two ${nm.toLowerCase()}s together.` });
    }
  }
  // ----- joint hardware -----
  { const YOKE = [S / 2 + T + G + 6, S / 2 - T - G - 6], PLATE = [S / 2 + 2 * T + G, S / 2 - 2 * T - G];
    for (let k = 0; k <= N; k++) {
      // the outer (straddling) part at this joint: the yoke, an even section, or (odd N) the fins at the wrist
      const [o, oi] = k === 0 ? YOKE : PLATE;
      const gb = k === 0 ? "yoke" : "arm" + Math.max(k, 1);                 // bolt + knob ride with this part
      const gr = k === N ? "arm" + N : "arm" + (k + 1);   // wrist hardware stays on the arm when the tray lifts off
      for (const s of [-1, 1]) {
        knob("knobM8", "jointHw", gb, [s * (o + 1.6), J[k], ZS], [s, 0, 0], 13.1, 8.4, 20);
        bolt("jointHw", gb, [s * (oi - 1.6), J[k], ZS], [s, 0, 0], 40, 8, 13, 5.3);
        washer("jointHw", gb, [s * oi, J[k], ZS], [-s, 0, 0], 16, 8.4, 1.6, "steel");
        washer("jointHw", gb, [s * o, J[k], ZS], [s, 0, 0], 16, 8.4, 1.6, "steel");
        washer("jointHw", gr, [s * (S / 2 + T), J[k], ZS], [s, 0, 0], 20, 8.4, 1, "rubber");
        washer("jointHw", gr, [s * (S / 2 - T), J[k], ZS], [-s, 0, 0], 20, 8.4, 1, "rubber");
      }
    }
  }
  // ----- tray -----
  const xr = W / 2 - 10, DL = D - 30;
  const lr0 = -(D / 2 - 14), lr1 = D / 2 - 20, rTabs = [lr0 + 20, (lr0 + lr1) / 2, lr1 - 20];
  const bxs = [-(W / 2 - 70), 0, W / 2 - 70];
  const finY0 = -WB - FL / 2, finY1 = -WB + FL / 2;          // fin footprint along y, relative to tray centre
  const xa = W / 2 - 25, za = TZ - 16, yk = DL / 2 - 25;      // Design 2 hinge axis
  { const cuts = [];
    for (const s of [-1, 1]) {
      for (const dy of [-25, 25]) {
        if (finStraddle) for (const e of [0, 1]) cuts.push(rect(straddleX(s, e) + T / 2, -WB + dy, T + C, 30 + C));
        else cuts.push(rect(s * S / 2, -WB + dy, 2 * T + C, 30 + C));
      }
      for (const ry of rTabs) cuts.push(rect(s * xr, ry, SLOT, 30 + C));
      cuts.push(rect(s * 60, D / 2 - 10, 30 + C, SLOT));
      if (design === 1) for (const sy of [-1, 1]) cuts.push(rect(s * (W / 2 - 30), sy * 60, SLOT, 40 + C));
      else for (const sy of [-1, 1]) for (const dx of [-8, 8]) cuts.push(circ(s * xa + dx, sy * yk, 1.7, 14));
    }
    for (const bx of bxs) cuts.push(rect(bx, -(D / 2 - 11), 30 + C, SLOT));
    const HR = 8, WEB = 4, flat = HR * Math.sqrt(3), px = flat + WEB, py = (px * Math.sqrt(3)) / 2;
    const vxLim = design === 2 ? W / 2 - 62 : W / 2 - 30 - T - 12;
    for (let row = 0, y = -D / 2 + 20 + HR; y + HR <= D / 2 - 26; y += py, row++) {
      const off = row % 2 ? px / 2 : 0, n = Math.floor((2 * vxLim) / px) + 2;
      for (let i = -n; i <= n; i++) {
        const x = i * px + off;
        if (Math.abs(x) + flat / 2 <= vxLim && Math.abs(Math.abs(x) - S / 2) - flat / 2 >= (finStraddle ? 2 * T + G : T) + 8) cuts.push(hexa(x, y, HR));
      }
    }
    part("trayPlate", "tray", "tray", plane([0, TY, TZ], [0, 0, 1], [1, 0, 0]), [rr(0, 0, W, D, 10)], cuts, T, "wood");
  }
  for (const s of [-1, 1]) for (const L of [0, 1])
    part("fin", "fin", "tray", pX(finStraddle ? straddleX(s, L) : s * S / 2 - T + L * T),
      [rr(P3, ZS + (ZP - 20) / 2, FL, ZP + 20, 10), rect(P3 - 25, TZ + T / 2, 30, T), rect(P3 + 25, TZ + T / 2, 30, T)], [circ(P3, ZS, 4.2), rect(P3, ZS - 11, 8.4, 22)], T, "wood2");
  { const band = 5, sh = 0.5 * IN, GR = band + sh + 0.5 * IN, a0 = TY + lr0, a1 = TY + lr1;
    const adds = [rect((a0 + a1) / 2, GR / 2, a1 - a0, GR), ...rTabs.map((ry) => rect(TY + ry, -T / 2, 30, T))];
    const cuts = [...rtc(a0, a1, GR, 5), rr((a0 + a1) / 2, band + sh / 2, a1 - a0 - 24, sh, sh / 2 - 0.05)];
    for (const s of [-1, 1]) part("rail", "rails", "tray", plane([s * xr - T / 2, 0, TZ + T], [1, 0, 0], [0, 1, 0]), adds, cuts, T, "wood");
  }
  { const h = 20, nw = 50, hw = W / 2 - 10 - T / 2 - 1, yb = TY - (D / 2 - 11);
    part("backRail", "rails", "tray", plane([0, yb + T / 2, TZ + T], [0, -1, 0], [1, 0, 0]), [rect(0, h / 2, 2 * hw, h), ...bxs.map((bx) => rect(bx, -T / 2, 30, T))],
      [...rtc(-hw, hw, h, 5), rect(0, h - (h - 6) / 2 + 0.5, nw, h - 6 + 1)], T, "wood");
  }
  { const h = 10, ln = 200, yl = TY + D / 2 - 10;
    part("lip", "rails", "tray", plane([0, yl + T / 2, TZ + T], [0, -1, 0], [1, 0, 0]), [rect(0, h / 2, ln, h), rect(-60, -T / 2, 30, T), rect(60, -T / 2, 30, T)], rtc(-ln / 2, ln / 2, h, 4), T, "wood");
  }
  { const BW = 2.5, COV = 5, outer = rr(0, TY, W + 2 * BW, D + 2 * BW, 10 + BW), lipIn = rr(0, TY, W - 2 * COV, D - 2 * COV, Math.max(10 - COV + 1, 1)), slot = rr(0, TY, W + 0.4, D + 0.4, 10.2);
    for (const [z0, dz, hole] of [[TZ - BW, BW - 0.2, lipIn], [TZ - 0.2, T + 0.4, slot], [TZ + T + 0.2, BW - 0.2, lipIn]])
      part("bumper", "bumper", "tray", pZ(z0), [outer], [hole], dz, "red");
  }
  // ----- feet (shared by the base and the folding legs) -----
  const feet = (xc, yc, LX, DLf, z0, gL, gR) => {
    const BWf = 2.5, FLf = 40, CH = 12, ow = T + 0.3 + 2 * BWf;
    for (const sx of [-1, 1]) for (const su of [-1, 1]) {
      const sh = rr(xc + sx * LX, yc + su * (DLf / 2 + BWf - (FLf + BWf) / 2), ow, FLf + BWf, ow / 2 - 0.05);
      const ch = rect(xc + sx * LX, yc + su * (DLf / 2 + 0.2 - (FLf + 5) / 2), T + 0.3, FLf + 5);
      part("footCap", "feet", sx < 0 ? gL : gR, pZ(z0), [sh], [], SOLE, "red");
      part(null, "feet", sx < 0 ? gL : gR, pZ(z0 + SOLE), [sh], [ch], CH, "red");
    }
  };
  if (design === 1) {
    // ----- desk base -----
    const XB = 0, YB = TY, LX = W / 2 - 30, LH = H - T - SOLE;
    // brace sits behind the fins (the fins hang ~80 mm below the tray when it sits on the base)
    const BRY = Math.min(-(D / 2 - 32), finY0 - T / 2 - 3), BRH = 45;
    const winHalf = Math.min(DL / 2 - 30, -BRY - T / 2 - 10);
    const fCuts = [rr(YB, (22 + LH - 26) / 2, 2 * winHalf, LH - 48, 14), rect(YB + BRY, LH - BRH / 2, SLOT, 25 + C), rr(YB, 0, DL - 90, 6, 2.9), ...rtc(YB - DL / 2, YB + DL / 2, LH, 8)];
    for (const s of [-1, 1])
      part("baseSide", "base", "base", plane([XB + s * LX - T / 2, 0, SOLE], [1, 0, 0], [0, 1, 0]), [rect(YB, LH / 2, DL, LH), rect(YB - 60, LH + T / 2, 40, T), rect(YB + 60, LH + T / 2, 40, T)], fCuts, T, "wood2");
    const bin = LX - T / 2;
    part("baseBrace", "base", "base", plane([XB, YB + BRY + T / 2, SOLE + LH], [0, -1, 0], [1, 0, 0]),
      [rect(0, -BRH / 2, 2 * bin, BRH), rect(-LX, -BRH / 2, T, 25), rect(LX, -BRH / 2, T, 25)], [rr(0, -BRH / 2 - 5, 2 * bin - 150, BRH - 22, 8)], T, "wood2");
    feet(XB, YB, LX, DL, 0, "base", "base");
    Object.assign(info, { baseTop: SOLE + LH, BRY, LX, LH, braceClear: (-BRY - T / 2) - (-finY0) });
  } else {
    // ----- folding legs (built hanging straight down) -----
    const bdTop = 20, bdBot = 20, top = TZ - 26, LH = H - T - 26 - SOLE, bot = top - LH;
    const finX0 = finStraddle ? S / 2 - 2 * T - G : S / 2 - T, finX1 = finStraddle ? S / 2 + 2 * T + G : S / 2 + T;   // fins, from the centre
    const reach = xa - LH;                                  // where the folded leg ends (distance from centre)
    const finHit = reach < finX1 + 2;                       // folded leg crosses the fins
    const sb = Math.max(8, Math.min(15, DL / 2 - (-finY0) - 2));   // side bars: leave room for the fins in the window
    const winHalf = DL / 2 - sb;
    const winH = LH - bdTop - bdBot;
    for (const sx of [-1, 1]) {
      const grp = sx < 0 ? "legL" : "legR";
      const adds = [rect(TY, (top + bot) / 2, DL, LH), ...[-1, 1].map((sy) => rect(TY + sy * yk, top + 3.25, 16, 6.5))];
      const cuts = [rr(TY, top - bdTop - winH / 2, 2 * winHalf, winH, 12)];
      // notch the bottom bar where the fins pass through when the leg is folded flat
      if (finHit) cuts.push(rect(TY + (finY0 + finY1) / 2, bot + bdBot / 2 - 0.5, finY1 - finY0 + 4, bdBot + 2));
      part("leg", "legs", grp, pX(sx * xa - T / 2), adds, cuts, T, "wood2");
      for (const sy of [-1, 1]) {
        const yc = TY + sy * yk;
        part("knuckle", "legs", grp, plane([0, yc - 8, 0], [0, 1, 0], [-1, 0, 0]), [circ(-sx * xa, za, 9)], [circ(-sx * xa, za, 2.65, 16), rect(-sx * xa, top + 3.4, T + 0.2, 6.8)], 16, "petg");
        washer("legHw", grp, [sx * xa, yc + 8, za], [0, 1, 0], 14, 5.3, 1, "rubber");
        washer("legHw", grp, [sx * xa, yc - 8, za], [0, -1, 0], 14, 5.3, 1, "rubber");
      }
    }
    feet(0, TY, xa, DL, bot - SOLE, "legL", "legR");
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const yc = TY + sy * yk, ax = sx * xa;
      part(sx < 0 ? "bracketM" : "bracket", "legHw", "tray", pZ(TZ - 6), [rect(ax + sx, yc, 26, 28)], [circ(ax - 8, yc, 1.7, 14), circ(ax + 8, yc, 1.7, 14)], 6, "petg");
      for (const e of [-1, 1]) {
        const y0 = e > 0 ? yc + 8 + G : yc - 8 - G - 5;
        part(null, "legHw", "tray", plane([0, y0, 0], [0, 1, 0], [-1, 0, 0]),
          [circ(-ax, za, 9), rect(-ax, za + 5, 18, 10), rect(-(ax + (sx * (T / 2 + 0.5 + 12)) / 2), TZ - 23, 12 - (T / 2 + 0.5), 34)], [circ(-ax, za, 2.65, 16)], 5, "petg");
      }
      bolt("legHw", "tray", [ax, yc - sy * 15, za], [0, sy, 0], 35, 5, 8, 3.5);
      knob("knobM5", "legHw", "tray", [ax, yc + sy * 15, za], [0, sy, 0], 8.1, 5.3, 12);
    }
    Object.assign(info, { xa, za, LH, reach, finHit, legFoot: bot - SOLE, sb, winHalf });
  }
  // ----- HDMI cradle (optional; only shown in its assembly step) -----
  { const xc = 0, Z0 = 0, HLp = 116, HWh = 35;
    const sp = [rect(HLp / 2, -3, HLp + 14, 6), rect(-3.5, 3, 7, 6), rect(HLp + 3.5, 6.25, 7, 12.5)];
    const layers = [["cradleBack", [rr(HLp / 2, (-22 + HWh) / 2, HLp + 14, HWh + 22, 3)], [circ(HLp / 2 - 15, -14, 2.2), circ(HLp / 2 + 15, -14, 2.2)], "wood"],
      ["cradleSpacer", sp, [], "wood2"], ["cradleSpacer", sp, [], "wood2"],
      ["cradleFront", [rect(HLp / 2, -0.5, HLp + 14, 11), rect(-2, HWh / 2, 10, HWh - 10), rect(HLp + 1, HWh / 2, 12, HWh - 10)], [], "wood"]];
    layers.forEach(([tpl, a, c, col], j) => part(tpl, "cradle", "cradle", plane([xc, -j * T, Z0], [0, -1, 0], [1, 0, 0]), a, c, T, col));
  }
  info.parts = out;
  return info;
}

// ---------- bumper quarter for printing (made to the tray size) ----------
export function bumperQuarter(P, mirrored) {
  const { W, D, T } = P, BW = 2.5, COV = 5;
  const q = [ring([[0, 0], [W / 2 + 20, 0], [W / 2 + 20, D / 2 + 20], [0, D / 2 + 20]])];
  const clip = (g) => PC().intersection(g, [q]);
  const outer = rr(0, 0, W + 2 * BW, D + 2 * BW, 10 + BW), lipIn = rr(0, 0, W - 2 * COV, D - 2 * COV, 6), slot = rr(0, 0, W + 0.4, D + 0.4, 10.2);
  const slabs = [
    { z0: 0, dz: BW - 0.2 + 0.05, poly: clip(shape([outer], [lipIn])) },        // slabs overlap 0.05 mm so slicers merge them
    { z0: BW - 0.2, dz: T + 0.4 + 0.05, poly: clip(shape([outer], [slot])) },
    { z0: BW + T + 0.2, dz: BW - 0.2, poly: clip(shape([outer], [lipIn])) },
  ];
  if (mirrored) for (const s of slabs) s.poly = s.poly.map((pg) => pg.map((r) => r.map(([x, y]) => [-x, y]).reverse()));
  return slabs;
}

// ---------- helpers for the parts list ----------
export function polyArea(mp) {
  let a = 0;
  for (const pg of mp) pg.forEach((r, i) => { let s = 0; for (let k = 0; k < r.length - 1; k++) s += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1]; a += (i === 0 ? 1 : -1) * Math.abs(s / 2); });
  return a;
}
export function bbox(mp) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pg of mp) for (const [x, y] of pg[0]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

// laser templates: one outline per kind of part, with how many to cut
export function laserParts(info) {
  const m = new Map();
  for (const p of info.parts) {
    if (!p.tpl || (!p.meta && CATALOG[p.tpl]?.kind !== "laser")) continue;
    if (!m.has(p.tpl)) m.set(p.tpl, { id: p.tpl, kind: "laser", ...(CATALOG[p.tpl] || {}), ...(p.meta || {}), poly: p.poly, qty: 0 });
    m.get(p.tpl).qty++;
  }
  return [...m.values()];
}
export function printParts(design, N = 2) {
  return Object.entries(CATALOG).filter(([, c]) => c.kind === "print" && (!c.d || c.d === design)).map(([id, c]) => {
    // one more joint per extra section = 2 more M8 knobs
    if (id === "knobM8" && N > 2) return { id, ...c, qty: c.qty + 2 * (N - 2), file: c.file, note: c.note.replace("on both arms", `on all ${N + 1} joints, both sides`) };
    return { id, ...c };
  });
}
