import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTrack, perform, instruments} from '../track/index.mjs';
import {renderAll, createRenderer, renderNote, shapePatch, loudness, encodeWav, insertOrder, spaces} from '../audio/index.mjs';
import {createStream} from '../audio/stream.mjs';
import {generate, evolve} from '../compose/index.mjs';
import {render} from '../index.mjs';

const peak = data => { let p = 0; for (let i = 0; i < data.length; i++) { assert.ok(Number.isFinite(data[i]), 'finite sample'); p = Math.max(p, Math.abs(data[i])); } return p; };

test('every instrument makes a finite, audible, bounded note', () => {
  for (const entry of instruments) {
    const pitch = entry.kind === 'kit' ? 36 : entry.center ?? 60;
    const note = {pitch, hz: 440 * 2 ** ((pitch - 69) / 12), vel: .8, dur: .4, lane: entry.kind === 'kit' ? 'k' : undefined, seed: 7};
    const out = renderNote(shapePatch(entry.id, new Map()), note, 44100), left = Array.isArray(out) ? out[0] : out;
    const p = peak(left);
    assert.ok(p > .001 && p < 4, `${entry.id} peaks at ${p}`);
    let dc = 0; for (let i = 0; i < left.length; i++) dc += left[i];
    assert.ok(Math.abs(dc / left.length) < .02, entry.id + ' carries no offset');
  }
});

test('finished mixes land in a narrow loudness window and never clip', () => {
  for (const style of ['club', 'jazz', 'ambient', 'dnb', 'chamber', 'folk', 'minimal', 'trap']) {
    const mix = render(generate({style, seed: 3}), {tail: 2});
    const p = Math.max(peak(mix.left), peak(mix.right)), lufs = loudness(mix.left, mix.right, mix.rate).integrated;
    assert.ok(p <= 1, style + ' peaks at ' + p);
    assert.ok(lufs > -18 && lufs < -13, style + ' is ' + lufs + ' LUFS');
  }
});

test('every effect word and every space renders without blowing up', () => {
  const words = insertOrder.map(e => e.name + (e.example ?? 50)).join('.');
  for (const space of Object.keys(spaces)) {
    const mix = render(`v19.Fx/tempo=120/space=${space}/echo=8d.fb40/cloud=size120.mix40/master=glue40.sat20.tape20/drums:k909/keys:saw.${words}/A=chords:Am,F;drums:~house;keys:x-x-`, {tail: 1});
    assert.ok(Math.max(peak(mix.left), peak(mix.right)) <= 1, space);
  }
});

test('no space runs away, whatever its settings', () => {
  for (const space of ['shimmer', 'shimmer.decay300.shim100.damp0.size120', 'hall.shim100', 'cathedral.decay300.mod100.damp0', 'bloom.shim80']) {
    const rest = Array(24).fill('B').join('.');
    const mix = render(`v19.Tail/tempo=60/space=${space}/keys:saw.rev100/A=chords:C;keys:x---/B=chords:C;keys:./form=A.A.${rest}`, {tail: 1});
    const energy = from => { let sum = 0; for (let i = from * 44100; i < (from + 8) * 44100; i++) sum += mix.left[i] ** 2; return sum; };
    peak(mix.left);
    assert.ok(energy(90) < energy(10) * .05, space + ' is still ringing as loud after 80 seconds');
  }
});

test('rendering in slices, or from the middle, gives the same audio as rendering whole', () => {
  const performance = perform(parseTrack(generate({style: 'club', seed: 5})));
  const whole = renderAll(performance, {tail: 1});
  const sliced = createRenderer(performance, {tail: 1});
  let worst = 0;
  for (;;) { const at = sliced.position, c = sliced.render(7001); if (!c) break; for (let i = 0; i < c[0].length; i += 3) worst = Math.max(worst, Math.abs(c[0][i] - whole.left[at + i])); }
  assert.ok(worst < .02, 'slices differ by ' + worst);
  // A seek starts with empty delay lines, so compare after its tails have had time to fill.
  const from = createRenderer(performance, {tail: 1, from: 30});
  for (let i = 0; i < 6; i++) from.render(44100);
  const at = from.position, c = from.render(44100);
  let far = 0; for (let i = 0; i < c[0].length; i += 3) far = Math.max(far, Math.abs(c[0][i] - whole.left[at + i]));
  assert.ok(far < .03, 'a seek differs by ' + far);
});

test('the stream carries on into a grown score without a gap', () => {
  const text = generate({style: 'club', seed: 5}), grown = evolve(text).text;
  const queue = [], out = [];
  // Post the way a worker does: the listed buffers are moved, and the sender's views of them are left empty.
  const stream = createStream((m, transfer) => out.push(structuredClone(m, {transfer})), {defer: fn => queue.push(fn), ahead: 1e9});
  const drain = (limit = 1e9) => { let n = 0; while (queue.length && n++ < limit) queue.shift()(); };
  stream.handle({type: 'load', id: 1, text, from: 0});
  drain(100);
  stream.handle({type: 'extend', text: grown, epoch: 1});
  drain();
  const chunks = out.filter(m => m.type === 'chunk');
  assert.equal(out.at(-1).type, 'end');
  assert.equal(out.at(-1).epoch, 1, 'the end names the growth it follows');
  // One stream, one id: a slice posted just before the score grew is still part of it.
  assert.ok(chunks.every(m => m.id === 1), 'growing does not orphan slices already on their way');
  let at = 0;
  for (const c of chunks) { assert.ok(Math.abs(c.at - at) < 1e-6, 'chunks are contiguous'); at += c.left.length / 44100; }
  const length = perform(parseTrack(grown)).seconds;
  assert.ok(at >= length, 'the stream reaches the end of the grown score');
  stream.handle({type: 'load', id: 3, text: 'not a score'});
  drain();
  assert.ok(out.some(m => m.type === 'error' && m.id === 3), 'a broken score reports an error instead of hanging');
});

test('a mix encodes as a WAV file', () => {
  const mix = render('v19.Short/keys:piano/A=chords:C;keys:x---', {tail: .5}), wav = encodeWav(mix.left, mix.right, mix.rate);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(wav.length, 44 + mix.left.length * 4);
});
