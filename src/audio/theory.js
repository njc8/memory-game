// Pitch and composition for Lantern Hour. Pure JS (no Web Audio), unit-tested in node.
// Everything sits in D major; the build notes and chimes use its pentatonic so they never clash with
// whatever the music is playing.

export const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
export const PENTA = [0, 2, 4, 7, 9];       // D E F# A B
export const KEY = 50;                        // D3
export const D_MAJOR = new Set([2, 4, 6, 7, 9, 11, 1]);   // pitch classes of D major

// The note a placed block sings: one pentatonic step per block above the sea, D3 at sea level
// (the prototype's noteForY), dipping to D2 in caves and topping out at E6 on tall towers.
export function noteForY(y, sea = 26) {
  const i = Math.max(-5, Math.min(16, Math.floor(y) - sea));
  const oct = Math.floor(i / 5), deg = ((i % 5) + 5) % 5;
  return KEY + 12 * oct + PENTA[deg];
}
