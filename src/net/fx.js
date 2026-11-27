// What a player sees and hears when SOMEONE ELSE breaks or places a block. The local player's own actions
// already get their pop, chips and sound from interaction.js (it acts on the authority's return value).
const FAR = 64;          // beyond this the chips are too small to see; skip the work

export function remoteBlockFx(game, e, placed) {
  try {
    const me = game.localPlayer && game.localPlayer.body.pos;
    if (me && Math.hypot(e.x + 0.5 - me.x, e.z + 0.5 - me.z) > FAR) return;
    const fx = game.renderer && game.renderer.effects;
    if (fx) {
      if (fx.popBlock) fx.popBlock(e.x, e.y, e.z, e.id, placed);
      if (fx.burst) fx.burst(e.x, e.y, e.z, e.id, placed ? 6 : 12);
    }
    if (game.audio && game.audio.play) game.audio.play(placed ? 'place' : 'break', { block: e.id, x: e.x + 0.5, y: e.y + 0.5, z: e.z + 0.5 });
  } catch (err) { /* presentation only */ }
}
