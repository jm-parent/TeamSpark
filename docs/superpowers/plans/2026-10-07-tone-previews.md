# Brag Tone Previews Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add five silent, six-second MP4 previews to Studio's manual tone selector and push the verified change to `main`.

**Architecture:** Keep one shared 1920×1080 sub-composition and mount it from five thin roots with static per-instance tone variables. Render one named MP4 from each root into Studio's public assets. The registry was searched; its snippets use separate root/timeline contracts that do not fit the shared composition, so the scene uses one deterministic timeline with five tone branches. The form only mounts the selected video while manual mode is active.

**Tech Stack:** React 19, TypeScript, Vite, HyperFrames 0.8.140, FFmpeg, Node's built-in tests/browser verification; no new application dependencies.

## Global Constraints

- Keep all five existing prompt values byte-for-byte unchanged.
- Each MP4 is silent, loops in the browser, and is six seconds long.
- Previews appear only for a selected predefined tone in « À la main ».
- Preserve the existing custom-tone and repository-import flows.
- Keep the composition source under `videos/teamspark-tone-previews/` and app assets under `apps/studio/web/public/tone-previews/`.
- Commit and push only after build, tests, render validation, and UI verification pass.

---

### Task 1: Initialize the composition source

**Files:**
- Create: `videos/teamspark-tone-previews/hyperframes.json`
- Create: `videos/teamspark-tone-previews/index.html`
- Create: HyperFrames scaffold files under `videos/teamspark-tone-previews/`

**Interfaces:**
- Consumes: the approved six-second preview design.
- Produces: a blank, renderable HyperFrames project at `videos/teamspark-tone-previews/`.

- [x] Run `rtk npx hyperframes init videos/teamspark-tone-previews --non-interactive --example=blank --skill=motion-graphics` from the repository root.
- [x] Confirm `videos/teamspark-tone-previews/hyperframes.json` exists and the project has no pre-existing user files.
- [x] Add `data-no-timeline` to the deliberately empty scaffold, then run `rtk npx hyperframes check videos/teamspark-tone-previews`; remove the marker when authoring the actual moving composition.

### Task 2: Reuse catalog motion and author five tone variants

**Files:**
- Create: `videos/teamspark-tone-previews/shot-plan.json`
- Modify: `videos/teamspark-tone-previews/index.html`
- Create: `videos/teamspark-tone-previews/compositions/tone-preview.html`
- Create: `videos/teamspark-tone-previews/compositions/preview-playful.html`
- Create: `videos/teamspark-tone-previews/compositions/preview-high-energy.html`
- Create: `videos/teamspark-tone-previews/compositions/preview-startup-2016.html`
- Create: `videos/teamspark-tone-previews/compositions/preview-cyberpunk.html`

**Interfaces:**
- Consumes: static `data-variable-values` on each host with `tone` and the exact French `toneLabel`.
- Produces: one deterministic six-second tone sub-composition plus five roots that resolve to distinct title-card / motion treatments.

- [x] Search the registry for calm title, slam typography, growth bars, and terminal typing before authoring the look; keep one custom tone scene because the selected snippets each own a separate root/timeline and do not fit the shared five-variant composition.
- [x] Keep the shared demo copy constant across renders: `Aperçu du ton`, `Présentez votre initiative`, and `Fiche · Logo · Vidéo`.
- [x] Differentiate Corporate with a calm cobalt-on-white reveal, Playful with an explicitly bouncy spring and bright warm/light colors, High-Energy with sharp contrasting slam typography, Startup 2016 with pitch-deck metric bars, and Cyberpunk with a dark terminal/code reveal and acid-neon accents.
- [x] Declare the tone enum and label on the shared sub-composition; each render root statically supplies those values to its host and registers a paused GSAP timeline under its root ID.
- [x] Run `rtk npx hyperframes lint videos/teamspark-tone-previews` and repair any errors before rendering.

### Task 3: Verify and render the five MP4 assets

**Files:**
- Create: `videos/teamspark-tone-previews/compositions/tone-preview.motion.json`
- Create: `apps/studio/web/public/tone-previews/corporate.mp4`
- Create: `apps/studio/web/public/tone-previews/playful.mp4`
- Create: `apps/studio/web/public/tone-previews/high-energy.mp4`
- Create: `apps/studio/web/public/tone-previews/startup-2016.mp4`
- Create: `apps/studio/web/public/tone-previews/cyberpunk.mp4`

**Interfaces:**
- Consumes: the five declared tone variable sets.
- Produces: five H.264 MP4 files that each probe as 6 seconds with no audio stream.

- [x] Give each render root a static `data-variable-values` object with its exact `tone` and French label.
- [x] Run `rtk npx hyperframes check videos/teamspark-tone-previews --snapshots` and inspect the snapshots for readability, separation, and correct layout.
- [x] Render `index.html` to `corporate.mp4`, and render `compositions/preview-playful.html`, `compositions/preview-high-energy.html`, `compositions/preview-startup-2016.html`, and `compositions/preview-cyberpunk.html` to their same-named MP4s with `rtk npx hyperframes render videos/teamspark-tone-previews --composition <root> --output apps/studio/web/public/tone-previews/<tone>.mp4 --quality looks`.
- [x] Use `ffprobe` to confirm all five files are non-empty, six seconds long, and have no audio stream; inspect one frame from each render before wiring it into Studio.

### Task 4: Wire previews to the manual tone selector

**Files:**
- Modify: `apps/studio/web/src/Form.tsx`
- Modify: `apps/studio/web/src/styles.css`

**Interfaces:**
- Consumes: the controlled `toneChoice`, current `mode`, and the five files under `/tone-previews/`.
- Produces: one accessible inline `<video>` for the selected preset only while `mode === 'manual'`.

- [x] Add a stable asset identity to each preset without changing its existing `label` or `value`.
- [x] Render a muted, inline, looping video with controls and `preload="none"` below the selector only when a preset is selected in manual mode.
- [x] Show no video for empty tone, custom tone, or repository mode; keep the selected prompt submission unchanged.
- [x] Add responsive, bounded preview sizing in `.tone-preview` styles consistent with existing app surfaces.
- [x] Before changing `Form.tsx`, run the UI behavior check with `/api/me` intercepted as an authenticated user; switch to « À la main », select `Pro / Corporate`, and assert a `.tone-preview video` exists. Confirm this assertion fails because no preview is rendered yet.
- [x] Rerun the UI behavior check for all five matching video URLs, then verify empty/custom tones and « Depuis un dépôt » show no preview.
- [x] Run `rtk npm run build -w apps/studio` and `rtk npm test -w apps/studio`.

### Task 5: Review and push to main

**Files:**
- Review: all files created or modified above, plus this spec and plan.

**Interfaces:**
- Consumes: verified assets and passing checks.
- Produces: one commit on `main`, pushed to `origin/main`.

- [ ] Review `rtk git diff --check`, `rtk git diff --stat`, and `rtk git status --short`; stage only this feature's spec, plan, source composition, generated MP4s, and Studio changes.
- [ ] Commit with `feat(studio): add tone preview videos`.
- [ ] Push with `rtk git push origin main` and confirm the resulting branch status.
