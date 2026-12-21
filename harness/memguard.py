"""Parallel jobs on the shared desktop VM, with a memory floor.

The VM (20 GB) also hosts Remote Control, Docker and seven GitHub runners whose caps add up to more than the VM. If it
runs out of memory the whole VM freezes. So a job never STARTS while MemAvailable is under the floor: it waits, and the
batch slows down instead. Running jobs are never touched.

Phil, 2026-12-18: "We can do more on the desktop if it can sustain it." Last batch at 2 at a time peaked at 5.2 GB used
(~/memlog); 4 at a time adds an estimated 2-3 GB, so MAX_JOBS = 4 with a 6 GB floor.
"""
import threading, time
from concurrent.futures import ThreadPoolExecutor

MAX_JOBS = 4
FLOOR_GB = 6.0
_start_lock = threading.Lock()


def available_gb(meminfo="/proc/meminfo"):
    for line in open(meminfo):
        if line.startswith("MemAvailable:"):
            return int(line.split()[1]) / 1024 / 1024
    raise RuntimeError("no MemAvailable in " + meminfo)


def wait_for_memory(floor_gb=FLOOR_GB, poll_s=30, read=available_gb, sleep=time.sleep, log=print):
    """Block until MemAvailable >= floor_gb. Returns the number of waits (0 if it was already fine)."""
    waits = 0
    while (gb := read()) < floor_gb:
        if waits == 0:
            log(f"memguard: {gb:.1f} GB available, under the {floor_gb:.0f} GB floor; waiting before starting the next job", flush=True)
        waits += 1
        sleep(poll_s)
    return waits


def check_jobs(n):
    if not 1 <= n <= MAX_JOBS:
        raise SystemExit(f"--jobs must be 1..{MAX_JOBS} (shared VM; see harness/memguard.py), got {n}")
    return n


def run_jobs(items, fn, jobs, settle_s=20, guard=wait_for_memory):
    """Run fn(item) for each item, at most `jobs` at once. Before each start: the memory floor, and (jobs > 1) a short
    gap after the previous start, so a new job's startup (npm, vite, a browser) is seen by the next check.
    Returns results in item order."""
    check_jobs(jobs)

    def gated(item):
        with _start_lock:  # one start at a time, so two jobs can't both pass the floor on the same reading
            guard()
            if jobs > 1:
                time.sleep(settle_s)
        return fn(item)

    if jobs == 1:
        out = []
        for item in items:
            guard()
            out.append(fn(item))
        return out
    with ThreadPoolExecutor(max_workers=jobs) as ex:
        return list(ex.map(gated, items))
