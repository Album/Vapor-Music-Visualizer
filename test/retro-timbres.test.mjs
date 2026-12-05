import test from 'node:test';
import assert from 'node:assert/strict';
import {Score, createBar, createPerformance, definePatch, instrument, midiFile} from '../score.mjs';
import {resonator, sampleRate} from '../runtime/musicbox/resonators.mjs';
import {studioZone} from '../runtime/musicbox/studio-patches.mjs';
import {timbres} from '../runtime/musicbox/forms.mjs';

const hz = pitch => 440 * 2 ** ((pitch - 69) / 12);
const source = (variant, pitch, firm = false, gate = 1.7) =>
  resonator(variant === 'circuit-kit' ? 'kit' : 'studioSynth', pitch, firm, false, 'keys', 'body', 'center', gate, variant);
function rms(samples, start, duration) {
  const a = Math.floor(start * sampleRate), b = Math.min(samples.length, a + Math.floor(duration * sampleRate));
  let power = 0;
  for (let i = a; i < b; i++) power += samples[i] ** 2;
  return Math.sqrt(power / (b - a));
}
function tone(samples, at, length, frequency) {
  const n = Math.round(length * sampleRate), a = Math.round(at * sampleRate);
  const omega = 2 * Math.PI * frequency / sampleRate;
  let real = 0, imag = 0;
  for (let i = 0; i < n; i++) {
    const window = .5 - .5 * Math.cos(2 * Math.PI * i / n), x = samples[a+i] * window;
    real += x * Math.cos(i * omega); imag += x * Math.sin(i * omega);
  }
  return 4 * Math.hypot(real, imag) / n;
}

test('electronic bass holds its tuned centre, analog pulse sustains and digital bell loses its upper sideband', () => {
  const bass = source('contour-bass', 40), poly = source('chorus-poly', 60), bell = source('fm-bell-keys', 67);
  assert.ok(tone(bass, .38, .25, hz(40)) > .65);
  assert.ok(tone(bass, .04, .11, 5 * hz(40)) > 2.1 * tone(bass, .50, .22, 5 * hz(40)));
  assert.ok(rms(poly, .60, .18) > .38 * rms(poly, .10, .18));
  const f = hz(67);
  assert.ok(tone(bell, .025, .12, f * 3.515) > 3 * tone(bell, .7, .16, f * 3.515));
  assert.ok(rms(bell, .95, .12) < .46 * rms(bell, .035, .12));
  assert.ok(tone(source('fm-bell-keys', 67, true), .025, .12, f * 3.515) > 1.28 * tone(bell, .025, .12, f * 3.515));
  assert.deepEqual(source('chorus-poly', 60), poly);
});

test('extreme hand-written retro gates never allocate unbounded PCM and long held bass/poly loops meet smoothly', () => {
  for (const id of ['contour-bass','chorus-poly','fm-bell-keys']) {
    const patch = timbres[instrument(id).tone];
    const n = {pitch: 45, velocity: 71}, z = studioZone(patch, n, 1920);
    const pcm = source(z.variant, z.root, z.firm, z.gate);
    if (id === 'fm-bell-keys') {
      assert.equal(z.gate, 9);
      assert.ok(rms(pcm, 8.75, .10) < .002);
    } else {
      assert.equal(z.gate, 1.75);
      const [a, b] = z.loop.map(s => Math.round(s * sampleRate));
      // Last output sample and slope must enter the following loop's start
      // just as the same waveform did on its first pass.
      assert.ok(Math.abs(pcm[b-1] - pcm[a-1]) < 1e-6);
      assert.ok(Math.abs((pcm[b-1]-pcm[b-2]) - (pcm[a-1]-pcm[a-2])) < 1e-4);
    }
  }
});

test('original electronic drum roles have separate attacks, hat decays and a pitched tom family', () => {
  const pitches = [36,37,38,39,42,46,49,51,70,41,43,45,47,48,50];
  const kit = new Map(pitches.map(p => [p,source('circuit-kit',p,true)]));
  for (const samples of kit.values()) {
    assert.ok(samples.every(x => Number.isFinite(x) && Math.abs(x) <= 1.000001));
    assert.ok(rms(samples,.003,.025) > .037);
  }
  assert.ok(tone(kit.get(36), .095, .16, 52) > .18);
  assert.ok(rms(kit.get(42), .10, .032) < .12 * rms(kit.get(46), .10, .032));
  assert.ok(rms(kit.get(39), .034, .006) > 1.3 * rms(kit.get(39), .026, .006));
  const low = tone(kit.get(41),.12,.14,90), high = tone(kit.get(50),.12,.14,191);
  assert.ok(low > .13 && high > .11);
  assert.ok(tone(kit.get(41),.12,.14,191) < low * .12 && tone(kit.get(50),.12,.14,90) < high * .12);
  assert.deepEqual(source('circuit-kit',38,true),kit.get(38));
});

function events(bytes) {
  const result = [], view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let i = 14;
  const variable = () => { let v = 0, b; do { b = bytes[i++]; v = v * 128 + (b & 127); } while (b & 128); return v; };
  while (i < bytes.length) {
    const end = i + 8 + view.getUint32(i + 4); i += 8;
    let tick = 0;
    while (i < end) {
      tick += variable(); const status = bytes[i++];
      if (status === 255) { i++; const n = variable(); i += n; continue; }
      const a = bytes[i++], b = (status & 0xe0) === 0xc0 ? undefined : bytes[i++];
      result.push({tick,status,a,b});
    }
  }
  return result;
}

test('stable edition-18 instruments export the electronic GM drum program and restore the acoustic kit', () => {
  assert.deepEqual(['contour-bass','chorus-poly','fm-bell-keys','circuit-kit'].map(id => instrument(id).tone),[56,57,58,59]);
  const sampler = (edition, id, number) => createBar({edition,number,notes: [36,38,42].map((pitch,i) =>
    ({voice:6, instrument:id, pitch, at:i, length:.17, velocity:70+i}))});
  const normal = sampler(18,'drum-kit',0), machine = sampler(18,'circuit-kit',1), again = sampler(18,'drum-kit',2);
  assert.throws(() => definePatch({id:'custom-kit',name:'Custom kit',range:[36,72],midi:{instrument:'circuit-kit'},
    render:()=>new Float32Array([0])}),/pitched/);
  assert.throws(() => sampler(17,'circuit-kit',0), /edition/);
  assert.throws(() => createPerformance([{...machine,edition:17}]), /palette/);
  const output = events(midiFile([normal,machine,again]));
  assert.deepEqual(output.filter(e=>e.status===0xc9).map(e=>e.a),[24,0]);
  assert.deepEqual(output.filter(e=>e.status===0x99).map(e=>[e.a,e.b]),
    Array.from({length:3},()=>[[36,70],[38,71],[42,72]]).flat());
  assert.deepEqual(events(midiFile([sampler(17,'drum-kit',0)])).filter(e=>e.status===0xc9),[]);
  assert.deepEqual(events(midiFile([machine,sampler(17,'drum-kit',2)])).filter(e=>e.status===0xc9).map(e=>e.a),[24,0]);
});

test('city-pop bass anticipations stay down through the next measure and enter audibly on a cold excerpt', () => {
  const score = Score.fromAddress({edition:18,seed:4,blend:3,harmony:3,density:3,atmosphere:1});
  const [previous,next] = score.pair();
  const pickup = previous.notes.find(n => n.popRole === 'bass anticipation');
  const held = next.notes.find(n => n.bassTie);
  assert.ok(pickup && held,'audible anticipation and arrival in the opening written pair');
  assert.equal(held.pitch, pickup.pitch);
  assert.equal(held.tone, instrument('contour-bass').tone);
  const opened = events(midiFile([previous,next]));
  const boundary = previous.beats * 480;
  const keys = opened.filter(e => e.a === held.pitch && (e.status === 147 || e.status === 131));
  assert.ok(keys.some(e => e.tick === Math.round(pickup.at * 480) && e.status === 147));
  assert.ok(!keys.some(e => e.tick === boundary));
  assert.ok(keys.some(e => e.tick === boundary + Math.round(held.length * 480) && e.status === 131));
  const cold = events(midiFile([next]));
  assert.ok(cold.some(e => e.tick === 0 && e.status === 147 && e.a === held.pitch && e.b === held.velocity));
  const changed = {...next,notes:next.notes.map(n => n === held ? {...n,tone:instrument('muted-synth-bass').tone} : n)};
  assert.ok(events(midiFile([previous,changed])).some(e => e.tick === boundary && e.status === 147 && e.a === held.pitch));
});

test('a custom PCM program that borrows Contour bass attacks separately from the stock bass', () => {
  const custom=definePatch({id:'custom-contour',name:'Custom contour',range:[32,60],
    midi:{instrument:'contour-bass',program:39},render:()=>new Float32Array([.1])});
  const bar=(instrument,bassTie)=>createBar({edition:18,qpm:100,meter:[1,4],notes:[
    {instrument,voice:3,pitch:40,at:0,length:1,velocity:64,bassTie}]});
  const bytes=events(midiFile([bar('contour-bass',false),bar(custom,true),bar('contour-bass',true)]));
  assert.deepEqual(bytes.filter(e=>e.status===195).map(e=>[e.tick,e.a]),[[0,38],[480,39],[960,38]]);
  assert.deepEqual(bytes.filter(e=>e.status===147).map(e=>e.tick),[0,480,960]);
});
