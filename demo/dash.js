// @ts-check
// NEON BLACKOUT — the dash: a short burst along the ground or through the air (the input preset's 'dash' action:
// Shift or C). The engine's platformer has no dash of its own, so this one works from outside it:
//   - for DASH ticks it raises the controller's feel (top speed, acceleration; no gravity in the air, so an air dash
//     carries level) and hands the controller an input that holds the dash's direction;
//   - then the feel goes back and the walk's deceleration brings the body down to a walk;
//   - COOLDOWN ticks before the next one, and only one dash in the air until the feet touch ground again.
//
//   const dash = createDash(ctl);
//   each tick, BEFORE ctl.update:  const inp = dash.update(input, ctl.anim);  ctl.update(dt, inp);
//   dash.k: 1 at the start of a dash, falling to 0 at its end (0 = not dashing) · dash.dir: -1 | 1

/** ticks of burst, px/s at its height, ticks before the next */
const DASH = 11, SPEED = 230, COOLDOWN = 30;

import { sound } from './sound.js';

/**
 * @param {{ feel: Record<string, number> }} ctl a createPlatformer controller
 */
export function createDash(ctl) {
  const keep = { RUN_MAX: 0, RUN_ACCEL: 0, RUN_TURN: 0, GRAVITY: 0, AIR_MULT: 0 };
  let t = 0, cd = 0, airUsed = false;
  /** @type {any} */ let src = null;
  const d = {
    k: 0, dir: 1,
    /** the input the controller reads this tick: the player's, with the dash's direction held while it lasts */
    input: /** @type {any} */ ({
      down: (/** @type {string} */ a) => src.down(a),
      pressed: (/** @type {string} */ a) => src.pressed(a),
      buffered: (/** @type {string} */ a, /** @type {number} */ n) => src.buffered(a, n),
      consume: (/** @type {string} */ a) => src.consume(a),
      axisX: () => (t > 0 ? d.dir : src.axisX()),
      axisY: () => src.axisY(),
    }),
    /**
     * @param {any} input the player's input (or an autopilot's)
     * @param {{ grounded: boolean, facing: number }} anim
     */
    update(input, anim) {
      src = input;
      if (anim.grounded) airUsed = false;
      if (cd > 0) cd--;
      const asks = !input.actions || input.actions.includes('dash');   // an autopilot or a replay may have no dash
      if (asks && t === 0 && cd === 0 && (!airUsed || anim.grounded) && input.pressed('dash')) {
        const ax = input.axisX();
        d.dir = ax > 0 ? 1 : ax < 0 ? -1 : anim.facing < 0 ? -1 : 1;
        for (const k of /** @type {(keyof typeof keep)[]} */ (Object.keys(keep))) keep[k] = ctl.feel[k];
        Object.assign(ctl.feel, { RUN_MAX: SPEED, RUN_ACCEL: 60000, RUN_TURN: 60000, AIR_MULT: 1, GRAVITY: anim.grounded ? keep.GRAVITY : 0 });
        t = DASH;
        sound.play('dash', anim.x, anim.y);
        if (!anim.grounded) airUsed = true;
      }
      if (t > 0) {
        t--;
        if (t === 0) { Object.assign(ctl.feel, keep); cd = COOLDOWN; }
      }
      d.k = t / DASH;
      return d.input;
    },
    /** drop a dash in progress (a scene reset) */
    reset() { if (t > 0) Object.assign(ctl.feel, keep); t = 0; cd = 0; d.k = 0; airUsed = false; },
  };
  return d;
}
