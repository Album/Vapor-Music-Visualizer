import {adsr, biquad, clamp, noiseSource, section, tau} from '../dsp.mjs';

// A harmonic series shaped by a spectral envelope: the method behind bowed
// strings, brass, reeds, flutes, organs and sung vowels. The source sets how
// fast the harmonics fall away, the formants are the resonances of the body
// or the mouth, and loudness opens the top as it does on a real instrument.
export const defaults = Object.freeze({
  slope: 9, odd: 0, formants: [], bright: 6, velBright: 1, drawbars: null,
  env: {a: .06, d: .2, s: .85, r: .18}, swell: 0,
  vib: 0, vibRate: 5.4, vibDelay: .22, drift: 3,
  voices: 1, detune: 8, spread: .7,
  breath: 0, breathHz: 2500, chiff: 0, velAmp: .65, vowels: null, vowelGlide: .35, consonant: 0, trem: 0, tremRate: 11
});

export const vowelFormants = Object.freeze({
  a: [[800, 14, 4], [1150, 10, 6], [2900, 6, 8], [3900, 3, 8]],
  e: [[500, 13, 5], [1800, 11, 8], [2550, 7, 9], [3500, 3, 8]],
  i: [[300, 12, 5], [2250, 11, 9], [3000, 8, 10], [3700, 3, 8]],
  o: [[470, 14, 5], [850, 10, 6], [2700, 4, 8], [3500, 2, 8]],
  u: [[340, 13, 5], [750, 8, 6], [2500, 2, 8], [3400, 1, 8]],
  m: [[280, 12, 4], [1100, -2, 6], [2500, -4, 8]]
});

const size = 2048;
function table(p, hz, rate, tilt, formants) {
  const data = new Float32Array(size + 1);
  const top = Math.min(72, Math.floor(rate * .44 / hz));
  for (let h = 1; h <= top; h++) {
    let gainDb;
    if (p.drawbars) {
      gainDb = p.drawbars[h] !== undefined ? 20 * Math.log10(Math.max(1e-4, p.drawbars[h])) : -90;
    } else {
      gainDb = -(p.slope + tilt) * Math.log2(h);
      if (p.odd && h % 2 === 0) gainDb -= p.odd * 24;
    }
    const f = h * hz;
    for (const [center, gain, q] of formants) {
      const x = (f - center) / (center / q);
      gainDb += gain / (1 + x * x);
    }
    const amp = 10 ** (gainDb / 20);
    if (amp < 1e-4) continue;
    const step = tau * h / size;
    for (let i = 0; i <= size; i++) data[i] += amp * Math.sin(step * i);
  }
  let peak = 1e-9;
  for (let i = 0; i <= size; i++) peak = Math.max(peak, Math.abs(data[i]));
  for (let i = 0; i <= size; i++) data[i] /= peak;
  return data;
}

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const env = adsr(p.env, note.dur);
  const count = Math.ceil((note.dur + p.env.r * 1.6 + .03) * rate);
  const voices = clamp(Math.round(p.voices), 1, 8), stereo = voices > 1;
  const left = new Float32Array(count), right = stereo ? new Float32Array(count) : null;
  const shapes = p.vowels ? p.vowels.map(v => vowelFormants[v] ?? vowelFormants.a) : [p.formants];
  const dark = shapes.map(f => table(p, note.hz, rate, p.bright, f));
  const light = shapes.map(f => table(p, note.hz, rate, 0, f));
  const noise = noiseSource(note.seed);
  const velGain = 1 - p.velAmp + p.velAmp * note.vel;
  const open = clamp(.5 + p.velBright * (note.vel - .6), 0, 1);
  const players = Array.from({length: voices}, (_, v) => {
    const position = voices === 1 ? 0 : v / (voices - 1) * 2 - 1, pan = position * p.spread;
    return {phase: voices === 1 ? 0 : (noise() + 1) / 2, cents: voices === 1 ? 0 : position * p.detune + noise() * 2,
      vibPhase: (noise() + 1) / 2, vibRate: p.vibRate * (1 + noise() * (voices === 1 ? 0 : .12)),
      wander: 0, gl: Math.cos((pan + 1) * Math.PI / 4), gr: Math.sin((pan + 1) * Math.PI / 4)};
  });
  const from = note.glideFrom ? 440 * 2 ** ((note.glideFrom - 69) / 12) : note.hz;
  const glide = Math.exp(-1 / (.07 * rate / 3));
  let hz = from;
  const scale = 1 / Math.sqrt(voices);
  const glideSamples = Math.max(1, p.vowelGlide * Math.min(note.dur, 1.2) * rate);
  for (let i = 0; i < count; i++) {
    const t = i / rate, level = env(t);
    if (hz !== note.hz) hz = note.hz + (hz - note.hz) * glide;
    // The tone brightens with the envelope, so an attack speaks and a release dulls.
    const bright = clamp(open * (.35 + .65 * level) + p.swell * level, 0, 1);
    const vibDepth = p.vib * clamp((t - p.vibDelay) / .35, 0, 1);
    const vowel = shapes.length > 1 ? clamp(i / glideSamples, 0, 1) * (shapes.length - 1) : 0;
    const v0 = Math.min(shapes.length - 1, Math.floor(vowel)), v1 = Math.min(shapes.length - 1, v0 + 1), vf = vowel - v0;
    let l = 0, r = 0;
    for (const player of players) {
      player.wander += .0004 * (noise() - player.wander);
      const cents = player.cents + vibDepth * Math.sin(tau * player.vibPhase) + p.drift * player.wander * 30;
      player.vibPhase += player.vibRate / rate;
      player.phase += hz * 2 ** (cents / 1200) / rate;
      if (player.phase >= 1) player.phase -= 1;
      const position = player.phase * size, index = position | 0, f = position - index;
      const read = data => data[index] + (data[index + 1] - data[index]) * f;
      let sample = (1 - bright) * read(dark[v0]) + bright * read(light[v0]);
      if (vf > 0) sample = sample * (1 - vf) + vf * ((1 - bright) * read(dark[v1]) + bright * read(light[v1]));
      l += sample * player.gl; r += sample * player.gr;
    }
    const gain = level * velGain * scale * (p.trem ? 1 - p.trem * (.5 + .5 * Math.sin(tau * p.tremRate * t)) : 1);
    if (stereo) { left[i] = l * gain; right[i] = r * gain; } else left[i] = (l + r) * .707 * gain;
  }
  // Air: breath or bow noise through the instrument's own resonance, strongest at the attack.
  if (p.breath || p.chiff || p.consonant) {
    const air = new Float32Array(count), attack = Math.max(1, Math.round(.05 * rate));
    for (let i = 0; i < count; i++) {
      const t = i / rate;
      const onset = Math.exp(-t / .03);
      air[i] = noise() * (p.breath * env(t) + p.chiff * onset + p.consonant * Math.exp(-t / .012)) * velGain;
    }
    section(biquad('bandpass', p.breathHz, rate, 1.1)).block(air);
    for (let i = 0; i < count; i++) { left[i] += air[i]; if (stereo) right[i] += air[i]; }
  }
  return stereo ? [left, right] : left;
}
