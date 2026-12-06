// Note data for the visualizer: one pass through the real engine, flattened.
import {readFileSync, writeFileSync} from 'node:fs';
import {parseTrack, perform} from '../index.mjs';

const COLORS = ['#f4f4f1', '#8b7bff', '#e05bd0', '#2dd4bf', '#a06bff', '#f3d34a', '#f9739f', '#4cc9f0', '#f08a3c', '#9be15d'];
//   node tools/notes.mjs [songs.json] [notes.json]
const SRC = process.argv[2] || 'songs.json';
const OUT = process.argv[3] || 'notes.json';
const songs = JSON.parse(readFileSync(SRC, 'utf8'));
const r = (n, k = 3) => Math.round(n * 10 ** k) / 10 ** k;

const tracks = songs.songs.map((song) => {
  const p = perform(parseTrack(song.url));
  const parts = p.parts.map((part, i) => ({
    id: part.id,
    name: part.name,
    inst: part.inst,
    kind: part.kind,
    color: COLORS[i % COLORS.length],
    notes: p.events.filter((e) => e.part === i).map((e) => [r(e.t, 2), e.pitch, r(e.d, 2), r(e.vel, 2)])
  }));
  return {
    slug: song.slug,
    title: song.title,
    bpm: song.bpm,
    mp3: song.mp3,
    duration: r(p.events.reduce((m, e) => Math.max(m, e.t + e.d), 0) + 2, 1),
    scenes: p.sections.map((s) => ({name: s.name, start: r(s.start, 2), end: r(s.end, 2)})),
    parts
  };
});

const out = {generated: new Date().toISOString(), tracks};
writeFileSync(OUT, JSON.stringify(out));
console.log(JSON.stringify(tracks.map((t) => ({title: t.title, dur: t.duration, parts: t.parts.length, notes: t.parts.reduce((n, p) => n + p.notes.length, 0)}))));
