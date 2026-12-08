// util.js — shared helpers for Senja Cup v2: seeded randomness, pitch geometry,
// team rosters and small maths. Pure: no DOM, no audio, no canvas, so the headless
// simulator can import it in Node and replay a match bit for bit.

/** Deterministic RNG (mulberry32). Same seed -> same sequence, every run. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

// ---- pitch geometry (world units; the canvas is 1280 x 800) ----
export const PITCH = {
  x: 90,
  y: 120,
  w: 1100,
  h: 580,
  goalMouth: 150, // height of the goal opening
  goalDepth: 30, // how deep the net is drawn
  crossbarZ: 48, // ball must be below this to count as a goal
  centerX: 640,
  centerY: 410,
};

export function goalMouthTop() {
  return PITCH.centerY - PITCH.goalMouth / 2;
}
export function goalMouthBottom() {
  return PITCH.centerY + PITCH.goalMouth / 2;
}

// ---- teams: three pickable sides with distinct colours and a stat skew ----
export const TEAMS = [
  {
    id: 'emas',
    name: 'Senja Emas',
    short: 'EMAS',
    color: '#f5b301',
    dark: '#8a5c00',
    kit: '#ffd94d',
    speed: 1.0,
    shot: 1.0,
    stamina: 1.0,
    blurb: 'Seimbang di semua lini.',
  },
  {
    id: 'langit',
    name: 'Biru Langit',
    short: 'LANGIT',
    color: '#2f7fe0',
    dark: '#0b3a75',
    kit: '#7db4f5',
    speed: 1.06,
    shot: 0.95,
    stamina: 1.05,
    blurb: 'Lari kencang, tembakan ringan.',
  },
  {
    id: 'merapi',
    name: 'Merah Merapi',
    short: 'MERAPI',
    color: '#e0392f',
    dark: '#6e0f08',
    kit: '#ff8a80',
    speed: 0.96,
    shot: 1.08,
    stamina: 0.97,
    blurb: 'Tembakan keras, langkah berat.',
  },
];

export function teamById(id) {
  return TEAMS.find((t) => t.id === id) || TEAMS[0];
}

// ---- match constants ----
export const MATCH_SECONDS = 120;
export const PLAYERS_PER_TEAM = 5;
export const BALL_RADIUS = 9;
export const PLAYER_RADIUS = 15;
export const MAX_SHOT_CHARGE = 0.7; // seconds of holding to reach full power
export const SPRINT_DRAIN = 34; // stamina per second while sprinting
export const SPRINT_REGEN = 16; // stamina per second while resting
