#!/usr/bin/env node
import {writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';

const help = `vapor-music: music as a URL

  vapor-music new [--style club] [--with jazz] [--seed 7]     write a new score, print its URL
  vapor-music check <url>                                     read a score: warnings, form, loudness and balance
  vapor-music render <url> [--out music.wav]                  render to a WAV file
  vapor-music evolve <url> [--steps 1]                        append scenes, print the longer URL
  vapor-music midi <url> [--out music.mid]                    export a score as MIDI
  vapor-music list instruments|effects|idioms|styles|spaces   what the language offers

A <url> is https://vapor.town/music/v19.… or just the part from v19 on.
(Earlier editions: vapor-music midi --seed 21 --bars 16 --out music.mid)`;

const site = 'https://vapor.town/music/';
try {
  const [command, ...rest] = process.argv.slice(2);
  const {values, positionals} = parseArgs({args: rest, allowPositionals: true, options: {
    style: {type: 'string'}, with: {type: 'string'}, seed: {type: 'string'}, out: {type: 'string'}, steps: {type: 'string', default: '1'},
    bars: {type: 'string', default: '16'}, help: {type: 'boolean', short: 'h'}}});
  const score = positionals[0];
  if (!command || command === 'help' || values.help) console.log(help);
  else if (command === 'new') {
    const {generate, surprise} = await import('../compose/index.mjs');
    const seed = Number(values.seed ?? Math.floor(Math.random() * 1e9));
    console.log(site + generate(values.style ? {style: values.style, with: values.with, seed} : surprise(seed)));
  } else if (command === 'list') {
    const what = positionals[0];
    if (what === 'instruments') { const {instruments} = await import('../track/catalog.mjs'); for (const i of instruments) console.log(i.family.padEnd(8), i.id.padEnd(12), i.name); }
    else if (what === 'effects') { const {insertOrder} = await import('../audio/fx.mjs'); for (const e of insertOrder) console.log(e.name.padEnd(7), e.args.padEnd(16), e.about); }
    else if (what === 'spaces') { const {spaces} = await import('../audio/fx.mjs'); for (const [name, s] of Object.entries(spaces)) console.log(name.padEnd(10), s.about); }
    else if (what === 'idioms') { const {kitIdioms, clipIdioms} = await import('../track/idioms.mjs'); console.log('drums:  ' + Object.keys(kitIdioms).join(' ')); console.log('parts:  ' + Object.keys(clipIdioms).join(' ')); }
    else if (what === 'styles') { const {styles} = await import('../compose/styles.mjs'); for (const [id, s] of Object.entries(styles)) console.log(id.padEnd(10), s.about); }
    else throw new RangeError('List one of: instruments, effects, idioms, styles, spaces');
  } else if (command === 'midi' && !score) {
    const {createScore, midiFile} = await import('../score.mjs');
    const seed = Number(values.seed ?? 21), count = Number(values.bars);
    if (!Number.isSafeInteger(count) || count < 1 || count > 4096) throw new RangeError('--bars must be an integer between 1 and 4096');
    const composer = createScore({seed}), bars = [];
    while (bars.length < count) bars.push(...composer.nextPair());
    bars.length = count;
    const bytes = midiFile(bars), out = values.out ?? 'music.mid';
    await writeFile(out, bytes);
    console.log('Wrote ' + count + ' bars (' + bytes.length + ' bytes) to ' + out);
  } else {
    if (!score) throw new RangeError('Give a score URL');
    const {parseTrack, perform, trackMidi} = await import('../track/index.mjs');
    const track = parseTrack(score), performance = perform(track);
    if (command === 'check' || command === 'render') {
      const {renderAll, report, encodeWav} = await import('../audio/index.mjs');
      const mix = renderAll(performance), r = report(mix.left, mix.right, mix.rate);
      for (const warning of performance.warnings) console.log('warning: ' + warning);
      console.log(`${track.title || 'Untitled'}: ${performance.seconds.toFixed(1)} s, ${performance.events.length} notes, ${track.tempo} bpm`);
      console.log('form:  ' + performance.sections.map(s => `${s.name}(${s.bars})`).join(' '));
      console.log('parts: ' + performance.parts.filter(p => !p.hidden).map(p => `${p.id}=${p.inst}`).join(' '));
      console.log(`mix:   ${r.lufs} LUFS, peak ${r.peakDb} dB, width ${r.width} dB; ` + Object.entries(r.bands).map(([k, v]) => `${k} ${v}`).join(', '));
      if (command === 'render') { const out = values.out ?? 'music.wav'; await writeFile(out, encodeWav(mix.left, mix.right, mix.rate)); console.log('Wrote ' + out); }
      if (performance.warnings.length) process.exitCode = 2;
    } else if (command === 'evolve') {
      const {evolve} = await import('../compose/index.mjs');
      let text = score;
      for (let i = 0; i < Math.max(1, Number(values.steps) || 1); i++) { const step = evolve(text); text = step.text; console.error(step.scene + ': ' + step.about); }
      console.log(site + text);
    } else if (command === 'midi') {
      const out = values.out ?? 'music.mid', bytes = trackMidi(performance);
      await writeFile(out, bytes);
      console.log('Wrote ' + out + ' (' + bytes.length + ' bytes)');
    } else throw new RangeError('Unknown command: ' + command);
  }
} catch (error) {
  console.error(error.message);
  console.error('Run `vapor-music help` for usage.');
  process.exitCode = 1;
}
