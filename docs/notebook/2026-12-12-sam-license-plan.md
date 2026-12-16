# 2026-12-12: Plan for the Sam Rose license

Phil emailed Sam Rose asking for a license (MIT preferred), his raw results and transcripts, and whether he has started an LLM grader.

**Working assumption: he grants it, and we fork.** If he declines or doesn't reply, we rebuild the runner ourselves.

So both paths cost the same, our own code (conditions, systems, specs, isolation, screenshots, scoring, judging) lives in our own directories and talks to the runner through a small interface. If we rebuild, only the runner core changes. **No code from his repo is copied in until a license exists.** Reading it to plan is fine.
