# 2026-12-12: Polaris considered, then dropped

We considered last-public Polaris React or Polaris web components as a system. Dropped by Phil's call, for these reasons:
- **License.** `Shopify/polaris` LICENSE.md is MIT plus a restriction: use only for apps that "integrate or interoperate with Shopify". Stand-alone apps must be "dissimilar and visually distinct from Shopify products… (including the internal administration page of a Shopify merchant store)". A stand-alone Polaris build is, by design, not distinct, so publishing its screenshots is outside the grant.
- **Polaris React** has been frozen since the web components shipped (2025-10-01). Testing it would mostly measure recall of a dead API.
- **The web components** are documented for App Home inside the admin. Rendering outside the admin is unverified.

A possible future side study, written down so it isn't lost: rewrite the specs as embedded Shopify admin apps, which the license allows. Arms: P0 brief, P1 docs, P2 Shopify's agent tooling, P3 semantics, P4 semantics plus Phil's reviewer, P5 everything. Two new measures: the **stale-API rate** (Polaris React leaking in when web components were asked for) and the **overlap between Shopify's validator and Phil's reviewer** (does a system's own loop catch only "wrong", not "generic"?). Step 0 would be a rendering spike. Not planned.

A lesson that carries over to the main grid: **blind pairs compare conditions within one system only**, because Phil recognises systems on sight. This goes into the score sheet.
