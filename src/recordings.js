import { SOUNDS } from './sounds.js';

/* The recordings, fetched and decoded once and then played from memory as often as needed. One that can't be fetched or read
   stays missing, and whoever plays it falls back on a synthesised sound. */
const takes = new Map();
let loading;

export const load = ctx => loading ||= Promise.all(SOUNDS.map(async file => {
  try {
    const answer = await fetch('sound/' + file);
    if (answer.ok) takes.set(file.replace(/\..*/, ''), await ctx.decodeAudioData(await answer.arrayBuffer()));
  } catch { /* left out */ }
}));
export const take = name => takes.get(name);
/** A shuffled bag: every one of `names` comes up before any comes up again, and never the same one twice in a row. */
export function bag(names) {
  let left = [], last;
  return () => {
    if (!left.length) left = [...names];
    const fresh = left.filter(n => n !== last), from = fresh.length ? fresh : left;
    last = from[Math.floor(Math.random() * from.length)];
    left.splice(left.indexOf(last), 1);
    return last;
  };
}
