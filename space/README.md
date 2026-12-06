# space/ — the two UI additions proposed for upstream

Nothing in `index.mjs`, `audio/`, `compose/`, `track/`, or `docs/` is touched. This
folder is additive: two React pages and the small JSON endpoints they read, all of
which can be deleted without affecting the package.

The pages are written against the zo.space runtime (Bun + Hono + Vite + React,
Tailwind available, `lucide-react` available). Porting them to any other React host
is mostly deleting a page-local `<style>` block and the `/api/vapor/*` fetches.

| file | live route | what it is |
| --- | --- | --- |
| `pages/vapor-music-builder.tsx` | `/vapor/music/builder` | re-exports the picker below |
| `pages/vapor-music-lego.tsx` | (implementation) | the no-typing control picker: a wheel per control, live previews, a readout that emits the score URL |
| `pages/vapor-music-cityview.tsx` | `/vapor/music/cityview` | the three.js city page |
| `cityview/cityview.js` | `/vapor/cityview.js` (static asset) | the scene module, mounted by the page |
| `cityview/three.module.js` | `/vapor/three.module.js` (static asset) | three.js 0.169.0, MIT, unmodified, so the page has no CDN dependency |

Endpoints the pages read (thin JSON wrappers, ours kept as reference):

- `/api/vapor/controls` → `docs/controls.json`, for the picker.
- `/api/vapor/tones` → `docs/tones.json`, the preview sprite index.
- `/api/vapor/score?u=<link>` → parses any vapor.town/music link into notes, so City
  View works with a URL the caller supplies rather than a fixed list.
- `/api/vapor/notes` → a pre-parsed cache for the tracks a host wants as presets.
- `/api/vapor/audio?u=<link>` → renders that link to a cached mp3 for playback.

Drop `notes` and `audio` and City View still works for any pasted link; drop `score`
as well and it needs pre-parsed note data.

Our private hub and player pages are not in this branch on purpose. They read a
personal catalogue and are not part of the proposal.

Edits go to the live Space first, then get copied back here. Do not edit these
copies expecting a deployed site to change.
