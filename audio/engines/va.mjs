import {adsr, clamp, noiseSource, pulseWave, sawWave, sine, svf, triWave} from '../dsp.mjs';

// Subtractive synthesis: up to three oscillators, optionally stacked in a
// detuned unison, through a resonant filter with its own envelope. This one
// engine covers leads, basses, pads, plucks, stabs and synth brass; a patch is
// only the numbers below.
export const defaults = Object.freeze({
  osc: [{wave: 'saw', level: 1}],
  unison: 1, detune: 0, spread: .6,
  sub: 0, noise: 0,
  filter: 'lp', cutoff: 2400, track: .5, res: .15, env: 0, velCut: 1,
  fenv: {a: .005, d: .25, s: .3, r: .2}, aenv: {a: .005, d: .2, s: .8, r: .12},
  vib: 0, vibRate: 5.2, vibDelay: .25, lfoCut: 0, lfoRate: .3, pwm: 0, pwmRate: .6,
  drive: 0, glide: .06, velAmp: .6, drift: 0, penv: 0, pdecay: .05
});

export function render(patch, note, rate) {
  const p = {...defaults, ...patch};
  const amp = adsr(p.aenv, note.dur), cut = adsr(p.fenv, note.dur);
  const total = note.dur + p.aenv.r * 1.6 + .02, count = Math.ceil(total * rate);
  const stereo = p.unison > 1 && p.spread > 0;
  const left = new Float32Array(count), right = stereo ? new Float32Array(count) : null;
  const noise = noiseSource(note.seed);
  const voices = [];
  const unison = clamp(Math.round(p.unison), 1, 9);
  for (let u = 0; u < unison; u++) {
    const position = unison === 1 ? 0 : u / (unison - 1) * 2 - 1;
    const pan = stereo ? position * p.spread : 0;
    voices.push({
      cents: position * p.detune + (noise() * p.drift),
      gl: Math.cos((pan + 1) * Math.PI / 4), gr: Math.sin((pan + 1) * Math.PI / 4),
      phases: p.osc.map(() => unison === 1 ? 0 : (noise() + 1) / 2)
    });
  }
  const filters = stereo ? [svf(rate), svf(rate)] : [svf(rate)];
  const second = p.filter === 'lp24' ? filters.map(() => svf(rate)) : null;
  const subGain = p.sub, noiseGain = p.noise;
  let subPhase = 0, vibPhase = 0, lfoPhase = (note.seed % 97) / 97, pwmPhase = (note.seed % 89) / 89;
  const target = note.hz, from = note.glideFrom ? 440 * 2 ** ((note.glideFrom - 69) / 12) : target;
  const glideRate = p.glide > 0 ? Math.exp(-1 / (p.glide * rate / 3)) : 0;
  let hz = from;
  const velGain = 1 - p.velAmp + p.velAmp * note.vel;
  const scale = 1 / Math.sqrt(unison) / Math.max(1, p.osc.reduce((sum, o) => sum + (o.level ?? 1), 0) * .8);
  const driveGain = 1 + p.drive * 6;
  const block = 16;
  for (let start = 0; start < count; start += block) {
    const t = start / rate;
    const envCut = cut(t), lfo = p.lfoCut ? sine(lfoPhase + t * p.lfoRate) * p.lfoCut : 0;
    const cutoffHz = p.cutoff * 2 ** (p.track * (note.pitch - 60) / 12 + p.env * envCut + p.velCut * (note.vel - .7) + lfo);
    for (const f of filters) f.set(cutoffHz, p.res);
    if (second) for (const f of second) f.set(cutoffHz, p.res * .5);
    const vibDepth = p.vib ? p.vib * clamp((t - p.vibDelay) / .3, 0, 1) : 0;
    const width = .5 + (p.pwm ? p.pwm * .45 * sine(pwmPhase + t * p.pwmRate) : 0);
    const end = Math.min(count, start + block);
    for (let i = start; i < end; i++) {
      if (hz !== target) hz = glideRate ? target + (hz - target) * glideRate : target;
      let bend = vibDepth ? 2 ** (vibDepth * sine(vibPhase) / 1200) : 1;
      if (p.penv) bend *= 2 ** (p.penv * Math.exp(-i / rate / p.pdecay) / 12);
      vibPhase += p.vibRate / rate;
      let l = 0, r = 0;
      for (const voice of voices) {
        const voiceHz = hz * bend * (voice.cents ? 2 ** (voice.cents / 1200) : 1);
        let sample = 0;
        for (let o = 0; o < p.osc.length; o++) {
          const osc = p.osc[o];
          const step = Math.min(.45, voiceHz * 2 ** ((osc.oct ?? 0) + ((osc.semi ?? 0) + (osc.cents ?? 0) / 100) / 12) / rate);
          let phase = voice.phases[o] + step;
          if (phase >= 1) phase -= 1;
          voice.phases[o] = phase;
          const level = osc.level ?? 1;
          switch (osc.wave) {
            case 'saw': sample += level * sawWave(phase, step); break;
            case 'pulse': case 'square': sample += level * pulseWave(phase, step, osc.width ?? width); break;
            case 'tri': sample += level * triWave(phase); break;
            default: sample += level * sine(phase);
          }
        }
        l += sample * voice.gl; r += sample * voice.gr;
      }
      if (subGain) {
        subPhase += hz * .5 / rate;
        if (subPhase >= 1) subPhase -= 1;
        const sub = subGain * sine(subPhase) * 1.2;
        l += sub * .707; r += sub * .707;
      }
      if (noiseGain) { const n = noise() * noiseGain; l += n * .707; r += n * .707; }
      l *= scale; r *= scale;
      if (!stereo) l = (l + r) * .707;
      if (p.drive) { l = Math.tanh(l * driveGain) / Math.tanh(driveGain) * .9; if (stereo) r = Math.tanh(r * driveGain) / Math.tanh(driveGain) * .9; }
      const a = amp(i / rate) * velGain;
      for (let ch = 0; ch < filters.length; ch++) {
        const f = filters[ch];
        let x = ch ? r : l;
        f.run(x);
        x = p.filter === 'bp' ? f.band : p.filter === 'hp' ? f.high : f.low;
        if (second) { second[ch].run(x); x = second[ch].low; }
        (ch ? right : left)[i] = x * a;
      }
    }
  }
  return stereo ? [left, right] : left;
}
