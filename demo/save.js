// The save: one slot in localStorage. It holds the place the robot is in, how it came in (the scene's data: the
// door it walked through), and how far the power-room machine was beaten. Every place saves itself as it is entered
// (autosave); the pause card's 저장하기 saves the place now. The title's 이어하기 opens the saved place.
// Storage can be missing or refuse (a private window): every read and write is guarded, and the game runs without it.

const KEY = 'neon-blackout.save';

/** this run so far: ticks played (pause and menus not counted) and times the tube went out; kept in the save, shown at the end */
export const run = { ticks: 0, outs: 0 };
export function resetRun() { run.ticks = 0; run.outs = 0; }

/** @typedef {{ scene: string, data: any, boss: number, at: number, run?: { ticks: number, outs: number } }} Save */

/** @returns {Save | null} */
export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!s || typeof s.scene !== 'string') return null;
    return s;
  } catch { return null; }
}

/** @param {string} scene @param {any} data @param {number} boss @returns {boolean} written */
export function writeSave(scene, data, boss) {
  try { localStorage.setItem(KEY, JSON.stringify({ scene, data: data ?? {}, boss, at: Date.now(), run: { ...run } })); return true; } catch { return false; }
}

export function clearSave() { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } }
