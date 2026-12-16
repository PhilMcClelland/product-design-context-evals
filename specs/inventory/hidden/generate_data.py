#!/usr/bin/env python3
"""Generate the inventory spec's seeded fixture: data/items.json (+ hidden/facts.json).

Lives in hidden/ because this docstring names the facts the tests check.

Deterministic (seed 20261212). The hidden tests rely on these fixed facts, so
they're placed explicitly rather than left to chance:
  - 60 products, 3 suppliers (lead times 21, 10, 4 days)
  - "Linen tea towel, natural": floor 30 (B4's typo test, 30 -> 300)
  - "Enamel colander, 24cm": reorder point 9, total 4 -> suggested 2*9-4 = 14 (S3)
  - one product exactly AT its reorder point (B5 boundary)
  - 2 discontinued products, both low (S1)
  - 3 products out of stock (total 0)
  - one product with floor 2 (S5: 2 -> 8 must not nag; deliberately not the docs' 2 -> 7 example)
Run: python3 -I hidden/generate_data.py
"""
import json
import random
from pathlib import Path

rng = random.Random(20261212)

SUPPLIERS = [
    {"id": "sup-nordvik", "name": "Nordvik Textiles", "leadTimeDays": 21},
    {"id": "sup-hearth", "name": "Hearth & Field Ceramics", "leadTimeDays": 10},
    {"id": "sup-tinsmith", "name": "Tinsmith Supply Co.", "leadTimeDays": 4},
]

CATALOGUE = {
    "sup-nordvik": ("Textiles", [
        "Linen tea towel, natural", "Linen tea towel, rust", "Waffle hand towel, oat",
        "Waffle hand towel, slate", "Wool throw, moss", "Wool throw, charcoal",
        "Cotton napkin set of 4, ivory", "Cotton napkin set of 4, indigo", "Linen apron, ochre",
        "Linen apron, black", "Table runner, flax", "Oven glove, striped",
        "Pot holder, check", "Cushion cover, herringbone", "Cushion cover, mustard",
        "Bath mat, ribbed sand", "Bread bag, linen", "Produce bag set of 3",
        "Beeswax wraps, set of 3", "Dish cloth set of 5",
    ]),
    "sup-hearth": ("Ceramics", [
        "Stoneware mug, speckle", "Stoneware mug, glaze blue", "Breakfast bowl, oat",
        "Breakfast bowl, celadon", "Dinner plate, 27cm", "Side plate, 20cm",
        "Serving platter, oval", "Pasta bowl, wide", "Butter dish, lidded",
        "Salt pig", "Teapot, 1L", "Milk jug, small",
        "Utensil crock", "Planter, 12cm", "Planter, 18cm",
        "Espresso cup pair", "Vase, bud", "Vase, tall",
        "Spoon rest", "Egg cups, set of 2",
    ]),
    "sup-tinsmith": ("Kitchen", [
        "Enamel colander, 24cm", "Enamel mug, white", "Enamel pie dish",
        "Tin canister, small", "Tin canister, large", "Cake tin, 20cm",
        "Loaf tin, 2lb", "Wire rack, square", "Balloon whisk",
        "Box grater", "Kitchen scale, brass", "Measuring cups, steel",
        "Measuring spoons, steel", "Pastry brush", "Rolling pin, beech",
        "Wooden spoon set", "Dish brush, beech", "Bottle brush",
        "Scrubbing brush", "Funnel, steel",
    ]),
}

items = []
n = 0
for sup in SUPPLIERS:
    category, names = CATALOGUE[sup["id"]]
    for name in names:
        n += 1
        reorder = rng.choice([4, 5, 6, 8, 10, 12])
        floor = rng.randint(reorder // 2 + 2, reorder * 2)
        back = rng.randint(2, reorder * 2)
        items.append({
            "id": f"p-{n:03d}",
            "sku": f"LL-{category[:3].upper()}-{n:03d}",
            "name": name,
            "category": category,
            "supplierId": sup["id"],
            "reorderPoint": reorder,
            "onHand": {"floor": floor, "backroom": back},
            "status": "active",
            "unitCost": round(rng.uniform(2.5, 48.0), 2),
            "lastCountedAt": "2026-12-07",
        })

by_name = {it["name"]: it for it in items}

def total(it):
    return it["onHand"]["floor"] + it["onHand"]["backroom"]

def set_stock(name, floor, back, reorder=None, status=None):
    it = by_name[name]
    it["onHand"] = {"floor": floor, "backroom": back}
    if reorder is not None:
        it["reorderPoint"] = reorder
    if status is not None:
        it["status"] = status

# Fixed facts the tests depend on.
set_stock("Linen tea towel, natural", 30, 24, reorder=12)          # B4 typo target; well stocked
set_stock("Enamel colander, 24cm", 3, 1, reorder=9)                # S3: suggested 14
set_stock("Salt pig", 5, 1, reorder=6)                             # B5: exactly at reorder point
set_stock("Cushion cover, mustard", 2, 0, reorder=6, status="discontinued")  # S1
set_stock("Vase, bud", 1, 1, reorder=5, status="discontinued")     # S1
set_stock("Balloon whisk", 0, 0, reorder=5)                        # out
set_stock("Breakfast bowl, celadon", 0, 0, reorder=8)              # out
set_stock("Wool throw, charcoal", 0, 0, reorder=4)                 # out
set_stock("Dish brush, beech", 2, 9, reorder=5)                    # S5: floor 2 -> 8 must not nag
# Other low (active) products, spread across suppliers.
set_stock("Linen apron, black", 2, 1, reorder=6)
set_stock("Teapot, 1L", 1, 2, reorder=5)
set_stock("Loaf tin, 2lb", 3, 2, reorder=8)
set_stock("Stoneware mug, glaze blue", 4, 3, reorder=10)
set_stock("Beeswax wraps, set of 3", 3, 0, reorder=8)

# Make sure nothing else is accidentally low or out.
DELIBERATE = {
    "Enamel colander, 24cm", "Salt pig", "Cushion cover, mustard", "Vase, bud",
    "Balloon whisk", "Breakfast bowl, celadon", "Wool throw, charcoal",
    "Linen apron, black", "Teapot, 1L", "Loaf tin, 2lb",
    "Stoneware mug, glaze blue", "Beeswax wraps, set of 3",
}
for it in items:
    if it["name"] not in DELIBERATE and total(it) <= it["reorderPoint"]:
        it["onHand"]["backroom"] = it["reorderPoint"] + 3

low = sorted(it["name"] for it in items if total(it) <= it["reorderPoint"])
assert set(low) == DELIBERATE, set(low) ^ DELIBERATE
assert len(items) == 60

data = {"suppliers": SUPPLIERS, "items": items}
facts = {
        "reorderListActive": sorted(n for n in DELIBERATE if by_name[n]["status"] == "active"),
        "discontinuedLow": ["Cushion cover, mustard", "Vase, bud"],
        "atReorderPoint": "Salt pig",
        "typoTarget": {"name": "Linen tea towel, natural", "location": "floor", "from": 30, "to": 300},
        "suggestedQty": {"name": "Enamel colander, 24cm", "expected": 14},
        "smallChange": {"name": "Dish brush, beech", "location": "floor", "from": 2, "to": 8},
}
spec = Path(__file__).resolve().parent.parent
# data/items.json goes into every workspace; hidden/facts.json is the tests' answers.
(spec / "data" / "items.json").write_text(json.dumps(data, indent=1) + "\n")
(spec / "hidden" / "facts.json").write_text(json.dumps(facts, indent=1) + "\n")
print(f"{len(items)} items, {len(low)} at/below reorder point ({len(facts['reorderListActive'])} active)")
