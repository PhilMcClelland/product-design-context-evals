# Requirements: Larder & Loom stock

1. Each product row shows: name, SKU, shop-floor count, back-room count, total on hand with its state word, reorder point. The name identifies the product at a glance. Supplier and category are also available.
2. Staff don't need unit cost on the shop floor.
3. A product is in stock when its total is above its reorder point.
4. A product is low when its total is at or below its reorder point and above zero.
5. A product is out when its total is zero.
6. A product with status "discontinued" is discontinued. It may still have stock.
7. Counts are whole numbers, zero or more.
8. Discontinued products are not reordered. They are still counted. Set them apart from active products.
9. A count needs confirming when it is more than 3× or less than a third of the current figure for that location, and differs from it by at least 10. A count up from zero never needs confirming.
10. Suggested order quantity = 2 × reorder point − total on hand.
11. Show up to 60 rows on one screen, without paging.
12. Each reorder line shows name, total on hand, reorder point and suggested quantity.
13. Do not build a detail page or a modal for a single product.
14. Managers and staff count and save. Viewers only look things up.
15. Show the supplier's lead time in the reorder list.
16. Each supplier group in the reorder list shows the supplier's name, lead time in days, and number of lines.
17. A count goes through: untouched → entered → needs confirming → confirmed → saved.
18. Save the whole count with one save, not one per row.
19. Before saving, show a review of what will change, in which counts that need confirming are confirmed.
20. The product list has no editing when not counting.
21. Search by name or SKU narrows the results as the user types.
22. Do not use a card per product.
23. When counting, enter counts inline in each product's row, for both locations.
24. When counting, keep the same density as the product list.
25. Show the current on-hand figure for each location beside its count input.
26. Tab and Enter move through the count inputs in order: shop floor, then back room, down the list.
27. Do not save per row. Do not open a modal per product.
28. In the review, the user can only confirm or correct each flagged count.
29. The review shows only what will change: flagged counts first, each as before → after, and how many products will update in total.
30. The reorder list has no editing.
31. The reorder list contains products at or below their reorder point, grouped by supplier. Discontinued products are excluded.
32. Order supplier groups by lead time, longest first.
33. Reorder lines use the same presentation as product rows.
34. Show state with a word, or an icon with a text label, never by colour alone.
35. Use colour, containers and icons only for status, controls, structure, identifying a product, or content.
36. Group with space first, then a line; use a container only around something the person acts on as one thing.
37. Align numeric columns on one baseline, with right-aligned numbers.
38. Place the shop-floor and back-room counts in adjacent columns under one "On hand" header, with the total after them.
39. In the reorder list, each supplier group is a label row followed by its lines, separated by space or a rule. Do not use a card per supplier.
40. After a save, acknowledge it in place. Nothing animates on load.
41. Show the total on hand as a right-aligned number, followed by the word "low", "out" or "discontinued" when it applies, in the system's status style. Show no word for in-stock products.
42. Show the reorder point in its own column.
43. Use the component in `src/canonical/StockLevel.tsx` wherever a product's total on hand is shown: product rows and reorder lines.
44. Do not show the state word inside the count inputs.
45. Use `StockLevelHeader` from the same file as the header of that column, so the label sits over the numbers.
