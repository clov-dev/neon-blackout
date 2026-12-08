// @ts-check
// A game: plan.json as a level that plays. `new-project --kind game` copies this file as main.js.
//
// ONE plan gives the picture and the collision. blockoutScene paints the plan's shapes, sky in bands, and returns the
// palette of the first frame (the lit ramps of every material: B.colors). planGrid turns the play plane's
// `cast: 'slab'` shapes (ground and ledges seen in section) into the 8 px collision grid, and the `ground` stage
// below paints exactly those tiles, so what looks solid is solid.
//   the level   a step one tile high becomes a slope (`slopes`): a walker holding one direction climbs it instead of
//               stopping dead. The world's two side walls stand INSIDE the grid (createTilemap `inset`): the grid's
//               own end stops the 8 px body, not the figure drawn round it, which the frame would cut. A taller step
//               is a wall the player jumps: make it one on purpose.
//   the ground  its cut face is painted as strata. Keep it to 12 % of the frame or less, or give it more than one
//               kind of layer: a tall face in one tone is the dead slab at the foot of the frame.
//   the hero    createPlatformer on that grid, drawn by createHero, starts at the plan's `start`; the camera
//               follows, so the FIRST VIEW is the frame round `start`: stage it like a still (the hero and the
//               subjects the brief names are in it).
//   the lamps   each lamp of the plan is a kit under ONE life manager (round.mjs reads __px.life). A lamp's body is
//               a plan shape with role 'light' at emissive 90–130; no bloom halo. A lamp set on a pane or an opening
//               that lies on a wall is SOFT at .3: its pool is the wall's glow, hard rings as a plain point light.
//   ?demo=1     an autopilot walks from start to the far end (every recorded game needs one). REPLACE its route.
//
//   node $S/scripts/node-run.mjs main.js --hold right --ticks 1800 --trace 60 --fields x,vx,state   # holding one way: account for every stop
//   node $S/scripts/shot.mjs index.html --out shots/first.png --view final,prelut,albedo,normal,light,occluder --step 60 --scale 2
//
// From here the plan stays the map and this file becomes the game: replace ART.stages entry by entry with bake
// stages of your own, and add every new ramp to the palette beside B.colors with its lit ramps (mixRamps).
import plan from './plan.json' with { type: 'json' };
import {
  createApp, STEP, setFrame, withUrlEnv, bakeScene, blockoutScene, planGrid, planShapeBox, Z, FACE_MIN_H,
  rampFrom, buildPalette, registerPalette, hexToLinear,
  shapeMask, shapeFn, formRelief, formPlane, patternOf, paintSurface,
  createTilemap, createMoverWorld, createPlatformer, createPilot, createVirtualInput, createCamera, createHero,
  createWind, createLife, createLamp, createCollider, createParticles, createWeather, createEmitterSwitch,
  shapeOf, formOf, materialOf, mixRamps, createReflection,
} from './engine/pixelcore.js';
import { ART_IDS, ART_RAMPS, CONC, METAL, NEON, GRADE, towerStage, signStage, signBox, SIGN_LOOK } from './art.js';
import { SCENE_IDS, SCENE_RAMPS, PLY, RUST, shopStage, overpassStage, pillarStage, propStage, signMountStage, homeStage, HOME_LAMP } from './scene-art.js';
import { workshopScene, flashbackScene } from './workshop.js';
import { underpassScene } from './underpass.js';
import { passageScene } from './passage.js';
import { powerScene } from './power.js';
import { alleyScene } from './alley.js';
import { createDash } from './dash.js';
import { createMenu } from './menu.js';
import { tr } from './lang.js';
import { createEpilogue } from './epilogue.js';
import { resetBossRun, bossRun, setBossRun } from './boss.js';
import { loadSave, writeSave, clearSave, run, resetRun } from './save.js';
import { sound } from './sound.js';
import { drawUi as drawSubtitle, createCaption, setClock } from './speech.js';
import { createRobotHero, HERO_RAMPS, CLOAK, SHELL, LEGS, TUBE } from './hero.js';

const [W, H] = plan.size, S = setFrame(W, H), px = S.px;      // every default length follows the plan's frame

// ---- 1. The plan: its picture, its palette, its collision -----------------------------------------------------
const PLAY = (plan.planes.find((/** @type {any} */ p) => p.depth === 0 && p.name !== 'sky') ?? {}).name;
/** ground and ledges seen in section: the collision grid, painted by the `ground` stage @param {any} s */
const isSlab = (s) => s.plane === PLAY && s.material?.cast === 'slab' && s.figure !== true;
const B = blockoutScene(plan, { view: [W, H], figures: false });      // light, lamps, regions, start, the palette
// the blockout paints every plan shape with its form and pattern (paint hooks); art.js draws ART_IDS itself
const PAINT = { shapeOf, formOf, materialOf, paintSurface };
const ART = blockoutScene({ ...plan, shapes: plan.shapes.filter((/** @type {any} */ s) => !isSlab(s) && !ART_IDS.has(s.id) && !SCENE_IDS.has(s.id)) }, { view: [W, H], figures: false, paint: PAINT });
const GRID = planGrid(plan, [W, H], { slopes: true });
const slab = plan.shapes.filter(isSlab).sort((/** @type {any} */ a, /** @type {any} */ b) => b.shape.box?.[2] * b.shape.box?.[3] - a.shape.box?.[2] * a.shape.box?.[3])[0];
/** the ground's ramp and body step: those of the plan's largest slab */
const GROUND = (slab && plan.palette.ramps[slab.material.ramp]) || [0x2b313c, 0x454d5a, 0x5f6878, 0x848e9d, 0xa9b3c2];
const GBODY = Math.min(GROUND.length - 2, Math.max(1, slab?.material.body ?? GROUND.length >> 1));

// the neon light on concrete and metal: the palette holds the tones each lamp makes of them, or the pools ring.
// The hero's tube is a light too (sick green): the street and the hero's own shell hold its tones.
const NEON_LIGHTS = Object.values(NEON).map((r) => hexToLinear(r[2]));
const LIT = mixRamps([CONC, METAL], NEON_LIGHTS, { fill: 0.1 });
const LIT_HERO = mixRamps([CLOAK, SHELL, LEGS, CONC, PLY, RUST], [hexToLinear(TUBE[1]), ...NEON_LIGHTS], { fill: 0.1 });
const RAIN = rampFrom([0x2a3048, 0x4a5878, 0x8090b8], 3);
/** the title's and the broadcast's glow over the night sky: the tones its bloom passes through (without them the halo
 *  snaps to one hard block round each letter) */
const mixC = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ k) => { const c = (/** @type {number} */ sh) => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k); return (c(16) << 16) | (c(8) << 8) | c(0); };
const SKY_GLOW = [NEON.pink[2], NEON.cyan[2], 0xe8e2d4].map((g) => rampFrom([0x18142e, mixC(0x18142e, g, 0.1), mixC(0x18142e, g, 0.2), mixC(0x18142e, g, 0.32)], 4));
registerPalette('plan', buildPalette({ colors: B.colors, ramps: [...HERO_RAMPS, ...ART_RAMPS, ...SCENE_RAMPS, ...LIT, ...LIT_HERO, RAIN, ...SKY_GLOW] }));

// The plan's key, fill and sky, one haze step per plane. areas: where life.areas writes the lamps' spill.
// env.rim: a cold back light on silhouette edges against the smog (?rim=edge default, plane, off). It runs as its
// own GPU pass (engine/gfx/passes/composite.js), which is what made the engine link on Windows.
const RIM = /** @type {Record<string, any>} */ ({
  edge: { color: 0x7c6cff, gain: 1.4, width: 1 },
  plane: { color: 0x7c6cff, gain: 1.4, plane: true, width: 2, minThick: 10 },
});
const RIM_ON = RIM[new URLSearchParams(location.search).get('rim') ?? 'edge'];
const ENV = withUrlEnv(B.stack.apply({ ...B.env, grade: { ...B.env.grade, ...GRADE }, palette: 'plan', areas: [], bloom: { halo: 0, quant: 0 }, lights: { dither: 0.02 }, ...(RIM_ON ? { rim: RIM_ON } : {}) }));

/** the plan's lamps as the checks read them (a light takes LINEAR rgb); soft at .3 on a pane or an opening on a wall */
const LIGHTS = B.lamps.map((l, i) => {
  const [w, h] = B.layerBox[l.layer], on = [0, 0];
  for (const s of /** @type {any[]} */ (plan.shapes)) {
    const b = B.layerOf[s.plane] === l.layer && !s.figure && planShapeBox(s.shape), u = b && l.x / w - b[0], v = b && l.y / h - b[1];
    if (b && u >= 0 && u <= b[2] && v >= 0 && v <= b[3]) on[/light|opening/.test(s.role) ? 0 : 1]++;
  }
  return { name: `lamp${i + 1}`, ...l, color: hexToLinear(l.color), kind: 'point', intensity: 1, ...(on[0] && on[1] ? { soft: true, intensity: 0.3 } : {}) };
});

/** The ground, from the grid's own tiles. @type {import('./engine/world/bake.js').StageDef} */
const ground = {
  name: 'ground', paint(ctx) {
    const P = ctx.layers.surface, s = /** @type {NonNullable<typeof ctx.surface>} */ (ctx.surface), seed = ctx.seed;
    const body = shapeMask(s.solid, s.w, s.h), crust = shapeFn(0, 0, s.w, s.h, (x, y) => (s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 ? 1 : 0));
    // STRATA: long courses laid along the ground on a relief body, so the cut face shows layers and takes the key on
    // its bumps. occ 255: the ground is what lamps must not shine through. Bumps under about 0.02 leave the form flat.
    paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.02 / S.k, S.len(9)], [0.06 / S.k, S.len(4)]], seed }),
      { ramp: GROUND, body: GBODY, pattern: patternOf('courses', { cell: [px(46), px(7)], seed: seed + 1 }), wear: 0.35, occ: 255, seed: seed + 1, light: { reflect: 0.45, receive: 0.75, gloss: 0.7 } }, { z: Z.SURFACE });
    // the top two px face UP: the lit edge the hero walks on, a full step lighter than the face so feet stand on it
    paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: GROUND, body: Math.min(GROUND.length - 1, GBODY + 2), occ: 255, light: { reflect: 0.5, receive: 0.7, gloss: 0.8 } }, { z: Z.SURFACE, ztest: false });
  },
};

// ---- 2. The hero ------------------------------------------------------------------------------------------------
// The cloaked repair robot (hero.js): no face to read, an eye slit and a tube instead.
const HERO = createRobotHero({ seed: B.seed });
const HERO_H = HERO.H;
/** the side walls stand half the hero's height inside the world: the figure (a stride wider than its body) stays whole in the frame */
const END = Math.ceil(HERO_H / 2);
const MAP = createTilemap(GRID, { inset: END });
/** the robot walks (hero.js: 12 px steps, about five a second); the engine's default 120 px/s is a sprint. A burst is the dash (dash.js) */
const WALK = { RUN_MAX: 64 };
const IDLE = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);   // what a replay with nobody at the keys reads

/** the first standing place at or after column x: [x, y of the ground's top] @param {number} x */
function standAt(x) {
  for (let e = (END >> 3) + 1, tx = Math.max(e, Math.min(GRID.w - 1 - e, x >> 3)); tx < GRID.w - e; tx++)
    for (let ty = 1; ty < GRID.h; ty++) if (GRID.kinds[ty * GRID.w + tx] === 1 && GRID.kinds[(ty - 1) * GRID.w + tx] === 0) return [tx * 8 + 4, ty * 8];
  return [x, GRID.pxH - 8];
}

/**
 * The running game, built fresh on every reset (same seed = the same run again).
 * @param {any} app
 */
/** walk past these and the scene changes: the workshop's door at the left end, the way under the overpass at the right */
const EXIT_L = END + 10, EXIT_R = GRID.pxW - END - 10;

/**
 * @param {any} app @param {{ from?: string }} [data] where the hero comes from: 'workshop' (its door, the left end),
 *   'underpass' (the right end, facing left), or nothing (the plan's start)
 */
/** the shop under the cyan sign still greets whoever passes: once a run */
let greeted = false;

function createSim(app, data) {
  const from = data?.from, face = from === 'underpass' ? -1 : 1;
  const sx0 = from === 'underpass' ? GRID.pxW - px(44) : from === 'workshop' ? px(46) : B.start[0];
  const seed = app.seed, demo = !!app.param('demo', false), [sx, sy] = standAt(sx0), goal = GRID.pxW;
  const cam = createCamera({ viewW: W, viewH: H, seed });
  const sim = {
    cam, goal, done: false, stuck: 0, leaving: false,
    world: /** @type {any} */ (null), ctl: /** @type {any} */ (null), pilot: /** @type {any} */ (null),
    life: /** @type {any} */ (null), wind: /** @type {any} */ (null), ps: /** @type {any} */ (null), col: /** @type {any} */ (null), refl: /** @type {any} */ (null),
    reset() {
      sim.world = createMoverWorld(MAP);
      sim.ctl = createPlatformer(sim.world, sx - 4, sy - 16, { feel: WALK, onEvent: (/** @type {string} */ type, /** @type {any} */ e) => app.events.emit(type, e) });
      // the route: walk to the far end (gaps and low walls are jumped). REPLACE with the level's own steps
      sim.dash = createDash(sim.ctl);
      sim.pilot = createPilot(sim.ctl, [{ to: goal }], { onEvent: (/** @type {string} */ type) => { if (type === 'stuck') sim.stuck++; } });
      sim.done = false; sim.stuck = 0;
      if (face < 0) { sim.ctl.facing = -1; sim.ctl.anim.facing = -1; }
      HERO.reset(sim.ctl.anim.x, sim.ctl.anim.y, face);
      sim.leaving = false;
      const SHOP = B.lamps[1];   // the cyan sign over the middle shop
      sim.broadcast = createCaption('어서 오세요. 오늘도—', SHOP.x, SHOP.y - px(46));
      // ONE wind and ONE manager for everything alive: add blades, hangers, critters, weather here (life.add)
      sim.wind = createWind({ x: S.len(10), gust: S.len(16), seed });
      ENV.areas.length = 0;
      sim.ps = createParticles({ capacity: 256, seed });
      sim.col = createCollider({ tilemap: MAP });
      sim.life = createLife({ wind: sim.wind, particles: sim.ps, events: app.events, collider: sim.col, view: [W, H], seed, layers: B.stack });
      sim.neon = [];
      for (const [i, l] of B.lamps.entries()) {
        const plane = B.stack.planes.find((p) => p.name === l.layer);   // a lamp behind the play plane lives in that layer's px
        const { name, color, intensity, soft } = LIGHTS[i];
        sim.neon[i] = sim.life.add(createLamp({ x: l.x, y: l.y, color, intensity, soft, radius: l.radius, model: 'neon', important: i === 0, name, seed: seed + i, ...(plane ? { plane } : {}) }));
      }
      // the workshop's door, ajar: the work lamp inside, steady and warm (amber, so the palette already holds its tones)
      sim.life.add(createLamp({ x: Math.round(HOME_LAMP.x * GRID.pxW), y: Math.round(HOME_LAMP.y * GRID.pxH), color: hexToLinear(NEON.amber[2]), intensity: 0.45, soft: true, radius: Math.round(HOME_LAMP.radius * GRID.pxH), model: 'steady', name: 'home', seed: seed + 99 }));
      // the wet street mirrors what stands on the play band, and each neon lamp lays its streak on it
      const gTop = Math.round(plan.light.mirrors[0].line * GRID.pxH);
      sim.refl = sim.life.add(createReflection({ axis: 'y', line: gTop, x: 0, y: gTop, w: GRID.pxW, h: GRID.pxH - gTop,
        src: [Z.FRONT, Z.WALL], row: 2, jitter: 1, gap: 0.3, fade: 0.55, stretch: 1.6, seed }));
      // rain at two depths over the whole view; outdoors, so its collider has no roof over the grid
      sim.life.add(createWeather(sim.ps, { kind: 'rain', density: 0.55, colors: [RAIN[1], RAIN[2]], collider: createCollider({ tilemap: createTilemap(GRID, { walls: false }) }) }));
      cam.setScene({ pxW: GRID.pxW, pxH: GRID.pxH });
      cam.snap(sim.ctl.body);                                  // the first view: the frame round the start
    },
    /** One fixed tick. @param {number} dt @param {any} input the keys, or the autopilot's */
    step(dt, input) {
      const { world, ctl, pilot, life, wind } = sim;
      world.update(dt);
      if (demo) pilot.update(dt);
      ctl.update(dt, sim.dash.update(demo ? pilot.input : input, ctl.anim));
      if (ctl.body.y > GRID.pxH + px(40)) { ctl.body.x = sx - 4; ctl.body.y = sy - 16; }   // fell out of the world: back to the start
      if (ctl.anim.x >= EXIT_R) sim.done = true;
      // the ends of the street are ways out: back into the workshop, on under the overpass
      if (!sim.leaving && ctl.anim.x <= EXIT_L && ctl.anim.vx < 0) { sim.leaving = true; app.switchTo('workshop', { from: 'street' }); }
      if (!sim.leaving && ctl.anim.x >= EXIT_R && ctl.anim.vx > 0) { sim.leaving = true; app.switchTo('underpass', { from: 'street' }); }
      HERO.update(dt, ctl.anim, wind.sample, sim.dash.k);                  // the figure reads the controller; it never moves it
      if (data?.menu) { life.update(dt, cam); sim.ps.update(dt, sim.col, wind.sample); cam.update(dt, ctl.body); return; }
      if (!greeted && !demo && Math.abs(ctl.anim.x - B.lamps[1].x) < px(80)) { greeted = true; sim.broadcast.play(); sound.play('broadcast', B.lamps[1].x, B.lamps[1].y); }
      sim.broadcast.update();
      life.actor(ctl.body, ctl.anim.vx, ctl.anim.vy);          // the hero parts and bumps things this tick
      life.update(dt, cam);
      sim.ps.update(dt, sim.col, wind.sample);
      cam.update(dt, ctl.body);
    },
  };
  sim.reset();
  return sim;
}

// ---- 3. The scene and the app -----------------------------------------------------------------------------------
/** the life counts of the running scene (round.mjs reads __px.life) */
/** The signs' tubes are baked emissive px: without this only their LIGHT flickered and the tube stayed lit. Each
 *  sign's tube rect is switched (createEmitterSwitch) with its lamp: a neon dropout dims the tube too. Made once
 *  per bake (it remembers the baked bytes). */
/** @type {{ sw: any, lamp: number }[] | null} */
let SIGN_SW = null, SIGN_OF = /** @type {any} */ (null);
const signTubes = (/** @type {any} */ r, /** @type {any} */ baked, /** @type {any[]} */ lamps) => {
  if (!lamps?.length || typeof r.updateLayerRect !== 'function') return;
  if (!SIGN_SW || SIGN_OF !== baked) {
    SIGN_SW = []; SIGN_OF = baked;
    for (const s of /** @type {any[]} */ (plan.shapes)) {
      const look = /** @type {any} */ (SIGN_LOOK)[s.id], name = B.layerOf[s.plane], layer = baked.layers.find((/** @type {any} */ l) => l.name === name), size = B.layerBox[name];
      if (!look || !layer || !size) continue;
      const [x0, y0, w, h, cx, cy] = signBox(s, { w: size[0], h: size[1] }, S.px, look.kind, look.glyphs);
      let best = -1, bd = 1e9;   // its lamp: the nearest on the same layer
      B.lamps.forEach((/** @type {any} */ l, /** @type {number} */ i) => { const d = Math.hypot(l.x - cx, l.y - cy); if (l.layer === name && d < bd) { bd = d; best = i; } });
      if (best >= 0) SIGN_SW.push({ sw: createEmitterSwitch(r, layer, [{ x: x0, y: y0, w, h }], { steps: 4, start: 1 }), lamp: best });
    }
  }
  for (const q of SIGN_SW) { const l = lamps[q.lamp]; if (l) q.sw.set(0, l.level * (l.wave >= 1 ? 1 : 0.3)); }
};

let lifeStats = () => /** @type {any} */ (null);

/** @param {any} app */
/** @param {any} app @param {any} [data] */
function level(app, data) {
  const baked = bakeScene({ grid: GRID, layers: B.stack.layers, stages: [ground, towerStage(S, B, B.seed), overpassStage(S, B, plan, B.seed), ...ART.stages, shopStage(S, B, plan, B.seed), homeStage(S, B, plan, B.seed), propStage(S, B, plan, B.seed),
    signStage(S, B, plan, B.seed), signMountStage(S, B, plan, B.seed), pillarStage(S, B, plan, B.seed)], view: [W, H], size: B.size, seed: B.seed });
  // the main menu is this street with nobody on it, the camera on the workshop's door (menu.js)
  const menu = data?.menu ? createMenu(app, W, H, { ending: !!data.ending, saved: !!loadSave(), run: data.ending ? { ...run } : null }) : null;
  // the epilogue (epilogue.js): the same street from its far end, nobody on it, the one green window and a drone
  const ep = data?.epilogue ? createEpilogue(W, H) : null;
  const sim = createSim(app, menu ? { from: 'workshop', menu: true } : ep ? { from: 'underpass', menu: true } : data);
  const GROUND_TOP = Math.round(plan.light.mirrors[0].line * GRID.pxH);
  lifeStats = () => sim.life.stats;
  return {
    camera: sim.cam,
    enter() {
      sound.ambience('street');
      app.renderer.setEnvironment(ENV);
      app.renderer.preloadPalette('plan');
      app.setLayers(baked);                                    // the whole result: per-stage bake times in node-run.mjs
    },
    update(/** @type {number} */ dt) {
      if (ep) { sim.step(dt, IDLE); if (ep.update()) app.switchTo('menu', { ending: true }); return; }
      if (!menu) { sim.step(dt, app.input); return; }
      sim.step(dt, IDLE);                                      // the street lives on; nobody walks it
      const go = menu.update(app.input);
      if (go === 'title') { sound.music(null, 2); app.switchTo('menu', { menu: true }); return; }   // after the ending: the ordinary title again
      if (go === 'start') { clearSave(); resetBossRun(); resetRun(); sound.music(null); app.switchTo('flashback'); }   // the night before (workshop.js), then the tube boots
      else if (go === 'continue') {                            // the saved place, as it was entered
        const sv = loadSave();
        sound.music(null);
        if (sv) { setBossRun(sv.boss); run.ticks = sv.run?.ticks ?? 0; run.outs = sv.run?.outs ?? 0; app.switchTo(sv.scene, sv.data); } else { resetBossRun(); app.switchTo('flashback'); }
      }
    },
    time(/** @type {number} */ t) {                             // a still or a clip: the state at scene time t, replayed
      sim.reset();
      for (let i = 0, n = Math.round(t / STEP); i < n; i++) sim.step(STEP, IDLE);
    },
    render(/** @type {any} */ r) {
      sim.life.draw(r.batch, 0, r.camera);                     // kits behind the hero
      if (menu) menu.draw(r.batch, r, Math.round(sim.cam.x), Math.round(sim.cam.y ?? 0), GROUND_TOP);
      else if (ep) ep.draw(r.batch, r, Math.round(sim.cam.x), Math.round(sim.cam.y ?? 0));
      else { HERO.draw(r); sim.broadcast.draw(r.batch); }
      sim.life.draw(r.batch, 1);                               // kits in front
      for (const l of B.lamps) if (l.layer === B.layerOf[PLAY]) sim.refl.light(l.x, l.y, l.color, l.radius);
      sim.ps.drawInto(r.batch, r.fx);
      sim.life.drawFx(r.fx);
      sim.life.lights(r);                                      // the lamps (the nearest ten lit a frame)
      signTubes(r, baked, sim.neon);                                  // and each sign's tube dims with its lamp's dropouts
      sim.life.areas(ENV);                                     // their spill on the planes behind
    },
    drawUi(/** @type {any} */ ui) { if (menu) menu.drawUi(ui); else { drawSubtitle(ui, W, H); ep?.drawUi(ui); } },
    // __px.state() merges inspect(): what node-run.mjs --trace prints and what a test asserts
    inspect() {
      const A = sim.ctl.anim;
      return { ...(menu ? { menu: menu.page } : {}), x: Math.round(A.x), y: Math.round(A.y), vx: Math.round(A.vx), vy: Math.round(A.vy), grounded: !!A.grounded, state: A.state, pose: HERO.states.state,
        camX: Math.round(sim.cam.x), goal: sim.goal, inset: END, done: sim.done, stuck: sim.stuck, warnings: [...B.warnings, ...sim.life.warnings], lamps: B.lamps.length, regions: B.regions.length, life: { ...sim.life.stats } };
    },
    // role 'hero' turns the face test of the lit-frame check on; state: the checks over a clip are per state
    boxes() { const A = sim.ctl.anim; return [{ name: 'hero', role: 'figure', state: HERO.states.state, x: A.x - px(8), y: A.y - HERO_H - 2, w: px(16), h: HERO_H + 2 }]; },
  };
}

/** ?scene=street, underpass, alley, passage or power opens that place straight away */
const ASKED = new URLSearchParams(location.search).get('scene') ?? '';
/** the game opens on the main menu (menu.js); ?scene=workshop skips it, and so does the autopilot (?demo=1) */
const START = ['epilogue', 'flashback', 'workshop', 'street', 'underpass', 'alley', 'passage', 'power'].includes(ASKED) ? ASKED : new URLSearchParams(location.search).has('demo') ? 'workshop' : 'menu';
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
/** the keyboard: two layouts that share no key, so both are always on
 *   left hand on WASD:         A D walk · S guard · Space jump · Shift dash · J punch
 *   right hand on the arrows:  ← → walk · ↓ guard · Z jump · C dash · X punch */
const KEYS = {
  KeyA: ['left'], KeyD: ['right'], KeyW: ['up'], KeyS: ['down'],
  Space: ['jump', 'confirm'], ShiftLeft: ['dash'], ShiftRight: ['dash'], KeyJ: ['attack'],
  ArrowLeft: ['left'], ArrowRight: ['right'], ArrowUp: ['up'], ArrowDown: ['down'],
  KeyZ: ['jump', 'confirm'], KeyC: ['dash'], KeyX: ['attack', 'cancel'],
  KeyE: ['interact'], Enter: ['confirm', 'interact'], NumpadEnter: ['confirm', 'interact'],
  Escape: ['pause', 'cancel'], Backspace: ['cancel'], KeyP: ['pause'],
};

/**
 * A place in play, with the pause card: Esc (or P) holds the place and opens 계속 · 설정 · 메인 메뉴 (menu.js). While
 * it is open the place does not tick; it is still drawn, dimmed behind the card. Entering a place saves the game
 * (save.js); the card's 저장하기 saves it again now. A save keeps how the place was entered (its data: the door), so
 * 이어하기 walks in the same way; `resume` marks a re-entry (the workshop's start-up does not play again).
 * @param {string} name @param {(app: any, data?: any) => any} make
 */
const withPause = (/** @type {string} */ name, make) => (/** @type {any} */ a, /** @type {any} */ data) => {
  const sc = make(a, data), card = createMenu(a, W, H, { pause: true });
  const { fresh, ...rest } = data ?? {}, keep = { ...rest, resume: true };
  const save = () => (a.param('demo', false) || a.param('autofight', false) ? false : writeSave(name, keep, bossRun()));
  save();
  if (name !== 'power') sound.music(null);   // the music belongs to the power room and the ending
  let open = false;
  return Object.assign(Object.defineProperties({}, Object.getOwnPropertyDescriptors(sc)), {
    camera: sc.camera,
    update(/** @type {number} */ dt) {
      if (!open) {
        if (a.input.pressed('pause')) { open = true; card.reset(); sound.play('guard'); return; }
        run.ticks++; sc.update(dt); return;
      }
      const r = card.update(a.input);
      if (r === 'resume') open = false;
      else if (r === 'save') card.notice(tr(save() ? '저장됨' : '저장 안 됨'));
      else if (r === 'title') { open = false; a.switchTo('menu'); }
    },
    drawUi(/** @type {any} */ ui) { sc.drawUi?.(ui); if (open) card.drawUi(ui); },
    inspect() { return { ...(sc.inspect?.() ?? {}), paused: open }; },
  });
};

const app = await createApp({ canvas, width: W, height: H, seed: B.seed, scenes: { menu: (/** @type {any} */ a, /** @type {any} */ d) => level(a, { menu: true, ending: !!d?.ending }), epilogue: (/** @type {any} */ a) => level(a, { epilogue: true }), flashback: flashbackScene('workshop'), workshop: withPause('workshop', workshopScene('street')), street: withPause('street', level), underpass: withPause('underpass', underpassScene('street', 'alley')), alley: withPause('alley', alleyScene('underpass', 'passage')), passage: withPause('passage', passageScene('alley', 'power')), power: withPause('power', powerScene('passage')) }, initial: START,
  // two layouts, both always on (they share no key): see KEYS
  // W and ↑ do not jump (only 'up', for menus)
  input: { preset: 'platformer', keys: KEYS }, rendererOptions: { depth: B.stack.depth }, audio: { manifestUrl: 'audio/manifest.json', storageKey: 'game.audio' } });
// the sound effects (demo/audio, synthesized by tools/make-sfx.mjs): every module plays through sound.js
sound.connect(app.audio);
setClock(() => app.tick * STEP);   // subtitles run on the game clock
app.events.on('jump', (/** @type {any} */ e) => sound.play('jump', e.x, e.y));
app.events.on('land', (/** @type {any} */ e) => sound.play('land', e.x, e.y, e.hard ? 1.3 : Math.min(1, 0.4 + (e.fall ?? 0) / 60)));
const page = /** @type {any} */ (globalThis).__px;
if (page) { page.life = () => lifeStats(); page.lights = () => LIGHTS; page.signs = () => SIGN_SW?.map((q) => q.lamp) ?? null; }   // the kits and the lights, for the checks
app.start();
canvas.focus();
// the loading card (index.html): gone once a few frames have been drawn (the shaders compile on the first ones)
{
  const card = typeof document !== 'undefined' && document.getElementById?.('load');
  if (card) { const t0 = app.tick, id = setInterval(() => { if (app.tick - t0 >= 4) { clearInterval(id); card.classList.add('gone'); setTimeout(() => card.remove(), 700); } }, 50); }
}
