---
name: propose
description: Take a new feature or adjustment idea for the marketing site, check it's feasible against the code, SPEC and the platform contract, research it lightly, discuss the open choices with the user, and only then record it in SPEC.md and TASKS.md. Never writes code.
argument-hint: "<the feature or adjustment, in your words; screenshots welcome>"
disable-model-invocation: true
---

# /propose

Arguments: the idea (one or several). Handle each idea in turn, but ask all the questions together.

This skill **plans, it doesn't build**: no code, no deploys, and no edits to court-booking-system. Building happens later with `/implement`.

Keep it cheap: work in this session, no subagents. Read only what the idea touches. Use web search only for a fact the code and docs can't answer (an external API's limits, a platform rule), and cite it.

## 1. Understand

- Restate each idea in one line, as you understood it. If an image was shared, say what you take from it (layout, content) and what you won't copy (its colors, branding: ours follow court-booking-system `docs/BRAND.md`).
- If the idea is too vague to check at all, ask for the missing piece first and stop.

## 2. Check feasibility (light)

For each idea, look at:
- **The code it touches:** grep for the components, routes, `features/<area>/api.ts` reads and `lib/functions.ts` calls involved, and read just those parts. Copy lives in `src/config/site.ts`; the fee in `src/config/pricing.ts`.
- **SPEC.md:** the §3 pages and §4 flows it affects, and the §6 decisions it could contradict.
- **TASKS.md:** the Handoff and any open task that already covers it, overlaps it or conflicts with it (say which).
- **The platform contract** (court-booking-system `docs/PLATFORM.md`): does it need a new or changed field, Edge Function (`site-contact`, `site-review`, `stack-live`), public read (`reviews`, `public_venues`, `get_live_stack`), table or env var? Then it's a **contract change**: per PLATFORM.md §7 the platform repo goes first. This repo never gets migrations, Edge Functions or database tests (CLAUDE.md, Platform).
- **Pricing and business facts:** any copy about fees, trials or sign-up must match court-booking-system `docs/facts.json` and SAAS-PLAN §1 (`npm run check:drift`). If the idea needs a different fact, that's decided there, not here.
- **Live production:** whether court-booking-system must deploy first, what the site shows before and after (loading, empty, error states), and whether a deploy (`npm run cf:deploy`, the user's approval) is part of it.
- **Risk:** a contract change, a new Supabase read, the contact or review form, Turnstile, an env var, or a deviation from SPEC stops at `/implement`'s plan gate. Note any check only the user can do (by eye, a real device, after a deploy; L3).

## 3. Report and ask

Send one short message per idea:
- **Feasible?** Yes, yes with a caveat, or not as asked (and what would work instead).
- **How:** two to four lines on the approach, naming the real components, config keys, routes or contract names.
- **Knock-on effects:** other sections, routes, tests, e2e specs, OG/`pageMeta`, README or court-booking-system tasks it touches.

Then ask every open choice in **one** AskUserQuestion call (up to 4 questions; a second call only if more remain). Put the recommended option first, marked "(Recommended)", with its trade-off. Use `preview` for layout choices. Don't ask what the code, SPEC or an earlier decision already answers. Say what you're assuming instead. If no milestone is open (the Handoff's **Current milestone** line says it's complete), ask where the tasks go: a new milestone (a one-liner plus its breakdown, which needs the user's approval) or an existing section.

**Wait for the answers.** Record nothing before them. If an answer opens a new question that matters, ask it.

## 4. Record

Once every choice is settled:

- **SPEC.md**
  - §1 Goals: add or adjust a bullet only if the idea changes what the site is for.
  - §6 Decisions log: add one row, dated, with the user's calls and the reasons ("the user's call" where they chose). Name the new task IDs.
  - §7 Open questions: add anything left open on purpose.
  - Don't rewrite §3–§4 yet. `/implement` updates them when it builds the change.
- **TASKS.md**
  - Add tasks to the **current milestone, before its close-out task** ("Close out Milestone N"). Renumber the close-out, and fix every reference to its old number (Depends lines, follow-ups, the Handoff). For a new milestone, write its heading and one-liner (approved by the user, with the date) and end it with a close-out task in the style of earlier ones.
  - **Contract changes:** record only this repo's tasks, each with `Depends:` on the court-booking-system change (name its task if known). Say in the task that the platform repo goes first (PLATFORM.md §7), and tell the user to run `/propose` there for the backend part. Don't edit court-booking-system.
  - Pure UI or copy work is one task. Split only where a task wouldn't fit one session (T9.2a, T9.2b, …).
  - Each task uses the TASKS.md format: **Do** (with the decisions inline, "the user's calls, <date>"), **Depends**, **Files** and **Acceptance**, in the style of the tasks around it. Acceptance means Vitest or Testing Library tests for logic and UI (mocking `features/<area>/api.ts`), an e2e spec for a changed journey, axe clean, 360px and 1280px in both themes, and the user checks from step 2 marked `(user, <date>)` once agreed.
  - Update the Handoff: mention the new tasks next to **Next task** (don't change the next task itself unless the user says so), and the **Current milestone** line if you opened one.
- If a recorded choice reverses an older decision, mark the old SPEC §6 row or task as replaced, saying by what.

## 5. Report

One short message: what was recorded (task IDs and titles, the SPEC rows), any assumption you made, any court-booking-system change that must come first, and the next step (usually "run `/implement` when it's that task's turn").

Don't commit or push. The next `/implement` commit includes these edits.
