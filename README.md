# Desk Platform: Twin Laptop Arm + Mini Desk

Build guide website (open `index.html`) for a DIY twin friction laptop arm that clamps to a 1/2" shelf board, with a vented tray (side guardrails, back rail, front lip, TPU edge bumper) that lifts off for a 6.5" mini desk, plus a UGREEN CM511 HDMI hub cradle.

Two designs:
- **Design 1** – tray drops onto a separate desk base. Files: `files/D1_*`
- **Design 2** – folding legs built into the tray. Files: `files/D2_*`

Laser files are LightBurn-ready (mm, 1:1, 20 x 12 in sheets, 1/4 in plywood). Regenerate with:

```
DESIGN=1 python3 tools/make_arm_files.py files
DESIGN=2 python3 tools/make_arm_files.py files
```

Onshape: https://hallco.onshape.com/documents/8601fd2c75b1cdb9fc46f451 (folders "Design 1 - Desk base" and "Design 2 - Folding legs")


## One file per part
`files/Design1-parts/` and `files/Design2-parts/` hold every laser part as its own SVG/DXF (`cut-xN` = quantity) and every printed part as its own STL. Zipped as `files/Design1-all-parts.zip` / `Design2-all-parts.zip`.
