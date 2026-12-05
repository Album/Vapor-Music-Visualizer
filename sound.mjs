import {makeInstrument} from './runtime/musicbox/sound.mjs';
export {makeInstrument};
export {createTransport} from './runtime/transport.mjs';
export {createBar, definePatch, instrument, instruments, voices} from './runtime/performance.mjs';
export {createPerformance, readPerformance} from './runtime/performance-format.mjs';

export function createInstrument(context, {destination = context.destination, patches = {}} = {}) {
  return makeInstrument(context, destination, patches);
}
