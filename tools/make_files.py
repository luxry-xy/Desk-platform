"""
Generate LightBurn-ready laser files (SVG + DXF, mm, 1:1) and TPU STLs for the desk platform.
Geometry mirrors the Onshape "Laptop Stand" feature (v4, fixed size).
"""
import math, os, sys
from shapely.geometry import Polygon, Point, box
from shapely.ops import unary_union
from shapely import affinity
import ezdxf

OUT = sys.argv[1] if len(sys.argv) > 1 else "files"
os.makedirs(OUT, exist_ok=True)

IN = 25.4
W, D, H = 15 * IN, 9.25 * IN, 6.5 * IN
T, C = 0.25 * IN, 0.15
SLOT = T + C
LEG_X, LEG_D, LEG_IN, LEG_TAB, SOLE = W / 2 - 30, 45, 12, 25, 3
BR_H, BR_TAB_X, BR_END_H = 45, 60, 25
RAIL_IN = 10
GR = 5 + 12.7 + 12.7
legY = [-(D / 2 - LEG_IN - LEG_D / 2), D / 2 - LEG_IN - LEG_D / 2]
BR_Y = legY[0]
xr = W / 2 - RAIL_IN
lr0, lr1 = -(D / 2 - 14), D / 2 - 20
rTabs = [lr0 + 20, (lr0 + lr1) / 2, lr1 - 20]
RES = 48  # arc resolution

def rect(x, y, w, h):
    return box(x - w / 2, y - h / 2, x + w / 2, y + h / 2)

def rr(x, y, w, h, r):
    r = min(r, w / 2 - 1e-3, h / 2 - 1e-3)
    return box(x - w / 2 + r, y - h / 2 + r, x + w / 2 - r, y + h / 2 - r).buffer(r, resolution=RES)

def circ(x, y, r):
    return Point(x, y).buffer(r, resolution=RES)

def hexagon(x, y, r):
    return Polygon([(x + r * math.cos(math.radians(90 + 60 * k)), y + r * math.sin(math.radians(90 + 60 * k))) for k in range(6)])

def corner(u, v, r, d):
    # material to remove to round a top corner at (u, v); d = +1 left end, -1 right end
    sq = box(min(u - d * 1, u + d * r), v - r, max(u - d * 1, u + d * r), v + 1)
    return sq.difference(circ(u + d * r, v - r, r))

def part(adds, cuts):
    g = unary_union(adds)
    if cuts:
        g = g.difference(unary_union(cuts))
    return g

# ---------- parts (2D, mm) ----------
parts = {}

top_cuts = []
for sx in (-1, 1):
    for ly in legY:
        top_cuts.append(rect(sx * LEG_X, ly, 2 * T + C, LEG_TAB + C))
    top_cuts.append(rect(sx * BR_TAB_X, BR_Y, 40 + C, SLOT))
    for ry in rTabs:
        top_cuts.append(rect(sx * xr, ry, SLOT, 30 + C))
HR, WEB = 8, 4
flat = HR * math.sqrt(3)
px, py = flat + WEB, (flat + WEB) * math.sqrt(3) / 2
vxLim = LEG_X - T - 14
vyMin, vyMax = BR_Y + SLOT / 2 + 12, D / 2 - 26
row, y = 0, vyMin + HR
while y + HR <= vyMax:
    off = px / 2 if row % 2 else 0
    n = int(2 * vxLim // px) + 2
    for i in range(-n, n + 1):
        x = i * px + off
        if abs(x) + flat / 2 <= vxLim:
            top_cuts.append(hexagon(x, y, HR))
    y += py
    row += 1
parts["Top plate"] = (1, part([rr(0, 0, W, D, 10)], top_cuts))

LH = H - T - SOLE
leg_adds = [rect(0, LH / 2, LEG_D, LH), rect(0, LH + T / 2, LEG_TAB, T)]
parts["Leg layer - back (brace slot)"] = (4, part(leg_adds, [rect(0, LH - BR_H / 2, SLOT, BR_END_H + C)]))
parts["Leg layer - front"] = (4, part(leg_adds, []))

inner = LEG_X - T
br_adds = [rect(0, -BR_H / 2, 2 * inner, BR_H)]
for sx in (-1, 1):
    br_adds += [rect(sx * BR_TAB_X, T / 2, 40, T), rect(sx * (inner + T), -BR_H / 2, 2 * T, BR_END_H)]
parts["Back brace"] = (1, part(br_adds, [rr(0, -BR_H / 2 - 5, 2 * inner - 150, BR_H - 22, 8)]))

r_adds = [rect((lr0 + lr1) / 2, GR / 2, lr1 - lr0, GR)] + [rect(ry, -T / 2, 30, T) for ry in rTabs]
r_cuts = [corner(lr0, GR, 5, 1), corner(lr1, GR, 5, -1), rr((lr0 + lr1) / 2, 5 + 12.7 / 2, (lr1 - lr0) - 24, 12.7, 12.7 / 2 - 0.05)]
parts["Guardrail"] = (2, part(r_adds, r_cuts))

holes = [circ(-15, -20, 2), circ(15, -20, 2)]
parts["HDMI rail"] = (1, part([rr(0, -12.5, 160, 25, 3)], holes))
parts["HDMI rail spacer"] = (1, part([rr(0, -20, 160, 10, 2)], holes))
HT, HWp = 12 + 0.5, 28 + 1
FW0 = max(HT, 2 * T + 0.3); FW1 = FW0 + 5
zTop = -26; zBot = zTop - HWp
clip_add = [rr((0.4 + FW1) / 2, (zBot - 5 + 5.3) / 2, FW1 - 0.4, 5.3 - (zBot - 5), 2)]
clip_cut = [rect((T - 0.2 + FW0) / 2, (-27 + 0.3) / 2, FW0 - (T - 0.2), 27.3),
            rect((-1 + T + 0.1) / 2, -20, T + 1.1, 14),
            rect((-1 + FW0) / 2, (zBot + zTop) / 2, FW0 + 1, zTop - zBot)]
parts["HDMI clip layer"] = (4, part(clip_add, clip_cut))

# ---------- layout on 20 x 12 in sheets ----------
BED_W, BED_H, M, G = 508.0, 304.8, 5.0, 5.0

def norm(g):
    minx, miny, _, _ = g.bounds
    return affinity.translate(g, -minx, -miny)

def size(g):
    a, b, c, d = g.bounds
    return c - a, d - b

def flatten(names):
    out = []
    for nm in names:
        q, g = parts[nm]
        g = norm(g)
        w, h = size(g)
        if h > w and nm.startswith("Guardrail") is False and nm not in ("Leg layer - back (brace slot)", "Leg layer - front", "HDMI clip layer"):
            pass
        for k in range(q):
            out.append((nm, g))
    return out

def shelf_pack(items):
    """simple shelf packing, tallest first; returns list of (name, placed geometry)"""
    items = sorted(items, key=lambda it: -size(it[1])[1])
    placed, x, y, shelf_h = [], M, M, 0
    for nm, g in items:
        w, h = size(g)
        if x + w > BED_W - M:
            x, y = M, y + shelf_h + G
            shelf_h = 0
        if y + h > BED_H - M:
            raise SystemExit(f"does not fit: {nm}")
        placed.append((nm, affinity.translate(g, x, y)))
        x += w + G
        shelf_h = max(shelf_h, h)
    return placed

def place(nm, x, y):
    return (nm, affinity.translate(norm(parts[nm][1]), x, y))

legs = []
for k in range(8):
    nm = "Leg layer - back (brace slot)" if k < 4 else "Leg layer - front"
    legs.append(place(nm, M + k * (LEG_D + G), M))
lx = M + 8 * (LEG_D + G)
clips = [place("HDMI clip layer", lx + c * (size(norm(parts["HDMI clip layer"][1]))[0] + G),
               M + r * (size(norm(parts["HDMI clip layer"][1]))[1] + G)) for c in range(2) for r in range(2)]
y2 = M + size(norm(parts["Leg layer - front"][1]))[1] + G
bw = size(norm(parts["Back brace"][1]))[0]
row2 = [place("Back brace", M, y2)]
y3 = y2 + size(norm(parts["Back brace"][1]))[1] + G
gw = size(norm(parts["Guardrail"][1]))[0]
row3 = [place("Guardrail", M, y3), place("Guardrail", M + gw + G, y3)]
y4 = y3 + size(norm(parts["Guardrail"][1]))[1] + G
row3 += [place("HDMI rail", M, y4), place("HDMI rail spacer", M + 160 + G, y4)]
sheet2 = legs + clips + row2 + row3
for nm, g in sheet2:
    a_, b_, c_, d_ = g.bounds
    assert c_ <= BED_W - M + 0.01 and d_ <= BED_H - M + 0.01, (nm, c_, d_)
for i in range(len(sheet2)):
    for j in range(i + 1, len(sheet2)):
        assert not sheet2[i][1].intersects(sheet2[j][1]), (sheet2[i][0], sheet2[j][0])
tp = norm(parts["Top plate"][1])
sheets = {
    "Sheet-1_Top-plate": [("Top plate", affinity.translate(tp, (BED_W - size(tp)[0]) / 2, (BED_H - size(tp)[1]) / 2))],
    "Sheet-2_Legs-brace-rails-HDMI": sheet2,
}

def rings(g):
    geoms = g.geoms if hasattr(g, "geoms") else [g]
    for p in geoms:
        yield list(p.exterior.coords)
        for i in p.interiors:
            yield list(i.coords)

for name, placed in sheets.items():
    # SVG: mm units, black hairline = LightBurn layer 00 (Cut). y flipped for SVG.
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{BED_W}mm" height="{BED_H}mm" viewBox="0 0 {BED_W} {BED_H}">',
           f'<!-- Desk Platform laser file: {name}. 1:1 scale, millimetres, 1/4" plywood. Black = cut. -->']
    doc = ezdxf.new("R2010"); doc.units = ezdxf.units.MM
    doc.header["$INSUNITS"] = 4
    msp = doc.modelspace()
    for nm, g in placed:
        for ring in rings(g):
            d = "M" + " L".join(f"{x:.3f},{BED_H - y:.3f}" for x, y in ring) + " Z"
            svg.append(f'<path d="{d}" fill="none" stroke="#000000" stroke-width="0.1"><title>{nm}</title></path>')
            msp.add_lwpolyline([(round(x, 4), round(y, 4)) for x, y in ring], close=True)
    svg.append("</svg>")
    open(os.path.join(OUT, name + ".svg"), "w").write("\n".join(svg))
    doc.saveas(os.path.join(OUT, name + ".dxf"))
    print(name, len(placed), "parts")

# ---------- TPU STLs ----------
import cadquery as cq
BW, COV = 2.5, 5

def rr_wp(w, h, r, z0, depth):
    return (cq.Workplane("XY").workplane(offset=z0).sketch().rect(w, h).vertices().fillet(r).finalize().extrude(depth))

outer = rr_wp(W + 2 * BW, D + 2 * BW, 10 + BW, 0, T + 2 * BW)
quad = cq.Workplane("XY").box(W / 2 + 20, D / 2 + 20, T + 2 * BW + 2, centered=False).translate((0, 0, -1))
slot = rr_wp(W + 0.4, D + 0.4, 10.2, BW - 0.2, T + 0.4)
hole = rr_wp(W - 2 * COV, D - 2 * COV, 10 - COV + 1, -1, T + 2 * BW + 2)
bumper = outer.intersect(quad).cut(slot).cut(hole)
bb = bumper.val().BoundingBox()
bumper = bumper.translate((-bb.xmin, -bb.ymin, -bb.zmin))
cq.exporters.export(bumper, os.path.join(OUT, "TPU_Edge-bumper-quarter_print-x2.stl"))
# (all 4 quarters are identical - mirror copies are the same shape rotated 180 deg / mirrored; print 2 normal + 2 mirrored)
cq.exporters.export(bumper.mirror("YZ"), os.path.join(OUT, "TPU_Edge-bumper-quarter-MIRRORED_print-x2.stl"))

CH = 12
ow = 2 * T + 0.3 + 2 * BW
foot = rr_wp(ow, LEG_D + 0.3 + 2 * BW, ow / 2 - 0.05, 0, SOLE + CH)
foot = foot.cut(cq.Workplane("XY").workplane(offset=SOLE).rect(2 * T + 0.3, LEG_D + 0.3).extrude(CH + 1))
try:
    foot = foot.faces("<Z").edges().fillet(2)
except Exception:
    pass
cq.exporters.export(foot, os.path.join(OUT, "TPU_Leg-foot_print-x4.stl"))
print("stl ok")
