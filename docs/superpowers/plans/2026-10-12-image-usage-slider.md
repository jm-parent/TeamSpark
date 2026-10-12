# Image Usage Slider Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persisted 0–100 slider that guides how often Brag favors images in video scenes.

**Architecture:** Keep `imageUsage` in the existing browser draft and form submission, validate and persist it with the server brief, then include a qualitative instruction in the existing Brag prompt. Use 50 as the backward-compatible balanced default; low and high values guide image preference without setting a scene quota.

**Tech Stack:** React, TypeScript, Node.js ES modules, `node:test`, Vite.

## Global Constraints

- The slider concerns all images in scenes (captures, photos and illustrations), not only uploaded captures.
- The slider is a relative preference from 0 to 100, with 50 as the default; it does not promise a percentage of scenes or require an image in every scene.
- The server accepts only integer values from 0 to 100 and uses 50 when the value is absent.
- Preserve existing behavior when no image-usage preference is supplied.

---

### Task 1: Add image usage control to video generation

**Files:**
- Modify: `apps/studio/web/src/draft.ts`
- Modify: `apps/studio/web/src/NewJob.tsx`
- Modify: `apps/studio/server/brief.mjs`
- Test: `apps/studio/server/brief.test.mjs`
- Modify: `apps/studio/server/worker.mjs`

**Interfaces:**
- Browser draft: add `imageUsage: number`, defaulting to `50`.
- Submitted form field: `imageUsage`, an integer string from `0` to `100`.
- Parsed server brief and `studio-brief.json`: `imageUsage: number`, defaulting to `50`.
- Brag prompt: include the number and explain that low values reduce image use, 50 is balanced, and high values favor relevant images; do not set an exact scene count.

- [ ] **Step 1: Add failing server tests**

In `apps/studio/server/brief.test.mjs`, extend the required-fields test to assert that an absent `imageUsage` yields `50`; add a test that accepts `0` and `100` but throws for `-1`, `101`, and `50.5`; and extend the workspace persistence test to submit `imageUsage: '75'` and assert `studioBrief.imageUsage === 75`.

- [ ] **Step 2: Run the focused test and confirm the new assertions fail**

Run from the repository root:

```powershell
node --test apps/studio/server/brief.test.mjs
```

Expected: the new default, validation, and persistence assertions fail because `parseBrief` and `writeWorkspace` do not yet handle `imageUsage`.

- [ ] **Step 3: Implement server validation and persistence**

In `apps/studio/server/brief.mjs`, parse a missing or empty `fields.imageUsage` as `50`; otherwise convert it to a number and throw a user-visible French `Error` unless it is an integer from `0` through `100`. Return it in `brief`, and include it in the object written to `studio-brief.json`.

- [ ] **Step 4: Run the focused server test and confirm it passes**

Run:

```powershell
node --test apps/studio/server/brief.test.mjs
```

Expected: all tests in `brief.test.mjs` pass, including the default, bounds, and JSON persistence checks.

- [ ] **Step 5: Add the slider to the draft, form, and recap**

In `apps/studio/web/src/draft.ts`, add `imageUsage: number` to `Draft` and set `EMPTY.imageUsage` to `50`. In `NewJob.tsx`, add an optional `imageUsage?: number` to the saved brief type and restore it with `b.imageUsage ?? 50`; submit it as the `imageUsage` form field; add an accessible native range input (`min={0}`, `max={100}`, `step={1}`) to the “Style & durée” section with “Moins d’images” and “Plus d’images” guidance and the current value; and show the value in the “Style & durée” recap. State in the helper text that the value guides preference rather than setting an exact scene quota.

- [ ] **Step 6: Pass the preference to Brag**

In `apps/studio/server/worker.mjs`, add a line to `sparkPrompt()` that gives Brag the saved image-usage value (falling back to `50` for an older brief), describes low/50/high as lower/balanced/higher image preference, and says to use images only when relevant rather than forcing an image into every scene.

- [ ] **Step 7: Verify server tests and Studio build**

Run:

```powershell
node --test apps/studio/server/brief.test.mjs
npm run studio:build
```

Expected: both commands exit successfully; the server checks cover the default, invalid inputs, boundaries, and persistence, and the build type-checks the draft, saved-input restoration, form submission, and recap.

- [ ] **Step 8: Commit the feature**

```powershell
git add apps/studio/web/src/draft.ts apps/studio/web/src/NewJob.tsx apps/studio/server/brief.mjs apps/studio/server/brief.test.mjs apps/studio/server/worker.mjs
git commit -m "feat(studio): control image usage in video scenes" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```
