// One audio sprite of every instrument, for the picker's hover previews.
//
// Renders one short note per instrument through the real engine (so a preview
// sounds like the instrument, not a stand-in), sets each slot to a fixed
// length, and concatenates the result into a single file the browser can seek.
// Sprite offsets live in docs/tones.json, keyed by instrument id.
//
//   node tools/tones.mjs [--out docs/tones.wav] [--slot 1.3]

import {readFile, writeFile} from 'node:fs/promises';
import {render, encodeWav} from '../index.mjs';

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const at = args.indexOf('--' + name);
  return at >= 0 ? args[at + 1] : fallback;
};
const out = argOf('out', 'docs/tones.wav');
const SLOT = Number(argOf('slot', '1.3'));
const LEAD = .006, TAIL = .13;

const controls = JSON.parse(await readFile(new URL('../docs/controls.json', import.meta.url), 'utf8'));
const instruments = controls.instruments;

function scoreFor(inst) {
  const pattern = inst.frame === 'kit' ? '~four' : 'x';
  return 'v19/tempo=180/key=C/' + inst.id + ':' + inst.id + '/A=chords:C;' + inst.id + ':' + pattern;
}

function trim(channel, rate) {
  const frames = Math.round(SLOT * rate);
  const out = new Float32Array(frames);
  const lead = Math.round(LEAD * rate);
  const tail = Math.round(TAIL * rate);
  for (let i = 0; i < frames; i++) {
    let gain = 1;
    if (i < lead) gain = i / lead;
    const left = frames - i;
    if (left < tail) gain = Math.min(gain, left / tail);
    out[i] = (channel[i] ?? 0) * gain;
  }
  return out;
}

const lefts = [], rights = [];
const index = {};
let rate = 0;

for (const inst of instruments) {
  let mix;
  try {
    mix = render(scoreFor(inst));
  } catch (err) {
    console.error('skip', inst.id, String(err));
    continue;
  }
  rate = mix.rate;
  index[inst.id] = {start: Number((lefts.length * SLOT).toFixed(3)), dur: SLOT};
  lefts.push(trim(mix.left, mix.rate));
  rights.push(trim(mix.right, mix.rate));
  console.error('rendered', inst.id);
}

// A bar of quarter-note kicks at 120 bpm, for the tempo preview.
const kick = render('v19/tempo=120/key=C/drums:k909/A=chords:C;drums.k:x---x---x---x---');
const kickSlot = {start: Number((lefts.length * SLOT).toFixed(3)), dur: 2};
lefts.push(trim(kick.left, kick.rate));
rights.push(trim(kick.right, kick.rate));
index.kick = kickSlot;

const total = lefts.reduce((n, c) => n + c.length, 0);
const L = new Float32Array(total), R = new Float32Array(total);
let at = 0;
for (let i = 0; i < lefts.length; i++) {
  L.set(lefts[i], at);
  R.set(rights[i], at);
  at += lefts[i].length;
}

const wav = encodeWav(L, R, rate);
await writeFile(out, wav);
await writeFile(out.replace(/\.wav$/, '.json'), JSON.stringify({rate, slot: SLOT, seconds: total / rate, instruments: index}, null, 1));
console.log(JSON.stringify({file: out, slots: Object.keys(index).length, seconds: Number((total / rate).toFixed(2)), bytes: wav.length}));
