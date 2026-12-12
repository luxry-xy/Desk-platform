# Laptop Arm + Mini Desk

## [▶ Open the website](https://luxry-xy.github.io/laptop-arm/)

[![Click to open the interactive 3D model](docs/preview.png)](https://luxry-xy.github.io/laptop-arm/)

Resize it, move the arm in 3D, press **Start** to watch it go from arm mode to mini desk, click through the assembly steps, and download every part to laser cut or 3D print.

---

A DIY twin friction laptop arm that clamps to a shelf board, with a vented tray (side guardrails, back rail, front lip, TPU edge bumper) that lifts off to become a mini desk.

Two designs:
- **Design 1**: the tray drops onto a separate desk base.
- **Design 2**: folding legs built into the tray.

## How the site works
Everything is generated in the browser from the sizes you pick (tray width/depth, mini-desk height, both arm lengths, shelf thickness, plywood thickness, laser bed and printer bed):

- `js/geom.js`: every part as a flat outline + where it sits (the parametric model)
- `js/viewer.js`: the main 3D viewer (drag parts, sliders, Start/Pause showcase)
- `js/assembly.js`: click-through assembly steps with a 3D picture for each
- `js/checks.js`: live precautions (shoulder load, shelf, part vs laser/printer bed, folding-leg and base clearances)
- `js/files.js`: per-part SVG/DXF, whole sheets laid out for your bed, bumper STLs, zips
- `files/D1_*.stl`, `files/D2_*.stl`: printed parts that don't change with size (knobs, yoke, foot caps, hinge parts), made with `tools/make_arm_files.py`

Libraries load from jsDelivr: three.js, polygon-clipping, fflate.
