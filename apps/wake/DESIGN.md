# Design

> Recorded from the shipped Wake front end (2026-11-10). This is the default "React Bits" interface. The previous Sparks/Magellan interface is kept in `web/src/classic/` and selected with the header switch ("Classic Magellan").

## World: the projection booth
Wake wakes a still photo up, so the interface is the booth where a film starts: booth black, a warm tungsten beam from above, film grain, and leader countdown marks. The world lends type, palette, density and one signature move; navigation and controls stay standard web controls.

## Palette
| Token | Value | Role |
|---|---|---|
| `--booth` | `#0c0a09` | Page ground |
| `--plate` / `--plate-2` / `--plate-3` | `#16120f` / `#1f1915` / `#2a221c` | Surfaces, raised surfaces, wells |
| `--bone` | `#efe7da` | Text |
| `--muted` / `--faint` | `#b0a597` / `#7d7368` | Secondary text / placeholders |
| `--beam` | `#ffb547` | Accent: primary actions, selection, progress, focus |
| `--cue` | `#ff6a45` | Errors, destructive actions, the cue mark |

## Type
- Display: Big Shoulders Display (variable), headings and big numerals.
- Body: Instrument Sans (variable).
- Data: JetBrains Mono (variable), only for logs, durations, file sizes.
All three are self-hosted with `@fontsource-variable`.

## Signature move
The Génération step is an Academy leader: a circular sweep (`--sweep` on a conic gradient) turns once per second around the number of remaining steps. A cue mark (two quick flashes, top right of the stage) marks each step change; the result screen switches on like a projector lamp.

## Motion and components
react-bits components are vendored in `web/src/bits/` (TS + Tailwind) and themed through their CSS variables:
- Background: LightRays (projector beam, intensity follows the step), Noise (grain, dust, scratches).
- Flow: Stepper driven by the phase, SplitText titles, ElectricBorder drop zone, TiltedCard preview, SpotlightCard style and history cards, DecryptedText, CountUp, AnimatedList step reel, StarBorder + Magnet generate button, MagicBento stats, AnimatedContent stagger, ShinyText logo.
- Every component honours `prefers-reduced-motion`; the stylesheet also collapses CSS animations.

## Layout
Top bar (brand, Créer / Historique / Statistiques tabs, account), page head, then the stepper stage with a sticky "Vos choix" panel on the right. Below 960px the panel moves under the stage.
