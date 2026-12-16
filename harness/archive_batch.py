#!/usr/bin/env python3
"""Move a batch's bulky, rarely-read artefacts out of git into the desktop archive, leaving a checksummed manifest.

Usage: python3 -I harness/archive_batch.py runs/<batch> [--dry-run] [--nas <dir>]
  copies to ~/dme-archive/<batch>/<run>/<path>, verifies every copy by sha256, writes
  runs/<batch>/archive-manifest.json, and only then deletes the originals from runs/.
  --nas <dir>  also copy the archive there (verified the same way); skipped with a warning if <dir> is unreachable.

Decision (docs/decisions.md, 2026-12-14): archives live on the desktop (plus the NAS when reachable); git history is
kept, never rewritten. So this refuses to touch any file git already tracks: run it on a batch BEFORE its runs are
committed, after tests, recapture and judging have read what they need.

What moves (the 75% of the pilot's 657 MB that nothing downstream reads):
  - review/**  the reviewer's screenshot copies and per-pass review folders (C3/C4)
  - pass-*/**/*.png  intermediate-pass screenshots (pass JSON stays in git)
  - transcript.jsonl when larger than 1 MB (smaller ones stay readable in git)
What stays in git: manifests, prompts, diffs, tests, scores, cost, judgments, review JSON/markdown, final screens/.
"""
import hashlib, json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARCHIVE = Path.home() / "dme-archive"


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def bulky(run: Path):
    for p in sorted(run.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(run)
        top = rel.parts[0]
        if top == "review" and p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"):
            yield p
        elif top.startswith("pass-") and p.suffix.lower() == ".png":
            yield p
        elif rel.as_posix() == "transcript.jsonl" and p.stat().st_size > 1_000_000:
            yield p


def tracked(paths: list[Path]) -> set[str]:
    if not paths:
        return set()
    out = subprocess.run(["git", "-C", str(ROOT), "ls-files", "-z", "--", *map(str, paths)],
                         capture_output=True, text=True, check=True).stdout
    return {str((ROOT / x).resolve()) for x in out.split("\0") if x}


def copy_verified(src: Path, dst: Path, digest: str):
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)
    if sha256(dst) != digest:
        raise SystemExit(f"checksum mismatch copying {src} -> {dst}; nothing deleted")


def main():
    batch = Path(sys.argv[1]).resolve()
    dry = "--dry-run" in sys.argv
    nas = Path(sys.argv[sys.argv.index("--nas") + 1]) if "--nas" in sys.argv else None
    runs = sorted(p for p in batch.iterdir() if (p / "manifest.json").exists())
    files = [f for r in runs for f in bulky(r)]
    already = tracked(files)
    if already:
        raise SystemExit(f"{len(already)} of these files are already in git (e.g. {sorted(already)[0]}); "
                         "history is kept, so committed batches are not archived. Nothing moved.")
    total = sum(f.stat().st_size for f in files)
    print(f"{batch.name}: {len(files)} files, {total / 1e6:.0f} MB to archive")
    if dry or not files:
        return
    dest = ARCHIVE / batch.name
    entries = []
    for f in files:
        d = sha256(f)
        rel = f.relative_to(batch)
        copy_verified(f, dest / rel, d)
        entries.append({"path": rel.as_posix(), "bytes": f.stat().st_size, "sha256": d})
    nas_ok = False
    if nas:
        if nas.is_dir():
            for e in entries:
                copy_verified(dest / e["path"], nas / batch.name / e["path"], e["sha256"])
            nas_ok = True
        else:
            print(f"warning: NAS path {nas} unreachable; desktop copy only", flush=True)
    man = batch / "archive-manifest.json"
    prev = json.loads(man.read_text()) if man.exists() else {"files": []}
    known = {e["path"] for e in prev["files"]}
    rec = {"batch": batch.name, "desktop": str(dest), "nas": str(nas / batch.name) if nas_ok else None,
           "files": prev["files"] + [e for e in entries if e["path"] not in known]}
    man.write_text(json.dumps(rec, indent=1) + "\n")
    for f in files:  # only after every copy is verified and the manifest is written
        f.unlink()
    print(f"archived to {dest}{' and ' + str(nas / batch.name) if nas_ok else ''}; manifest {man.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
