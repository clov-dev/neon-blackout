// The save: one slot in localStorage. It holds the place the robot is in, how it came in (the scene's data: the
// door it walked through), and how far the power-room machine was beaten. Every place saves itself as it is entered
// (autosave); the pause card's 저장하기 saves the place now. The title's 이어하기 opens the saved place.
// Storage can be missing or refuse (a private window): every read and write is guarded, and the game runs without it.

const KEY = 'neon-blackout.save';

/** @typedef {{ scene: string, data: any, boss: number, at: number }} Save */

/** @returns {Save | null} */
export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return s && typeof s.scene === 'string' ? s : null;
  } catch { return null; }
}

/** @param {string} scene @param {any} data @param {number} boss @returns {boolean} written */
export function writeSave(scene, data, boss) {
  try { localStorage.setItem(KEY, JSON.stringify({ scene, data: data ?? {}, boss, at: Date.now() })); return true; } catch { return false; }
}

export function clearSave() { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } }
