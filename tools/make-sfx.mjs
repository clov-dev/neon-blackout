// NEON BLACKOUT — the sound effects, synthesized (no recordings, no samples): `node tools/make-sfx.mjs`
// writes demo/audio/*.wav (mono, 16-bit, 22050 Hz) and demo/audio/manifest.json. Deterministic: the same files
// every run (a seeded noise). Each sound is a few lines of oscillators, noise, filters and envelopes below.
//
// The palette of the game in sound: the robot is small servos and a weak fluorescent tube (hum, starter clicks,
// buzz); the drone is a thin rotor whine and pink electric zaps; the guard's throw-back is the one bright, clean,
// high sound in the game (the tube's green), so a good guard is heard as well as seen.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 22050;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'demo', 'audio');

// ---- building blocks ---------------------------------------------------------------------------------------------
let seed = 0x5eed;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
/** add an oscillator: f(t) Hz, a(t) amplitude, over [t0, t0 + dur) seconds */
function osc(b, type, t0, dur, f, a) {
  let ph = 0;
  const i0 = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  for (let i = 0; i < n && i0 + i < b.length; i++) {
    const t = i / SR, u = t / dur;
    ph += f(u, t) / SR; ph -= Math.floor(ph);
    const w = type === 'sine' ? Math.sin(ph * 2 * Math.PI) : type === 'square' ? (ph < 0.5 ? 1 : -1) : type === 'saw' ? ph * 2 - 1 : 1 - 4 * Math.abs(ph - 0.5);
    b[i0 + i] += w * a(u, t);
  }
}
/** add filtered noise: a state-variable filter, cutoff c(u) Hz, mode lp | bp | hp */
function noise(b, mode, t0, dur, c, q, a) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  let lo = 0, bd = 0;
  for (let i = 0; i < n && i0 + i < b.length; i++) {
    const u = i / n, f = 2 * Math.sin(Math.PI * Math.min(0.45, c(u) / SR)), x = rnd() * 2 - 1;
    lo += f * bd; const hi = x - lo - q * bd; bd += f * hi;
    b[i0 + i] += (mode === 'lp' ? lo : mode === 'bp' ? bd : hi) * a(u);
  }
}
/** envelopes on u in [0, 1) */
const env = {
  hit: (k = 6) => (u) => Math.exp(-u * k),
  ar: (at, k = 4) => (u) => (u < at ? u / at : Math.exp(-(u - at) / (1 - at) * k)),
  swell: (p = 2) => (u) => Math.pow(u, p) * (1 - Math.pow(u, 12)),
  flat: (fade = 0.05) => (u) => Math.min(1, u / fade, (1 - u) / fade),
};
const lin = (a, b) => (u) => a + (b - a) * u;
const expo = (a, b) => (u) => a * Math.pow(b / a, u);
const sc = (g, e) => (u) => g * e(u);

/** peak-normalize to `peak` and write a 16-bit mono WAV */
function wav(name, b, peak = 0.85) {
  let m = 0; for (const v of b) m = Math.max(m, Math.abs(v));
  const k = m > 0 ? peak / m : 0, n = b.length, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVE', 8); out.write('fmt ', 12);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b[i] * k)) * 32767), 44 + i * 2);
  writeFileSync(join(OUT, name + '.wav'), out);
  return name + '.wav';
}

// ---- the sounds ----------------------------------------------------------------------------------------------------
/** @type {Record<string, { make: () => Float32Array, gain: number, pitchVar?: number, loop?: boolean, max?: number, cooldown?: number }>} */
const S = {
  // the robot's feet: a small dull metal tap (two takes so a walk does not machine-gun one sample)
  step_a: { gain: 0.22, pitchVar: 0.12, make() { const b = buf(0.07); noise(b, 'bp', 0, 0.06, expo(2600, 900), 1.2, env.hit(9)); osc(b, 'sine', 0, 0.05, expo(240, 140), sc(0.5, env.hit(10))); return b; } },
  step_b: { gain: 0.22, pitchVar: 0.12, make() { const b = buf(0.07); noise(b, 'bp', 0, 0.06, expo(2100, 800), 1.4, env.hit(9)); osc(b, 'sine', 0, 0.05, expo(210, 120), sc(0.5, env.hit(10))); return b; } },
  // a jump: a servo kick upward
  jump: { gain: 0.35, pitchVar: 0.06, make() { const b = buf(0.16); osc(b, 'square', 0, 0.12, expo(180, 420), sc(0.25, env.hit(5))); noise(b, 'bp', 0, 0.1, expo(800, 2400), 1, sc(0.4, env.hit(6))); return b; } },
  // landing: a thud and a short rattle of the shell
  land: { gain: 0.4, pitchVar: 0.08, make() { const b = buf(0.2); osc(b, 'sine', 0, 0.16, expo(120, 45), sc(0.9, env.hit(5))); noise(b, 'lp', 0, 0.09, expo(1800, 300), 0.8, sc(0.5, env.hit(7))); noise(b, 'bp', 0.02, 0.06, () => 3200, 2, sc(0.15, env.hit(8))); return b; } },
  // the dash: cloth and air ripping past, a servo whine under it
  dash: { gain: 0.42, pitchVar: 0.05, make() { const b = buf(0.26); noise(b, 'bp', 0, 0.24, expo(500, 3200), 1.1, env.ar(0.15, 3)); osc(b, 'saw', 0, 0.2, expo(520, 160), sc(0.12, env.hit(4))); return b; } },
  // the punch: a short swish; its hit on a drone: a hard metal crack with a ring
  punch: { gain: 0.3, pitchVar: 0.08, make() { const b = buf(0.12); noise(b, 'bp', 0, 0.11, expo(900, 2600), 1.3, env.ar(0.3, 3)); return b; } },
  punch_hit: { gain: 0.6, pitchVar: 0.06, make() { const b = buf(0.3); noise(b, 'hp', 0, 0.06, () => 1800, 0.7, env.hit(7)); osc(b, 'square', 0, 0.08, expo(300, 90), sc(0.35, env.hit(6))); osc(b, 'sine', 0, 0.28, () => 1730, sc(0.18, env.hit(5))); osc(b, 'sine', 0, 0.28, () => 2410, sc(0.1, env.hit(6))); return b; } },
  // the guard: the tube raised, its hum swelling up for a moment
  guard: { gain: 0.24, cooldown: 0.12, make() { const b = buf(0.22); osc(b, 'saw', 0, 0.2, () => 120, sc(0.3, env.ar(0.25, 3))); osc(b, 'sine', 0, 0.2, expo(600, 900), sc(0.25, env.ar(0.3, 3))); noise(b, 'bp', 0, 0.2, () => 3000, 3, sc(0.1, env.ar(0.2, 4))); return b; } },
  // THROWN BACK: the one bright clean sound: a high bell on top of a reversed zap going up
  reflect: { gain: 0.6, make() { const b = buf(0.6); osc(b, 'sine', 0, 0.55, () => 1568, sc(0.5, env.hit(5))); osc(b, 'sine', 0, 0.5, () => 2349, sc(0.3, env.hit(6))); osc(b, 'sine', 0.03, 0.45, () => 3136, sc(0.15, env.hit(7))); osc(b, 'saw', 0, 0.16, expo(400, 2400), sc(0.25, env.ar(0.5, 4))); noise(b, 'hp', 0, 0.05, () => 4000, 0.7, sc(0.4, env.hit(8))); return b; } },
  // a block (held too long): the bolt breaks on the tube: a dull clank and a fizz, nothing bright
  block: { gain: 0.5, make() { const b = buf(0.3); osc(b, 'square', 0, 0.1, expo(220, 110), sc(0.3, env.hit(6))); noise(b, 'lp', 0, 0.08, () => 1400, 0.8, sc(0.6, env.hit(6))); noise(b, 'bp', 0.02, 0.26, expo(3000, 1200), 2, sc(0.25, env.hit(3))); return b; } },
  // the guard breaks (the charge ran out): the hum sputters and falls
  guard_break: { gain: 0.5, make() { const b = buf(0.7); osc(b, 'saw', 0, 0.65, expo(240, 50), (u, t) => 0.35 * (1 - u) * (Math.floor(t * 30) % 3 === 1 ? 0.15 : 1)); noise(b, 'bp', 0, 0.5, () => 2600, 2, (u) => 0.3 * (1 - u) * (rnd() < 0.2 ? 1 : 0.2)); return b; } },
  // the hero is hit: a buzz that wobbles down
  hurt: { gain: 0.5, make() { const b = buf(0.34); osc(b, 'saw', 0, 0.3, (u, t) => expo(360, 120)(u) * (1 + 0.08 * Math.sin(t * 2 * Math.PI * 28)), sc(0.4, env.hit(3))); noise(b, 'bp', 0, 0.16, expo(1400, 400), 1, sc(0.3, env.hit(5))); return b; } },
  // the tube goes out (three hits): a long power-down, the hum sliding to nothing
  tube_out: { gain: 0.55, make() { const b = buf(1.3); osc(b, 'saw', 0, 1.25, expo(120, 30), (u) => 0.4 * Math.pow(1 - u, 1.5)); osc(b, 'sine', 0, 1.0, expo(880, 110), (u) => 0.25 * Math.pow(1 - u, 2)); noise(b, 'bp', 0.05, 0.3, () => 3000, 3, sc(0.12, env.hit(4))); return b; } },
  // the "!": a small two-note ping, the robot noticing
  notice: { gain: 0.45, make() { const b = buf(0.3); osc(b, 'triangle', 0, 0.08, () => 988, sc(0.5, env.hit(4))); osc(b, 'triangle', 0.07, 0.2, () => 1480, sc(0.5, env.hit(4))); return b; } },
  // the drone spots the hero: a rising two-tone chirp
  drone_alert: { gain: 0.45, make() { const b = buf(0.3); osc(b, 'square', 0, 0.09, () => 740, sc(0.25, env.flat(0.1))); osc(b, 'square', 0.11, 0.14, () => 1108, sc(0.25, env.ar(0.05, 3))); return b; } },
  // it starts to aim: a thin rising whine
  laser_charge: { gain: 0.3, make() { const b = buf(0.6); osc(b, 'saw', 0, 0.58, expo(300, 1400), env.swell(1.5)); osc(b, 'sine', 0, 0.58, expo(600, 2800), sc(0.4, env.swell(2))); return b; } },
  // the aim locks (holds still): a hard click-beep: the cue to get ready
  laser_lock: { gain: 0.5, make() { const b = buf(0.12); osc(b, 'square', 0, 0.05, () => 1976, sc(0.4, env.flat(0.1))); noise(b, 'hp', 0, 0.01, () => 5000, 0.7, sc(0.6, env.hit(5))); return b; } },
  // it fires: a pink zap falling fast
  laser_fire: { gain: 0.5, make() { const b = buf(0.32); osc(b, 'saw', 0, 0.28, expo(2600, 180), sc(0.5, env.hit(4))); osc(b, 'square', 0, 0.2, expo(1300, 120), sc(0.2, env.hit(5))); noise(b, 'hp', 0, 0.04, () => 3500, 0.7, sc(0.4, env.hit(8))); return b; } },
  // the ram: it drops at the hero with a dive whine
  drone_ram: { gain: 0.4, make() { const b = buf(0.4); osc(b, 'saw', 0, 0.38, expo(900, 300), sc(0.4, env.ar(0.2, 2))); noise(b, 'bp', 0, 0.36, expo(1200, 3000), 1, sc(0.3, env.ar(0.3, 2))); return b; } },
  // the drone falls (three hurts): sparks, a falling whine, a crash on the floor
  drone_fall: { gain: 0.6, make() { const b = buf(1.1); osc(b, 'saw', 0, 0.7, expo(1200, 90), (u) => 0.35 * (1 - u)); noise(b, 'hp', 0, 0.3, () => 3000, 0.7, (u) => 0.3 * (1 - u) * (rnd() < 0.3 ? 1 : 0.1)); noise(b, 'lp', 0.7, 0.35, expo(2400, 200), 0.8, sc(0.8, env.hit(5))); osc(b, 'sine', 0.7, 0.3, expo(110, 40), sc(0.7, env.hit(5))); return b; } },
  // the drone's rotors: a thin whine with a beat in it (a seamless 1 s loop: every period divides it)
  drone_hum: { gain: 0.16, loop: true, make() { const b = buf(1); osc(b, 'saw', 0, 1, () => 220, (u, t) => 0.3 * (0.75 + 0.25 * Math.sin(t * 2 * Math.PI * 24))); osc(b, 'saw', 0, 1, () => 226, () => 0.2); osc(b, 'sine', 0, 1, () => 880, () => 0.08); return b; } },
  // the tube starting up in the workshop: starter clicks with a buzz between them, then the hum and a soft rise
  tube_boot: { gain: 0.55, make() {
    const b = buf(2.6);
    for (const [s, e] of [[24, 27], [38, 40], [52, 58], [66, 70]]) {   // the same blinks as workshop.js BLINKS (ticks)
      const t0 = s / 60, d = (e - s) / 60;
      noise(b, 'hp', t0, 0.012, () => 3000, 0.7, sc(0.7, env.hit(4)));
      osc(b, 'saw', t0, d, () => 120, sc(0.35, env.flat(0.2)));
    }
    noise(b, 'hp', 80 / 60, 0.015, () => 3000, 0.7, sc(0.8, env.hit(4)));
    osc(b, 'saw', 80 / 60, 1.2, () => 120, (u) => 0.3 * Math.min(1, u * 3) * (1 - Math.pow(u, 8)));
    osc(b, 'sine', 80 / 60, 1.2, expo(400, 900), (u) => 0.25 * Math.min(1, u * 2) * (1 - Math.pow(u, 6)));
    osc(b, 'sine', 80 / 60 + 0.5, 0.7, () => 1318, sc(0.15, env.hit(4)));
    return b;
  } },
};

mkdirSync(OUT, { recursive: true });
/** @type {any} */ const manifest = { meta: { note: 'synthesized by tools/make-sfx.mjs; run it again after changing a sound' }, sfx: {}, sets: { core: [] } };
for (const [id, d] of Object.entries(S)) {
  if (id === 'step_b') continue;
  const files = id === 'step_a' ? [wav('step_a', d.make()), wav('step_b', S.step_b.make())] : [wav(id, d.make())];
  const e = { files, gain: d.gain };
  if (d.pitchVar) e.pitchVar = d.pitchVar;
  if (d.loop) e.loop = true;
  if (d.cooldown) e.cooldown = d.cooldown;
  manifest.sfx[id === 'step_a' ? 'step' : id] = e;
}
manifest.sets.core = Object.keys(manifest.sfx);
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`${Object.keys(manifest.sfx).length} sounds -> ${OUT}`);
