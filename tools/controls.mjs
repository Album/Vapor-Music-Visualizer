// Every control a score can carry, as data.
//
// The player and the docs are both written from tables inside the package, so a
// UI that offers knobs instead of a textarea can be written from the same tables
// rather than from prose. This prints `docs/controls.json`.
//
//   node tools/controls.mjs            write docs/controls.json
//   node tools/controls.mjs --stdout   print it
//
// Ranges are read where the code enforces them: `bound(v, lo, hi)` inside a
// sound-design shaper, the `args` field of an effect, the clamp at the top of a
// bus or master. Where a range exists only as a parse-time check (tempo, meter,
// bars) the number is copied from the reader and names the file it came from.

import {writeFileSync} from 'node:fs';
import {instruments, families, lanes} from '../track/catalog.mjs';
import {patches, shapers, shaperChanges} from '../audio/patches.mjs';
import {insertOrder, insertNames, busWords, spaces, divisionBeats} from '../audio/fx.mjs';
import {kitIdioms, clipIdioms} from '../track/idioms.mjs';
import {scales, scaleLabels} from '../track/theory.mjs';
import {performWords} from '../track/perform.mjs';
import {styleNames, styles} from '../compose/styles.mjs';
import {parseParams} from '../track/parse.mjs';

const DESIGN = Object.keys(shapers);
const PERFORM = Object.keys(performWords);
const EFFECTS = [...insertNames];

// A numeric range out of a `0..100`-shaped description, or null.
const rangeOf = text => {
  const m = /(-?\d+)\.\.(-?\d+)/.exec(String(text ?? ''));
  return m ? {min: Number(m[1]), max: Number(m[2])} : null;
};
// The first `bound(v, lo, hi)` in a shaper, which is the wide bound its author
// chose for the score word (the apply may narrow it further for display).
const boundOf = fn => {
  const m = /bound\(\s*v\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(String(fn));
  return m ? {min: Number(m[1]), max: Number(m[2])} : null;
};

const design = DESIGN.map(word => {
  const {about, apply, word: isWord, probe} = shapers[word];
  return {
    id: word, about, kind: isWord ? 'enum' : 'number',
    ...(isWord ? {values: 'aeioum'.split('')} : boundOf(apply)),
    // A shaper reads the first number of the argument and ignores a ramp, so a
    // sound-design word takes one value even where an effect takes a sweep.
    sweep: false,
    probe
  };
});

// What each effect's number means, as a control panel needs it: one entry per
// argument, in the order it is written. `division` is a note length, not a range.
const divided = {min: 4, max: 16, unit: 'th', values: ['4', '8', '8d', '8t', '16']};
const argSpec = {
  hp: [{name: 'cutoff', min: 20, max: 20000, unit: 'Hz', sweep: true}],
  lp: [{name: 'cutoff', min: 200, max: 19000, unit: 'Hz', sweep: true}, {name: 'resonance', min: 0, max: 100, unit: '%'}],
  lo: [{name: 'gain', min: -24, max: 18, unit: 'dB'}],
  mid: [{name: 'gain', min: -24, max: 18, unit: 'dB'}],
  hi: [{name: 'gain', min: -24, max: 18, unit: 'dB'}],
  tone: [{name: 'tilt', min: -100, max: 100, unit: '', sweep: true}],
  drive: [{name: 'amount', min: 0, max: 100, unit: '%', sweep: true}],
  crush: [{name: 'amount', min: 0, max: 100, unit: '%', sweep: true}],
  comp: [{name: 'amount', min: 0, max: 100, unit: '%', sweep: true}],
  cho: [{name: 'depth', min: 0, max: 100, unit: '%', sweep: true}],
  pha: [{name: 'depth', min: 0, max: 100, unit: '%', sweep: true}],
  fla: [{name: 'depth', min: 0, max: 100, unit: '%', sweep: true}],
  rotary: [{name: 'speed', min: 0, max: 100, unit: '%', sweep: true}],
  wow: [{name: 'amount', min: 0, max: 100, unit: '%', sweep: true}],
  trem: [{name: 'depth', min: 0, max: 100, unit: '%', sweep: true}, {name: 'division', ...divided}],
  stut: [{name: 'division', ...divided}, {name: 'depth', min: 0, max: 100, unit: '%'}],
  apan: [{name: 'depth', min: 0, max: 100, unit: '%', sweep: true}, {name: 'bars', min: 1, max: 8, unit: 'bars'}],
  duck: [{name: 'depth', min: 0, max: 100, unit: '%', sweep: true}, {name: 'division', ...divided}],
  wide: [{name: 'width', min: 0, max: 200, unit: '%', sweep: true}],
  pan: [{name: 'position', min: -100, max: 100, unit: '', sweep: true}],
  vol: [{name: 'level', min: -24, max: 12, unit: 'dB', sweep: true}],
  rev: [{name: 'send', min: 0, max: 100, unit: '%', sweep: true}],
  dly: [{name: 'send', min: 0, max: 100, unit: '%', sweep: true}],
  grain: [{name: 'send', min: 0, max: 100, unit: '%', sweep: true}]
};
const effects = insertOrder.map(({name, args, about}) => ({
  id: name, args, about, ...(rangeOf(args) ?? {}), argsSpec: argSpec[name] ?? []
}));

const performance = PERFORM.map(id => ({id, about: performWords[id]}));

const settings = [
  {id: 'tempo', where: 'track', kind: 'number', min: 20, max: 300, default: 100, unit: 'bpm',
    about: 'beats a minute', source: 'track/parse.mjs readSetting'},
  {id: 'key', where: 'track', kind: 'key', default: 'C',
    about: 'tonic and scale', source: 'track/theory.mjs parseKey'},
  {id: 'meter', where: 'track', kind: 'meter', beats: {min: 1, max: 24}, units: [2, 4, 8, 16], default: '4.4',
    about: 'beats in a bar, then the note that gets the beat', source: 'track/parse.mjs readSetting'},
  {id: 'swing', where: 'track', kind: 'number', min: 50, max: 80, default: 50, unit: '%',
    about: 'how late the off-beat eighth falls: 50 straight, 67 triplet', source: 'track/parse.mjs readSetting'},
  {id: 'shuffle', where: 'track', kind: 'number', min: 50, max: 80, default: 50, unit: '%',
    about: 'the same for sixteenths; a score has swing or shuffle, not both', source: 'track/parse.mjs readSetting'},
  {id: 'human', where: 'track', kind: 'number', min: 0, max: 100, default: 12, unit: '%',
    about: 'looseness of timing and touch', source: 'track/parse.mjs readSetting'},
  {id: 'seed', where: 'track', kind: 'integer', min: 1, max: 4294967295, default: 1,
    about: 'varies the performance\'s small choices', source: 'track/parse.mjs readSetting'},
  {id: 'space', where: 'track', kind: 'bus', words: busWords.space, rooms: Object.keys(spaces),
    default: 'hall', about: 'the room parts send to with rev', source: 'audio/fx.mjs busWords'},
  {id: 'echo', where: 'track', kind: 'bus', words: busWords.echo, divisions: ['4', '8', '8d', '8t', '16'],
    default: '8d.fb42', about: 'the delay parts send to with dly', source: 'audio/fx.mjs busWords'},
  {id: 'cloud', where: 'track', kind: 'bus', words: busWords.cloud,
    about: 'the granular cloud parts send to with grain', source: 'audio/fx.mjs busWords'},
  {id: 'master', where: 'track', kind: 'bus', words: busWords.master, default: 'glue35.sat12',
    about: 'the finish on the whole mix', source: 'audio/fx.mjs busWords'},
  {id: 'form', where: 'track', kind: 'route', default: 'every scene once, in order',
    about: 'the order scenes play in; a name may repeat', source: 'track/parse.mjs readSetting'},
  {id: 'auto', where: 'track', kind: 'enum', values: ['on', 'off'], default: 'on',
    about: 'whether a player may keep composing past the end', source: 'track/parse.mjs readSetting'},
  {id: 'by', where: 'track', kind: 'text', about: 'who wrote it', source: 'track/parse.mjs readSetting'},
  {id: 'chords', where: 'scene', kind: 'chords',
    about: 'one chord a bar; also sets how many bars the scene has', source: 'docs/language.md'},
  {id: 'bars', where: 'scene', kind: 'integer', min: 1, max: 256,
    about: 'repeat the chords and clips to this many bars', source: 'track/perform.mjs perform'},
  {id: 'key', where: 'scene', kind: 'key', about: 'this scene\'s key; key:. returns to the track\'s', source: 'docs/language.md'},
  {id: 'tempo', where: 'scene', kind: 'number', min: 20, max: 300, about: 'this scene\'s tempo', source: 'docs/language.md'},
  {id: 'energy', where: 'scene', kind: 'number', min: 0, max: 100, unit: '%',
    about: 'how hard everyone plays', source: 'track/perform.mjs perform'},
  {id: 'into', where: 'scene', kind: 'list', values: ['crash', 'fill', 'build', 'rise', 'drop', 'stop', 'fall', 'fade'],
    about: 'how the scene ends; join several with dots, add a number to build for more bars', source: 'track/perform.mjs transitionWords'}
];

const capability = {};
for (const inst of instruments) {
  capability[inst.id] = {
    design: DESIGN.filter(word => shaperChanges(inst.id, word)),
    effects: EFFECTS,
    performance: PERFORM
  };
}

const report = {
  generated: new Date().toISOString(),
  instruments: instruments.map(({id, name, family, role, frame, center, gate, kind}) => {
    const patch = patches[id];
    return {
      id, name, family, role, frame, center, gate, kind,
      ...(family === 'drums' ? {lanes: Object.keys(lanes)} : {}),
      defaultParams: patch?.fx ? parseParams(patch.fx) : [],
      accepts: {
        design: capability[id].design,
        unused: DESIGN.filter(w => !capability[id].design.includes(w))
      }
    };
  }),
  families,
  settings,
  effects,
  design,
  performance,
  buses: {space: {...busWords.space}, echo: busWords.echo, cloud: busWords.cloud, master: busWords.master},
  busArgs: {
    space: {size: {min: 5, max: 120, unit: ''}, decay: {min: 1.5, max: 300, unit: '', note: 'tenths of a second'},
      damp: {min: 0, max: 98, unit: '%'}, pre: {min: 0, max: 240, unit: 'ms'}, mod: {min: 0, max: 100, unit: '%'},
      shim: {min: 0, max: 100, unit: '%'}, lo: {min: 20, max: 400, unit: 'Hz'}},
    echo: {fb: {min: 0, max: 95, unit: '%'}, tone: {min: 0, max: 100, unit: '%'}, wow: {min: 0, max: 100, unit: '%'},
      lo: {min: 20, max: 400, unit: 'Hz'}, rev: {min: 0, max: 100, unit: '%'}},
    cloud: {size: {min: 15, max: 900, unit: 'ms'}, dens: {min: 1, max: 100, unit: ''}, scatter: {min: 0, max: 400, unit: '%'},
      pitch: {min: -24, max: 24, unit: 'st'}, mix: {min: 0, max: 100, unit: '%'}, fb: {min: 0, max: 100, unit: '%'},
      spread: {min: 0, max: 100, unit: '%'}, rev: {min: 0, max: 100, unit: '%'}},
    master: {glue: {min: 0, max: 100, unit: '%'}, sat: {min: 0, max: 100, unit: '%'}, air: {min: -12, max: 12, unit: 'dB'},
      low: {min: -12, max: 12, unit: 'dB'}, wide: {min: 0, max: 200, unit: '%'}, tape: {min: 0, max: 100, unit: '%'},
      ceil: {min: -12, max: 0, unit: 'dB'}, gain: {min: -24, max: 12, unit: 'dB'}}
  },
  rooms: Object.fromEntries(Object.entries(spaces).map(([id, s]) => [id, {...s}])),
  divisions: {note: 'a note length: 4 8 8d 8t 16', beats: Object.fromEntries(['4', '8', '8d', '8t', '16', '2', '1'].map(d => [d, divisionBeats(d)]))},
  lanes: Object.entries(lanes).map(([id, about]) => ({id, about})),
  kitIdioms: Object.keys(kitIdioms),
  clipIdioms: Object.keys(clipIdioms),
  scales: Object.keys(scales).map(id => ({id, label: scaleLabels[id]})),
  styles: styleNames.map(id => ({id, about: styles[id].about ?? ''})),
  chords: {
    qualities: ['', 'm', '7', 'maj7', 'm7', '6', '69', '9', '11', '13', 'maj9', 'm9', 'm11', 'dim', 'dim7', 'm7b5', 'aug', 'sus', 'sus2', '5', 'add9', 'alt'],
    alterations: ['b5', 's5', 'b9', 's9', 's11', 'b13'],
    roman: true
  },
  clip: {
    steps: ['note digits', 'x whole chord', '- hold', '. rest', '_ split in groups', 'X accent', 'o ghost', 'D down strum', 'U up strum'],
    prefixes: {u: 'octave up', d: 'octave down', s: 'sharp', b: 'flat', a: 'accent', g: 'ghost', q: 'short', p: 'glide', n: 'from the next chord'},
    readings: ['K degrees of the key', 'R degrees above the chord root', 'V notes of the voiced chord']
  }
};

const out = JSON.stringify(report, null, 2);

// The same table for a reader: what a control panel would show, one row per knob.
function markdown(r) {
  const row = cells => '| ' + cells.join(' | ') + ' |';
  const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
  const span = (c) => c.values ? c.values.join(' · ') : c.min === undefined ? '—' : c.min + ' – ' + c.max;
  const lines = [];

  lines.push('# Controls', '',
    'Generated by `node tools/controls.mjs` from the tables in the package; do not edit.',
    'Every word a score can carry is here, with the range the code enforces.', '');

  lines.push('## Track settings', '',
    table(['setting', 'kind', 'range', 'default', 'what it does'],
      r.settings.filter(s => s.where === 'track').map(s =>
        [s.id, s.kind, span(s) + (s.unit ? ' ' + s.unit : ''), s.default ?? '—', s.about ?? ''])), '');

  lines.push('## Scene fields', '',
    table(['field', 'kind', 'range', 'what it does'],
      r.settings.filter(s => s.where === 'scene').map(s =>
        [s.id, s.kind, span(s) + (s.unit ? ' ' + s.unit : ''), s.about ?? ''])),
    '', 'A scene also takes `part:clip`, `part.lane:steps` and `part.word:value` for any part it names.', '');

  const classes = new Map();
  for (const i of r.instruments) {
    const key = i.accepts.design.join(' ');
    if (!classes.has(key)) classes.set(key, []);
    classes.get(key).push(i.id);
  }
  lines.push('## Sound design, by instrument', '',
    'A sound-design word reshapes the instrument itself, so the words a part accepts depend on the instrument.',
    'These are the ' + classes.size + ' groups that behave alike, read from the instruments themselves.',
    'A control panel should offer only the words in the row the chosen instrument sits in.', '',
    table(['words', 'instrument count', 'instruments'],
      [...classes.entries()].sort((a, b) => b[1].length - a[1].length)
        .map(([words, ids]) => [words ? '`' + words.split(' ').join('` `') + '`' : '(none)', String(ids.length), '`' + ids.join('`, `') + '`'])), '',
    table(['word', 'range', 'what it sets'],
      r.design.map(d => [d.id, span(d), d.about])), '');

  lines.push('## Effects, any part (' + r.effects.length + ')', '',
    table(['effect', 'takes', 'range', 'what it does'],
      r.effects.map(e => [e.id, e.args, span(e), e.about])), '');

  lines.push('## Performance, any part', '',
    table(['word', 'what it sets'], r.performance.map(p => [p.id, p.about])), '');

  lines.push('## Rooms (' + Object.keys(r.rooms).length + ')', '',
    table(['room', 'character'], Object.entries(r.rooms).map(([id, s]) => [id, s.about])), '',
    table(['room', 'size', 'decay', 'damp', 'pre', 'mod', 'shim'], Object.entries(r.rooms).map(([id, s]) =>
      [id, s.size, s.decay, s.damp, s.pre, s.mod, s.shim ?? '—'])), '');

  lines.push('## Instruments (' + r.instruments.length + ')', '');
  for (const family of r.families) {
    const list = r.instruments.filter(i => i.family === family);
    if (!list.length) continue;
    lines.push('**' + family + '** — reads ' + list[0].frame + '; digits are ' + ({
      V: 'notes of the voiced chord', R: 'degrees above the chord root', K: 'degrees of the key'
    }[list[0].frame] ?? 'loudness of a hit'), '', list.map(i => '`' + i.id + '` ' + i.name).join(' · '), '');
  }

  lines.push('## Scales (' + r.scales.length + ')', '',
    r.scales.map(s => '`' + s.id + '` ' + s.label).join(' · '), '');

  lines.push('## Drum lanes (' + r.lanes.length + ')', '',
    r.lanes.map(l => '`' + l.id + '` ' + l.about).join(' · '), '');

  lines.push('## Idioms', '',
    'Kits: ' + r.kitIdioms.map(i => '`' + i + '`').join(' '), '',
    'Parts: ' + r.clipIdioms.map(i => '`' + i + '`').join(' '), '');

  lines.push('## Chords', '',
    'Qualities: ' + r.chords.qualities.map(q => '`' + q + '`').join(' '), '',
    'Alterations after a quality: ' + r.chords.alterations.map(q => '`' + q + '`').join(' '), '',
    'Roots may be letters or Roman numerals; `_` puts a note in the bass.', '');

  lines.push('## Composer styles (' + r.styles.length + ')', '',
    table(['style', 'what it is'], r.styles.map(s => [s.id, s.about])), '');

  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

if (process.argv.includes('--stdout')) console.log(out);
else {
  writeFileSync(new URL('../docs/controls.json', import.meta.url), out + '\n');
  writeFileSync(new URL('../docs/controls.md', import.meta.url), markdown(report) + '\n');
  const counts = {
    instruments: report.instruments.length,
    settings: settings.length,
    effects: effects.length,
    design: design.length,
    performance: performance.length,
    kitIdioms: report.kitIdioms.length,
    clipIdioms: report.clipIdioms.length,
    lanes: report.lanes.length,
    scales: report.scales.length,
    styles: report.styles.length
  };
  console.error(JSON.stringify(counts, null, 2));
}
