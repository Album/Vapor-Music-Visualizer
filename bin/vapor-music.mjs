#!/usr/bin/env node
import {writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {createScore, midiFile} from 'vapor-music/score';

const help = 'Usage: vapor-music midi [--seed 21] [--bars 16] [--out music.mid]';
try {
  const args = process.argv.slice(2);
  if (args[0] === 'midi') args.shift();
  const {values} = parseArgs({args, options: {
    seed: {type:'string', default:'21'}, bars: {type:'string', default:'16'},
    out: {type:'string', default:'music.mid'}, help: {type:'boolean', short:'h'}
  }});
  if (values.help) console.log(help);
  else {
    const seed = Number(values.seed), count = Number(values.bars);
    if (!Number.isSafeInteger(count) || count < 1 || count > 4096)
      throw new RangeError('--bars must be an integer between 1 and 4096');
    const composer = createScore({seed}), bars = [];
    while (bars.length < count) bars.push(...composer.nextPair());
    bars.length = count;
    const bytes = midiFile(bars);
    await writeFile(values.out, bytes);
    console.log('Wrote ' + count + ' bars (' + bytes.length + ' bytes) to ' + values.out);
  }
} catch (error) {
  console.error(error.message);
  console.error(help);
  process.exitCode = 1;
}
