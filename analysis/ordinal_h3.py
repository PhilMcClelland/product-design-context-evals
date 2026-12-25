#!/usr/bin/env python3
"""Strength of preference for H3: EXPLORATORY (docs/prereg.md amendment 2026-12-23d; labelled *supported* at most).
Frozen before any pick was unblinded (tag analysis-frozen-h3). It never overrides the registered binomial test
(analysis/tally_h3.py).

Usage: python3 -I analysis/ordinal_h3.py <out>/h3-picks.json [--contrast "C2 vs C1"] [--all-raters] [--json]

Reads h3-picks.json, which only `tally_h3.py --unblind` writes: one row per counted overall pick, `score` in
{-2..2} oriented so + favours the contrast's treatment (C2 for H3), `treatment_left` for the position check. By default
only the author's picks (amendment 2026-12-23e); --all-raters adds everyone's (for the later, separately registered
replication).

1. Ordinal model (cumulative logit) of the five-point overall pick, oriented to C2:
     P(Y <= k) = F(c_k - eta),  eta = beta (+ u_pair),  F = logistic,
   with cut points symmetric about zero (c = -t2, -t1, t1, t2): the scale is symmetric by construction (A much better
   ... B much better) and A/B position is randomised per pair, so beta is the shift toward C2 and is identified with no
   other covariate. A level nobody used is dropped from the scale (no tie -> the middle cut is 0; no "much better" ->
   one cut pair), because its cut point's MLE would sit at infinity. When any pair carries more than one pick in the
   data, a pair random intercept u ~ N(0, sigma^2) is added and integrated out by 20-node Gauss-Hermite quadrature;
   otherwise (every pair rated once, as this round) the plain model is fitted. If the random-effect fit puts sigma at
   ~0 the plain model is reported, with a note.
   Reported: P(C2 preferred | not tied) = E_u F(beta + u - t1) / (E_u F(beta + u - t1) + E_u F(-t1 - beta - u)),
   population-averaged (with no random effect, simply at u = 0), and its 95% interval by the delta method on the logit
   scale from the observed information (numeric Hessian). This is on the same scale as the binomial share.
2. Bradley-Terry check on the untied picks: P(left build wins) = F(beta * (+1 if C2 is left else -1) + delta). With two
   arms, BT without delta is exactly the binomial share; delta (position bias) is what the check adds. Reported:
   P(C2 preferred) = F(beta) with a Wald 95% interval, and F(delta) (P(left wins) between equal builds).

Implementation: hand-written in the Python standard library (Nelder-Mead fit, central-difference Hessian, Gauss-Hermite
nodes by Newton iteration). Not statsmodels: neither statsmodels nor scipy is installed on the machine that holds the
ratings (the repo's analysis scripts are stdlib-only and run with python3 -I), and statsmodels' OrderedModel has no
random effects in any case. Checked by worked examples with closed-form answers in analysis/test_ordinal_h3.py.
"""
import json, math, sys
from pathlib import Path
from statistics import NormalDist

Z95 = NormalDist().inv_cdf(0.975)


# ---------- numerics ----------

def F(x: float) -> float:
    if x >= 0:
        return 1.0 / (1.0 + math.exp(-x))
    e = math.exp(x)
    return e / (1.0 + e)


def logit(p: float) -> float:
    return math.log(p / (1 - p))


def gauss_hermite(n: int = 20):
    """Nodes and weights for the integral of exp(-x^2) f(x) (physicists' Hermite), by Newton iteration on H_n."""
    nodes, weights = [], []
    m = (n + 1) // 2
    z = 0.0
    for i in range(m):
        if i == 0:
            z = math.sqrt(2 * n + 1) - 1.85575 * (2 * n + 1) ** (-0.16667)
        elif i == 1:
            z -= 1.14 * n ** 0.426 / z
        elif i == 2:
            z = 1.86 * z - 0.86 * nodes[0]
        elif i == 3:
            z = 1.91 * z - 0.91 * nodes[1]
        else:
            z = 2.0 * z - nodes[i - 2]
        for _ in range(100):
            p1, p2 = math.pi ** -0.25, 0.0
            for j in range(1, n + 1):
                p3, p2 = p2, p1
                p1 = z * math.sqrt(2.0 / j) * p2 - math.sqrt((j - 1.0) / j) * p3
            pp = math.sqrt(2.0 * n) * p2
            z1, z = z, z - p1 / pp
            if abs(z - z1) < 1e-14:
                break
        nodes.append(z)
        weights.append(2.0 / (pp * pp))
    xs = [-x for x in nodes] + [x for x in reversed(nodes)]
    ws = list(weights) + list(reversed(weights))
    if n % 2:  # the middle node is shared
        k = len(nodes) - 1
        xs.pop(k)
        ws.pop(k)
    return xs, ws


GH_X, GH_W = gauss_hermite(20)
NORMAL_NODES = [(math.sqrt(2) * x, w / math.sqrt(math.pi)) for x, w in zip(GH_X, GH_W)]  # E over N(0,1)


def nelder_mead(f, x0, step=0.5, tol=1e-10, max_iter=20000):
    n = len(x0)
    pts = [list(x0)] + [[x0[j] + (step if j == i else 0.0) for j in range(n)] for i in range(n)]
    vals = [f(p) for p in pts]
    for _ in range(max_iter):
        order = sorted(range(n + 1), key=lambda i: vals[i])
        pts, vals = [pts[i] for i in order], [vals[i] for i in order]
        if abs(vals[-1] - vals[0]) < tol and max(abs(pts[-1][j] - pts[0][j]) for j in range(n)) < 1e-8:
            break
        c = [sum(p[j] for p in pts[:-1]) / n for j in range(n)]
        xr = [c[j] + (c[j] - pts[-1][j]) for j in range(n)]
        fr = f(xr)
        if fr < vals[0]:
            xe = [c[j] + 2 * (c[j] - pts[-1][j]) for j in range(n)]
            fe = f(xe)
            pts[-1], vals[-1] = (xe, fe) if fe < fr else (xr, fr)
        elif fr < vals[-2]:
            pts[-1], vals[-1] = xr, fr
        else:
            xc = [c[j] + 0.5 * (pts[-1][j] - c[j]) for j in range(n)]
            fc = f(xc)
            if fc < vals[-1]:
                pts[-1], vals[-1] = xc, fc
            else:
                pts = [pts[0]] + [[pts[0][j] + 0.5 * (p[j] - pts[0][j]) for j in range(n)] for p in pts[1:]]
                vals = [vals[0]] + [f(p) for p in pts[1:]]
    i = min(range(n + 1), key=lambda k: vals[k])
    return pts[i], vals[i]


def fit(f, x0):
    """Nelder-Mead, restarted from its own answer until it stops moving (NM can stall on a ridge)."""
    x, v = nelder_mead(f, x0)
    for _ in range(5):
        x2, v2 = nelder_mead(f, x, step=0.1)
        if v - v2 < 1e-10:
            break
        x, v = x2, v2
    return x, v


def hessian(f, x, h=1e-4):
    n = len(x)
    H = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i, n):
            def at(di, dj):
                y = list(x)
                y[i] += di
                y[j] += dj
                return f(y)
            H[i][j] = H[j][i] = (at(h, h) - at(h, -h) - at(-h, h) + at(-h, -h)) / (4 * h * h)
    return H


def inverse(A):
    n = len(A)
    M = [list(r) + [1.0 if i == j else 0.0 for j in range(n)] for i, r in enumerate(A)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[p][c]) < 1e-12:
            return None
        M[c], M[p] = M[p], M[c]
        d = M[c][c]
        M[c] = [v / d for v in M[c]]
        for r in range(n):
            if r != c and M[r][c]:
                k = M[r][c]
                M[r] = [a - k * b for a, b in zip(M[r], M[c])]
    return [r[n:] for r in M]


def grad(g, x, h=1e-5):
    return [(g([v + (h if k == i else 0) for k, v in enumerate(x)]) - g([v - (h if k == i else 0) for k, v in enumerate(x)])) / (2 * h)
            for i in range(len(x))]


def delta_interval(g, x, cov):
    """95% interval for expit(g(x)) by the delta method on g (a logit-scale quantity)."""
    gr = grad(g, x)
    var = sum(gr[i] * cov[i][j] * gr[j] for i in range(len(x)) for j in range(len(x)))
    if var < 0:
        return None
    se = math.sqrt(var)
    return [F(g(x) - Z95 * se), F(g(x) + Z95 * se)]


# ---------- the ordinal model ----------

class Scale:
    """Symmetric ordinal scale over the levels actually used. levels: sorted positive |score| values present."""

    def __init__(self, scores):
        self.tie = any(s == 0 for s in scores)
        self.levels = sorted({abs(s) for s in scores if s})
        self.m = len(self.levels)
        self.n_t = self.m if self.tie else self.m - 1  # free positive cut points

    def cat(self, s: int) -> int:
        if s == 0:
            return self.m
        r = self.levels.index(abs(s)) + 1
        if s < 0:
            return self.m - r
        return self.m + r if self.tie else self.m + r - 1

    def cuts(self, t: list[float]) -> list[float]:
        mid = [] if self.tie else [0.0]
        return [-math.inf] + [-v for v in reversed(t)] + mid + list(t) + [math.inf]

    @staticmethod
    def t_from(raw: list[float]) -> list[float]:
        t, acc = [], 0.0
        for r in raw:  # increasing positive cut points: t1 = e^r1, t2 = t1 + e^r2, ...
            acc += math.exp(r)
            t.append(acc)
        return t


def ordinal_fit(rows: list[dict]) -> dict:
    scores = [r["score"] for r in rows]
    if not any(s > 0 for s in scores) or not any(s < 0 for s in scores):
        return {"estimable": False, "why": "every untied pick favours one side, so the shift's MLE is infinite"}
    sc = Scale(scores)
    groups: dict = {}
    for r in rows:
        groups.setdefault((r["set"], r["pair"]), []).append(sc.cat(r["score"]))
    random_effect = any(len(v) > 1 for v in groups.values())

    def unpack(x):
        beta, t = x[0], Scale.t_from(x[1:1 + sc.n_t])
        sigma = math.exp(x[1 + sc.n_t]) if random_effect else 0.0
        return beta, t, sigma

    def nll_with(x, re):
        beta, t, _ = unpack(x)
        sigma = math.exp(x[1 + sc.n_t]) if re else 0.0
        c = sc.cuts(t)
        nodes = NORMAL_NODES if re else [(0.0, 1.0)]
        total = 0.0
        for cats in groups.values():
            lik = 0.0
            for z, w in nodes:
                eta = beta + sigma * z
                p = 1.0
                for k in cats:
                    p *= max(F(c[k + 1] - eta) - F(c[k] - eta), 1e-300)
                lik += w * p
            total -= math.log(max(lik, 1e-300))
        return total

    note = None
    x0 = [0.0] + [math.log(0.5)] * sc.n_t + ([0.0] if random_effect else [])
    x, _ = fit(lambda v: nll_with(v, random_effect), x0)
    if random_effect and math.exp(x[-1]) < 1e-3:
        note = "the pair random effect's variance went to zero; the plain model is reported"
        random_effect = False
        x, _ = fit(lambda v: nll_with(v, False), x[:-1])
    nll = (lambda v: nll_with(v, random_effect))
    nodes = NORMAL_NODES if random_effect else [(0.0, 1.0)]

    def logit_pref(v):
        beta, t, sigma = unpack(v)
        c1 = t[0] if sc.tie else 0.0
        up = sum(w * F(beta + sigma * z - c1) for z, w in nodes)
        down = sum(w * F(-c1 - beta - sigma * z) for z, w in nodes)
        return math.log(up / down)

    cov = inverse(hessian(nll, x))
    beta, t, sigma = unpack(x)
    se_beta = math.sqrt(cov[0][0]) if cov and cov[0][0] > 0 else None
    return {"estimable": True, "model": "cumulative logit, pair random intercept" if random_effect else "cumulative logit (plain)",
            "note": note, "picks": len(rows), "pairs": len(groups), "levels_used": sc.levels, "tie_level": sc.tie,
            "counts": {str(s): scores.count(s) for s in (-2, -1, 0, 1, 2)},
            "beta": beta, "se_beta": se_beta, "cuts_positive": t, "sigma_pair": sigma if random_effect else None,
            "p_c2_preferred_untied": F(logit_pref(x)),
            "ci95": delta_interval(logit_pref, x, cov) if cov else None}


# ---------- Bradley-Terry with a position term ----------

def bt_fit(rows: list[dict]) -> dict:
    data = [(1 if r["treatment_left"] else -1, (r["score"] > 0) == r["treatment_left"]) for r in rows if r["score"] != 0]
    wins = sum((s > 0) for s in (r["score"] for r in rows) if s != 0)
    if not data or wins in (0, len(data)):
        return {"estimable": False, "why": "no untied picks, or every untied pick favours one side"}

    def nll(x):
        beta, delta = x
        return -sum(math.log(max(F(beta * a + delta) if left_won else 1 - F(beta * a + delta), 1e-300)) for a, left_won in data)

    x, _ = fit(nll, [0.0, 0.0])
    cov = inverse(hessian(nll, x))
    out = {"estimable": True, "untied": len(data), "beta": x[0], "delta": x[1],
           "p_c2_preferred": F(x[0]), "p_left_wins_equal_builds": F(x[1]), "ci95": None, "note": None}
    if cov and cov[0][0] > 0:
        se = math.sqrt(cov[0][0])
        out["ci95"] = [F(x[0] - Z95 * se), F(x[0] + Z95 * se)]
    else:
        out["note"] = "position term not identified (C2 sat on one side only); interval not reported"
    return out


# ---------- driver ----------

def load(path: Path, contrast: str, all_raters: bool) -> list[dict]:
    data = json.loads(path.read_text())
    if "unblind" not in data or "picks" not in data:
        raise SystemExit("ordinal_h3: not an h3-picks.json from tally_h3.py --unblind")
    return [r for r in data["picks"] if r["contrast"] == contrast and (all_raters or r["author"])]


def render(contrast, o, b) -> str:
    L = [f"# Strength of preference, {contrast} (EXPLORATORY, prereg amendment 2026-12-23d; supported at most)", ""]
    if not o["estimable"]:
        L.append(f"Ordinal model: not estimable ({o['why']}).")
    else:
        ci = "n/a" if not o["ci95"] else f"{100 * o['ci95'][0]:.1f}% to {100 * o['ci95'][1]:.1f}%"
        L += [f"Ordinal model: {o['model']}; {o['picks']} picks on {o['pairs']} pairs; scores -2..2: "
              + ", ".join(f"{k}: {v}" for k, v in o["counts"].items()) + ".",
              f"P(C2 preferred | not tied) = {100 * o['p_c2_preferred_untied']:.1f}% (95% {ci}); shift beta = {o['beta']:.3f}"
              + (f" (SE {o['se_beta']:.3f})" if o["se_beta"] else "") + "."]
        if o["sigma_pair"] is not None:
            L.append(f"Pair SD sigma = {o['sigma_pair']:.3f}.")
        if o["note"]:
            L.append(f"Note: {o['note']}.")
    L.append("")
    if not b["estimable"]:
        L.append(f"Bradley-Terry check: not estimable ({b['why']}).")
    else:
        ci = "n/a" if not b["ci95"] else f"{100 * b['ci95'][0]:.1f}% to {100 * b['ci95'][1]:.1f}%"
        L.append(f"Bradley-Terry check ({b['untied']} untied picks, with a position term): P(C2 preferred) = "
                 f"{100 * b['p_c2_preferred']:.1f}% (95% {ci}); P(left wins | equal builds) = {100 * b['p_left_wins_equal_builds']:.1f}%.")
        if b["note"]:
            L.append(f"Note: {b['note']}.")
    return "\n".join(L) + "\n"


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if not argv or argv[0].startswith("-"):
        sys.exit(__doc__)
    contrast = argv[argv.index("--contrast") + 1] if "--contrast" in argv else "C2 vs C1"
    rows = load(Path(argv[0]), contrast, "--all-raters" in argv)
    o, b = ordinal_fit(rows), bt_fit(rows)
    print(json.dumps({"contrast": contrast, "label": "EXPLORATORY", "ordinal": o, "bradley_terry": b}, indent=1)
          if "--json" in argv else render(contrast, o, b))


if __name__ == "__main__":
    main()
