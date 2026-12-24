#!/usr/bin/env python3
"""Worked examples for recapture.keep_unless_overlay (the --keep-unless-overlay merge). Run: python3 -I harness/test_recapture_merge.py
A source folder and a fresh capture, written out by hand; the merged folder must keep a fresh image only for a state the
overlay rule applied to and the source reached, and copy every other state's image and entry back from the source."""
import json, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from recapture import keep_unless_overlay, OVERLAY

tmp = Path(tempfile.mkdtemp())
src, out = tmp / "screens-src", tmp / "screens-new"
src.mkdir(); out.mkdir()
old = {"01": {"reached": True}, "02": {"reached": True, "captured_by": "by-eye path"}, "03": {"reached": True},
       "04": {"reached": False}, "05": {"reached": True}}
new = {"01": {"reached": True},                                         # no overlay: the source's image comes back
       "02": {"reached": True, "capture": OVERLAY, "captured_by": "by-eye path"},  # overlay, source reached: the new one stays
       "03": {"reached": False},                                        # fresh capture missed: the source's stays
       "04": {"reached": True, "capture": OVERLAY},                     # source didn't reach: it stays not reached
       "05": {"reached": True, "capture": OVERLAY}}                     # overlay, source reached: the new one stays
for sid, st in old.items():
    if st["reached"]:
        (src / f"{sid}.png").write_text(f"old {sid}")
for sid, st in new.items():
    if st["reached"]:
        (out / f"{sid}.png").write_text(f"new {sid}")
(src / "screens.json").write_text(json.dumps({"capture": {"file": "tests.mjs"}, "states": old}))
(src / "resolved.json").write_text('{"04": {"verdict": "cannot"}}')
(out / "screens.json").write_text(json.dumps({"capture": {"file": "tests.mjs", "harness": "h2"}, "states": new}))

msg = keep_unless_overlay(src, out)
got = json.loads((out / "screens.json").read_text())
want_png = {"01": "old 01", "02": "new 02", "03": "old 03", "05": "new 05"}
bad = []
check = lambda what, g, w: bad.append(f"{what}: got {g!r}, want {w!r}") if g != w else None
check("message", msg, "overlay shots 2, copied unchanged 1, copied (fresh capture missed) 1, copied (fresh capture reached, source didn't) 1")
check("pngs", {p.stem: p.read_text() for p in sorted(out.glob("*.png"))}, want_png)
check("states", got["states"], {"01": old["01"], "02": new["02"], "03": old["03"], "04": old["04"], "05": new["05"]})
check("resolved.json copied", (out / "resolved.json").read_text(), '{"04": {"verdict": "cannot"}}')
check("header", got["capture"], {"file": "tests.mjs", "harness": "h2", "kept_unless_overlay_from": "screens-src"})
# --fresh-shots: 01 (both reached, no overlay) now keeps its new image too; 03 and 04 still come from the source
for sid, st in old.items():
    if st["reached"]:
        (src / f"{sid}.png").write_text(f"old {sid}")
for sid, st in new.items():
    (out / f"{sid}.png").unlink(missing_ok=True)
    if st["reached"]:
        (out / f"{sid}.png").write_text(f"new {sid}")
(out / "screens.json").write_text(json.dumps({"capture": {"file": "tests.mjs", "harness": "h2"}, "states": new}))
msg = keep_unless_overlay(src, out, fresh_shots=True)
got = json.loads((out / "screens.json").read_text())
check("fresh message", msg, "overlay shots 2, fresh full-page shots 1, copied unchanged 0, copied (fresh capture missed) 1, copied (fresh capture reached, source didn't) 1")
check("fresh pngs", {p.stem: p.read_text() for p in sorted(out.glob("*.png"))}, {"01": "new 01", "02": "new 02", "03": "old 03", "05": "new 05"})
check("fresh states", got["states"], {"01": new["01"], "02": new["02"], "03": old["03"], "04": old["04"], "05": new["05"]})
for b in bad:
    print("MISMATCH", b)
print("OK: overlay shots kept, every other state copied back from the source" if not bad else "FAILED")
sys.exit(1 if bad else 0)
