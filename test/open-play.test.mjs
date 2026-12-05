import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayback} from '../audio/play.mjs';

// A stand-in for the browser's audio clock and worker, so the scheduling can be checked without either.
function stage() {
  const context = {
    currentTime: 0, state: 'running', destination: {}, started: [],
    createGain: () => ({gain: {value: 1}, connect() {}}),
    createBuffer: (channels, length) => ({length, getChannelData: () => new Float32Array(length)}),
    createBufferSource() { const source = {connect() {}, start: when => context.started.push({when, source}), stop() { source.stopped = true; }}; return source; },
    resume: async () => {}
  };
  const worker = {sent: [], postMessage(message) { worker.sent.push(message); }, terminate() {}};
  const chunk = (id, at, seconds = .25) => worker.onmessage({data: {type: 'chunk', id, at, left: new Float32Array(Math.round(seconds * 44100)), right: new Float32Array(Math.round(seconds * 44100)), levels: []}});
  return {context, worker, chunk};
}

test('playback keeps one clock through pause, seek and a growing score', async () => {
  const {context, worker, chunk} = stage();
  let ends = 0;
  const playback = createPlayback({worker, context, onEnd: () => ends++});
  playback.text = 'a'; playback.load('a');
  const load = worker.sent.at(-1);
  assert.deepEqual([load.type, load.from], ['load', 0]);
  chunk(load.id, 0); chunk(load.id, .25);
  assert.equal(context.started.length, 0, 'nothing sounds before play');
  await playback.play();
  assert.equal(context.started.length, 2);
  assert.ok(Math.abs(context.started[1].when - context.started[0].when - .25) < 1e-9, 'slices follow each other exactly');
  context.currentTime = 1.06;
  assert.ok(Math.abs(playback.time - 1) < 1e-6);

  // The score grows: the same stream carries on, and an end reported for the shorter score is ignored.
  playback.extend('ab');
  const extend = worker.sent.at(-1);
  assert.equal(extend.type, 'extend');
  chunk(load.id, .5);
  assert.equal(context.started.length, 3, 'a slice already on its way when the score grew is still played');
  worker.onmessage({data: {type: 'end', id: load.id, at: 2, epoch: 0}});
  context.currentTime = 5; playback.play(); await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(ends, 0, 'the old ending no longer applies');
  worker.onmessage({data: {type: 'end', id: load.id, at: 6, epoch: extend.epoch}});
  context.currentTime = 7.2; await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(ends, 1);
  assert.equal(playback.playing, false);
  assert.ok(Math.abs(playback.time - 6) < 1e-6, 'the clock stops at the end');

  // Pause is exact: what was scheduled is dropped and rendered again from the paused moment.
  playback.load('ab', 3); await playback.play();
  context.currentTime += 1; await playback.pause();
  const again = worker.sent.at(-1);
  assert.equal(again.type, 'load');
  assert.ok(Math.abs(again.from - playback.time) < 1e-9 && Math.abs(playback.time - 3.94) < .05);
  chunk(again.id - 1, 4);                                  // a slice of the stream that was abandoned
  await playback.play();
  assert.ok(!context.started.some(s => s.when > context.currentTime + 1), 'slices of an abandoned stream are not played');
  playback.dispose();
});
