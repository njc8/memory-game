// The fight of chapter 4 (docs/STORY.md "The night (chapter 4): the fight"): its numbers and its tally.
// Lane J. Pure JS: the director (story.js, lane S) feeds it entity:died events and reads the four tallies.
//
// FIGHT is the one line of numbers meant to be tuned after the class has played it:
//   each    strokes a tally needs before its kind stops coming
//   kinds   the four kinds of monster, in the order their tallies sit under the goal
//   alive   how many monsters the horde keeps alive at once (game.entities.horde, lane E2)
//   ring    how far from your house (or the yard) they appear, in blocks: [nearest, farthest]
//
// createTally(fight = FIGHT) ->
//   count(type, by, playerId)  one monster went down: adds a stroke when a player's own hit beat it
//                              (by === playerId: a blot that burst by itself has by null), the type is one
//                              of the wanted kinds and its tally is not full. Returns true when it counted.
//   left()                     the kinds whose tally is not full yet, in `kinds` order (what the horde may
//                              still send: call game.entities.horde again when this changes)
//   list()                     [{type, n, of}] in `kinds` order: state.tallies, and facts.tallies
//   done                       every tally is full: the sun may come up
//   toJSON() / fromJSON(o)     {zombie: 3, ...}; a fall in the night keeps the tallies as they were
export const FIGHT = Object.freeze({
  each: 10,
  kinds: Object.freeze(['zombie', 'skeleton', 'spider', 'blot']),
  alive: 14,
  ring: Object.freeze([9, 20]),
});

export function createTally(fight = FIGHT) {
  const kinds = Array.isArray(fight.kinds) ? fight.kinds.slice() : [];
  const each = Math.max(1, Math.floor(Number(fight.each) || 0) || 1);
  const n = new Map(kinds.map(k => [k, 0]));
  return {
    count(type, by, playerId) {
      if (by == null || by !== playerId) return false;
      const have = n.get(type);
      if (have === undefined || have >= each) return false;
      n.set(type, have + 1);
      return true;
    },
    left: () => kinds.filter(k => n.get(k) < each),
    list: () => kinds.map(k => ({ type: k, n: n.get(k), of: each })),
    get done() { return kinds.every(k => n.get(k) >= each); },
    toJSON: () => Object.fromEntries(n),
    fromJSON(o) {
      for (const k of kinds) {
        const v = o && typeof o === 'object' ? Math.floor(Number(o[k])) : 0;
        n.set(k, Number.isFinite(v) ? Math.max(0, Math.min(each, v)) : 0);
      }
      return this;
    },
  };
}
