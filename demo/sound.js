// @ts-check
// NEON BLACKOUT — one door to the sound effects (demo/audio, made by tools/make-sfx.mjs). main.js connects it to the
// app's audio once; every module plays through it without holding the app:
//
//   sound.play('laser_fire', x, y)          a one-shot at scene px (panned and faded from the camera)
//   sound.ambience('street')                the place's bed of rain, neon, pipes (cross-faded on a switch)
//   sound.music('boss')                     the music (two tracks: boss, ending), cross-faded; music(null) fades it out
//   sound.loop('drone0', 'drone_hum', x, y)  a held loop under a key; call it every tick while it should sound:
//                                            a loop no tick has touched for a moment stops by itself (a scene
//                                            switch, a drone that fell)
//
// Before the player's first key or click the browser keeps audio locked: sounds asked for then are dropped, not
// queued (a start-up sound arriving seconds late is worse than none).

/** @type {any} */ let audio = null;
/** the ambience bed asked for last (id) */
let wantBed = '';
/** the music asked for last ('' = none) */
let wantMusic = '';
/** @type {Map<string, number>} key → when it was last touched (ms) */
const held = new Map();
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export const sound = {
  /** @param {any} a the app's audio (createAudio) */
  connect(a) {
    audio = a && typeof a.play === 'function' ? a : null;
    if (audio && wantBed && typeof audio.playAmbience === 'function') audio.playAmbience(wantBed, { fade: 1.2 });
    if (audio && wantMusic && typeof audio.playMusic === 'function') audio.playMusic(wantMusic, { fade: 1.5 });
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
  /** the place's ambience bed (demo/audio amb_<place>), cross-faded from the last one; waits for the unlock by
   *  itself (a bed starting late is fine) @param {string} place */
  ambience(place) {
    wantBed = `amb_${place}`;   // the first place is entered before connect(): connect plays it
    if (audio && typeof audio.playAmbience === 'function') audio.playAmbience(wantBed, { fade: 1.2 });
  },
  /** the music track, or none; asking for the one already playing changes nothing
   *  @param {string | null} id @param {number} [fade] seconds */
  music(id, fade = 1.5) {
    const want = id || '';
    if (want === wantMusic) return;
    wantMusic = want;
    if (!audio || typeof audio.playMusic !== 'function') return;
    if (want) audio.playMusic(want, { fade }); else audio.stopMusic(fade);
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
