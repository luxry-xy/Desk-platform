"""Builds the 3D models used by the website's interactive viewer.

Re-creates every part of the Onshape "DP" features (same sizes, same positions, neutral pose:
arm straight out, tray level, legs folded flat) and writes one GLB per design.
Each GLB has one node per moving group: clamp, yoke, lower, upper, tray, base, legL, legR, cradle.
Units: millimetres, Z up (the viewer turns it Y up).

    python3 tools/make_web_model.py            -> models/design1.glb, design2.glb
"""
import math, os, json
import numpy as np
import trimesh
from shapely.geometry import Point, box, LineString, Polygon
from shapely.ops import unary_union
from shapely import affinity

RES = 10
OUT = os.path.join(os.path.dirname(__file__), "..", "models")
os.makedirs(OUT, exist_ok=True)

IN = 25.4
c = dict(T=0.25 * IN, C=0.15, B=0.5 * IN, S=110.0, L1=220.0, L2=220.0, W=15 * IN, D=9.25 * IN, H=6.5 * IN, ZP=60.0, WB=40.0)
c["SLOT"] = c["T"] + c["C"]; c["G"] = 1.0; c["SWY"] = 50.0; c["JAW"] = 25.0; c["ZS"] = c["JAW"] + 48
c["P1"] = c["SWY"]; c["P2"] = c["P1"] + c["L1"]; c["P3"] = c["P2"] + c["L2"]; c["FL"] = 90.0
c["TY"] = c["P3"] + c["WB"]; c["TZ"] = c["ZS"] + c["ZP"]
g = type("C", (), c)
T, C, S, W, D = g.T, g.C, g.S, g.W, g.D

WOOD, WOOD2, RED, DARK, PETG, STEEL, RUB = "wood", "wood2", "red", "dark", "petg", "steel", "rubber"
COLORS = {WOOD: (0.80, 0.62, 0.40), WOOD2: (0.70, 0.52, 0.32), RED: (0.80, 0.12, 0.14), DARK: (0.22, 0.22, 0.24),
          PETG: (0.55, 0.57, 0.62), STEEL: (0.72, 0.73, 0.75), RUB: (0.08, 0.08, 0.08)}

# ---------- 2D primitives (same dictionaries as the FeatureScript) ----------
def rr_poly(x, y, w, h, r):
    r = max(min(r, w / 2 - 0.01, h / 2 - 0.01), 0.01)
    return box(x - w / 2 + r, y - h / 2 + r, x + w / 2 - r, y + h / 2 - r).buffer(r, resolution=RES)

def shp(s):
    t = s["t"]
    if t == "rect": return box(s["x"] - s["w"] / 2, s["y"] - s["h"] / 2, s["x"] + s["w"] / 2, s["y"] + s["h"] / 2)
    if t == "circ": return Point(s["x"], s["y"]).buffer(s["r"], resolution=RES)
    if t == "rr": return rr_poly(s["x"], s["y"], s["w"], s["h"], s["r"])
    if t == "cap": return LineString([(s["x0"], s["y0"]), (s["x1"], s["y1"])]).buffer(s["r"], resolution=RES)
    if t == "hex":
        r = s["r"]; return Polygon([(s["x"] + r * math.sin(math.radians(60 * k)), s["y"] + r * math.cos(math.radians(60 * k))) for k in range(6)])
    if t == "corner":   # FeatureScript roundTopCorners: rounds a top corner at (x, y), material on side dx
        x, y, r, d = s["x"], s["y"], s["r"], s["dx"]
        sq = box(min(x, x + d * r), y - r, max(x, x + d * r), y)
        return sq.difference(Point(x + d * r, y - r).buffer(r, resolution=RES))
    raise ValueError(t)

R = lambda x, y, w, h: {"t": "rect", "x": x, "y": y, "w": w, "h": h}
CI = lambda x, y, r: {"t": "circ", "x": x, "y": y, "r": r}
RR = lambda x, y, w, h, r: {"t": "rr", "x": x, "y": y, "w": w, "h": h, "r": r}
CAP = lambda x0, y0, x1, y1, r: {"t": "cap", "x0": x0, "y0": y0, "x1": x1, "y1": y1, "r": r}
HEX = lambda x, y, r: {"t": "hex", "x": x, "y": y, "r": r}
def rtc(u0, u1, v, r): return [{"t": "corner", "x": u0, "y": v, "r": r, "dx": 1}, {"t": "corner", "x": u1, "y": v, "r": r, "dx": -1}]

def plane(o, n, xd):
    o, n, xd = np.array(o, float), np.array(n, float), np.array(xd, float)
    return o, xd, np.cross(n, xd), n
pX = lambda x: plane((x, 0, 0), (1, 0, 0), (0, 1, 0))
pZ = lambda z: plane((0, 0, z), (0, 0, 1), (1, 0, 0))
pY = lambda y: plane((0, y, 0), (0, -1, 0), (1, 0, 0))

meshes = {}   # group -> list of (mesh, colour)
def add(grp, mesh, col): meshes.setdefault(grp, []).append((mesh, col))

def extrude(pl, poly, depth):
    o, xd, yd, n = pl
    out = []
    for p in (poly.geoms if hasattr(poly, "geoms") else [poly]):
        if p.area < 1e-3: continue
        m = trimesh.creation.extrude_polygon(p, depth)
        M = np.eye(4); M[:3, 0] = xd; M[:3, 1] = yd; M[:3, 2] = n; M[:3, 3] = o
        m.apply_transform(M); out.append(m)
    return trimesh.util.concatenate(out) if out else None

def part(grp, pl, adds, cuts, depth, col):
    poly = unary_union([shp(s) for s in adds])
    if cuts: poly = poly.difference(unary_union([shp(s) for s in cuts]))
    m = extrude(pl, poly, depth)
    if m is not None: add(grp, m, col)

def sideName(s): return "left" if s < 0 else "right"

# ---------- hardware (simple shapes: bolts, washers, nuts, knobs) ----------
def axis_frame(origin, normal):
    n = np.array(normal, float)
    xd = np.array((0, 1, 0)) if abs(n[0]) > 0.5 else np.array((1, 0, 0))
    return plane(origin, n, xd)
def washer(grp, o, n, od, idd, t, col): part(grp, axis_frame(o, n), [CI(0, 0, od / 2)], [CI(0, 0, idd / 2)], t, col)
def nut(grp, o, n, af, t, hole): part(grp, axis_frame(o, n), [HEX(0, 0, af / math.sqrt(3))], [CI(0, 0, hole / 2)], t, STEEL)
def bolt(grp, o, n, length, dia, head_af, head_t):
    o = np.array(o, float); n = np.array(n, float)
    part(grp, axis_frame(o - n * head_t, n), [HEX(0, 0, head_af / math.sqrt(3))], [], head_t, STEEL)
    part(grp, axis_frame(o, n), [CI(0, 0, dia / 2)], [], length, STEEL)
def knob(grp, o, n, af, hole, rad):
    cuts = [CI((rad + 1) * math.cos(math.radians(60 * j)), (rad + 1) * math.sin(math.radians(60 * j)), rad / 4) for j in range(6)]
    o = np.array(o, float); nn = np.array(n, float)
    part(grp, axis_frame(o, nn), [CI(0, 0, rad)], cuts + [HEX(0, 0, af / math.sqrt(3) + 0.1)], 7, DARK)
    part(grp, axis_frame(o + nn * 7, nn), [CI(0, 0, rad)], cuts + [CI(0, 0, hole / 2)], 7, DARK)

# ---------- DP 1 clamp ----------
def clamp():
    n, J, B = 6, 155.0, g.B
    front = g.SWY + 25
    for kk in range(n):
        inner = kk in (n // 2 - 1, n // 2)
        cuts = [R(g.SWY, g.JAW / 2, 8.5, g.JAW + 2), R(-45, -B - 22, 6.6, 22), R(-45, -B - 22, 10.4, 5.4)] if inner else []
        part("clamp", pX(-n * T / 2 + kk * T), [R(front - J / 2, g.JAW / 2, J, g.JAW), R(14, (-B - 32 + g.JAW) / 2, 22, B + 32 + g.JAW), R(-27.5, -B - 22, 105, 20)],
             cuts, T, WOOD2)
    knob("clamp", (0, -45, -B - 40), (0, 0, -1), 10.1, 6.4, 18)
    knob("clamp", (0, g.SWY, -1.6), (0, 0, -1), 13.1, 8.4, 20)
    washer("clamp", (0, g.SWY, 0), (0, 0, -1), 16, 8.4, 1.6, STEEL)
    bolt("clamp", (0, -45, -B - 40), (0, 0, 1), 40, 6, 10, 4)

# ---------- DP 2 yoke ----------
def yoke():
    E, BT = 6.0, 8.0
    hw = S / 2 + T + g.G + E
    part("yoke", pZ(g.JAW), [RR(0, g.SWY, 2 * hw, 36, 6), CI(0, g.SWY, 25)], [CI(0, g.SWY, 4.2)], BT, PETG)
    for s in (-1, 1):
        for e in range(2):
            x0 = s * S / 2 + T + g.G if e == 0 else s * S / 2 - T - g.G - E
            part("yoke", pX(x0), [CAP(g.SWY, g.JAW + 14, g.P1, g.ZS, 15), R(g.SWY, g.JAW + BT + 4, 36, 8)], [CI(g.P1, g.ZS, 4.2)], E, PETG)
    bolt("yoke", (0, g.SWY, g.JAW + 8), (0, 0, -1), 45, 8, 16, 0.01)

# ---------- DP 3 / DP 4 arms ----------
def lower():
    Rw, yr = 15.0, g.P1 + 60
    for s in (-1, 1):
        for L in range(2):
            part("lower", pX(s * S / 2 - T + L * T), [CAP(g.P1, g.ZS, g.P2, g.ZS, Rw)],
                 [CI(g.P1, g.ZS, 4.2), CI(g.P2, g.ZS, 4.2), R(yr, g.ZS, g.SLOT, 20 + C)], T, WOOD)
    part("lower", pY(yr + T / 2), [R(0, g.ZS, S - 2 * T, 2 * Rw), R(-S / 2, g.ZS, 2 * T, 20), R(S / 2, g.ZS, 2 * T, 20)], [], T, WOOD2)

def upper():
    Rw, yr, Pm = 15.0, g.P3 - 70, (g.P2 + g.P3) / 2
    for s in (-1, 1):
        for e in range(2):
            x0 = s * S / 2 + T + g.G if e == 0 else s * S / 2 - 2 * T - g.G
            inner = (s > 0) == (e == 1)
            cuts = [CI(g.P2, g.ZS, 4.2), CI(g.P3, g.ZS, 4.2)] + ([R(yr, g.ZS, g.SLOT, 20 + C)] if inner else [])
            part("upper", pX(x0), [CAP(g.P2, g.ZS, g.P3, g.ZS, Rw)], cuts, T, WOOD)
    for s in (-1, 1):
        for L in range(2):
            part("upper", pX(s * S / 2 - T + L * T), [CAP(Pm - 15, g.ZS, Pm + 15, g.ZS, Rw)], [], T, WOOD2)
    ri = S / 2 - 2 * T - g.G
    part("upper", pY(yr + T / 2), [R(0, g.ZS, 2 * ri, 2 * Rw), R(-(ri + T / 2), g.ZS, T, 20), R(ri + T / 2, g.ZS, T, 20)], [], T, WOOD2)

# ---------- knobs + joint hardware (DP 11 / DP 12) ----------
def joint_hw():
    js = [(g.P1, S / 2 + T + g.G + 6, S / 2 - T - g.G - 6, "yoke", "lower"),
          (g.P2, S / 2 + 2 * T + g.G, S / 2 - 2 * T - g.G, "lower", "upper"),
          (g.P3, S / 2 + 2 * T + g.G, S / 2 - 2 * T - g.G, "upper", "upper")]
    for s in (-1, 1):
        for y, o, oi, gb, gr in js:
            knob(gb, (s * (o + 1.6), y, g.ZS), (s, 0, 0), 13.1, 8.4, 20)
            bolt(gb, (s * (oi - 1.6), y, g.ZS), (s, 0, 0), 40, 8, 13, 5.3)
            washer(gb, (s * oi, y, g.ZS), (-s, 0, 0), 16, 8.4, 1.6, STEEL)
            washer(gb, (s * o, y, g.ZS), (s, 0, 0), 16, 8.4, 1.6, STEEL)
            washer(gr, (s * (S / 2 + T), y, g.ZS), (s, 0, 0), 20, 8.4, 1, RUB)
            washer(gr, (s * (S / 2 - T), y, g.ZS), (-s, 0, 0), 20, 8.4, 1, RUB)

# ---------- tray (DP 5 - DP 10) ----------
def legHingeY(): return (D - 30) / 2 - 25
def trayRailTabs():
    lr0, lr1 = -(D / 2 - 14), D / 2 - 20
    return [lr0 + 20, (lr0 + lr1) / 2, lr1 - 20]

def tray(baseSlots, legHoles):
    xr = W / 2 - 10
    cuts = []
    for s in (-1, 1):
        for dy in (-25, 25): cuts.append(R(s * S / 2, -g.WB + dy, 2 * T + C, 30 + C))
        for ry in trayRailTabs(): cuts.append(R(s * xr, ry, g.SLOT, 30 + C))
        cuts.append(R(s * 60, D / 2 - 10, 30 + C, g.SLOT))
        if baseSlots:
            for sy in (-1, 1): cuts.append(R(s * (W / 2 - 30), sy * 60, g.SLOT, 40 + C))
        if legHoles:
            for sy in (-1, 1):
                for dx in (-8, 8): cuts.append(CI(s * (W / 2 - 25) + dx, sy * legHingeY(), 1.7))
    for bx in (-(W / 2 - 70), 0, W / 2 - 70): cuts.append(R(bx, -(D / 2 - 11), 30 + C, g.SLOT))
    HR, WEB = 8.0, 4.0
    flat = HR * math.sqrt(3); px = flat + WEB; py = px * math.sqrt(3) / 2
    vxLim = W / 2 - 62 if legHoles else W / 2 - 30 - T - 12
    row, y = 0, -D / 2 + 20 + HR
    while y + HR <= D / 2 - 26:
        off = px / 2 if row % 2 else 0
        n = int(2 * vxLim / px) + 2
        for i in range(-n, n + 1):
            x = i * px + off
            if abs(x) + flat / 2 <= vxLim and abs(abs(x) - S / 2) - flat / 2 >= T + 8: cuts.append(HEX(x, y, HR))
        y += py; row += 1
    part("tray", plane((0, g.TY, g.TZ), (0, 0, 1), (1, 0, 0)), [RR(0, 0, W, D, 10)], cuts, T, WOOD)
    # fins
    for s in (-1, 1):
        for L in range(2):
            part("tray", pX(s * S / 2 - T + L * T),
                 [RR(g.P3, g.ZS + (g.ZP - 20) / 2, g.FL, g.ZP + 20, 10), R(g.P3 - 25, g.TZ + T / 2, 30, T), R(g.P3 + 25, g.TZ + T / 2, 30, T)],
                 [CI(g.P3, g.ZS, 4.2), R(g.P3, g.ZS - 11, 8.4, 22)], T, WOOD2)
    # guardrails
    band, sh, top = 5.0, 0.5 * IN, 0.5 * IN
    GR = band + sh + top
    lr0, lr1 = g.TY - (D / 2 - 14), g.TY + D / 2 - 20
    adds = [R((lr0 + lr1) / 2, GR / 2, lr1 - lr0, GR)] + [R(g.TY + ry, -T / 2, 30, T) for ry in trayRailTabs()]
    hole = [RR((lr0 + lr1) / 2, band + sh / 2, (lr1 - lr0) - 24, sh, sh / 2 - 0.05)]
    for s in (-1, 1):
        part("tray", plane((s * xr - T / 2, 0, g.TZ + T), (1, 0, 0), (0, 1, 0)), adds, rtc(lr0, lr1, GR, 5) + hole, T, WOOD)
    # back rail
    h, nw = 20.0, 50.0
    hw = W / 2 - 10 - T / 2 - 1
    yb = g.TY - (D / 2 - 11)
    adds = [R(0, h / 2, 2 * hw, h)] + [R(bx, -T / 2, 30, T) for bx in (-(W / 2 - 70), 0, W / 2 - 70)]
    part("tray", plane((0, yb + T / 2, g.TZ + T), (0, -1, 0), (1, 0, 0)), adds, rtc(-hw, hw, h, 5) + [R(0, h - (h - 6) / 2 + 0.5, nw, h - 6 + 1)], T, WOOD)
    # front lip
    h, ln = 10.0, 200.0
    yl = g.TY + D / 2 - 10
    part("tray", plane((0, yl + T / 2, g.TZ + T), (0, -1, 0), (1, 0, 0)), [R(0, h / 2, ln, h), R(-60, -T / 2, 30, T), R(60, -T / 2, 30, T)], rtc(-ln / 2, ln / 2, h, 4), T, WOOD)
    # TPU edge bumper (built as 3 stacked rings = same shape as the Onshape C-channel)
    BW, COV = 2.5, 5.0
    outer = shp(RR(0, g.TY, W + 2 * BW, D + 2 * BW, 10 + BW))
    inner_lip = shp(RR(0, g.TY, W - 2 * COV, D - 2 * COV, max(10 - COV + 1, 1)))
    slot = shp(RR(0, g.TY, W + 0.4, D + 0.4, 10.2))
    for z0, dz, hole_ in ((g.TZ - BW, BW - 0.2, inner_lip), (g.TZ - 0.2, T + 0.4, slot), (g.TZ + T + 0.2, BW - 0.2, inner_lip)):
        m = extrude(pZ(z0), outer.difference(hole_), dz); add("tray", m, RED)

# ---------- DP 13 desk base (Design 1) ----------
def tpuFeet(xc, yc, LX, DL, SOLE, z0, gL, gR):
    BWf, FLf, CH = 2.5, 40.0, 12.0
    ow = T + 0.3 + 2 * BWf
    for sx in (-1, 1):
        for su in (-1, 1):
            grp = gL if sx < 0 else gR
            shell = RR(xc + sx * LX, yc + su * (DL / 2 + BWf - (FLf + BWf) / 2), ow, FLf + BWf, ow / 2 - 0.05)
            chan = R(xc + sx * LX, yc + su * (DL / 2 + 0.2 - (FLf + 5) / 2), T + 0.3, FLf + 5)
            part(grp, pZ(z0), [shell], [], SOLE, RED)
            part(grp, pZ(z0 + SOLE), [shell], [chan], CH, RED)

def desk_base(XB=650.0):
    SOLE = 3.0
    YB, LX, DL = g.TY, W / 2 - 30, D - 30
    LH = g.H - T - SOLE
    BRY, BRH = -(D / 2 - 32), 45.0
    fCuts = [RR(YB, (22 + LH - 26) / 2, DL - 60, LH - 48, 14), R(YB + BRY, LH - BRH / 2, g.SLOT, 25 + C), RR(YB, 0, DL - 90, 6, 2.9)] + rtc(YB - DL / 2, YB + DL / 2, LH, 8)
    for s in (-1, 1):
        part("base", plane((XB + s * LX - T / 2, 0, SOLE), (1, 0, 0), (0, 1, 0)),
             [R(YB, LH / 2, DL, LH), R(YB - 60, LH + T / 2, 40, T), R(YB + 60, LH + T / 2, 40, T)], fCuts, T, WOOD2)
    bin_ = LX - T / 2
    part("base", plane((XB, YB + BRY + T / 2, SOLE + LH), (0, -1, 0), (1, 0, 0)),
         [R(0, -BRH / 2, 2 * bin_, BRH), R(-LX, -BRH / 2, T, 25), R(LX, -BRH / 2, T, 25)], [RR(0, -BRH / 2 - 5, 2 * bin_ - 150, BRH - 22, 8)], T, WOOD2)
    tpuFeet(XB, YB, LX, DL, SOLE, 0, "base", "base")
    return dict(XB=XB, top=SOLE + LH)

# ---------- DP 13 folding legs (Design 2), built UNFOLDED; the viewer folds them ----------
def fold_legs():
    bd, SOLE = 20.0, 3.0
    xa, za = W / 2 - 25, g.TZ - 16
    DL, yk = D - 30, legHingeY()
    top = g.TZ - 26
    LH = (g.H - T) - 26 - SOLE
    bot = top - LH
    for sx in (-1, 1):
        grp = "legL" if sx < 0 else "legR"
        adds = [R(g.TY, (top + bot) / 2, DL, LH)] + [R(g.TY + sy * yk, top + 3.25, 16, 6.5) for sy in (-1, 1)]
        part(grp, pX(sx * xa - T / 2), adds, [RR(g.TY, (top + bot) / 2, DL - 30, LH - 2 * bd, 12)], T, WOOD2)
        for sy in (-1, 1):
            yc = g.TY + sy * yk
            part(grp, plane((0, yc - 8, 0), (0, 1, 0), (-1, 0, 0)), [CI(-sx * xa, za, 9)],
                 [CI(-sx * xa, za, 2.65), R(-sx * xa, top + 3.4, T + 0.2, 6.8)], 16, PETG)
            washer(grp, (sx * xa, yc + 8, za), (0, 1, 0), 14, 5.3, 1, RUB)
            washer(grp, (sx * xa, yc - 8, za), (0, -1, 0), 14, 5.3, 1, RUB)
    tpuFeet(0, g.TY, xa, DL, SOLE, bot - SOLE, "legL", "legR")
    for sx in (-1, 1):
        for sy in (-1, 1):
            yc, ax = g.TY + sy * yk, sx * xa
            part("tray", pZ(g.TZ - 6), [R(ax + sx * 1, yc, 26, 28)], [CI(ax - 8, yc, 1.7), CI(ax + 8, yc, 1.7)], 6, PETG)
            for e in (-1, 1):
                y0 = yc + 8 + g.G if e > 0 else yc - 8 - g.G - 5
                part("tray", plane((0, y0, 0), (0, 1, 0), (-1, 0, 0)),
                     [CI(-ax, za, 9), R(-ax, za + 5, 18, 10), R(-(ax + sx * (T / 2 + 0.5 + 12) / 2), g.TZ - 23, 12 - (T / 2 + 0.5), 34)],
                     [CI(-ax, za, 2.65)], 5, PETG)
            bolt("tray", (ax, yc - sy * 15, za), (0, sy, 0), 35, 5, 8, 3.5)
            knob("tray", (ax, yc + sy * 15, za), (0, sy, 0), 8.1, 5.3, 12)
    return dict(xa=xa, za=za, bottom=bot - SOLE)

# ---------- DP 14 HDMI cradle ----------
def cradle():
    xc, Z0 = -360.0, 150.0
    HLp, HWh = 116.0, 35.0
    sp = [R(HLp / 2, -3, HLp + 14, 6), R(-3.5, 3, 7, 6), R(HLp + 3.5, 6.25, 7, 12.5)]
    layers = [([RR(HLp / 2, (-22 + HWh) / 2, HLp + 14, HWh + 22, 3)], [CI(HLp / 2 - 15, -14, 2.2), CI(HLp / 2 + 15, -14, 2.2)], WOOD),
              (sp, [], WOOD2), (sp, [], WOOD2),
              ([R(HLp / 2, -0.5, HLp + 14, 11), R(-2, HWh / 2, 10, HWh - 10), R(HLp + 1, HWh / 2, 12, HWh - 10)], [], DARK)]
    for j, (a, cu, col) in enumerate(layers):
        part("cradle", plane((xc, -j * T, Z0), (0, -1, 0), (1, 0, 0)), a, cu, T, col)
    # the hub itself, for scale
    hub = trimesh.creation.box((HLp - 1, 11.5, HWh)); hub.apply_translation((xc + HLp / 2, -2 * T - 2.0, Z0 + HWh / 2 + 0.5))
    add("cradle", hub, DARK)

# ---------- export ----------
def export(design):
    meshes.clear()
    clamp(); yoke(); lower(); upper(); joint_hw()
    info = {}
    if design == 1:
        tray(True, False); info["base"] = desk_base()
    else:
        tray(False, True); info["legs"] = fold_legs()
    # HDMI cradle left out of the web model
    scene = trimesh.Scene()
    for grp, items in meshes.items():
        bycol = {}
        for m, col in items: bycol.setdefault(col, []).append(m)
        for col, ms in bycol.items():
            m = trimesh.util.concatenate(ms)
            m.merge_vertices()
            rgb = COLORS[col]
            mat = trimesh.visual.material.PBRMaterial(name=col, baseColorFactor=[*rgb, 1.0],
                                                      metallicFactor=0.7 if col == STEEL else 0.0,
                                                      roughnessFactor=0.35 if col == STEEL else 0.8)
            m.visual = trimesh.visual.TextureVisuals(material=mat)
            scene.add_geometry(m, node_name=f"{grp}__{col}", geom_name=f"{grp}__{col}")
    path = os.path.join(OUT, f"design{design}.glb")
    scene.export(path)
    tris = sum(len(m.faces) for m in scene.geometry.values())
    print(path, f"{os.path.getsize(path) / 1e6:.2f} MB", tris, "triangles", sorted(meshes))
    return info

if __name__ == "__main__":
    info = {"cfg": {k: v for k, v in c.items()}, "d1": export(1), "d2": export(2)}
    json.dump(info, open(os.path.join(OUT, "rig.json"), "w"), indent=1)
    print(json.dumps(info["d1"]), json.dumps(info["d2"]))
