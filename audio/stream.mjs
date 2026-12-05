import {parseTrack} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';
import {createRenderer} from './mixer.mjs';

// Streaming: render a score a slice at a time, a little ahead of where the
// listener is. This is the whole of what the browser worker does; it is kept
// free of worker globals so it can be driven from a test.
//
// Messages in:
//   {type: 'load', id, text, from}    start rendering `text` from `from` seconds
//   {type: 'extend', text, epoch}     the score grew: carry on into the new text, switching where the two part ways
//   {type: 'clock', time}             where the listener is now (track seconds)
//   {type: 'stop'}
// Messages out (through `post(message, transfer)`):
//   {type: 'chunk', id, at, left, right, levels}
//   {type: 'end', id, at, epoch}      nothing more to render; `epoch` is that of the last extend, so a stale end can be told apart
//   {type: 'error', id, message}

export function createStream(post, {rate = 44100, ahead = 6, slice = .25, warm = 5, defer = fn => setTimeout(fn, 0)} = {}) {
  const cache = new Map();
  let renderer = null, id = 0, epoch = 0, heard = 0, at = 0, scheduled = false, ended = false, pending = null;
  // Where two performances of a growing score part ways: the start of the first scene that differs.
  const divergence = (before, after) => {
    for (let i = 0; i < before.sections.length; i++) {
      const a = before.sections[i], b = after.sections[i];
      if (!b || a.name !== b.name || Math.abs(a.start - b.start) > 1e-6 || Math.abs(a.end - b.end) > 1e-6) return a.start;
    }
    return before.seconds;
  };
  const open = (text, from) => createRenderer(perform(parseTrack(text)), {rate, cache, from});
  // Run a renderer silently up to `to` so its echoes and reverb are already sounding when it takes over.
  const warmUp = (text, to) => {
    const start = Math.max(0, to - warm), next = open(text, start);
    let left = Math.round(to * rate) - next.position;
    while (left > 0) { const chunk = next.render(Math.min(left, 8192)); if (!chunk) break; left -= chunk[0].length; }
    return next;
  };
  // Replace the renderer at the current position, cross-fading one short block so the join cannot click.
  // On a seam the fade is a millisecond, so the downbeat that lands there keeps its attack.
  function swap(text, fade = 2048) {
    const next = warmUp(text, at), old = renderer;
    const a = old.render(fade), b = next.render(fade);
    renderer = next; pending = null;
    if (!b) return;
    if (a && a[0].length === b[0].length) for (let i = 0; i < b[0].length; i++) {
      const w = i / b[0].length;
      b[0][i] = a[0][i] * (1 - w) + b[0][i] * w; b[1][i] = a[1][i] * (1 - w) + b[1][i] * w;
    }
    const seconds = b[0].length / rate;                 // read before posting: a transferred buffer is empty afterwards
    post({type: 'chunk', id, at, left: b[0], right: b[1], levels: next.levels()}, [b[0].buffer, b[1].buffer]);
    at += seconds;
  }
  function pump() {
    scheduled = false;
    if (!renderer || ended) return;
    if (at - heard > ahead) return;                     // far enough ahead; the next clock message wakes us
    try {
      if (pending && at >= pending.seam - 1e-6) swap(pending.text, 64);
      // Stop exactly on the seam so the longer score takes over on the downbeat.
      const want = pending ? Math.min(Math.round(slice * rate), Math.max(1, Math.round((pending.seam - at) * rate))) : Math.round(slice * rate);
      const chunk = renderer.render(want);
      if (!chunk) { ended = true; post({type: 'end', id, at, epoch}); return; }
      const [left, right] = chunk, seconds = left.length / rate;
      post({type: 'chunk', id, at, left, right, levels: renderer.levels()}, [left.buffer, right.buffer]);
      at += seconds;
    } catch (error) { ended = true; post({type: 'error', id, message: String(error?.message ?? error)}); return; }
    schedule();
  }
  function schedule() { if (!scheduled) { scheduled = true; defer(pump); } }
  return {
    handle(message) {
      try {
        if (message.type === 'load') {
          id = message.id; epoch = 0; heard = at = Math.max(0, message.from ?? 0); ended = false; pending = null;
          renderer = at > 0 ? warmUp(message.text, at) : open(message.text, 0);
          at = renderer.position / rate;
          schedule();
        } else if (message.type === 'extend') {
          if (!renderer) return;
          // A longer score is balanced as a whole, so its levels may differ a little from the shorter one's.
          // The change is made where the music itself changes: at the end of what was already written.
          // The stream keeps its id, so slices already on their way are still played.
          epoch = message.epoch ?? epoch + 1; ended = false;
          const seam = divergence(renderer.performance, perform(parseTrack(message.text)));
          if (at < seam - .05) pending = {text: message.text, seam};
          else swap(message.text);
          schedule();
        } else if (message.type === 'clock') { heard = message.time; schedule(); }
        else if (message.type === 'stop') { renderer = null; pending = null; }
      } catch (error) { post({type: 'error', id: message.id ?? id, message: String(error?.message ?? error)}); }
    }
  };
}
