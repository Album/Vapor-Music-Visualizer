# Vapor Music

Music as a URL. A score is plain text that a person or a language model can write, the text fits in a link, and the link plays in a browser.

```
https://vapor.town/music/v19.First-Light/tempo=118/key=Am/drums:k909/bass:sub/keys:epiano/A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs
```

This package is everything behind that link: the score language, a synthesizer and mixer written in plain JavaScript with no dependencies, and a composer that writes and extends scores. It runs the same in a browser, a worker and Node.js 20+.

```sh
alias vapor-music="npx -y https://github.com/vaportown/vapor-music/releases/download/v2.0.0/vapor-music-2.0.0.tgz"
vapor-music new --style club --with jazz            # write a score, print its link
vapor-music check "<link>"                          # read it back: warnings, form, loudness
vapor-music render "<link>" --out song.wav          # make a file
vapor-music evolve "<link>" --steps 3               # let it grow three more scenes
vapor-music midi "<link>" --out song.mid            # take it into a DAW
vapor-music list instruments                        # or effects, idioms, styles, spaces
```

```js
import {check, render, encodeWav, generate, evolve} from 'vapor-music';

const text = generate({style: 'lofi', seed: 7});       // or write your own
const {warnings} = check(text);                         // every mistake, with its place
const {left, right, rate} = render(text);               // Float32Array samples
const wav = encodeWav(left, right, rate);
const longer = evolve(text).text;                       // one more scene, same piece
```

## Read next

| | |
|---|---|
| [docs/language.md](docs/language.md) | the score language, start to finish |
| [docs/reference.md](docs/reference.md) | every instrument, effect, idiom, scale and room (generated from the code) |
| [docs/composing.md](docs/composing.md) | how to write music that is worth hearing in it |
| [skill/SKILL.md](skill/SKILL.md) | the same, compressed for an AI agent: install it as a skill and any agent can answer "write me a song" with a link |
| [examples/tracks.mjs](examples/tracks.mjs) | six complete scores written by hand |

## How it is put together

Three layers. Each can be used without the others, and each is small enough to read in a sitting.

```
 text ──▶ track/ ──▶ notes ──▶ audio/ ──▶ samples
  ▲                                         
  └────── compose/  (writes and extends text)
```

| module | does | start reading at |
|---|---|---|
| `track/` | The language. Reads and writes score text, knows every instrument and idiom, and performs a score into timed notes: voicing chords, following the form, swinging and humanizing. No audio. | `parse.mjs`, `perform.mjs` |
| `audio/` | The sound. Eight synthesis engines, a patch for every instrument, the effects, the shared room, echo and cloud, a mixer that balances automatically, and a master. Pure arithmetic on arrays. | `mixer.mjs`, `patches.mjs`, `fx.mjs` |
| `compose/` | The writer. Style recipes, a generator that crosses them, a melody writer, and `evolve`, which appends one scene at a time so a piece can play forever. | `generate.mjs`, `evolve.mjs` |
| `check.mjs` | Everything a writer who cannot hear the result needs to be told, with suggestions. | |
| `audio/play.mjs`, `audio/worker.mjs` | Browser playback: a worker renders ahead of the listener and the page schedules it on Web Audio. | |
| `runtime/`, `score.mjs`, `sound.mjs` | The earlier binary editions (v1–v18), kept so their links play for ever. See [docs/legacy.md](docs/legacy.md). | |

The data flow is one direction and every stage is a plain value you can inspect:

```js
import {parseTrack, perform} from 'vapor-music/track';
import {createRenderer} from 'vapor-music/audio';

const track = parseTrack(text);            // {title, tempo, key, parts, scenes, form, …}
const performance = perform(track);        // {events: [{t, d, pitch, vel, part}], sections, parts, warnings}
const renderer = createRenderer(performance);
const [left, right] = renderer.render(44100);   // the next second; call again for more
```

## Where a language model fits

There are three places, and the package is shaped around them.

1. **Writing a score.** The language is designed to be written by a model that cannot hear: words instead of numbers where possible, idioms for anything conventional, inheritance so a long piece is a few lines, automatic balance so there is no mix to get wrong, and `check()` to say what it misread. [skill/SKILL.md](skill/SKILL.md) is the entire prompt a model needs.
2. **Choosing what happens next.** `evolve(text, {choose})` proposes a few musical moves (lift, turn, break, peak, return) and asks `choose(options, context)` to pick. Pass a function backed by a small model, a listener's click, or nothing (a seeded choice).
3. **Editing.** A score is text. Any change a model can describe is a string edit, and `sceneChanges(track, from, to)` says in words what an edit did.

## Extending it

Everything a score can name lives in a table, and each table has a test that keeps it honest.

| to add | edit | kept honest by |
|---|---|---|
| an instrument | an entry in `track/catalog.mjs` and a patch with the same id in `audio/patches.mjs` | every instrument has a patch and makes a clean note |
| an effect | a line in `insertOrder` in `audio/fx.mjs` and its processor beside it | every effect renders in every room |
| a drum or part idiom | a line in `track/idioms.mjs` | every idiom is well formed for every reading |
| a scale or chord quality | `track/theory.mjs` | chord and key tests |
| a room | `spaces` in `audio/fx.mjs` | no room runs away, whatever its settings |
| a style for the composer | a recipe in `compose/styles.mjs` | every style and cross writes a clean score |
| a synthesis engine | a file in `audio/engines/` exporting `render(patch, note, rate)`, listed in `engines` | instrument tests |

After changing a table run `node tools/reference.mjs` to regenerate the reference and the skill's palette, and `npm test`.

Two tools stand in for ears when working on the sound:

```sh
node tools/listen.mjs "<link>" --png mix.png --stems     # loudness, band balance, stereo width, a spectrogram, each part alone
node tools/audit.mjs pad                                 # one note of every instrument in a family: spectrum, decay, width
```

## Playing in a page

```js
import {createPlayback} from 'vapor-music/play';

// The worker is one module file, audio/worker.mjs. Give Worker its address the way your setup resolves packages:
// import.meta.resolve with an import map or no bundler; with Vite, `import Engine from 'vapor-music/worker?worker'`.
const worker = new Worker(import.meta.resolve('vapor-music/worker'), {type: 'module'});
const playback = createPlayback({worker});
playback.load(text);
await playback.play();          // from a click
playback.time;                  // seconds, for drawing
playback.extend(longerText);    // the score grew; carry on without a gap
```

## Install

```sh
npm install https://github.com/vaportown/vapor-music/releases/download/v2.0.0/vapor-music-2.0.0.tgz
```

The GitHub release is the canonical distribution; each carries a `SHA256SUMS.txt`.

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY.md](THIRD_PARTY.md).
