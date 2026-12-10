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

parts = []   # (name, qty, geom)

# shelf clamp
clamp = [rect(-2.5, JAW / 2, 155, JAW), rect(14, (-B - 32 + JAW) / 2, 22, B + 32 + JAW), rect(-27.5, -B - 22, 105, 20)]
parts.append(("Clamp layer (outer)", 4, part(clamp, [])))
parts.append(("Clamp layer (inner)", 2, part(clamp, [rect(SWY, JAW / 2, 8.5, JAW + 2), rect(-45, -B - 22, 6.6, 22), rect(-45, -B - 22, 10.4, 5.4)])))
# arm
parts.append(("Lower arm layer", 2, part([cap(0, 0, L1, 0, 15)], [circ(0, 0, 4.2), circ(L1, 0, 4.2)])))
parts.append(("Upper arm plate", 2, part([cap(0, 0, L2, 0, 15)], [circ(0, 0, 4.2), circ(L2, 0, 4.2)])))
parts.append(("Upper arm spacer layer", 2, part([cap(0, 0, 30, 0, 15)], [])))
# tray
xr, lr0, lr1 = W / 2 - 10, -(D / 2 - 14), D / 2 - 20
rTabs = [lr0 + 20, (lr0 + lr1) / 2, lr1 - 20]
yl = D / 2 - 10
GR = 5 + 12.7 + 12.7
cuts = [rect(0, sy * 35, 2 * T + C, 30 + C) for sy in (-1, 1)]
for sx in (-1, 1):
    cuts += [rect(sx * xr, ry, SLOT, 30 + C) for ry in rTabs]
    cuts.append(rect(sx * 60, yl, 30 + C, SLOT))
    cuts += [rect(sx * (W / 2 - 30), sy * 60, SLOT, 40 + C) for sy in (-1, 1)]   # desk-base tabs
HR, WEB = 8, 4
flat = HR * math.sqrt(3); px = flat + WEB; py = px * math.sqrt(3) / 2
vxLim = W / 2 - 30 - T - 12
row, y = 0, -D / 2 + 20 + HR
while y + HR <= D / 2 - 26:
    off = px / 2 if row % 2 else 0
    n = int(2 * vxLim // px) + 2
    for i in range(-n, n + 1):
        x = i * px + off
        if abs(x) + flat / 2 <= vxLim and abs(x) - flat / 2 >= T + 8:
            cuts.append(hexagon(x, y, HR))
    y += py; row += 1
parts.append(("Tray plate", 1, part([rr(0, 0, W, D, 10)], cuts)))
parts.append(("Tray fin layer", 2, part([rr(0, (ZP - 20) / 2, 120, ZP + 20, 10), rect(-35, ZP + T / 2, 30, T), rect(35, ZP + T / 2, 30, T)], [circ(0, 0, 4.2), rect(0, -11, 8.4, 22)])))   # open slot: tray lifts off the wrist bolt
parts.append(("Guardrail", 2, part([rect((lr0 + lr1) / 2, GR / 2, lr1 - lr0, GR)] + [rect(r, -T / 2, 30, T) for r in rTabs],
                                    [corner(lr0, GR, 5, 1), corner(lr1, GR, 5, -1), rr((lr0 + lr1) / 2, 5 + 6.35, (lr1 - lr0) - 24, 12.7, 6.3)])))
parts.append(("Front lip", 1, part([rect(0, 5, 200, 10), rect(-60, -T / 2, 30, T), rect(60, -T / 2, 30, T)], [corner(-100, 10, 4, 1), corner(100, 10, 4, -1)])))
# desk-mode base (tray drops onto it)
SOLE, HD = 3, 6.5 * IN
LX, DLb = W / 2 - 30, D - 30
LHb = HD - T - SOLE
BRY, BRH = -(D / 2 - 32), 45
side = part([rect(0, LHb / 2, DLb, LHb), rect(-60, LHb + T / 2, 40, T), rect(60, LHb + T / 2, 40, T)],
            [rr(0, (22 + LHb - 26) / 2, DLb - 60, LHb - 48, 14), rect(BRY, LHb - BRH / 2, SLOT, 25 + C),
             rr(0, 0, DLb - 90, 6, 2.9), corner(-DLb / 2, LHb, 8, 1), corner(DLb / 2, LHb, 8, -1)])
parts.append(("Desk base side", 2, side))
bin_ = LX - T / 2
parts.append(("Desk base brace", 1, part([rect(0, -BRH / 2, 2 * bin_, BRH), rect(-LX, -BRH / 2, T, 25), rect(LX, -BRH / 2, T, 25)],
                                         [rr(0, -BRH / 2 - 5, 2 * bin_ - 150, BRH - 22, 8)])))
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
items.sort(key=lambda it: -size(it[1])[1])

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
    name = f"Arm_Sheet-{si}"
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{BED_W}mm" height="{BED_H}mm" viewBox="0 0 {BED_W} {BED_H}">',
           f'<!-- Laptop arm laser file {name}: 1:1, millimetres, 1/4 in plywood. Black = cut (LightBurn layer 00). -->']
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
cq.exporters.export(knob(20, 8.4, 13.1), os.path.join(OUT, "PETG_Knob-M8_print-x4.stl"))
cq.exporters.export(knob(18, 6.4, 10.1), os.path.join(OUT, "PETG_Knob-M6_print-x1.stl"))

yoke = cq.Workplane("XY").circle(25).extrude(8)
for s in (-1, 1):
    x0 = (T + 0.3) if s > 0 else -(T + 0.3) - 6
    ear = (cq.Workplane("YZ", origin=(x0, 0, 0)).center(0, 12).rect(36, 8).extrude(6)
           .union(cq.Workplane("YZ", origin=(x0, 0, 0)).center(0, 14).circle(15).extrude(6))
           .union(cq.Workplane("YZ", origin=(x0, 0, 0)).center(0, 31).rect(30, 34).extrude(6))
           .union(cq.Workplane("YZ", origin=(x0, 0, 0)).center(0, 48).circle(15).extrude(6)))
    yoke = yoke.union(ear)
yoke = yoke.cut(cq.Workplane("XY").circle(4.2).extrude(8))
yoke = yoke.cut(cq.Workplane("XY").add(cq.Solid.makeCone(4.2, 8.3, 4.5, pnt=cq.Vector(0, 0, 8 - 4.5 + 0.001))))   # countersink for M8 flat-head swivel bolt
yoke = yoke.cut(cq.Workplane("YZ", origin=(-20, 0, 0)).center(0, 48).circle(4.2).extrude(40))
cq.exporters.export(yoke, os.path.join(OUT, "PETG_Swivel-yoke_print-x1.stl"))

BW, COV = 2.5, 5
def rr_wp(w, h, r, z0, depth):
    return cq.Workplane("XY").workplane(offset=z0).sketch().rect(w, h).vertices().fillet(r).finalize().extrude(depth)
outer = rr_wp(W + 2 * BW, D + 2 * BW, 10 + BW, 0, T + 2 * BW)
quad = cq.Workplane("XY").box(W / 2 + 20, D / 2 + 20, T + 2 * BW + 2, centered=False).translate((0, 0, -1))
bumper = outer.intersect(quad).cut(rr_wp(W + 0.4, D + 0.4, 10.2, BW - 0.2, T + 0.4)).cut(rr_wp(W - 2 * COV, D - 2 * COV, 6, -1, T + 2 * BW + 2))
bb = bumper.val().BoundingBox()
bumper = bumper.translate((-bb.xmin, -bb.ymin, -bb.zmin))
cq.exporters.export(bumper, os.path.join(OUT, "TPU_Edge-bumper-quarter_print-x2.stl"))
cq.exporters.export(bumper.mirror("YZ"), os.path.join(OUT, "TPU_Edge-bumper-quarter-MIRRORED_print-x2.stl"))
CH, FL, BWf = 12, 40, 2.5
ow = T + 0.3 + 2 * BWf
foot = rr_wp(ow, FL + BWf, ow / 2 - 0.05, 0, SOLE + CH)
foot = foot.cut(cq.Workplane("XY").workplane(offset=SOLE).center(0, 0.2 - BWf + (BWf - 5) / 2).rect(T + 0.3, FL + 5).extrude(CH + 1))
cq.exporters.export(foot, os.path.join(OUT, "TPU_Desk-base-foot_print-x4.stl"))
print("stl ok")
