// shootout.js — the penalty shootout: five rounds, then sudden death if level.
// One side kicks while the other keeps, then they swap. Pure logic (no DOM),
// so the headless simulator can play a whole shootout in Node.
//
// A kick, for the kicker: aim left/right across the mouth, hold the shoot
// button to charge power, release to strike. More power is faster and harder
// to save, but wilder: a full-power shot can miss the mouth entirely.
// A kick, for the keeper: shuffle left/right, dive at the right moment.
// A save needs the keeper in the right third of the mouth when the ball
// arrives; a central shot is catchable standing still, a corner is not.

import { PITCH, clamp, goalMouthBottom, goalMouthTop, mulberry32 } from './util.js';

const KICK_X = PITCH.x + PITCH.w - 300; // the penalty spot
const GOAL_X = PITCH.x + PITCH.w;
const FLIGHT_TIME = 0.38; // seconds the ball takes to reach the line
const ROUNDS = 5;

export function createShootout(seed, playerTeam, aiTeam) {
  return {
    seed,
    rng: mulberry32(seed),
    playerTeam,
    aiTeam,
    round: 1,
    turn: 'player', // 'player' kicks first, then 'ai', alternating
    phase: 'aim', // aim | flight | result | done
    phaseT: 0,
    kicks: [0, 0], // kicks taken by [player, ai]
    score: [0, 0],
    aimY: PITCH.centerY, // where the current kick is aimed
    power: 0,
    charging: false,
    keeperY: PITCH.centerY, // keeper's position on the line
    keeperDive: 0, // -1 left, 0 centre, 1 right (the third they cover)
    keeperDived: false,
    ball: { x: KICK_X, y: PITCH.centerY, z: 0, vx: 0, vy: 0, vz: 0 },
    shot: null, // { crossY, crossZ, speed, kicker }
    lastResult: null, // 'goal' | 'save' | 'miss' | null
    lastKicker: null,
    winner: null, // 'player' | 'ai' | null
    suddenDeath: false,
    log: [],
  };
}

function mouthHalf() {
  return PITCH.goalMouth / 2 - 10;
}

/** The AI keeper's guess: it reads the kicker's aim, but imperfectly. */
function aiKeeperGuess(state) {
  const r = state.rng();
  // 62% of the time it reads the right third, otherwise it guesses wrong.
  const trueZone = state.aimY < PITCH.centerY - 28 ? -1 : state.aimY > PITCH.centerY + 28 ? 1 : 0;
  if (r < 0.62) return trueZone;
  return state.rng() < 0.5 ? -1 : 1;
}

/** The AI kicker's pick: a corner, with a little error. */
function aiKickPick(state) {
  const side = state.rng() < 0.5 ? -1 : 1;
  const corner = side * (mouthHalf() * (0.55 + state.rng() * 0.4));
  return PITCH.centerY + corner;
}

/** Step the shootout. Input: { move (-1..1), aim (-1..1), shootHeld, shootReleased, dive (-1|0|1) }. */
export function stepShootout(state, input, dt) {
  if (state.phase === 'done') return;
  state.phaseT += dt;

  if (state.phase === 'aim') {
    if (state.turn === 'player') {
      // The player aims with left/right and charges with the shoot button.
      state.aimY = clamp(state.aimY + (input.move || 0) * 340 * dt, goalMouthTop() + 12, goalMouthBottom() - 12);
      if (input.shootHeld) {
        state.charging = true;
        state.power = Math.min(1, state.power + dt / 0.7);
      } else if (state.charging && input.shootReleased) {
        state.charging = false;
        strike(state, 'player', state.aimY, state.power);
      } else if (!input.shootHeld) {
        state.charging = false;
        state.power = 0;
      }
      // The AI keeper shuffles, then commits to a dive as the kick comes.
      if (state.charging && state.power > 0.55 && state.keeperDive === 0) {
        state.keeperDive = aiKeeperGuess(state);
      }
      state.keeperY = PITCH.centerY + state.keeperDive * 52;
    } else {
      // The AI kicks: it picks its corner, then strikes after a beat.
      if (state.phaseT > 0.55 && !state.shot) {
        const pick = aiKickPick(state);
        const power = 0.45 + state.rng() * 0.45;
        strike(state, 'ai', pick, power);
      }
      // The player keeper shuffles with left/right and dives with the button.
      state.keeperY = clamp(state.keeperY + (input.move || 0) * 420 * dt, goalMouthTop() + 8, goalMouthBottom() - 8);
      if (input.dive && !state.keeperDived) {
        state.keeperDived = true;
        state.keeperDive = input.dive;
      }
    }
    return;
  }

  if (state.phase === 'flight') {
    const b = state.ball;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.vz -= 1500 * dt;
    if (b.z < 0) b.z = 0;
    if (b.x >= GOAL_X - 4 || state.phaseT >= FLIGHT_TIME + 0.1) {
      resolveKick(state);
    }
    return;
  }

  if (state.phase === 'result') {
    if (state.phaseT > 1.5) nextTurn(state);
    return;
  }
}

function strike(state, kicker, aimY, power) {
  const error = (state.rng() * 2 - 1) * (6 + power * 30);
  const crossY = aimY + error;
  const crossZ = power * 34;
  const speed = 520 + power * 680;
  const b = state.ball;
  const dx = GOAL_X - b.x;
  const dy = crossY - b.y;
  const d = Math.hypot(dx, dy) || 1;
  b.vx = (dx / d) * speed;
  b.vy = (dy / d) * speed;
  b.vz = crossZ / FLIGHT_TIME;
  state.shot = { crossY, crossZ, speed, kicker };
  state.phase = 'flight';
  state.phaseT = 0;
}

function zoneOf(y) {
  if (y < PITCH.centerY - 28) return -1;
  if (y > PITCH.centerY + 28) return 1;
  return 0;
}

function resolveKick(state) {
  const shot = state.shot;
  const kickerIsPlayer = shot.kicker === 'player';
  const idx = kickerIsPlayer ? 0 : 1;
  let result;
  const inMouth = shot.crossY > goalMouthTop() && shot.crossY < goalMouthBottom();
  const tooHigh = shot.crossZ > 46;
  if (!inMouth || tooHigh) {
    result = 'miss';
  } else if (kickerIsPlayer) {
    // The AI keeper saved it if it dived to the right third.
    const keeperZone = state.keeperDive;
    const shotZone = zoneOf(shot.crossY);
    const covered = keeperZone === shotZone;
    const fast = shot.speed > 980;
    result = covered && !fast ? 'save' : 'goal';
  } else {
    // The player keeper saved it if they are covering the right third.
    const keeperZone = state.keeperDived ? state.keeperDive : zoneOf(state.keeperY);
    const shotZone = zoneOf(shot.crossY);
    const inReach = Math.abs(state.keeperY - shot.crossY) < 52;
    result = (keeperZone === shotZone || inReach) && shot.speed < 1050 ? 'save' : 'goal';
  }
  if (result === 'goal') state.score[idx] += 1;
  state.kicks[idx] += 1;
  state.lastResult = result;
  state.lastKicker = shot.kicker;
  state.log.push({ round: state.round, kicker: shot.kicker, result, score: [...state.score] });
  state.shot = null;
  state.phase = 'result';
  state.phaseT = 0;
}

function nextTurn(state) {
  // Reset the scene for the next kick.
  state.ball = { x: KICK_X, y: PITCH.centerY, z: 0, vx: 0, vy: 0, vz: 0 };
  state.aimY = PITCH.centerY;
  state.power = 0;
  state.charging = false;
  state.keeperY = PITCH.centerY;
  state.keeperDive = 0;
  state.keeperDived = false;
  state.lastResult = null;
  state.phase = 'aim';
  state.phaseT = 0;

  state.turn = state.turn === 'player' ? 'ai' : 'player';
  if (state.turn === 'player') state.round += 1;

  // Is the shootout decided? After each pair of kicks, check.
  const pk = state.kicks[0];
  const ak = state.kicks[1];
  const played = Math.min(pk, ak);
  if (played >= ROUNDS) {
    if (state.score[0] !== state.score[1]) {
      finish(state);
      return;
    }
    state.suddenDeath = true;
  }
  // Early decision: the leader cannot be caught with the kicks left.
  const remaining = ROUNDS - played;
  if (played >= 3) {
    if (state.score[0] - state.score[1] > remaining || state.score[1] - state.score[0] > remaining) {
      finish(state);
      return;
    }
  }
  // Sudden death: a pair of kicks that differs ends it at once.
  if (state.suddenDeath && played > ROUNDS && pk === ak && state.score[0] !== state.score[1]) {
    finish(state);
  }
}

function finish(state) {
  state.phase = 'done';
  state.winner = state.score[0] > state.score[1] ? 'player' : 'ai';
}

export function shootoutScoreLine(state) {
  return `${state.score[0]} - ${state.score[1]}`;
}
