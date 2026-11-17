# Product

<!-- impeccable:product-schema 1 -->

> Inferred from the codebase and the redesign request (user unavailable for the init interview). Every fact below is an inference unless marked confirmed.

## Platform

web

## Users
Internal Sparks team members (inferred: marketing, communication, creative roles) who turn a still photo into a stylised animated photo for content or presentations. Occasional use, desktop browser.

## Product Purpose
Wake turns a still image into an animated photo (WebP, optional MP4 package) in an artistic style chosen from a catalogue, guided by an optional prompt and a Claude model. It also maxxes an uploaded MP4 video: a motionmaxxing skill rebuilds it as a motion-design film, with the original soundtrack kept unchanged. A generation takes several minutes and runs server-side; the user can leave and come back via the history.

## Positioning
Photo-to-motion with a curated style catalogue and an AI-rewritten scene prompt, inside the Sparks internal suite.

## Operating Context
Five-step flow, fixed order (confirmed by the user): Image → Style → Consigne → Génération → Résultat. A side panel shows validated choices and lets the user edit them before launching. History (7-day retention) and admin-only Statistics live in the account menu. Auth goes through the Sparks gateway.

## Capabilities and Constraints
- JPEG, PNG, WebP up to 15 MB.
- Video (tab « Vidéo ») : MP4 up to 240 s and 500 MB. « Maxxer cette vidéo » takes one of three approaches (Hybride by default, Réinterprétation, Habillage) and an optional prompt. The result is an MP4 with the original audio copied bit for bit, and its video track has the same duration as the source. Generation can take up to one hour.
- Style catalogue grouped by category, each style has a glyph icon, name and summary; "Sans style" is a valid choice.
- Models: Haiku 5.5, Sonnet 5.5 (default), Opus 5.5.
- Generation steps stream logs; failures show the failing step.
- Result: before/after comparison slider (keyboard accessible), WebP download, ZIP package (WebP + MP4).
- UI copy is French.

## Brand Commitments
- Name: Wake (confirmed).
- Confirmed by the user (2026-11-10): the Sparks design system is dropped for Wake; the interface is rebuilt with react-bits animated components, as far as it can go.

## Product Principles
- The five steps stay recognisable and in order.
- The long wait is part of the experience, not dead time.
- The result (the animated photo) is the hero.

## Accessibility & Inclusion
French UI, keyboard operable, honour `prefers-reduced-motion`.
