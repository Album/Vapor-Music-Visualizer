import {instruments, voices} from './performance.mjs';

function whole(n, low, high) { return Number.isInteger(n) && n >= low && n <= high; }
function finite(n, low, high) { return Number.isFinite(n) && n >= low && n <= high; }

function checkBar(bar, index) {
  const bad = detail => { throw new TypeError(`Bar ${index + 1} has invalid ${detail}`); };
  if (!bar || typeof bar !== 'object') bad('data');
  if (!whole(bar.number, 0, Number.MAX_SAFE_INTEGER) || !whole(bar.movement, 1, Number.MAX_SAFE_INTEGER) ||
      !whole(bar.position, 0, Number.MAX_SAFE_INTEGER) || typeof bar.title !== 'string' ||
      typeof bar.dance !== 'string' || typeof bar.keyLabel !== 'string') bad('measure metadata');
  if (!bar.key || !whole(bar.key.pc, 0, 11) || typeof bar.key.minor !== 'boolean') bad('key');
  if (!Array.isArray(bar.meter) || bar.meter.length !== 2 ||
      !whole(bar.meter[0], 1, 32) || ![1, 2, 4, 8, 16, 32].includes(bar.meter[1]) ||
      bar.beats !== bar.meter[0] * 4 / bar.meter[1] || !finite(bar.qpm, 4, 1000)) bad('meter or tempo');
  if (!Array.isArray(bar.palette) || bar.palette.length > voices.length ||
      bar.palette.some(id => id !== null && !whole(id, 0, instruments.length - 1))) bad('palette');
  if (!Array.isArray(bar.notes)) bad('notes');
  for (const n of bar.notes) {
    if (!n || !whole(n.voice, 0, voices.length - 1) || !whole(n.tone, 0, instruments.length - 1) ||
        !whole(n.pitch, 0, 127) || !whole(n.velocity, 1, 127) || !finite(n.at, 0, bar.beats) ||
        !Number.isFinite(n.length) || n.length <= 0 || n.at + n.length > bar.beats + 1e-8) bad('performed note');
  }
}

/** Capture a detached JSON representation, including all optional performance gestures. */
export function createPerformance(bars) {
  if (!Array.isArray(bars)) throw new TypeError('A performance needs an array of bars');
  const saved = JSON.parse(JSON.stringify(bars));
  saved.forEach(checkBar);
  return {format: 'vapor-music', version: 1, bars: saved};
}

export function readPerformance(input) {
  const data = typeof input === 'string' ? JSON.parse(input) : input;
  if (data?.format !== 'vapor-music' || data.version !== 1)
    throw new RangeError('Unknown Vapor Music performance format or version');
  return createPerformance(data.bars);
}
