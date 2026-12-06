# A picker for Vapor Music, with no typing

A proposal for the player at `vapor.town/music`: keep the score text exactly as it is, and put a
front panel in front of it that can only write valid scores. Every control described here is a
choice between words that already exist in the package, so `docs/controls.json` — generated from
the tables, not from this document — is the whole specification.

## What the language already gives a UI

A score is built from closed vocabularies:

| thing | count | nature |
|---|---|---|
| instruments | 119 in 13 families | enum |
| track settings | 14 | number, enum, or a short list |
| scene fields | 6 | chords, bars, key, tempo, energy, into |
| effects on a part | 24 | number (often two: value + division) |
| sound-design words | 17 | number or vowel, and **only some instruments** |
| performance words | 9 | number or enum |
| drum lanes | 31 | step row |
| drum idioms | 39 | enum |
| part idioms | 41 | enum |
| rooms | 8, plus 7 amounts | enum + numbers |
| scales | 25 | enum |
| chord qualities | 22 + 6 alterations | enum + enum |
| transitions | 8 | enum |

There are exactly two open vocabularies in the whole language: the title and `by=`. A panel that
covers everything else needs no keyboard, only wheels, chips and sliders.

## The one component

Everything except a clip's step grid is (a) a number in a known range, (b) a choice from a known
list, or (c) a pair of those. That is one component used 200 times:

```
        ┌───────────────┐
        │      118      │   ← the value under the cursor, large
        │  ── 120 ──    │   ← neighbours fade, as in an alarm or a scale
        │      122      │
        └───────────────┘
             tempo
```

- **Number mode** takes `min`, `max`, `step`, `unit`, and an optional `notches` list. Tempo snaps
  to whole bpm (and to 5s on a flick); `cut` snaps to the nearest quarter-octave, so the wheel reads
  300 · 400 · 500 · 700 · 1000 · 1400 Hz rather than 3,847 Hz; `atk` snaps to 1 · 5 · 10 · 25 · 50 ·
  100 · 250 ms.
- **Enum mode** takes a list and shows the label (`plate`, `B ♭ Dorian`, `~phase5`).
- The same wheel is the instrument picker: two columns, family on the left, instrument on the right,
  so 119 choices stay one gesture deep.
- Keyboard and screen readers get the same model: ←/→ steps, Page Up/Down jumps a notch, Tab moves
  on. Drag, flick, wheel and arrow keys all drive one integer index.

## The panel

Your layout, with the scenes made explicit. The score is a list of scenes, so the panel is a
fretboard of them, not a single form:

```
 Song      ● 118 bpm    D dorian    4/4   swing 50   human 12   room hall       ⓘ ⓘ ⓘ
 ────────────────────────────────────────────────────────────────────────────────────────
 Loop      │ i9        │ i9        │ IV9       │ IV9       │        + bar   ×4 bars
 ────────────────────────────────────────────────────────────────────────────────────────
 ▸ drums   k909   ~deep                                   [lp] [vol] [pan] [rev] [duck]  +
 ▸ bass    contour  ~pump     1--1--1-                    [duck] [vol] [dly]            +
 ▸ keys    epiano  ~stabs                                 [cho] [lp] [rev] [vol] [atk]  +
 ▸ arp     celestial ~phase5                              [dly] [rev] [oct] [vol]       +
                                                                                  ⊕ part
 ────────────────────────────────────────────────────────────────────────────────────────
 Scenes    [ A ] [ A' ] [ B ] [ Break ] [ Peak ] [ Out ]                          ⊕ scene
```

- **Song row** — tempo, key, meter, swing, human, room, and one `ⓘ` per group opening the rest
  (echo, cloud, master, seed, auto).
- **Loop row** — the progression, one wheel per bar: root on top, quality underneath. That is the
  single biggest win, because `Am9` is three keyboard events that a beginner cannot spell and one
  flick here.
- **Part rows** — one per part, added with `⊕ part`. The row is: name, instrument wheel, idiom
  wheel, clip, then a rail of only the parameters that instrument accepts.
- **Scene tabs** — a new scene is born by copying the one before it, which is the language's own
  `B=A;…` inheritance. Editing a scene edits only what differs, so a six-scene piece stays small.
  `form=` is the tab order, dragged rather than typed.

### Why the parameter rail differs per row

This is the part that makes the panel honest rather than a form with dead knobs. A piano has no
filter; a kit has no envelope. The package already answers the question at runtime:

```js
import {shaperChanges} from 'vapor-music/audio';
shaperChanges('piano', 'cut')   // false — a control panel must not show this
shaperChanges('saw', 'cut')     // true
```

`docs/controls.json` records the answer for all 119 instruments, and they fall into 11 groups that
match the reference page exactly (31 acoustic/voice instruments take `atk dec sus rel det uni nz vib
bright vowel`; 18 additive-style voices take the filter set; piano and upright take only `rel det
bright`; kits and field sounds take none). So the rail has three tiers:

1. **Always shown** — the four effects that work on anything (`lp`, `hp`, `cho`, `wow`) plus the
   mix words (`vol`, `pan`, `rev`, `dly`) and the performance words (`oct`, `vel`, `gate`, `vo`…).
2. **Shown when the instrument accepts them** — the rest of the 17 sound-design words.
3. **Never shown** — everything the chosen instrument would ignore.

## What a first version should not try to do

The step grid is the one place where a no-typing UI has to choose, because `x-x-_xxx_x-x-_x---` is
a real musical idea and a wheel cannot express it. Three-quarters of the value is available without
it:

- a one-bar rhythm row of 8 or 16 cells, tap to toggle, tap twice for accent, twice more for ghost;
- an idiom wheel for anything conventional (`~house`, `~phase5`), which is what most scores use;
- lane rows for a kit, laid out as a mini grid, since a drum part is the only part where steps are
  the norm.

Everything else — melody writing, steps beyond one bar, sweeps — stays behind a `Score` button that
opens today's textarea. Keep it. It is the escape hatch, and it is what makes the panel acceptable
to people who already write by hand.

## The data model

The URL is already the state. The panel holds no other truth:

```
 link ──parseTrack──▶ {tempo, key, parts[{id,inst,params}], scenes[{name,fields}]} ──wheels──▶ state
                                                                                        │
 link ◀── formatParams, join('/') ───────────────────────────────────────────────────────┘
```

Consequences worth designing around:

- Undo and redo are a stack of strings; no diffing needed.
- A score someone typed by hand opens in the panel and degrades gracefully: a word the panel has no
  wheel for stays as a raw chip that can be removed but not re-created.
- Two panels, one URL: `evolve` and the style generator can drop a whole piece into the wheels as a
  starting point, which is how most people will begin.
- Every edit produces a valid link by construction. `check()` then has nothing to report, and the
  warnings list can move from "you made a mistake" to a genuinely rare event.

## Where to put it

`vapor.town/music` is a WebGL piano roll with a textarea behind a button. The panel wants to be the
thing that is there *before* a piece exists — the state the player is in when you press `N` today.
Two placements, both small:

1. The editor panel that already exists (`#editor`) grows a `Wheels | Text` toggle. Nothing else
   changes; the piano roll stays the whole page.
2. A separate `/music/build` that is the same component in a taller layout, for people building a
   piece cold rather than tweaking one.

`packages: none` either way — the component is `index.mjs`, `track/`, and about 400 lines of DOM.

## What is in the fork, so far

- `tools/controls.mjs` — reads the package's own tables and writes `docs/controls.json` and
  `docs/controls.md`. Ranges come from the code: `bound(v, lo, hi)` inside each shaper, the `args`
  of each effect, the clamps at the top of each bus.
- `docs/controls.json` — 119 instruments, 20 settings, 24 effects, 17 design words, 9 performance
  words, 39 kit idioms, 41 part idioms, 31 lanes, 25 scales, 19 styles, and the capability matrix.
- Nothing has changed in the language, the renderer or the player.

## Questions for Ben

1. Does the panel belong in the player page, or in its own route?
2. Is the step grid in or out of scope for a first version? (My vote: out, with the textarea one
   click away.)
3. Should `docs/controls.json` be a published artifact (`vapor-music/controls`) so third-party
   front ends — this one, and whatever else people build — share one source of ranges?

## Built: `lego`

A working prototype of the panel is live, built only from `docs/controls.json`, in front of the
unmodified engine:

- <https://ashenx.zo.space/vapor/music/lego> — the builder
- <https://ashenx.zo.space/vapor/music> — four pieces made with it, playable, link included

The layout follows the five steps a score is written in: **the song** (title, tempo, meter, swing,
human, room), **the key** (root, scale, room), **the groove** (scenes that inherit, a chord ribbon of
root + quality per bar, a play/solo/off per part), **the parts** (one row each: instrument, sound
design limited to what that instrument reads, effects, pattern), **the finish** (glue, tape, sat,
air), and the link itself, with its character count.

Notes on the questions above, now that it runs:

1. **Route.** `/music/lego` — a sibling of the player, not a modification of it. Nothing in the
   package changed; the whole page is one route that reads `docs/controls.json`.
2. **Drum lanes.** Left out. The kit's `~idiom` words (`four`, `deep`, `break`, …) fill a scene's
   drums with no step grid, which covers the case the lanes were for. A lane grid is a different
   kind of control — 31 rows × N steps — and belongs in a second panel, not this one.
3. **Styles.** `compose/` generates a fresh score from a style; it is not a word the link can carry.
   The builder therefore offers three starting points it can express as state, not the 19 styles.
4. **Sweeps.** Effects sweep (`lp500~9000`); sound design does not — each shaper reads
   `Number(String(args[0]).split('~')[0])`, so the tilde is truncated and the second value ignored.
   The panel only offers `~` where `argsSpec[n].sweep` is true.
5. **Capability matrix.** `instruments[].accepts.design` is computed once by `tools/controls.mjs`,
   which asks `shaperChanges()` for each word. The panel reads that list, so it can never offer a
   knob the instrument ignores — and it updates for free when the tables change.
6. **Previews come in one sprite.** `tools/tones.mjs` renders one bar of every instrument (and a
   four-kick bar at 120 bpm) into a single 156-second file at fixed 1.3-second slots, plus
   `docs/tones.json` with each slot's offset. The page seeks that one file, so hovering a part for
   two seconds can play the real engine's rendering rather than a synthesized stand-in, and the
   tempo check is a loop whose playback rate is `bpm / 120`.
7. **Root is a wheel, a pie, or the circle of fifths.** Same twelve values in three arrangements;
   the pie and the fifths ring are drawn from the same order array, so adding a fourth view is a
   one-line change.
8. **Descriptions on hover, not on click.** Every effect and sound word carries `data-tip`, so
   exploring the vocabulary costs no clicks and no sheet.
9. **Colour is a theme, not a hard-coded palette.** Four palettes; an optional key colour follows
   Scriabin's mapping for the root. There is no synesthetic consensus — Scriabin and
   Rimsky-Korsakov disagree on most keys — so the mapping is stated, not implied.
