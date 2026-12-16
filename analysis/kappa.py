"""Cohen's kappa: agreement corrected for chance (the judge-results review: raw agreement at a ceiling is near chance).

kappa = (p_observed - p_chance) / (1 - p_chance), where p_chance comes from each rater's own marginal rates.
Pairs with None on either side are dropped. Returns None when kappa is undefined (fewer than 2 items, or both raters
used a single category, so chance agreement is 1).
"""
from collections import Counter


def cohen_kappa(a: list, b: list):
    pairs = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    n = len(pairs)
    if n < 2:
        return None
    po = sum(x == y for x, y in pairs) / n
    ca, cb = Counter(x for x, _ in pairs), Counter(y for _, y in pairs)
    pe = sum(ca[k] * cb[k] for k in set(ca) | set(cb)) / (n * n)
    if pe >= 1:
        return None
    return (po - pe) / (1 - pe)
