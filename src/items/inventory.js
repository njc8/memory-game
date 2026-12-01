// A player's satchel: 36 slots (0-8 the hotbar, 9-35 the satchel). Each slot holds one item key or null.
// Nothing stacks and nothing runs out, so a key appears in at most one slot. Pure (no DOM).
//
// set(i, key) keeps that rule by swapping: if `key` already sits in slot j, slot j takes whatever slot i
// held. That makes one authority.setSlot call a complete move or swap, which matters in multiplayer.
import { items } from './items.js';

export const SLOT_COUNT = 36;
export const HOTBAR_SIZE = 9;

export function createInventory() {
  const inv = {
    slots: new Array(SLOT_COUNT).fill(null),
    selected: 0,

    get: i => inv.slots[i] ?? null,
    has: key => !!key && inv.slots.includes(key),
    indexOf: key => (key ? inv.slots.indexOf(key) : -1),
    held: () => inv.slots[inv.selected] ?? null,

    // First empty slot in [from, to), or -1.
    firstEmpty(from = 0, to = SLOT_COUNT) {
      for (let i = from; i < to; i++) if (inv.slots[i] == null) return i;
      return -1;
    },

    set(i, key) {
      if (!Number.isInteger(i) || i < 0 || i >= SLOT_COUNT) return false;
      key = key || null;
      const j = key ? inv.slots.indexOf(key) : -1;
      if (j >= 0 && j !== i) inv.slots[j] = inv.slots[i];
      inv.slots[i] = key;
      return true;
    },

    // Pack a gathered `key`: the first empty hotbar slot, else the first empty satchel slot, but never an
    // empty hand. Breaking needs a tool or nothing in hand, so the selected slot is passed over while it is
    // empty and any other slot is free: you can keep punching trees with the hand that punched the first.
    // Returns the slot it is in (its existing slot if it was already carried), or -1 when full.
    add(key) {
      if (!key) return -1;
      const at = inv.slots.indexOf(key);
      if (at >= 0) return at;
      let i = -1;
      for (let k = 0; k < SLOT_COUNT && i < 0; k++) if (inv.slots[k] == null && k !== inv.selected) i = k;
      if (i < 0) i = inv.firstEmpty();
      if (i >= 0) inv.slots[i] = key;
      return i;
    },

    // Bring `key` to hand (a thing just made, or taken from a chest). Already in the hotbar: that slot is
    // selected. Otherwise it goes into the selected slot when that is empty, else the first empty hotbar
    // slot, else the selected slot, whose thing moves to the first empty satchel slot (or changes places
    // with `key` when `key` came from the satchel). Returns the slot, now the selected one, or -1 when the
    // satchel is full and `key` is not carried.
    toHand(key) {
      if (!key) return -1;
      const at = inv.slots.indexOf(key);
      if (at >= 0 && at < HOTBAR_SIZE) { inv.selected = at; return at; }
      let i = inv.slots[inv.selected] == null ? inv.selected : inv.firstEmpty(0, HOTBAR_SIZE);
      if (i < 0) {
        i = inv.selected;
        if (at < 0) {
          const spare = inv.firstEmpty(HOTBAR_SIZE, SLOT_COUNT);
          if (spare < 0) return -1;
          inv.slots[spare] = inv.slots[i];
          inv.slots[i] = null;
        }
      }
      inv.set(i, key);
      inv.selected = i;
      return i;
    },

    remove(i) {
      if (Number.isInteger(i) && i >= 0 && i < SLOT_COUNT) inv.slots[i] = null;
    },

    toJSON: () => ({ slots: inv.slots.slice(), selected: inv.selected }),

    // Restores a saved satchel, dropping unknown keys and duplicates so a damaged save cannot break it.
    fromJSON(o) {
      if (!o || !Array.isArray(o.slots)) return;
      const seen = new Set();
      for (let i = 0; i < SLOT_COUNT; i++) {
        const k = o.slots[i];
        const ok = typeof k === 'string' && items.has(k) && !seen.has(k);
        if (ok) seen.add(k);
        inv.slots[i] = ok ? k : null;
      }
      const s = Number(o.selected) | 0;
      inv.selected = s >= 0 && s < HOTBAR_SIZE ? s : 0;
    },
  };
  return inv;
}
