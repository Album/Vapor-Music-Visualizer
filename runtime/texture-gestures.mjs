const within = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const seed = n => Number.isInteger(n) && within(n, 0, 0xffffffff);

export function validBend(curve, edition) {
  if (curve === undefined) return true;
  const ordered = edition >= 16;
  return Array.isArray(curve) && (!ordered || curve.length > 0) &&
    curve.every((point, i) => Array.isArray(point) && point.length === 2 &&
      within(point[0], 0, 1) && Number.isFinite(point[1]) &&
      (!ordered || (i ? point[0] > curve[i-1][0] : point[0] === 0)));
}

export function checkGrain(grain, edition) {
  if (grain === undefined) return;
  if (!(edition >= 16) || !grain || !['repeat', 'lift', 'reverse'].includes(grain.motion) ||
      !seed(grain.seed) || !within(grain.amount, 0, 1))
    throw new RangeError('Invalid granular delay gesture');
}

export function checkEnvironment(event, edition, beats) {
  if (event === undefined) return;
  if (!(edition >= 16) || !event || !['wind', 'brook', 'insects', 'surf'].includes(event.kind) ||
      !seed(event.seed) || !within(event.level, 0, 1) || !within(event.pan, -1, 1) ||
      !within(event.at, 0, beats) || !Number.isFinite(event.length) || event.length <= 0 ||
      event.at + event.length > beats + 1e-8)
    throw new RangeError('Invalid environmental sound gesture');
}
