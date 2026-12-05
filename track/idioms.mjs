// Named idioms are clips with a name: `drums:~house` or `bass:~walk`. Each is
// written in the score language itself, so the list doubles as a phrase book.
// A kit idiom is a set of lanes; a pitched idiom is one clip.

export const kitIdioms = Object.freeze({});
export const clipIdioms = Object.freeze({});

export function expandIdiom(name, role, warn) {
  const found = role === 'kit' ? kitIdioms[name] : clipIdioms[name];
  if (!found) { warn?.('Unknown idiom ~' + name); return null; }
  return found;
}
