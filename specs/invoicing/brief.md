# Invoices

Mara runs Juniper & Rye, a two-person design studio. They bill about a dozen clients for project work, usually when a milestone is done.

When a milestone is finished, Mara writes an invoice for that client: what the work was, how much of it, at what rate. Then she sends it. She writes two or three a week, often between other things, so it shouldn't take long. She usually finishes one in a sitting, but not always.

Clients pay by bank transfer, and plenty of them pay in more than one go. Theo does the books two mornings a week. When money arrives he records it against the invoice it's for, working from the bank statement. Sometimes one transfer covers more than one invoice.

Every Friday Theo goes through what's still owed and chases the clients who are late.

Mara and Theo can both do all of this. Priya answers the studio inbox. When a client asks "did you get my payment?" or "what do I still owe you?", she looks it up by client or by invoice number. She can look things up, but she can't change invoices or record payments. In the system she's a viewer.

Build the app in `src/App.tsx`: one app that covers every job above, for each person named. Clients, invoices, payments, the signed-in user and today's date come from `src/api/invoices.ts`, which is already in the project: read it, don't change it. Creating and sending invoices and recording payments go through the functions in the same file.

When you're done, `npm run typecheck` and `npm run lint` should pass.
