// Live checks for the chosen sizes. Rough engineering estimates, written for a student builder.
import { K, LIMITS, polyArea, bbox, laserParts, bumperQuarter } from "./geom.js";

const G = 9.81, RHO = 680e-9;            // birch plywood, kg per mm³
const fmt = (x, d = 1) => Number(x).toFixed(d);

// Hand-tight M8 knob (about 2.5 N·m on a 40 mm knob) clamps roughly 1.5 kN.
// Two rubber-washer faces per bolt, two bolts per joint, μ ≈ 0.45, effective radius ≈ 7.5 mm.
export const JOINT_HOLD = 2 * 2 * 0.45 * 1560 * 0.0075;   // ≈ 21 N·m per joint

export function runChecks(info, P) {
  const out = [];
  const add = (level, title, text, fix) => out.push({ level, title, text, fix });
  const { S, WB } = K;
  const L1 = P.L1 / 1000, L2 = P.L2 / 1000, wb = WB / 1000;
  const mass = { lower: 0, upper: 0, tray: 0 };
  for (const p of info.parts) {
    if (!p.tpl) continue;
    const m = polyArea(p.poly) * p.depth * (p.color === "red" ? 1.2e-6 : p.color === "petg" ? 1.27e-6 * 0.5 : RHO);
    if (p.group === "lower") mass.lower += m; else if (p.group === "upper") mass.upper += m;
    else if (["tray", "legL", "legR"].includes(p.group)) mass.tray += m;
  }
  mass.lower += 0.06; mass.upper += 0.12; mass.tray += 0.05;   // bolts, washers, knobs
  const load = P.kg + mass.tray;
  // worst case = arm straight out horizontally
  const Msh = G * (mass.lower * L1 / 2 + mass.upper * (L1 + L2 / 2) + load * (L1 + L2 + wb));
  const Mel = G * (mass.upper * L2 / 2 + load * (L2 + wb));
  const reach = P.L1 + P.L2 + WB;
  const sf = JOINT_HOLD / Msh;
  const res = { Msh, Mel, sf, mass, reach };
  // shoulder load for other arm lengths (arm mass scales with length)
  const shoulderSF = (a, b) => JOINT_HOLD / (G * ((mass.lower * a / P.L1) * a / 2000 + (mass.upper * b / P.L2) * (a + b / 2) / 1000 + load * (a + b + WB) / 1000));
  const TARGET = 1.75;
  const fixShoulder = (edited) => {
    let a = P.L1, b = P.L2;
    const lo = LIMITS.L1[0];
    const solve = (fn) => { let x0 = lo, x1 = fn === "a" ? a : b; if (shoulderSF(fn === "a" ? x0 : a, fn === "b" ? x0 : b) < TARGET) return x0; for (let i = 0; i < 30; i++) { const m = (x0 + x1) / 2; (shoulderSF(fn === "a" ? m : a, fn === "b" ? m : b) >= TARGET ? (x0 = m) : (x1 = m)); } return x0; };
    if (edited === "L1") { b = solve("b"); if (shoulderSF(a, b) < TARGET) a = solve("a"); }
    else if (edited === "L2") { a = solve("a"); if (shoulderSF(a, b) < TARGET) b = solve("b"); }
    else { let k0 = 0.3, k1 = 1; for (let i = 0; i < 30; i++) { const m = (k0 + k1) / 2; shoulderSF(P.L1 * m, P.L2 * m) >= TARGET ? (k0 = m) : (k1 = m); } a = Math.max(lo, P.L1 * k0); b = Math.max(lo, P.L2 * k0); }
    const r5 = (x) => Math.floor(x / 5) * 5;
    const ch = {}; if (r5(a) < P.L1) ch.L1 = r5(a); if (r5(b) < P.L2) ch.L2 = r5(b);
    return { changes: ch, why: "so the shoulder can hold your laptop" };
  };

  // 1. holding power at the shoulder
  const loadTxt = `Arm straight out with a ${fmt(P.kg)} kg laptop: about ${fmt(Msh)} N·m on the shoulder. Two hand-tight knobs hold roughly ${fmt(JOINT_HOLD, 0)} N·m (≈${fmt(sf)}× margin).`;
  if (sf >= 1.7) add("ok", "Shoulder holds the load", loadTxt);
  else if (sf >= 1.25) add("warn", "Shoulder is near its limit", loadTxt + " Tighten firmly, avoid reaching fully out flat, or shorten the arm.", fixShoulder);
  else add("stop", "Shoulder will likely sag", loadTxt + " Shorten the arm, use a lighter laptop, or keep the arm raised (it gets much easier the more upright the lower arm is).", fixShoulder);

  // 2. arm length
  const armMax = Math.max(P.L1, P.L2);
  if (armMax > 300) add("warn", "Long arm sections", `At ${fmt(armMax, 0)} mm the plywood arms bounce more when you type. Use Baltic birch and check for any wobble before trusting it.`);
  // flex estimate (cantilever, both arms, E ≈ 9 GPa)
  const I = 2 * (12.7 * 30 ** 3) / 12, E = 9000, Lmm = P.L1 + P.L2;
  const flex = (load * G * Lmm ** 3) / (3 * E * I);
  if (flex > 4) add("warn", "Tray will bounce", `Estimated flex at the tray is about ${fmt(flex)} mm with the arm flat out (plus any play in the joints).`);

  // 3. shelf / clamp
  const Mshelf = Msh + G * load * 0.05;
  add(Mshelf > 16 ? "warn" : "info", "Shelf must be fixed down", `The clamp pushes about ${fmt(Mshelf)} N·m into the shelf, like hanging ${fmt(Mshelf / (G * 0.1))} kg on the front edge 10 cm out. Shelves sitting loose on pins can tip: screw the shelf down or use a solid desk edge.`);
  if (P.B > 25) add("warn", "Thick shelf", "For a board over 25 mm use an M6 × 50 clamp screw instead of M6 × 40.");

  // 4. laser bed fit
  const bedLong = Math.max(P.bedW, P.bedH) - 10, bedShort = Math.min(P.bedW, P.bedH) - 10;
  const tooBig = laserParts(info).filter((t) => { const b = bbox(t.poly); return Math.max(b.w, b.h) > bedLong || Math.min(b.w, b.h) > bedShort; });
  if (tooBig.length) add("stop", "Part bigger than your laser bed", `${tooBig.map((t) => t.name).join(", ")} won't fit a ${fmt(P.bedW, 0)} × ${fmt(P.bedH, 0)} mm bed. Make it smaller or use a bigger laser.`, () => {
    const ch = {}, ids = new Set(tooBig.map((t) => t.id)), fl = (x) => Math.floor(x);
    if (ids.has("lowerLayer")) ch.L1 = fl(bedLong - 32);
    if (ids.has("upperOuter") || ids.has("upperInner") || ids.has("upperSpacer")) ch.L2 = fl(bedLong - 32);
    if (["trayPlate", "backRail", "baseBrace", "rail", "baseSide", "leg"].some((i) => ids.has(i))) {
      if (P.W > bedLong - 2) ch.W = fl(bedLong - 2);
      if (P.D > bedShort - 2) ch.D = fl(bedShort - 2);
      if (ids.has("baseSide") && P.H > bedShort - 4) ch.H = fl(bedShort - 4);
    }
    return { changes: ch, why: "so every part fits your laser bed" };
  });
  // printer bed fit (bumper quarters are made to the tray size)
  const q = bumperQuarter(P, false);
  const qb = bbox(q[0].poly);
  if (Math.max(qb.w, qb.h) > P.printBed - 5) add("stop", "Bumper too big for your printer", `Each bumper quarter is ${fmt(qb.w, 0)} × ${fmt(qb.h, 0)} mm, bigger than a ${P.printBed} mm bed. Shrink the tray or cut the quarter in two in your slicer.`, () => {
    const m = Math.floor(2 * (P.printBed - 8)), ch = {};
    if (P.W > m) ch.W = m; if (P.D > m) ch.D = m;
    return { changes: ch, why: "so the bumper quarters fit your printer" };
  });

  // 5. tray size
  if (P.W > 450) add("warn", "Wide tray", "Over 450 mm the plywood tray can sag in the middle. Keep the laptop centred.");
  if (P.W < 320 && info.design === 1) add("info", "Small tray", "Check your laptop fits between the guardrails before cutting.");

  // 6. design-specific
  if (info.design === 1) {
    if (info.braceClear < 2) add("stop", "Base brace hits the fins", "Make the tray deeper.");
    else add("ok", "Tray seats on the base", `The base brace sits ${fmt(info.braceClear, 1)} mm behind the arm fins, so the tray drops all the way down.`);
  } else {
    const gap = 2 * info.reach;
    if (gap < 8) add("stop", "Folded legs overlap", `Folded flat, the two legs would run into each other in the middle (gap ${fmt(gap, 0)} mm). Lower the desk height or widen the tray.`, (edited) => {
      const LH = P.H - P.T - 29, xa = P.W / 2 - 25;
      const needW = Math.ceil(2 * (LH + 5 + 25)), maxH = Math.floor(xa - 5 + P.T + 29);
      if (edited === "H" && needW <= LIMITS.W[1]) return { changes: { W: needW }, why: "so the folded legs don't hit each other" };
      return { changes: { H: maxH }, why: "so the folded legs don't hit each other" };
    });
    else add("ok", "Legs fold flat", `Folded, there's a ${fmt(gap, 0)} mm gap between the legs in the middle.`);
    if (info.finHit) add("info", "Leg notch for the fins", "The folded legs reach past the arm fins, so the bottom bar of each leg has a notch that the fins slip through.");
    if (info.sb < 10) add("warn", "Thin leg side bars", `The leg side bars are only ${fmt(info.sb, 0)} mm wide so the fins fit through the window. A deeper tray makes them stronger.`);
  }
  // 7. desk height
  if (P.H < 120) add("info", "Low mini desk", "Under about 12 cm there's little room for your hands or a mouse under the screen. Fine on a bed or lap.");
  if (P.H > 190) add("warn", "Tall mini desk", "Over about 19 cm the legs get tippy sideways. Keep the laptop centred and don't lean on it.");
  // 8. plywood thickness
  if (Math.abs(P.T - 6.35) > 0.3) add("info", "Plywood thickness changed", `Slots and tabs are sized for ${fmt(P.T, 2)} mm plywood. Cut a test fin tab first. Bolt lengths stay the same down to about 5.5 mm.`);
  res.list = out;
  return res;
}
