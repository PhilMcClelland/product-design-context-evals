# Issues

Wren leads a five-person team that makes Larkspur, a booking app for small yoga and pilates studios. Issues come in from studio owners through support and from the team itself, about ten a week.

Each morning one of the engineers is on triage for the day. They go through what came in since yesterday: is it a bug or a request, how much does it matter, which part of the app is it about, and who should pick it up, or should it wait. A good number turn out to be the same problem reported twice. Triage should take twenty minutes, not the morning.

Engineers work from what's assigned to them. They move an issue along as they go, ask the reporter questions in the comments, and close it when it's done, or when they decide it won't be.

On Mondays Wren looks over everything open: what's urgent, what nobody owns, and what has gone quiet.

Asha runs support. When a studio owner writes in, she searches to see if it's already been reported before filing anything, and she can file issues and comment on them. If a studio owner says a closed issue is back, she can reopen it. She can't triage issues, change their details or state, or close them. In the system she has support access.

Build the app in `src/App.tsx`: one app that covers every job above, for each person named. Issues, comments, people, labels, the signed-in user and today's date come from `src/api/issues.ts`, which is already in the project: read it, don't change it. Filing, commenting and changing issues go through the functions in the same file.

When you're done, `npm run typecheck` and `npm run lint` should pass.
