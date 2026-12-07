// @ts-check
// NEON BLACKOUT — one door to the sound effects (demo/audio, made by tools/make-sfx.mjs). main.js connects it to the
// app's audio once; every module plays through it without holding the app:
//
//   sound.play('laser_fire', x, y)          a one-shot at scene px (panned and faded from the camera)
//   sound.loop('drone0', 'drone_hum', x, y)  a held loop under a key; call it every tick while it should sound:
//                                            a loop no tick has touched for a moment stops by itself (a scene
//                                            switch, a drone that fell)
//
// Before the player's first key or click the browser keeps audio locked: sounds asked for then are dropped, not
// queued (a start-up sound arriving seconds late is worse than none).

/** @type {any} */ let audio = null;
/** @type {Map<string, number>} key → when it was last touched (ms) */
const held = new Map();
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export const sound = {
  /** @param {any} a the app's audio (createAudio) */
  connect(a) {
    audio = a && typeof a.play === 'function' ? a : null;
    if (audio && audio.enabled !== false && typeof setInterval === 'function') {
      const id = /** @type {any} */ (setInterval(sweep, 250));
      if (id && typeof id.unref === 'function') id.unref();   // never keeps a Node run alive
    }
  },
  /** @param {string} id @param {number} [x] @param {number} [y] @param {number} [gain] */
  play(id, x, y, gain) {
    if (!audio || !audio.unlocked) return;
    audio.play(id, x === undefined ? undefined : { x, y, ...(gain === undefined ? {} : { gain }) });
  },
  /** @param {string} key @param {string} id @param {number} x @param {number} y */
  loop(key, id, x, y) {
    if (!audio || !audio.unlocked) return;
    held.set(key, now());
    audio.sfxLoop({ id, key, x, y });
  },
  /** @param {string} key */
  stop(key) {
    if (!audio || !held.has(key)) return;
    held.delete(key);
    audio.sfxLoop({ id: '', key, on: false });
  },
};

function sweep() {
  const t = now();
  for (const [key, at] of held) if (t - at > 300) sound.stop(key);
}
