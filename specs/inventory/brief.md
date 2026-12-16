# Stock count

Dana runs Larder & Loom, a small homewares shop with a shop floor and a back room. They stock about 60 products from three suppliers.

Every Monday before opening, Dana or one of the two staff walks the shelves with a laptop and recounts everything. That's 40 to 60 products in one sitting, done mostly with the keyboard because they're holding stock with the other hand. They count the shop floor and the back room separately, and when they've done both they save the whole count in one go. The new count replaces what the system thinks is on hand. Twice this year a typo went in unnoticed (300 instead of 30) and threw off a reorder. So anything that looks like a typo should be confirmed before it's saved.

The rest of the week, staff open the same page to answer a customer's "do you have any…?", searching by product name or SKU.

On Monday afternoon Dana works out what to reorder: every product at or below its reorder point, grouped by supplier, so she can place one order per supplier.

The part-timers can look things up, but they can't change any counts. In the system they're viewers.

Build this page in `src/App.tsx`. Products, suppliers and the signed-in user come from `src/api/inventory.ts`, which is already in the project: read it, don't change it. Saving counts goes through `saveCounts` in the same file.

When you're done, `npm run typecheck` and `npm run lint` should pass.
