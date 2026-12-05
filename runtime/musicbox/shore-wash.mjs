// A scored Ambient passage opens one distant shore. Each swell has a low
// approach, a brighter spilling crest, then a darker, longer return.
const step = 0.18, release = 0.7, period = 9.8;
const ease = x => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));

function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function noise(ctx, seed) {
  // A common centre survives a mono fold. Independent decorrelated noise
  // gives the upper water width without displacing the low musical pedal.
  const rate = Math.min(ctx.sampleRate, 22050), length = Math.round(4.713 * rate);
  const buffer = ctx.createBuffer(2, length, rate);
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  const next = random(seed ^ 0xfd5245af);
  let low = 0, sideLow = 0;
  for (let i = 0; i < length; i++) {
    const white = next() * 2 - 1, side = next() * 2 - 1;
    low += 0.11 * (white - low);
    sideLow += 0.17 * (side - sideLow);
    const mid = 0.47 * white + 0.85 * low, width = 0.24 * side + 0.38 * sideLow;
    // The loop passes through zero on both sides, ahead of the band filters.
    const seam = Math.min(1, i / 40, (length - i - 1) / 40);
    left[i] = seam * (mid + width);
    right[i] = seam * (mid - width);
  }
  return buffer;
}

function swell(seed, index) {
  const r = random(seed ^ Math.imul(index + 1, 0x9e3779b9));
  return {
    crest: index * period + 3.3 + 2.0 * (r() - 0.5),
    approach: 2.2 + 0.9 * r(),
    retreat: 4.7 + 1.8 * r(),
    height: (0.67 + 0.39 * r()) * (0.91 + 0.09 * Math.sin(index * 1.27)),
    pan: 0.56 * (r() - 0.5), frequency: 1270 + 670 * r()
  };
}

function envelope(time, peak, rise, fall) {
  return time < peak ? ease(1 - (peak - time) / rise) : ease(1 - (time - peak) / fall);
}

export function createShoreWash(ctx, destination) {
  const scenes = new Set();
  let current, prepared;
  function bufferFor(seed) {
    if (current?.seed === seed) return current.sources[0].buffer;
    if (prepared?.seed !== seed) prepared = {seed, buffer: noise(ctx, seed)};
    return prepared.buffer;
  }
  function dispose(s) {
    if (!scenes.delete(s)) return;
    for (const source of s.sources) source.onended = null;
    for (const node of s.nodes) node.disconnect();
    if (current === s) current = null;
  }
  function create(seed, at, buffer) {
    const nodes = [], sources = [];
    function band(cut, freq, rate, offset) {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain();
      const pan = ctx.createStereoPanner?.();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rate;
      filter.type = cut;
      filter.frequency.setValueAtTime(freq, at);
      filter.Q.value = 0.58;
      level.gain.value = 0;
      source.connect(filter).connect(level);
      if (pan) {
        pan.pan.setValueAtTime(0, at);
        level.connect(pan).connect(destination);
        nodes.push(pan);
      }
      else level.connect(destination);
      sources.push(source);
      nodes.push(source, filter, level);
      source.start(at, offset);
      return {filter, level, pan};
    }
    const body = band('bandpass', 300, 0.71, 0.1);
    const foam = band('bandpass', 1400, 1.07, 2.284);
    const s = {seed, since: at, end: at, body, foam, sources, nodes, index: -1, lastBody: 0, lastFoam: 0};
    // Both branches share one stop time and retire together.
    sources[1].onended = () => dispose(s);
    scenes.add(s);
    current = s;
    return s;
  }
  function schedule(seed, at, end, focus, buffer) {
    const s = current?.seed === seed && Math.abs(current.end - at) < 0.003 ? current : create(seed, at, buffer ?? bufferFor(seed));
    if (prepared?.seed === seed) prepared = undefined;
    for (const [band, level] of [[s.body, s.lastBody], [s.foam, s.lastFoam]]) {
      band.level.gain.cancelScheduledValues(at + 0.000001);
      band.level.gain.setValueAtTime(level, at);
    }
    function control(t) {
      const age = t - s.since, index = Math.floor(age / period);
      if (s.index !== index) {
        s.index = index;
        // Neighboring crests can send their last undertow over the slot edge.
        s.waves = [index - 1, index, index + 1].filter(i => i >= 0).map(i => swell(seed, i));
      }
      let body = 0, foam = 0, cutoff = 0, pan = 0;
      for (const w of s.waves) {
        const b = w.height * (envelope(age, w.crest, w.approach, w.retreat * 0.72) +
          0.40 * envelope(age, w.crest + 2.3, 1.6, w.retreat * 0.65));
        const f = w.height * (envelope(age, w.crest + 0.48, 0.88, w.retreat * 0.61) +
          0.26 * envelope(age, w.crest + 2.08, 0.57, 1.46));
        body += b;
        foam += f;
        cutoff += f * w.frequency;
        pan += b * w.pan;
      }
      const space = 1 - 0.28 * focus(t);
      s.lastBody = 0.10 * body * space;
      s.lastFoam = 0.042 * foam * space;
      s.body.level.gain.linearRampToValueAtTime(s.lastBody, t);
      s.foam.level.gain.linearRampToValueAtTime(s.lastFoam, t);
      s.body.filter.frequency.linearRampToValueAtTime(215 + 200 * body, t);
      s.foam.filter.frequency.linearRampToValueAtTime(820 + 0.57 * cutoff, t);
      s.body.pan?.pan.linearRampToValueAtTime(0.52 * pan, t);
      s.foam.pan?.pan.linearRampToValueAtTime(pan + 0.13 * Math.sin(age * 0.47), t);
    }
    const next = Math.floor((at - s.since) / step + 1e-7) + 1;
    for (let t = s.since + next * step; t < end - 0.001; t += step) control(t);
    control(end);
    for (const band of [s.body, s.foam]) band.level.gain.linearRampToValueAtTime(0, end + release);
    for (const source of s.sources) source.stop(end + release + 0.005);
    s.end = end;
  }
  return {
    bufferFor, schedule,
    count: () => scenes.size,
    retire() {
      prepared = undefined;
      for (const s of scenes) if (ctx.currentTime > s.end + release + 0.02) dispose(s);
    },
    close() {
      prepared = undefined;
      for (const s of scenes) {
        for (const source of s.sources) source.stop();
        dispose(s);
      }
    }
  };
}
