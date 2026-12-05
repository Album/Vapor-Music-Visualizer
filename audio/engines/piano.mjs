import {biquad, clamp, noiseSource, section, tau} from '../dsp.mjs';

// A piano note as its partials: stretched slightly sharp by string
// stiffness, struck by a felt hammer that brightens with force, each partial
// dying in two stages (the quick first ring and the long aftersound), with a
// second string a hair out of tune for the slow beat of a real unison.
export const defaults = Object.freeze({
  hammer: 1, felt: 0, sustain: 1, thump: .5, detune: .7, velAmp: .8, damp: .09
});

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const pitch = note.pitch, hz = note.hz, vel = note.vel;
  const stiffness = 1e-4 * 2 ** ((pitch - 28) / 15);
  const ringTime = 7 * p.sustain * 2 ** (-(pitch - 40) / 15);
  const dampers = pitch < 90;
  const held = note.ring ? ringTime * 3 : note.dur;
  const total = Math.min(ringTime * 3, held + (dampers ? p.damp * 7 : ringTime * 3) + .05);
  const count = Math.max(64, Math.ceil(total * rate));
  const out = new Float32Array(count);
  // Felt hardens with speed: a soft touch rolls off near 1 kHz, a hard one opens past 8 kHz.
  const corner = (700 + 7600 * clamp(vel, 0, 1) ** 1.7 * p.hammer) * 2 ** ((pitch - 60) / 30) * (1 - .6 * p.felt);
  const strings = pitch > 44 ? 2 : 1;
  const partials = Math.min(48, Math.floor(rate * .45 / hz));
  const add = (f, gain, decay) => {
    const w = tau * f / rate, r = Math.exp(-1 / (decay * rate));
    const a = 2 * r * Math.cos(w), b = r * r;
    let y1 = gain * Math.sin(w), y2 = 0;
    const end = Math.min(count, Math.ceil(decay * 6.5 * rate));
    for (let i = 0; i < end; i++) {
      out[i] += y1;
      const y = a * y1 - b * y2;
      y2 = y1; y1 = y;
    }
  };
  let norm = 0;
  for (let k = 1; k <= partials; k++) {
    const f = k * hz * Math.sqrt(1 + stiffness * k * k);
    if (f > rate * .45) break;
    // The hammer strikes about an eighth of the way along, thinning every eighth partial.
    const strike = .25 + .75 * Math.abs(Math.sin(Math.PI * k / 8.3));
    const gain = strike / k ** .85 / (1 + (f / corner) ** 2.4);
    if (gain < 2e-4) continue;
    norm += gain;
    const decay = ringTime / (1 + .22 * (k - 1) ** 1.25);
    for (let s = 0; s < strings; s++) {
      const mistune = s ? 2 ** (p.detune * (1 + .13 * k) / 1200) : 1, share = strings === 2 ? (s ? .42 : .58) : 1;
      add(f * mistune, gain * share * .72, decay * .32);
      add(f * mistune, gain * share * .28, decay * 1.7);
    }
  }
  const level = 1 / Math.max(.5, norm) * (1 - p.velAmp + p.velAmp * vel ** 1.3);
  // The hammer itself: a low knock and a little felt noise.
  if (p.thump) {
    const noise = noiseSource(note.seed), length = Math.min(count, Math.round(.03 * rate));
    let low = 0;
    const knock = tau * (90 + pitch) / rate;
    for (let i = 0; i < length; i++) {
      low += .12 * (noise() - low);
      const fall = (1 - i / length) ** 2;
      out[i] += (low * .9 + .5 * Math.sin(knock * i)) * p.thump * .22 * fall * norm * (.4 + vel);
    }
  }
  const off = Math.round(held * rate), dampRate = Math.exp(-1 / (p.damp * rate));
  let release = 1;
  const attack = Math.max(1, Math.round((.0012 + .004 * p.felt) * rate));
  for (let i = 0; i < count; i++) {
    if (i >= off && dampers) release *= dampRate;
    out[i] *= level * release * (i < attack ? i / attack : 1);
  }
  // The soundboard lifts the low mids and softens the very top.
  section(biquad('peak', 220, rate, .8, 2.5)).block(out);
  if (p.felt) section(biquad('lowpass', 5200 - 2600 * p.felt, rate, .6)).block(out);
  return out;
}
