"""
Laser (SVG/DXF, mm, LightBurn-ready) + print (STL) files for the DIY friction laptop arm.
Geometry mirrors the Onshape "Laptop Arm" feature.
"""
import math, os, sys
from shapely.geometry import Polygon, Point, box, LineString
from shapely.ops import unary_union
from shapely import affinity
import ezdxf

OUT = sys.argv[1] if len(sys.argv) > 1 else "files"
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    if f.startswith("D" + os.environ.get("DESIGN", "1") + "_"):
        os.remove(os.path.join(OUT, f))

IN = 25.4
T, C = 0.25 * IN, 0.15
SLOT = T + C
B = 0.5 * IN                  # shelf board thickness (1/2 in)
L1 = L2 = 220.0
W, D = 15 * IN, 9.25 * IN
JAW, SWY, ZP = 25, 50, 45
RES = 48

def rect(x, y, w, h): return box(x - w / 2, y - h / 2, x + w / 2, y + h / 2)
def rr(x, y, w, h, r):
    r = min(r, w / 2 - 1e-3, h / 2 - 1e-3)
    return box(x - w / 2 + r, y - h / 2 + r, x + w / 2 - r, y + h / 2 - r).buffer(r, resolution=RES)
def circ(x, y, r): return Point(x, y).buffer(r, resolution=RES)
def cap(x0, y0, x1, y1, r): return LineString([(x0, y0), (x1, y1)]).buffer(r, resolution=RES)
def hexagon(x, y, r):
    return Polygon([(x + r * math.cos(math.radians(90 + 60 * k)), y + r * math.sin(math.radians(90 + 60 * k))) for k in range(6)])
def corner(u, v, r, d):
    sq = box(min(u - d, u + d * r), v - r, max(u - d, u + d * r), v + 1)
    return sq.difference(circ(u + d * r, v - r, r))
def part(adds, cuts):
    g = unary_union(adds)
    return g.difference(unary_union(cuts)) if cuts else g


DESIGN = int(os.environ.get("DESIGN", "1"))     # 1 = twin arm + separate desk base, 2 = twin arm + built-in folding legs
PRE = f"D{DESIGN}_"
S, G0, ZP, WB, FL = 110.0, 1.0, 60.0, 40.0, 90.0    # twin spacing, joint gap, tray above wrist, wrist behind centre, fin length
H = 6.5 * IN
parts = []   # (name, qty, geom)

# shelf clamp
clamp = [rect(-2.5, JAW / 2, 155, JAW), rect(14, (-B - 32 + JAW) / 2, 22, B + 32 + JAW), rect(-27.5, -B - 22, 105, 20)]
parts.append(("Clamp layer (outer)", 4, part(clamp, [])))
parts.append(("Clamp layer (inner)", 2, part(clamp, [rect(SWY, JAW / 2, 8.5, JAW + 2), rect(-45, -B - 22, 6.6, 22), rect(-45, -B - 22, 10.4, 5.4)])))
# twin arm
parts.append(("Lower arm layer", 4, part([cap(0, 0, L1, 0, 15)], [circ(0, 0, 4.2), circ(L1, 0, 4.2), rect(60, 0, SLOT, 20 + C)])))
parts.append(("Lower arm rung", 1, part([rect(0, 0, S - 2 * T, 30), rect(-S / 2, 0, 2 * T, 20), rect(S / 2, 0, 2 * T, 20)], [])))
parts.append(("Upper arm plate (outer)", 2, part([cap(0, 0, L2, 0, 15)], [circ(0, 0, 4.2), circ(L2, 0, 4.2)])))
parts.append(("Upper arm plate (inner)", 2, part([cap(0, 0, L2, 0, 15)], [circ(0, 0, 4.2), circ(L2, 0, 4.2), rect(L2 - 70, 0, SLOT, 20 + C)])))
parts.append(("Upper arm spacer layer", 4, part([cap(0, 0, 30, 0, 15)], [])))
ri = S / 2 - 2 * T - G0
parts.append(("Upper arm rung", 1, part([rect(0, 0, 2 * ri, 30), rect(-(ri + T / 2), 0, T, 20), rect(ri + T / 2, 0, T, 20)], [])))
# tray
xr, lr0, lr1 = W / 2 - 10, -(D / 2 - 14), D / 2 - 20
rTabs = [lr0 + 20, (lr0 + lr1) / 2, lr1 - 20]
yl = D / 2 - 10
GR = 5 + 12.7 + 12.7
bxs = [-(W / 2 - 70), 0, W / 2 - 70]
DL = D - 30
yk = DL / 2 - 25
cuts = []
for sx in (-1, 1):
    cuts += [rect(sx * S / 2, -WB + dy, 2 * T + C, 30 + C) for dy in (-25, 25)]
    cuts += [rect(sx * xr, ry, SLOT, 30 + C) for ry in rTabs]
    cuts.append(rect(sx * 60, yl, 30 + C, SLOT))
    if DESIGN == 1:
        cuts += [rect(sx * (W / 2 - 30), sy * 60, SLOT, 40 + C) for sy in (-1, 1)]
    else:
        cuts += [circ(sx * (W / 2 - 25) + dx, sy * yk, 1.7) for sy in (-1, 1) for dx in (-8, 8)]
cuts += [rect(bx, -(D / 2 - 11), 30 + C, SLOT) for bx in bxs]
HR, WEB = 8, 4
flat = HR * math.sqrt(3); px = flat + WEB; py = px * math.sqrt(3) / 2
vxLim = (W / 2 - 62) if DESIGN == 2 else (W / 2 - 30 - T - 12)
row, y = 0, -D / 2 + 20 + HR
while y + HR <= D / 2 - 26:
    off = px / 2 if row % 2 else 0
    n = int(2 * vxLim // px) + 2
    for i in range(-n, n + 1):
        x = i * px + off
        if abs(x) + flat / 2 <= vxLim and abs(abs(x) - S / 2) - flat / 2 >= T + 8:
            cuts.append(hexagon(x, y, HR))
    y += py; row += 1
parts.append(("Tray plate", 1, part([rr(0, 0, W, D, 10)], cuts)))
parts.append(("Tray fin layer", 4, part([rr(0, (ZP - 20) / 2, FL, ZP + 20, 10), rect(-25, ZP + T / 2, 30, T), rect(25, ZP + T / 2, 30, T)],
                                        [circ(0, 0, 4.2), rect(0, -11, 8.4, 22)])))
parts.append(("Guardrail", 2, part([rect((lr0 + lr1) / 2, GR / 2, lr1 - lr0, GR)] + [rect(r, -T / 2, 30, T) for r in rTabs],
                                    [corner(lr0, GR, 5, 1), corner(lr1, GR, 5, -1), rr((lr0 + lr1) / 2, 5 + 6.35, (lr1 - lr0) - 24, 12.7, 6.3)])))
bh, hw = 20, W / 2 - 10 - T / 2 - 1
parts.append(("Back rail", 1, part([rect(0, bh / 2, 2 * hw, bh)] + [rect(bx, -T / 2, 30, T) for bx in bxs],
                                    [corner(-hw, bh, 5, 1), corner(hw, bh, 5, -1), rect(0, bh - (bh - 6) / 2 + 0.5, 50, bh - 6 + 1)])))
parts.append(("Front lip", 1, part([rect(0, 5, 200, 10), rect(-60, -T / 2, 30, T), rect(60, -T / 2, 30, T)], [corner(-100, 10, 4, 1), corner(100, 10, 4, -1)])))
SOLE = 3
if DESIGN == 1:
    LX = W / 2 - 30
    LHb = H - T - SOLE
    BRY, BRH = -(D / 2 - 32), 45
    side = part([rect(0, LHb / 2, DL, LHb), rect(-60, LHb + T / 2, 40, T), rect(60, LHb + T / 2, 40, T)],
                [rr(0, (22 + LHb - 26) / 2, DL - 60, LHb - 48, 14), rect(BRY, LHb - BRH / 2, SLOT, 25 + C),
                 rr(0, 0, DL - 90, 6, 2.9), corner(-DL / 2, LHb, 8, 1), corner(DL / 2, LHb, 8, -1)])
    parts.append(("Desk base side", 2, side))
    bin_ = LX - T / 2
    parts.append(("Desk base brace", 1, part([rect(0, -BRH / 2, 2 * bin_, BRH), rect(-LX, -BRH / 2, T, 25), rect(LX, -BRH / 2, T, 25)],
                                             [rr(0, -BRH / 2 - 5, 2 * bin_ - 150, BRH - 22, 8)])))
else:
    LH = (H - T) - 26 - SOLE
    bd = 20
    parts.append(("Folding leg", 2, part([rect(0, -LH / 2, DL, LH), rect(-yk, 3.25, 16, 6.5), rect(yk, 3.25, 16, 6.5)],
                                         [rr(0, -LH / 2, DL - 30, LH - 2 * bd, 12)])))
# HDMI hub cradle (UGREEN CM511 115 x 35 x 12.5)
HLp, HWh = 116, 35
parts.append(("HDMI cradle back", 1, part([rr(HLp / 2, (-22 + HWh) / 2, HLp + 14, HWh + 22, 3)], [circ(HLp / 2 - 15, -14, 2.2), circ(HLp / 2 + 15, -14, 2.2)])))
parts.append(("HDMI cradle spacer", 2, part([rect(HLp / 2, -3, HLp + 14, 6), rect(-3.5, 3, 7, 6), rect(HLp + 3.5, 6.25, 7, 12.5)], [])))
parts.append(("HDMI cradle front", 1, part([rect(HLp / 2, -0.5, HLp + 14, 11), rect(-2, HWh / 2, 10, HWh - 10), rect(HLp + 1, HWh / 2, 12, HWh - 10)], [])))

# ---------- pack onto 20 x 12 in sheets ----------
BED_W, BED_H, M, G = 508.0, 304.8, 5.0, 5.0
def norm(g):
    a, b, _, _ = g.bounds
    return affinity.translate(g, -a, -b)
def size(g):
    a, b, c, d = g.bounds
    return c - a, d - b
items = []
for nm, q, g in parts:
    w, h = size(g)
    if h > w: g = affinity.rotate(g, 90, origin=(0, 0))
    g = norm(g)
    items += [(nm, g)] * q
items.sort(key=lambda it: -(size(it[1])[0] * size(it[1])[1]))

sheets = []
def free_spot(sh, g):
    """bottom-left search on a 2.5 mm grid; returns translated geom or None"""
    w, h = size(g)
    occupied = [p.buffer(G / 2) for _, p in sh]
    step = 2.5
    yv = M
    while yv + h <= BED_H - M:
        xv = M
        while xv + w <= BED_W - M:
            cand = affinity.translate(g, xv, yv)
            bb = box(xv - G / 2, yv - G / 2, xv + w + G / 2, yv + h + G / 2)
            if not any(bb.intersects(o) for o in occupied) or not any(cand.buffer(G / 2).intersects(o) for o in occupied):
                return cand
            xv += step
        yv += step
    return None
for nm, g in items:
    placed = False
    for sh in sheets:
        for gg in (g, norm(affinity.rotate(g, 90, origin=(0, 0)))):
            c = free_spot(sh, gg)
            if c is not None:
                sh.append((nm, c)); placed = True; break
        if placed: break
    if not placed:
        sheets.append([(nm, affinity.translate(g, M, M))])
sheets = [{"placed": sh} for sh in sheets]

def rings(g):
    for p in (g.geoms if hasattr(g, "geoms") else [g]):
        yield list(p.exterior.coords)
        for i in p.interiors: yield list(i.coords)

for si, sh in enumerate(sheets, 1):
    pl = sh["placed"]
    for i in range(len(pl)):
        assert pl[i][1].bounds[2] <= BED_W + 1e-6 and pl[i][1].bounds[3] <= BED_H + 1e-6
        for j in range(i + 1, len(pl)):
            assert not pl[i][1].intersects(pl[j][1]), (pl[i][0], pl[j][0])
    name = f"{PRE}Laser-Sheet-{si}"
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{BED_W}mm" height="{BED_H}mm" viewBox="0 0 {BED_W} {BED_H}">',
           f'<!-- Laptop arm laser file {name}: 1:1, millimetres, 1/4 in plywood, design {DESIGN}. Black = cut (LightBurn layer 00). -->']
    doc = ezdxf.new("R2010"); doc.units = ezdxf.units.MM; doc.header["$INSUNITS"] = 4
    msp = doc.modelspace()
    for nm, g in pl:
        for ring in rings(g):
            d = "M" + " L".join(f"{x:.3f},{BED_H - y:.3f}" for x, y in ring) + " Z"
            svg.append(f'<path d="{d}" fill="none" stroke="#000000" stroke-width="0.1"><title>{nm}</title></path>')
            msp.add_lwpolyline([(round(x, 4), round(y, 4)) for x, y in ring], close=True)
    svg.append("</svg>")
    open(os.path.join(OUT, name + ".svg"), "w").write("\n".join(svg))
    doc.saveas(os.path.join(OUT, name + ".dxf"))
    from collections import Counter
    print(name, dict(Counter(n for n, _ in pl)))

# ---------- one file per laser part ----------
import re, shutil
PDIR = os.path.join(OUT, f"Design{DESIGN}-parts")
shutil.rmtree(PDIR, ignore_errors=True); os.makedirs(PDIR)
def slug(t): return re.sub(r"[^A-Za-z0-9]+", "-", t).strip("-")
for nm, q, g in parts:
    w, h = size(g)
    if h > w: g = affinity.rotate(g, 90, origin=(0, 0))
    g = affinity.translate(norm(g), 2, 2)
    w, h = size(g); w += 4; h += 4
    assert w <= BED_W and h <= BED_H, nm
    name = f"{PRE}Laser_{slug(nm)}_cut-x{q}"
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w:.2f}mm" height="{h:.2f}mm" viewBox="0 0 {w:.3f} {h:.3f}">',
           f'<!-- {nm}: cut {q}. 1:1 millimetres, 1/4 in plywood, design {DESIGN}. -->']
    doc = ezdxf.new("R2010"); doc.units = ezdxf.units.MM; doc.header["$INSUNITS"] = 4
    msp = doc.modelspace()
    for ring in rings(g):
        d = "M" + " L".join(f"{x:.3f},{h - y:.3f}" for x, y in ring) + " Z"
        svg.append(f'<path d="{d}" fill="none" stroke="#000000" stroke-width="0.1"/>')
        msp.add_lwpolyline([(round(x, 4), round(y, 4)) for x, y in ring], close=True)
    svg.append("</svg>")
    open(os.path.join(PDIR, name + ".svg"), "w").write("\n".join(svg))
    doc.saveas(os.path.join(PDIR, name + ".dxf"))

# ---------- STLs ----------
import cadquery as cq
def knob(rad, hole, af):
    k = cq.Workplane("XY").circle(rad).extrude(14)
    for j in range(6):
        a = math.radians(60 * j)
        k = k.cut(cq.Workplane("XY").center((rad + 1) * math.cos(a), (rad + 1) * math.sin(a)).circle(rad / 4).extrude(14))
    k = k.cut(cq.Workplane("XY").circle(hole / 2).extrude(14))
    k = k.cut(cq.Workplane("XY").polygon(6, 2 * (af / math.sqrt(3) + 0.1)).extrude(7))
    return k
cq.exporters.export(knob(20, 8.4, 13.1), os.path.join(OUT, PRE + "PETG_Knob-M8_print-x7.stl"))
cq.exporters.export(knob(18, 6.4, 10.1), os.path.join(OUT, PRE + "PETG_Knob-M6_print-x1.stl"))

# twin swivel yoke (origin = base bottom on the swivel axis)
E, BT, ZS = 6.0, 8.0, 48.0
hwy = S / 2 + T + G0 + E
yoke = (cq.Workplane("XY").sketch().rect(2 * hwy, 36).vertices().fillet(6).finalize().extrude(BT)
        .union(cq.Workplane("XY").circle(25).extrude(BT)))
for s_ in (-1, 1):
    for x0 in (s_ * S / 2 + T + G0, s_ * S / 2 - T - G0 - E):
        wp = lambda: cq.Workplane("YZ", origin=(x0, 0, 0))
        ear = (wp().center(0, BT + 4).rect(36, 8).extrude(E)
               .union(wp().center(0, 14).circle(15).extrude(E))
               .union(wp().center(0, (14 + ZS) / 2).rect(30, ZS - 14).extrude(E))
               .union(wp().center(0, ZS).circle(15).extrude(E)))
        yoke = yoke.union(ear)
yoke = yoke.cut(cq.Workplane("XY").circle(4.2).extrude(BT))
yoke = yoke.cut(cq.Workplane("XY").add(cq.Solid.makeCone(4.2, 8.3, 4.5, pnt=cq.Vector(0, 0, BT - 4.5 + 0.001))))
yoke = yoke.cut(cq.Workplane("YZ", origin=(-hwy - 5, 0, 0)).center(0, ZS).circle(4.2).extrude(2 * hwy + 10))
cq.exporters.export(yoke, os.path.join(OUT, PRE + "PETG_Swivel-yoke-twin_print-x1.stl"))

BW, COV = 2.5, 5
def rr_wp(w, h, r, z0, depth):
    return cq.Workplane("XY").workplane(offset=z0).sketch().rect(w, h).vertices().fillet(r).finalize().extrude(depth)
outer = rr_wp(W + 2 * BW, D + 2 * BW, 10 + BW, 0, T + 2 * BW)
quad = cq.Workplane("XY").box(W / 2 + 20, D / 2 + 20, T + 2 * BW + 2, centered=False).translate((0, 0, -1))
bumper = outer.intersect(quad).cut(rr_wp(W + 0.4, D + 0.4, 10.2, BW - 0.2, T + 0.4)).cut(rr_wp(W - 2 * COV, D - 2 * COV, 6, -1, T + 2 * BW + 2))
bb = bumper.val().BoundingBox()
bumper = bumper.translate((-bb.xmin, -bb.ymin, -bb.zmin))
cq.exporters.export(bumper, os.path.join(OUT, PRE + "TPU_Edge-bumper-quarter_print-x2.stl"))
cq.exporters.export(bumper.mirror("YZ"), os.path.join(OUT, PRE + "TPU_Edge-bumper-quarter-MIRRORED_print-x2.stl"))
CH, FLf, BWf = 12, 40, 2.5
ow = T + 0.3 + 2 * BWf
foot = rr_wp(ow, FLf + BWf, ow / 2 - 0.05, 0, SOLE + CH)
foot = foot.cut(cq.Workplane("XY").workplane(offset=SOLE).center(0, 0.2 - BWf + (BWf - 5) / 2).rect(T + 0.3, FLf + 5).extrude(CH + 1))
cq.exporters.export(foot, os.path.join(OUT, PRE + "TPU_Foot-cap_print-x4.stl"))
if DESIGN == 2:
    cq.exporters.export(knob(12, 5.3, 8.1), os.path.join(OUT, PRE + "PETG_Knob-M5_print-x4.stl"))
    # leg hinge knuckle: axis along Z for printing, r9 x 16 long, M5 hole, slot for the leg tab
    kn = cq.Workplane("XY").circle(9).extrude(16).cut(cq.Workplane("XY").circle(2.65).extrude(16))
    kn = kn.cut(cq.Workplane("XY").center(0, -6.6).rect(T + 0.2, 6.8).extrude(16))
    cq.exporters.export(kn, os.path.join(OUT, PRE + "PETG_Leg-hinge-knuckle_print-x4.stl"))
    # hinge bracket (axis at x=0, z=-16; plate underside z=0), printed upside down
    br = cq.Workplane("XY").workplane(offset=-6).center(1, 0).rect(26, 28).extrude(6)
    for y0 in (9, -14):
        prof = (cq.Workplane("XZ", origin=(0, y0 + 5, 0)).center(0, -16).circle(9).extrude(5)
                .union(cq.Workplane("XZ", origin=(0, y0 + 5, 0)).center(0, -11).rect(18, 10).extrude(5))
                .union(cq.Workplane("XZ", origin=(0, y0 + 5, 0)).center((T / 2 + 0.5 + 12) / 2, -23).rect(12 - (T / 2 + 0.5), 34).extrude(5)))
        br = br.union(prof)
    br = br.cut(cq.Workplane("XZ", origin=(0, 20, 0)).center(0, -16).circle(2.65).extrude(40))
    for dx in (-8, 8):
        br = br.cut(cq.Workplane("XY").workplane(offset=-7).center(dx, 0).circle(1.7).extrude(8))
    bb = br.val().BoundingBox()
    cq.exporters.export(br.translate((0, 0, -bb.zmin)), os.path.join(OUT, PRE + "PETG_Leg-hinge-bracket_print-x2.stl"))
    cq.exporters.export(br.mirror("YZ").translate((0, 0, -bb.zmin)), os.path.join(OUT, PRE + "PETG_Leg-hinge-bracket-MIRRORED_print-x2.stl"))
print("stl ok")
for f in os.listdir(OUT):
    if f.startswith(PRE) and f.endswith(".stl"):
        shutil.copy(os.path.join(OUT, f), os.path.join(PDIR, f.replace("_print-", "_print-")))
shutil.make_archive(os.path.join(OUT, f"Design{DESIGN}-all-parts"), "zip", PDIR)
print("parts folder ok:", len(os.listdir(PDIR)), "files")
