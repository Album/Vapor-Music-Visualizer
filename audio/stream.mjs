import {parseTrack} from '../track/parse.mjs';
import {perform} from '../track/perform.mjs';
import {createRenderer} from './mixer.mjs';

// Streaming: render a score a slice at a time, a little ahead of where the
// listener is. This is the whole of what the browser worker does; it is kept
// free of worker globals so it can be driven from a test.
//
// Messages in:
//   {type: 'load', id, text, from}    start rendering `text` from `from` seconds
//   {type: 'extend', id, text}        the score grew: carry on into the new text without a gap
//   {type: 'clock', time}             where the listener is now (track seconds)
//   {type: 'stop'}
// Messages out (through `post(message, transfer)`):
//   {type: 'chunk', id, at, left, right, levels}
//   {type: 'end', id, at}             nothing more to render
//   {type: 'error', id, message}

export function createStream(post, {rate = 44100, ahead = 6, slice = .25, warm = 5, defer = fn => setTimeout(fn, 0)} = {}) {
  const cache = new Map();
  let renderer = null, id = 0, heard = 0, at = 0, scheduled = false, ended = false;
  const open = (text, from) => createRenderer(perform(parseTrack(text)), {rate, cache, from});
  // Run a renderer silently up to `to` so its echoes and reverb are already sounding when it takes over.
  const warmUp = (text, to) => {
    const start = Math.max(0, to - warm), next = open(text, start);
    let left = Math.round(to * rate) - next.position;
    while (left > 0) { const chunk = next.render(Math.min(left, 8192)); if (!chunk) break; left -= chunk[0].length; }
    return next;
  };
  function pump() {
    scheduled = false;
    if (!renderer || ended) return;
    if (at - heard > ahead) return;                     // far enough ahead; the next clock message wakes us
    try {
      const chunk = renderer.render(Math.round(slice * rate));
      if (!chunk) { ended = true; post({type: 'end', id, at}); return; }
      const [left, right] = chunk;
      post({type: 'chunk', id, at, left, right, levels: renderer.levels()}, [left.buffer, right.buffer]);
      at += left.length / rate;
    } catch (error) { ended = true; post({type: 'error', id, message: String(error?.message ?? error)}); return; }
    schedule();
  }
  function schedule() { if (!scheduled) { scheduled = true; defer(pump); } }
  return {
    handle(message) {
      try {
        if (message.type === 'load') {
          id = message.id; heard = at = Math.max(0, message.from ?? 0); ended = false;
          renderer = at > 0 ? warmUp(message.text, at) : open(message.text, 0);
          at = renderer.position / rate;
          schedule();
        } else if (message.type === 'extend') {
          if (!renderer) return;
          const next = warmUp(message.text, at), old = renderer, fade = 2048;
          // Cross-fade one short block from the old rendering into the new so the join cannot click.
          const a = old.render(fade), b = next.render(fade);
          id = message.id; renderer = next; ended = false;
          if (a && b && a[0].length === b[0].length) {
            for (let i = 0; i < b[0].length; i++) { const w = i / b[0].length; b[0][i] = a[0][i] * (1 - w) + b[0][i] * w; b[1][i] = a[1][i] * (1 - w) + b[1][i] * w; }
          }
          if (b) { post({type: 'chunk', id, at, left: b[0], right: b[1], levels: next.levels()}, [b[0].buffer, b[1].buffer]); at += b[0].length / rate; }
          schedule();
        } else if (message.type === 'clock') { heard = message.time; schedule(); }
        else if (message.type === 'stop') { renderer = null; }
      } catch (error) { post({type: 'error', id: message.id ?? id, message: String(error?.message ?? error)}); }
    }
  };
}
