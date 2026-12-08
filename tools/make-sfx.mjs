// NEON BLACKOUT — the sounds, synthesized (no recordings, no samples): `node tools/make-sfx.mjs` writes
// demo/audio/*.wav (mono, 16-bit, 22050 Hz) and demo/audio/manifest.json. Deterministic: the same files every run.
//
// The palette in sound. Everything is heavy and damp: a robot of iron in a wet city at night. Bodies first (a low
// thump under every impact), the bright parts filtered and short, a little room on everything. No chirps, no bare
// square or saw waves at full brightness. The guard's throw-back is the one clear, ringing sound in the game, so a
// good guard is heard as well as seen. Jump and dash are kept as they were (liked as they are).
//
// Ambience: one bed per place, a seamless loop (its tail cross-faded into its head): rain in its many distances,
// the buzz of dying neon, the drips and pipes underground, the transformer's hum.
import { writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 22050;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'demo', 'audio');

// ---- building blocks ---------------------------------------------------------------------------------------------
let seed = 0x5eed;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const reseed = (s) => { seed = s >>> 0; };
const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
/** add an oscillator: f(u, t) Hz, a(u, t) amplitude, over [t0, t0 + dur) seconds (u: 0..1 over the span) */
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
  const i0 = Math.floor(t0 * SR), n = Math.floor(dur * SR), dq = Math.min(q, 1.6);   // q is the damping: kept where the filter stays stable
  let lo = 0, bd = 0;
  for (let i = 0; i < n && i0 + i < b.length; i++) {
    const u = i / n, f = Math.min(1.9 - dq, 2 * Math.sin(Math.PI * Math.min(0.45, c(u, i / SR) / SR))), x = rnd() * 2 - 1;
    if (!(f > 0)) continue;
    lo += f * bd; const hi = x - lo - dq * bd; bd += f * hi;
    b[i0 + i] += (mode === 'lp' ? lo : mode === 'bp' ? bd : hi) * a(u, i / SR);
  }
}
/** a one-pole low-pass over a whole buffer (takes the fizz off) */
function lowpass(b, hz) {
  const k = 1 - Math.exp(-2 * Math.PI * hz / SR); let y = 0;
  for (let i = 0; i < b.length; i++) { y += k * (b[i] - y); b[i] = y; }
  return b;
}
/** soft saturation: weight without clipping */
function drive(b, k) { const n = Math.tanh(k); for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * k) / n; return b; }
/** a small Schroeder room: 4 damped combs and 2 all-passes; `wet` share, `size` scales the delays */
function verb(b, wet, size = 1, fb = 0.78, damp = 0.35) {
  const combs = [1116, 1188, 1277, 1356].map((d) => Math.round(d * 0.5 * size)), aps = [556, 341].map((d) => Math.round(d * 0.5 * size));
  const out = new Float32Array(b.length), acc = new Float32Array(b.length);
  for (const d of combs) {
    const line = new Float32Array(d); let p = 0, f = 0;
    for (let i = 0; i < b.length; i++) { const y = line[p]; f = y * (1 - damp) + f * damp; line[p] = b[i] + f * fb; p = (p + 1) % d; acc[i] += y / combs.length; }
  }
  for (const d of aps) {
    const line = new Float32Array(d); let p = 0;
    for (let i = 0; i < b.length; i++) { const y = line[p], x = acc[i]; line[p] = x + y * 0.5; acc[i] = y - x * 0.5; p = (p + 1) % d; }
  }
  for (let i = 0; i < b.length; i++) out[i] = b[i] * (1 - wet * 0.5) + acc[i] * wet;
  return out;
}
/** envelopes on u in [0, 1) */
const env = {
  hit: (k = 6) => (u) => Math.exp(-u * k),
  ar: (at, k = 4) => (u) => (u < at ? u / at : Math.exp(-(u - at) / (1 - at) * k)),
  swell: (p = 2) => (u) => Math.pow(u, p) * (1 - Math.pow(u, 12)),
  flat: (fade = 0.05) => (u) => Math.min(1, u / fade, (1 - u) / fade),
};
const expo = (a, b) => (u) => a * Math.pow(b / a, u);
const sc = (g, e) => (u, t) => g * e(u, t);
const k_ = (v) => () => v;

/** peak-normalize to `peak` and write a 16-bit mono WAV */
function wav(name, b, peak = 0.85, fadeOut = true) {
  if (fadeOut) { const f = Math.min(b.length, Math.round(0.012 * SR)); for (let i = 0; i < f; i++) b[b.length - 1 - i] *= i / f; }   // no click at the end
  let m = 0; for (const v of b) m = Math.max(m, Math.abs(v));
  const k = m > 0 ? peak / m : 0, n = b.length, out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVE', 8); out.write('fmt ', 12);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b[i] * k)) * 32767), 44 + i * 2);
  writeFileSync(join(OUT, name + '.wav'), out);
  return name + '.wav';
}

// ---- the effects -------------------------------------------------------------------------------------------------
/** a heavy body under an impact: a low sine dropping, and a dull thud of noise */
function body(b, t0, f0, f1, dur, amp) {
  osc(b, 'sine', t0, dur, expo(f0, f1), sc(amp, env.hit(6)));
  noise(b, 'lp', t0, dur * 0.6, expo(700, 160), 0.8, sc(amp * 0.6, env.ar(0.03, 6)));
}
/** an iron plate struck: a few inharmonic partials, low, damped */
function plate(b, t0, base, dur, amp) {
  for (const [r, a, k] of [[1, 1, 5], [1.48, 0.6, 6], [2.13, 0.35, 8], [2.9, 0.2, 10]]) osc(b, 'sine', t0, dur, k_(base * r), sc(amp * a, env.hit(k)));
}

/** @type {Record<string, { make: () => Float32Array, gain: number, pitchVar?: number, loop?: boolean, cooldown?: number, takes?: number }>} */
const S = {
  // kept: a servo kick upward
  jump: { gain: 0.35, pitchVar: 0.06, make() { reseed(11); const b = buf(0.16); osc(b, 'square', 0, 0.12, expo(180, 420), sc(0.25, env.hit(5))); noise(b, 'bp', 0, 0.1, expo(800, 2400), 1, sc(0.4, env.hit(6))); return b; } },
  // kept: cloth and air ripping past, a servo whine under it
  dash: { gain: 0.42, pitchVar: 0.05, make() { reseed(12); const b = buf(0.26); noise(b, 'bp', 0, 0.24, expo(500, 3200), 1.1, env.ar(0.15, 3)); osc(b, 'saw', 0, 0.2, expo(520, 160), sc(0.12, env.hit(4))); return b; } },
  // the robot's feet: a heavy iron foot set down on wet concrete: a low thump, a soft scuff, a little water
  step: { gain: 0.2, pitchVar: 0.07, takes: 4, make(i = 0) {
    reseed(100 + i); const b = buf(0.16), p = [1, 0.92, 1.06, 0.97][i];
    osc(b, 'sine', 0, 0.11, expo(92 * p, 50 * p), sc(1, env.hit(7)));
    noise(b, 'lp', 0, 0.07, expo(900 * p, 260), 0.9, sc(0.45, env.ar(0.04, 5)));
    noise(b, 'bp', 0.012, 0.05, k_(1700 * p), 2.5, sc(0.06, env.hit(6)));
    return verb(lowpass(b, 2400), 0.12, 0.6);
  } },
  // landing: the whole weight coming down: a deep thud, the shell settling
  land: { gain: 0.5, pitchVar: 0.06, make() {
    reseed(13); const b = buf(0.5);
    body(b, 0, 85, 38, 0.3, 1);
    noise(b, 'bp', 0.03, 0.12, k_(1100), 3, sc(0.08, env.hit(5)));
    plate(b, 0.01, 210, 0.25, 0.08);
    return verb(drive(lowpass(b, 2200), 1.4), 0.15, 0.7);
  } },
  // the punch: a short low swing of the arm through the air
  punch: { gain: 0.32, pitchVar: 0.06, make() { reseed(14); const b = buf(0.18); noise(b, 'bp', 0, 0.16, expo(380, 1300), 0.9, env.ar(0.35, 3)); return lowpass(b, 2500); } },
  // the punch lands on a drone: a heavy dent in thin iron
  punch_hit: { gain: 0.62, pitchVar: 0.05, make() {
    reseed(15); const b = buf(0.6);
    body(b, 0, 120, 45, 0.18, 0.9);
    plate(b, 0, 340, 0.5, 0.35);
    noise(b, 'bp', 0, 0.05, k_(1600), 1.2, sc(0.35, env.hit(8)));
    return verb(drive(lowpass(b, 3000), 1.6), 0.18, 0.8);
  } },
  // the guard: the tube raised, its hum swelling low for a moment
  guard: { gain: 0.3, cooldown: 0.12, make() {
    reseed(16); const b = buf(0.36);
    for (const [f, a] of [[60, 0.5], [120, 0.35], [180, 0.15], [240, 0.08]]) osc(b, 'sine', 0, 0.34, k_(f), sc(a, env.ar(0.2, 3)));
    noise(b, 'bp', 0, 0.3, k_(900), 2, sc(0.08, env.ar(0.2, 3)));
    return drive(b, 1.3);
  } },
  // THROWN BACK: the one clear ringing sound: a low bell with a long tail over a heavy push of air
  reflect: { gain: 0.6, make() {
    reseed(17); const b = buf(1.4);
    for (const [f, a, k] of [[523, 0.5, 3], [784, 0.35, 3.5], [1046, 0.2, 4], [1318, 0.12, 5], [262, 0.4, 3]]) osc(b, 'sine', 0, 1.3, k_(f), sc(a, env.ar(0.004, k)));
    body(b, 0, 140, 50, 0.22, 0.7);
    noise(b, 'bp', 0, 0.2, expo(600, 2600), 1, sc(0.25, env.ar(0.2, 4)));
    return verb(b, 0.35, 1.1, 0.82);
  } },
  // a block (held too long): the bolt breaks on the tube: a dull heavy knock and a short fizz, nothing bright
  block: { gain: 0.55, make() {
    reseed(18); const b = buf(0.45);
    body(b, 0, 110, 45, 0.2, 1);
    plate(b, 0, 190, 0.2, 0.2);
    noise(b, 'bp', 0.02, 0.25, expo(1800, 700), 1.5, sc(0.18, env.hit(4)));
    return verb(drive(lowpass(b, 1800), 1.5), 0.15, 0.7);
  } },
  // the guard breaks (the charge ran out): the low hum chokes, sputters and drops away
  guard_break: { gain: 0.55, make() {
    reseed(19); const b = buf(0.9);
    osc(b, 'saw', 0, 0.85, expo(120, 30), (u, t) => 0.5 * Math.pow(1 - u, 1.2) * (Math.floor(t * 22) % 3 === 1 ? 0.1 : 1));
    noise(b, 'bp', 0, 0.6, k_(1300), 2, (u) => 0.25 * (1 - u) * (rnd() < 0.15 ? 1 : 0.1));
    body(b, 0, 90, 40, 0.2, 0.5);
    return verb(drive(lowpass(b, 1100), 1.8), 0.15, 0.7);
  } },
  // the hero is hit: a heavy knock to the body and a choked buzz
  hurt: { gain: 0.55, make() {
    reseed(20); const b = buf(0.55);
    body(b, 0, 130, 45, 0.25, 1);
    osc(b, 'saw', 0, 0.35, expo(150, 70), sc(0.25, env.hit(3)));
    plate(b, 0, 260, 0.3, 0.15);
    return verb(drive(lowpass(b, 1500), 1.8), 0.15, 0.7);
  } },
  // the tube goes out (three hits): a deep power-down, the hum sliding to nothing
  tube_out: { gain: 0.6, make() {
    reseed(21); const b = buf(1.8);
    for (const [r, a] of [[1, 0.5], [2, 0.3], [3, 0.12]]) osc(b, 'sine', 0, 1.7, expo(110 * r, 22 * r), (u) => a * Math.pow(1 - u, 1.4));
    noise(b, 'lp', 0, 1.2, expo(900, 100), 0.8, (u) => 0.12 * (1 - u));
    return verb(drive(b, 1.4), 0.25, 1);
  } },
  // the "!": the robot noticing: a soft low two-note swell, felt more than heard
  notice: { gain: 0.42, make() {
    reseed(22); const b = buf(0.9);
    osc(b, 'sine', 0, 0.5, k_(392), sc(0.5, env.ar(0.05, 4)));
    osc(b, 'sine', 0.09, 0.7, k_(587), sc(0.45, env.ar(0.05, 4)));
    osc(b, 'sine', 0.09, 0.7, k_(196), sc(0.3, env.ar(0.05, 4)));
    return verb(b, 0.3, 1);
  } },
  // the drone spots the hero: a low two-tone through a filtered horn
  drone_alert: { gain: 0.45, make() {
    reseed(23); const b = buf(0.6);
    osc(b, 'saw', 0, 0.14, k_(330), sc(0.4, env.flat(0.15)));
    osc(b, 'saw', 0.16, 0.2, k_(440), sc(0.4, env.ar(0.08, 3)));
    return verb(lowpass(b, 900), 0.2, 0.8);
  } },
  // it starts to aim: a low charge rising (filtered, more felt than shrill)
  laser_charge: { gain: 0.32, make() {
    reseed(24); const b = buf(0.8);
    osc(b, 'saw', 0, 0.78, expo(90, 260), env.swell(1.4));
    osc(b, 'sine', 0, 0.78, expo(180, 520), sc(0.5, env.swell(1.8)));
    noise(b, 'bp', 0, 0.78, expo(400, 1500), 3, sc(0.15, env.swell(2)));
    return drive(lowpass(b, 1400), 1.4);
  } },
  // the aim locks (holds still): one hard low click: the cue to get ready
  laser_lock: { gain: 0.55, make() {
    reseed(25); const b = buf(0.25);
    body(b, 0, 180, 70, 0.08, 0.8);
    noise(b, 'bp', 0, 0.02, k_(2500), 1.5, sc(0.4, env.hit(4)));
    return verb(lowpass(b, 3000), 0.2, 0.7);
  } },
  // it fires: a thick electric crack with a low punch under it
  laser_fire: { gain: 0.55, make() {
    reseed(26); const b = buf(0.7);
    body(b, 0, 160, 50, 0.2, 0.9);
    noise(b, 'bp', 0, 0.35, expo(3000, 400), 1.2, sc(0.6, env.hit(4)));
    osc(b, 'saw', 0, 0.3, expo(700, 90), sc(0.3, env.hit(4)));
    return verb(drive(lowpass(b, 3500), 1.6), 0.25, 0.9);
  } },
  // the ram: it drops at the hero, rotors straining
  drone_ram: { gain: 0.45, make() {
    reseed(27); const b = buf(0.5);
    osc(b, 'saw', 0, 0.45, expo(260, 120), (u, t) => 0.35 * env.ar(0.2, 2)(u) * (0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 30)));
    noise(b, 'bp', 0, 0.45, expo(500, 1400), 1, sc(0.35, env.ar(0.3, 2)));
    return lowpass(b, 1600);
  } },
  // the drone falls (three hurts): sparks, a dying rotor, a heavy crash on the floor
  drone_fall: { gain: 0.65, make() {
    reseed(28); const b = buf(1.6);
    osc(b, 'saw', 0, 0.7, expo(300, 50), (u) => 0.35 * (1 - u));
    noise(b, 'bp', 0, 0.4, k_(2400), 1, (u) => 0.25 * (1 - u) * (rnd() < 0.25 ? 1 : 0.1));
    body(b, 0.7, 95, 35, 0.4, 1.1);
    plate(b, 0.7, 230, 0.7, 0.35);
    noise(b, 'lp', 0.7, 0.4, expo(2000, 200), 0.8, sc(0.5, env.hit(5)));
    return verb(drive(lowpass(b, 2600), 1.6), 0.25, 1);
  } },
  // the drone's rotors: a low beating drone of blades (a seamless 2 s loop: every period divides it)
  drone_hum: { gain: 0.2, loop: true, make() {
    reseed(29);
    return loopOf((b, sec) => {
      osc(b, 'saw', 0, sec, k_(110), (u, t) => 0.35 * (0.6 + 0.4 * Math.max(0, Math.sin(t * 2 * Math.PI * 36))));
      osc(b, 'sine', 0, sec, k_(55), k_(0.3));
      noise(b, 'bp', 0, sec, k_(500), 1.5, (u, t) => 0.25 * (0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 36)));
      lowpass(b, 900);
    }, 2, 0.5);
  } },
  // the owner's recording: the answering machine's heavy click, tape hiss, a garbled low warble where a voice was
  tape: { gain: 0.5, make() {
    reseed(31); const b = buf(2.2);
    body(b, 0, 220, 80, 0.06, 0.8);
    noise(b, 'bp', 0.05, 2.0, k_(2400), 1.2, (u) => 0.08 * Math.min(1, u * 20) * (1 - Math.pow(u, 6)));
    osc(b, 'saw', 0.25, 1.6, (u, t) => 140 + 60 * Math.sin(t * 2 * Math.PI * 3.1) + 40 * Math.sin(t * 2 * Math.PI * 7.3), (u, t) => 0.3 * (Math.sin(t * 2 * Math.PI * 4.2) > -0.3 ? 1 : 0.1) * (1 - Math.pow(u, 4)));
    body(b, 2.0, 200, 80, 0.06, 0.6);
    return verb(lowpass(b, 1400), 0.15, 0.7);
  } },
  // the security speaker: two flat warning tones through a cheap horn, a crackle
  speaker: { gain: 0.5, make() {
    reseed(32); const b = buf(1.0);
    osc(b, 'square', 0, 0.22, k_(392), sc(0.3, env.flat(0.1)));
    osc(b, 'square', 0.28, 0.32, k_(311), sc(0.3, env.ar(0.05, 3)));
    noise(b, 'bp', 0, 0.7, k_(1500), 1, (u) => 0.08 * (rnd() < 0.1 ? 1 : 0.2));
    const out = new Float32Array(b.length); let lo = 0, hi = 0;   // the horn: a band between 300 and 1800 Hz
    for (let i = 0; i < b.length; i++) { lo += 0.4 * (b[i] - lo); hi += 0.08 * (lo - hi); out[i] = lo - hi; }
    return verb(drive(out, 2), 0.3, 1.2);
  } },
  // the shop's broadcast: a door chime through a small speaker, cut off with a crackle
  broadcast: { gain: 0.45, make() {
    reseed(33); const b = buf(1.4);
    osc(b, 'sine', 0, 0.5, k_(659), sc(0.4, env.ar(0.02, 3)));
    osc(b, 'sine', 0.25, 0.6, k_(523), sc(0.4, env.ar(0.02, 3)));
    noise(b, 'bp', 0.05, 1.0, k_(2000), 1.2, k_(0.04));
    noise(b, 'hp', 1.05, 0.12, k_(2500), 0.8, (u) => 0.5 * (rnd() < 0.4 ? 1 : 0));
    for (let i = Math.round(1.17 * SR); i < b.length; i++) b[i] = 0;
    const out = new Float32Array(b.length); let lo = 0, hi = 0;
    for (let i = 0; i < b.length; i++) { lo += 0.35 * (b[i] - lo); hi += 0.06 * (lo - hi); out[i] = lo - hi; }
    return verb(out, 0.25, 1);
  } },
  // the tube starting up in the workshop: heavy starter clicks with a buzz between, then the hum settling in
  tube_boot: { gain: 0.55, make() {
    reseed(30); const b = buf(2.8);
    for (const [s, e] of [[24, 27], [38, 40], [52, 58], [66, 70]]) {   // the same blinks as workshop.js BLINKS (ticks)
      const t0 = s / 60, d = (e - s) / 60;
      body(b, t0, 200, 90, 0.05, 0.4);
      osc(b, 'saw', t0, d, k_(120), sc(0.35, env.flat(0.2)));
    }
    body(b, 80 / 60, 160, 60, 0.12, 0.6);
    for (const [f, a] of [[60, 0.4], [120, 0.3], [180, 0.12]]) osc(b, 'sine', 80 / 60, 1.4, k_(f), (u) => a * Math.min(1, u * 3) * (1 - Math.pow(u, 8)));
    osc(b, 'sine', 80 / 60 + 0.4, 1.0, k_(392), sc(0.12, env.ar(0.1, 4)));
    return verb(drive(lowpass(b, 1800), 1.3), 0.2, 0.8);
  } },
  // ---- the flashback ----
  // the owner soldering the tube's electrode: a small fizz and crackle, a tick of the iron
  solder: { gain: 0.3, pitchVar: 0.08, cooldown: 0.2, make() {
    reseed(40); const b = buf(0.5);
    noise(b, 'bp', 0, 0.45, k_(3200), 1, (u) => 0.25 * (1 - u) * (rnd() < 0.35 ? 1 : 0.25));
    noise(b, 'hp', 0, 0.3, k_(5000), 0.7, sc(0.1, env.hit(5)));
    body(b, 0, 300, 160, 0.03, 0.25);
    return lowpass(b, 6000);
  } },
  // a sign far off going out: a dull pop and a short fizz, through the wall and the rain
  neon_die: { gain: 0.45, pitchVar: 0.1, make() {
    reseed(41); const b = buf(1.0);
    body(b, 0, 140, 60, 0.12, 0.7);
    noise(b, 'bp', 0.02, 0.35, expo(2200, 600), 1, (u) => 0.25 * (1 - u) * (rnd() < 0.5 ? 1 : 0.2));
    osc(b, 'saw', 0, 0.4, expo(120, 50), sc(0.25, env.hit(5)));
    return verb(lowpass(b, 900), 0.4, 1.4);
  } },
  // ---- the boss: the power room's manager ----
  // it wakes: a deep relay thunk, a rising transformer hum, a two-tone horn
  boss_wake: { gain: 0.65, make() {
    reseed(42); const b = buf(2.4);
    body(b, 0, 90, 35, 0.5, 1.2);
    plate(b, 0, 170, 0.6, 0.3);
    for (const [f, a] of [[50, 0.35], [100, 0.25], [150, 0.1]]) osc(b, 'sine', 0.2, 1.9, expo(f * 0.6, f), (u) => a * Math.min(1, u * 2) * (1 - Math.pow(u, 6)));
    osc(b, 'saw', 1.2, 0.3, k_(196), sc(0.3, env.flat(0.15)));
    osc(b, 'saw', 1.55, 0.45, k_(147), sc(0.3, env.ar(0.08, 3)));
    return verb(drive(lowpass(b, 1500), 1.5), 0.35, 1.5);
  } },
  // the trolley running on its ceiling rail: a servo whine over iron wheels (a seamless loop)
  boss_rail: { gain: 0.25, loop: true, make() {
    reseed(43);
    return loopOf((b, sec) => {
      osc(b, 'saw', 0, sec, k_(220), (u, t) => 0.18 * (0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 8)));
      osc(b, 'sine', 0, sec, k_(55), k_(0.25));
      noise(b, 'bp', 0, sec, k_(700), 1.2, (u, t) => 0.2 * (Math.sin(t * 2 * Math.PI * 12) > 0.6 ? 1 : 0.3));
      lowpass(b, 1200);
    }, 1, 0.25);
  } },
  // a claw driven into the floor: a huge iron hit and the concrete cracking
  boss_slam: { gain: 0.8, make() {
    reseed(44); const b = buf(1.5);
    body(b, 0, 80, 28, 0.6, 1.4);
    plate(b, 0, 140, 0.9, 0.45);
    noise(b, 'lp', 0, 0.5, expo(3000, 150), 0.7, sc(0.7, env.hit(4)));
    noise(b, 'bp', 0.08, 0.6, k_(1800), 1, (u) => 0.15 * (1 - u) * (rnd() < 0.2 ? 1 : 0.1));
    return verb(drive(lowpass(b, 2500), 2), 0.35, 1.4);
  } },
  // the current running along the wet floor: a fast electric crackle
  boss_zap: { gain: 0.45, cooldown: 0.1, make() {
    reseed(45); const b = buf(0.9);
    noise(b, 'bp', 0, 0.85, expo(1500, 4000), 1.2, (u) => 0.4 * (1 - u) * (rnd() < 0.3 ? 1 : 0.15));
    osc(b, 'saw', 0, 0.8, k_(60), (u, t) => 0.25 * (1 - u) * (Math.sin(t * 2 * Math.PI * 30) > 0 ? 1 : 0.3));
    return drive(lowpass(b, 5000), 1.6);
  } },
  // its core hit: a crack and a violet sizzle (heavier than a drone's)
  boss_hit: { gain: 0.65, make() {
    reseed(46); const b = buf(0.8);
    body(b, 0, 150, 50, 0.25, 1);
    plate(b, 0, 320, 0.4, 0.3);
    noise(b, 'bp', 0, 0.5, expo(4000, 800), 1, sc(0.35, env.hit(5)));
    return verb(drive(lowpass(b, 4000), 1.7), 0.25, 1);
  } },
  // a stage is over / the lights cut: every relay in the room dropping at once
  boss_cut: { gain: 0.7, make() {
    reseed(47); const b = buf(2.0);
    for (let k = 0; k < 6; k++) body(b, k * 0.07, 210 - k * 15, 70, 0.08, 0.6);
    for (const [r, a] of [[1, 0.5], [2, 0.25]]) osc(b, 'sine', 0.3, 1.6, expo(100 * r, 25 * r), (u) => a * Math.pow(1 - u, 1.3));
    return verb(drive(b, 1.4), 0.35, 1.5);
  } },
  // it powers down for good: the hum sinking, the trolley's brake, a last horn note bending down
  boss_down: { gain: 0.7, make() {
    reseed(48); const b = buf(3.0);
    for (const [r, a] of [[1, 0.5], [2, 0.3], [3, 0.12]]) osc(b, 'sine', 0, 2.8, expo(70 * r, 14 * r), (u) => a * Math.pow(1 - u, 1.2));
    osc(b, 'saw', 0.4, 1.2, expo(196, 90), sc(0.25, env.ar(0.1, 2)));
    body(b, 1.8, 120, 40, 0.3, 0.8);
    return verb(drive(lowpass(b, 1400), 1.3), 0.4, 1.6);
  } },
  // the tube into the owner's socket: a heavy plug, a click, and a clean steady hum coming on
  plug: { gain: 0.65, make() {
    reseed(49); const b = buf(3.0);
    body(b, 0, 200, 70, 0.1, 1);
    plate(b, 0.02, 420, 0.2, 0.3);
    for (const [f, a] of [[120, 0.3], [240, 0.15], [392, 0.1]]) osc(b, 'sine', 0.3, 2.6, k_(f), (u) => a * Math.min(1, u * 4) * (1 - Math.pow(u, 3)));
    return verb(b, 0.3, 1.3);
  } },
};

// ---- the ambience ------------------------------------------------------------------------------------------------
const AMB_SEC = 10, XF = 1.5;
/** a loop of AMB_SEC: make AMB_SEC + XF, then cross-fade the tail into the head */
function loopOf(fill, sec = AMB_SEC, xf = XF) {
  const n = Math.round(sec * SR), x = Math.round(xf * SR), b = new Float32Array(n + x);
  const r = fill(b, sec + xf) || b;   // a fill may hand back a processed copy (a room)
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = r[i];
  for (let i = 0; i < x; i++) { const g = i / x; out[i] = r[i] * Math.sqrt(g) + r[n + i] * Math.sqrt(1 - g); }
  return out;
}
/** rain: a body of hiss (`near` 0..1: how much of it is close and bright) and single drops on things */
function rain(b, sec, amp, near, drops) {
  noise(b, 'lp', 0, sec, k_(500 + 500 * near), 0.7, k_(amp * 0.9));
  noise(b, 'bp', 0, sec, (u, t) => 2200 + 400 * Math.sin(t * 0.7), 0.9, k_(amp * (0.15 + 0.35 * near)));
  for (let i = 0; i < drops * sec; i++) {
    const t = rnd() * (sec - 0.1), f = 900 + rnd() * 2600;
    noise(b, 'bp', t, 0.03 + rnd() * 0.03, k_(f), 3, sc(amp * (0.25 + rnd() * 0.5) * near, env.hit(7)));
  }
}
/** dying neon: a mains hum with its harmonics, the level breathing, now and then a crackle and a dip */
function neon(b, sec, amp, base = 60) {
  const dips = Array.from({ length: Math.round(sec / 2.5) }, () => [rnd() * sec, 0.05 + rnd() * 0.2]);
  const lvl = (t) => (dips.some(([s, d]) => t >= s && t < s + d) ? 0.35 : 1) * (0.85 + 0.15 * Math.sin(t * 2 * Math.PI * 0.3));
  for (const [r, a] of [[1, 0.5], [2, 0.4], [3, 0.25], [4, 0.15], [6, 0.08]]) osc(b, 'sine', 0, sec, k_(base * r), (u, t) => amp * a * lvl(t));
  for (const [s] of dips) noise(b, 'bp', s, 0.04, k_(3000), 1.5, sc(amp * 0.5, env.hit(5)));
  noise(b, 'bp', 0, sec, k_(base * 8), 6, (u, t) => amp * 0.1 * lvl(t));
}
/** a far city: a low wash of traffic and air */
function city(b, sec, amp) { noise(b, 'lp', 0, sec, (u, t) => 140 + 40 * Math.sin(t * 0.4), 0.7, k_(amp)); }
/** drips into water, each one a short falling plink */
function drips(b, sec, per, amp) {
  for (let i = 0; i < per * sec; i++) {
    const t = rnd() * (sec - 0.3), f = 700 + rnd() * 700;
    osc(b, 'sine', t, 0.12, expo(f * 1.6, f), sc(amp * (0.5 + rnd() * 0.5), env.ar(0.03, 6)));
  }
}
/** steam letting go now and then: a hiss swelling and falling */
function steam(b, sec, times, amp) {
  for (let i = 0; i < times; i++) { const t = (i + 0.2 + rnd() * 0.6) * (sec / times); noise(b, 'hp', t, 1.4, k_(1800), 0.8, sc(amp, env.ar(0.2, 3))); }
}
/** pipes and the ground: a low rumble with a slow beat */
function rumble(b, sec, amp, f = 45) {
  osc(b, 'sine', 0, sec, k_(f), (u, t) => amp * (0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 0.2)));
  noise(b, 'lp', 0, sec, k_(110), 0.7, k_(amp * 0.8));
}
/** the transformer: a heavy 50 Hz hum full of harmonics, a slow beat, and arcing now and then */
function transformer(b, sec, amp) {
  for (const [r, a] of [[1, 0.5], [2, 0.6], [3, 0.3], [4, 0.25], [6, 0.12]]) osc(b, 'sine', 0, sec, k_(50 * r + (r === 2 ? 0.3 : 0)), k_(amp * a));
  for (let i = 0; i < sec / 2.2; i++) { const t = rnd() * (sec - 0.3); noise(b, 'bp', t, 0.08 + rnd() * 0.12, k_(2600), 1, (u) => amp * 0.6 * (1 - u) * (rnd() < 0.3 ? 1 : 0.15)); }
}

/** @type {Record<string, { make: () => Float32Array, gain: number }>} */
const A = {
  // the workshop: a quiet room, the rain muffled behind the wall, the work lamp's faint hum
  amb_workshop: { gain: 0.14, make() { reseed(201); return loopOf((b, s) => { rain(b, s, 0.5, 0, 0); city(b, s, 0.15); neon(b, s, 0.05); lowpass(b, 800); }); } },
  // the street: rain on everything, the dead signs buzzing, the city far off
  amb_street: { gain: 0.15, make() { reseed(202); return loopOf((b, s) => { rain(b, s, 0.6, 0.8, 30); neon(b, s, 0.06); city(b, s, 0.3); }); } },
  // under the overpass: the rain far beyond the deck, the column of it through the hole close by, drips, a hollow room
  amb_underpass: { gain: 0.15, make() { reseed(203); return loopOf((b, s) => { rain(b, s, 0.45, 0.3, 6); noise(b, 'bp', 0, s, k_(1500), 0.8, k_(0.22)); drips(b, s, 1.2, 0.15); neon(b, s, 0.03); city(b, s, 0.2); return verb(b, 0.3, 1.3); }); } },
  // the apartment alley: lighter rain, the broken screen's whine and buzz, the city
  amb_alley: { gain: 0.15, make() { reseed(204); return loopOf((b, s) => { rain(b, s, 0.45, 0.6, 18); neon(b, s, 0.07, 80); city(b, s, 0.25); }); } },
  // the passage underground: drips in a hard room, pipes, steam letting go, the exit sign's buzz
  amb_passage: { gain: 0.3, make() { reseed(205); return loopOf((b, s) => { drips(b, s, 1.6, 0.3); rumble(b, s, 0.25); steam(b, s, 2, 0.12); neon(b, s, 0.04); return verb(b, 0.35, 1.4); }); } },
  // the power room: the transformer, arcing now and then
  amb_power: { gain: 0.3, make() { reseed(206); return loopOf((b, s) => { transformer(b, s, 0.2); drips(b, s, 0.3, 0.1); return verb(b, 0.2, 1.1); }); } },
};

// ---- music -------------------------------------------------------------------------------------------------------
// Two tracks, the only music in the game (everywhere else the city's own sounds are enough):
//   boss    the power-room machine: 120 bpm in D minor, a pulsing low bass, a heavy kick, a cold arpeggio over a dark
//           pad. 8 bars, a seamless loop (the bars after the end repeat the head and are cross-faded into it)
//   ending  the tube in its socket, the city outside, the title lit: 76 bpm in F major, a warm pad, a soft bass and a
//           music-box line, slow and plain. 8 bars, looped the same way (it plays on under the title)
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
/** a decaying pluck: sine and its octave, or a triangle */
function pluck(b, t0, dur, m, amp, type = 'sine', bright = 0.3) {
  const f = hz(m);
  osc(b, type, t0, dur, () => f, (u) => amp * Math.min(1, u * dur * 200) * Math.exp(-u * 5));
  if (bright > 0) osc(b, 'sine', t0, dur * 0.5, () => f * 2, (u) => amp * bright * Math.exp(-u * 8));
}
/** a held pad note: three slightly detuned triangles, a slow swell and release */
function pad(b, t0, dur, m, amp) {
  const f = hz(m), atk = Math.min(0.6, dur * 0.3), rel = Math.min(0.8, dur * 0.4);
  for (const d of [-0.004, 0, 0.005]) osc(b, 'tri', t0, dur, () => f * (1 + d), (u, t) => amp / 3 * Math.min(1, t / atk) * Math.min(1, (dur - t) / rel));
}
function kick(b, t0, amp) { osc(b, 'sine', t0, 0.32, (u) => 45 + 85 * Math.exp(-u * 9), (u) => amp * Math.exp(-u * 5)); }
function snare(b, t0, amp) { noise(b, 'bp', t0, 0.18, k_(1900), 0.9, (u) => amp * Math.exp(-u * 7)); osc(b, 'tri', t0, 0.08, k_(190), (u) => amp * 0.4 * (1 - u)); }
function hat(b, t0, amp) { noise(b, 'hp', t0, 0.04, k_(6500), 0.7, (u) => amp * (1 - u)); }
/** mix src into dst */
const mix = (dst, src, g = 1) => { for (let i = 0; i < dst.length; i++) dst[i] += src[i] * g; return dst; };

const BOSS_BPM = 120, BOSS_BAR = 4 * 60 / BOSS_BPM, BOSS_SEC = 8 * BOSS_BAR;
/** D minor: Dm Dm Bb Bb Gm Gm A A (roots, and the arpeggio's chord tones) */
const BOSS_CHORDS = [[38, [62, 65, 69, 74]], [38, [62, 65, 69, 72]], [34, [62, 65, 70, 74]], [34, [62, 65, 70, 77]], [31, [62, 67, 70, 74]], [31, [62, 67, 70, 79]], [33, [61, 64, 69, 73]], [33, [61, 64, 69, 76]]];
function bossMusic() {
  reseed(301);
  return loopOf((b, sec) => {
    const n = b.length, bass = new Float32Array(n), arp = new Float32Array(n), pads = new Float32Array(n), drums = new Float32Array(n);
    const beat = 60 / BOSS_BPM;
    for (let bar = 0; bar * BOSS_BAR < sec; bar++) {
      const [root, tones] = BOSS_CHORDS[bar % 8], t0 = bar * BOSS_BAR;
      for (let e = 0; e < 8; e++) {   // the bass: eighths, the root and its octave on the offbeats
        const t = t0 + e * beat / 2, m = e % 2 ? root + 12 : root;
        osc(bass, 'saw', t, beat * 0.45, () => hz(m), (u) => 0.5 * Math.min(1, u * 60) * Math.exp(-u * 2.2));
      }
      for (let s = 0; s < 16; s++) {  // the arpeggio: sixteenths up and down the chord, the first of each beat louder
        const idx = [0, 1, 2, 3, 2, 1, 2, 3][s % 8], m = tones[idx] + (bar % 4 === 3 && s >= 8 ? 12 : 0);
        pluck(arp, t0 + s * beat / 4, beat * 0.5, m, s % 4 === 0 ? 0.32 : 0.2, 'tri', 0.15);
      }
      if (bar % 2 === 0) { pad(pads, t0, BOSS_BAR * 2, root + 24, 0.3); pad(pads, t0, BOSS_BAR * 2, tones[1] - 12, 0.22); }
      for (let q = 0; q < 4; q++) {
        kick(drums, t0 + q * beat, 0.9);
        if (q % 2) snare(drums, t0 + q * beat, 0.42);
        hat(drums, t0 + q * beat + beat / 2, 0.16);
        if (bar % 2 === 1 && q === 3) kick(drums, t0 + q * beat + beat / 2, 0.6);   // a pickup into the next pair
      }
    }
    lowpass(bass, 420); drive(bass, 1.6);
    lowpass(arp, 2600);
    lowpass(pads, 1100);
    mix(b, bass, 0.9); mix(b, verb(arp, 0.35, 1.2), 0.55); mix(b, pads, 0.5); mix(b, lowpass(drums, 5000), 0.8);
    return verb(b, 0.12, 1.0);
  }, BOSS_SEC, 1);
}

const END_BPM = 76, END_BAR = 4 * 60 / END_BPM, END_SEC = 8 * END_BAR;
/** F major: F Am Bb C F Am Bb C (bass root, pad tones) */
const END_CHORDS = [[41, [65, 69, 72]], [45, [64, 69, 72]], [46, [65, 70, 74]], [48, [64, 67, 72]], [41, [65, 69, 72]], [45, [64, 69, 76]], [46, [62, 65, 70]], [48, [64, 67, 70]]];
/** the music box: [beat, note, beats] over the 32 beats */
const END_TUNE = [[0, 72, 2], [2, 69, 1], [3, 70, 1], [4, 72, 2], [6, 76, 2], [8, 74, 2], [10, 72, 1], [11, 70, 1], [12, 72, 3], [15, 67, 1],
  [16, 69, 2], [18, 72, 2], [20, 76, 2], [22, 77, 1], [23, 76, 1], [24, 74, 2], [26, 70, 2], [28, 72, 2], [30, 67, 2]];
function endingMusic() {
  reseed(302);
  return loopOf((b, sec) => {
    const n = b.length, pads = new Float32Array(n), bass = new Float32Array(n), box = new Float32Array(n), beat = 60 / END_BPM;
    for (let bar = 0; bar * END_BAR < sec; bar++) {
      const [root, tones] = END_CHORDS[bar % 8], t0 = bar * END_BAR;
      for (const m of tones) pad(pads, t0, END_BAR + 0.4, m - 12, 0.3);
      osc(bass, 'sine', t0, END_BAR, () => hz(root), (u, t) => 0.55 * Math.min(1, t / 0.08) * Math.exp(-u * 1.4));
      osc(bass, 'sine', t0 + beat * 2, END_BAR / 2, () => hz(root + 7), (u, t) => 0.3 * Math.min(1, t / 0.08) * Math.exp(-u * 2));
    }
    for (let pass = 0; pass * END_SEC < sec; pass++) for (const [bt, m, len] of END_TUNE) {
      const t = pass * END_SEC + bt * beat;
      if (t < sec) pluck(box, t, Math.max(1.2, len * beat * 1.4), m, 0.34, 'sine', 0.35);
    }
    lowpass(pads, 900); lowpass(bass, 500); lowpass(box, 3200);
    mix(b, pads, 0.6); mix(b, bass, 0.7); mix(b, verb(box, 0.45, 1.5, 0.82), 0.7);
    return verb(b, 0.15, 1.2);
  }, END_SEC, 1.5);
}
const M = {
  boss: { gain: 0.75, sec: BOSS_SEC, duck: 0.55, make: bossMusic },
  ending: { gain: 0.5, sec: END_SEC, duck: 0.7, make: endingMusic },
};

// ---- write ---------------------------------------------------------------------------------------------------------
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.wav')) unlinkSync(join(OUT, f));   // no stale takes
/** @type {any} */ const manifest = { meta: { note: 'synthesized by tools/make-sfx.mjs; run it again after changing a sound' }, sfx: {}, ambience: {}, music: {}, sets: { core: [] } };
for (const [id, d] of Object.entries(S)) {
  const files = d.takes ? Array.from({ length: d.takes }, (_, i) => wav(`${id}_${i + 1}`, d.make(i))) : [wav(id, d.make(), 0.85, !d.loop)];
  const e = { files, gain: d.gain };
  if (d.pitchVar) e.pitchVar = d.pitchVar;
  if (d.loop) e.loop = true;
  if (d.cooldown) e.cooldown = d.cooldown;
  manifest.sfx[id] = e;
}
for (const [id, d] of Object.entries(A)) manifest.ambience[id] = { file: wav(id, d.make(), 0.7, false), duration: AMB_SEC, loop: true, loopXfade: 0.05, gain: d.gain };
for (const [id, d] of Object.entries(M)) manifest.music[id] = { file: wav(`mus_${id}`, d.make(), 0.8, false), duration: d.sec, loop: true, loopXfade: 0.05, gain: d.gain, duckAmbience: d.duck };
manifest.sets.core = Object.keys(manifest.sfx);
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`${Object.keys(manifest.sfx).length} effects, ${Object.keys(manifest.ambience).length} ambience beds, ${Object.keys(manifest.music).length} music tracks -> ${OUT}`);
