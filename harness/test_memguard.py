"""memguard: the memory floor holds starts back, and --jobs caps concurrency (run: python3 -I harness/test_memguard.py)."""
import sys, threading, time, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import memguard  # noqa: E402

bad = []

# 1. MemAvailable is read in GB from a meminfo file: 7340032 kB = 7.0 GB.
with tempfile.NamedTemporaryFile("w", suffix=".meminfo", delete=False) as f:
    f.write("MemTotal:       20479000 kB\nMemFree:         1000000 kB\nMemAvailable:    7340032 kB\n")
got = memguard.available_gb(f.name)
if got != 7.0:
    bad.append(("available_gb", got, 7.0))

# 2. Under the 6 GB floor it waits; readings 4.0, 5.5, 6.0 GB -> two waits, then it starts.
readings = iter([4.0, 5.5, 6.0])
slept = []
waits = memguard.wait_for_memory(read=lambda: next(readings), sleep=slept.append, log=lambda *a, **k: None)
if (waits, slept) != (2, [30, 30]):
    bad.append(("wait_for_memory", (waits, slept), (2, [30, 30])))

# 3. --jobs outside 1..4 is refused.
for n in (0, 5):
    try:
        memguard.check_jobs(n)
        bad.append(("check_jobs accepted", n))
    except SystemExit:
        pass

# 4. With jobs=3, 7 items: never more than 3 running at once, and results come back in item order.
running, peak, lock = 0, 0, threading.Lock()


def work(x):
    global running, peak
    with lock:
        running += 1
        peak = max(peak, running)
    time.sleep(0.05)
    with lock:
        running -= 1
    return x * 10


out = memguard.run_jobs([1, 2, 3, 4, 5, 6, 7], work, 3, settle_s=0, guard=lambda: 0)
if out != [10, 20, 30, 40, 50, 60, 70]:
    bad.append(("order", out))
if peak != 3:
    bad.append(("peak concurrency", peak, 3))

# 5. The guard runs once before every start, in serial mode too.
calls = []
memguard.run_jobs(["a", "b"], lambda x: x, 1, guard=lambda: calls.append(1))
if len(calls) != 2:
    bad.append(("guard calls, jobs=1", len(calls), 2))

for b in bad:
    print("MISMATCH", b)
sys.exit(1 if bad else print("OK: floor waits, jobs capped at 4, concurrency held, order kept") or 0)
