// Playing a score in a browser. The worker renders stereo slices ahead of the
// listener; this schedules them on an AudioContext sample-accurately and keeps
// one clock, `time`, that visuals can follow.
//
//   const playback = createPlayback({worker: new Worker(new URL('./worker.mjs', import.meta.url), {type: 'module'})});
//   await playback.load(text); playback.play();

const rate = 44100;

export function createPlayback({worker, context = null, destination = null, onEnd = null, onError = null, onLevels = null} = {}) {
  let ctx = context, out = null, id = 0, epoch = 0, origin = 0, from = 0, endAt = Infinity, playing = false, loaded = false, frozen = 0;
  let sources = [], pending = [], timer = null, ended = false, levels = [];
  const ensure = () => {
    if (!ctx) ctx = new (globalThis.AudioContext ?? globalThis.webkitAudioContext)({latencyHint: 'playback'});
    if (!out) { out = ctx.createGain(); out.connect(destination ?? ctx.destination); }
    return ctx;
  };
  const now = () => !loaded ? from : playing && ctx ? Math.min(endAt, from + Math.max(0, ctx.currentTime - origin)) : frozen;
  function place(chunk) {
    const buffer = ctx.createBuffer(2, chunk.left.length, rate);
    buffer.getChannelData(0).set(chunk.left); buffer.getChannelData(1).set(chunk.right);
    const source = ctx.createBufferSource();
    source.buffer = buffer; source.connect(out);
    let when = origin + (chunk.at - from);
    // A slice that arrives late moves the clock instead of being cut short.
    if (when < ctx.currentTime + .01) { origin += ctx.currentTime + .03 - when; when = origin + (chunk.at - from); }
    source.start(when);
    source.until = chunk.at + chunk.left.length / rate;
    sources.push(source);
    if (sources.length > 64) sources = sources.filter(s => origin + (s.until - from) > ctx.currentTime - 1);
  }
  worker.onmessage = ({data}) => {
    if (data.id !== id) return;
    if (data.type === 'chunk') {
      levels = data.levels; onLevels?.(levels, data.at);
      if (playing) place(data); else pending.push(data);
    } else if (data.type === 'end') { if ((data.epoch ?? 0) === epoch) endAt = data.at; }   // an end from before the score grew no longer holds
    else if (data.type === 'error') onError?.(new Error(data.message));
  };
  const tick = () => {
    const time = now();
    worker.postMessage({type: 'clock', time});
    if (playing && time >= endAt - .02 && !ended) { ended = true; playing = false; frozen = endAt; clearInterval(timer); timer = null; onEnd?.(); }
  };
  const silence = () => { for (const source of sources) { try { source.stop(); } catch { /* already stopped */ } } sources = []; pending = []; };
  return {
    get time() { return now(); },
    get playing() { return playing; },
    get context() { return ctx; },
    get levels() { return levels; },
    get ended() { return ended; },
    /** Begin rendering `text` from `at` seconds. Sound starts on play(). */
    load(text, at = 0) {
      silence();
      id++; epoch = 0; from = frozen = Math.max(0, at); endAt = Infinity; ended = false; loaded = true;
      if (ctx) origin = ctx.currentTime + .06;
      worker.postMessage({type: 'load', id, text, from});
      if (playing) origin = ctx.currentTime + .12;
    },
    /** The score grew at its end. Keeps playing; the new scenes follow without a gap. */
    extend(text) {
      // Everything already scheduled or on its way stays: the stream changes text where the two scores part ways.
      epoch++; endAt = Infinity; ended = false;
      worker.postMessage({type: 'extend', text, epoch});
    },
    async play() {
      ensure();
      if (ctx.state !== 'running') await ctx.resume();
      if (playing) return;
      if (ended) { this.load(this.text ?? '', 0); }
      origin = ctx.currentTime + .06 - (frozen - from);
      playing = true;
      for (const chunk of pending.splice(0)) place(chunk);
      timer ??= setInterval(tick, 120);
      tick();
    },
    async pause() {
      if (!playing) return;
      frozen = now(); playing = false;
      // Scheduled audio is dropped and rendered again from here on resume, so a pause is exact.
      const text = this.text;
      silence(); clearInterval(timer); timer = null;
      if (text) { id++; epoch = 0; from = frozen; worker.postMessage({type: 'load', id, text, from}); }
    },
    seek(at) { const text = this.text; if (text) this.load(text, at); },
    volume(value) { ensure(); out.gain.value = value; },
    dispose() {
      silence(); clearInterval(timer); timer = null; playing = false;
      worker.postMessage({type: 'stop'}); worker.terminate();
      if (ctx && !context) ctx.close();
    },
    text: null
  };
}
