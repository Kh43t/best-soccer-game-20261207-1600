// world.js — the match itself: state, physics, passing, charged shooting,
// goalkeeping saves and goals. Pure logic: no DOM, no canvas, no audio, so the
// headless simulator can drive it in Node and replay a match bit for bit.
//
// One step is 1/60 s. The caller passes an input callback that returns, for
// each player, { mx, my, sprint, pass, shootHeld, shootReleased, aim }:
//   mx,my   move direction (-1..1)
//   sprint  hold to run faster (drains stamina)
//   pass    edge-triggered: pass (with the ball) or tackle lunge (without it)
//   shootHeld / shootReleased  the charged shot: hold K to charge, release to fire
//   aim     -1..1, nudges where a shot is aimed (up / down)

import {
  BALL_RADIUS,
  MATCH_SECONDS,
  MAX_SHOT_CHARGE,
  PITCH,
  PLAYER_RADIUS,
  SPRINT_DRAIN,
  SPRINT_REGEN,
  clamp,
  dist2,
  goalMouthBottom,
  goalMouthTop,
  mulberry32,
  teamById,
} from './util.js';

const STEP = 1 / 60;
const BASE_SPEED = 208;
const DRIBBLE_FACTOR = 0.88;
const BALL_FRICTION = 0.985; // per step, on the ground
const AIR_FRICTION = 0.995;
const GRAVITY = 1500; // px/s^2 pulling the ball back down
const CONTROL_RADIUS = 24;
const STEAL_RADIUS = 22;
const INTERCEPT_RADIUS = 17;

// Formation slots, as fractions of the pitch (0..1 across, 0..1 down),
// from the team's own left goal looking right. The away team is mirrored.
const FORMATION = [
  { role: 'GK', x: 0.03, y: 0.5 },
  { role: 'DF', x: 0.3, y: 0.28 },
  { role: 'DF', x: 0.3, y: 0.72 },
  { role: 'FW', x: 0.58, y: 0.32 },
  { role: 'FW', x: 0.58, y: 0.68 },
];

export function createMatch(seed, homeId, awayId) {
  const rng = mulberry32(seed);
  const home = teamById(homeId);
  const away = teamById(awayId);
  const state = {
    seed,
    rng,
    timeLeft: MATCH_SECONDS,
    phase: 'play', // play | celebrate | fulltime
    celebrateT: 0,
    celebrateScorer: -1,
    kickoffT: 0,
    teams: [
      { def: home, score: 0, players: [] },
      { def: away, score: 0, players: [] },
    ],
    ball: {
      x: PITCH.centerX,
      y: PITCH.centerY,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      owner: null, // the player object carrying it, or null
      lastTouch: 0, // team index that last touched it
      target: null, // intended receiver of a pass, or null
      shot: null, // { team, power, crossY, crossZ } while a shot flies
      looseT: 0,
    },
    stats: {
      shots: [0, 0],
      onTarget: [0, 0],
      passes: [0, 0],
      completedPasses: [0, 0],
      steals: [0, 0],
      saves: [0, 0],
      possession: [0, 0],
    },
    controlled: [null, null], // the player each side's human (or autopilot) drives
    events: [],
  };
  for (let t = 0; t < 2; t++) {
    for (let i = 0; i < FORMATION.length; i++) {
      state.teams[t].players.push(makePlayer(state, t, i));
    }
  }
  placeFormation(state, 0);
  placeFormation(state, 1);
  // Home kicks off: the ball starts at the feet of the home centre-forward.
  state.ball.owner = state.teams[0].players[4];
  state.ball.lastTouch = 0;
  state.controlled[0] = state.ball.owner;
  state.controlled[1] = nearestToBall(state, 1);
  return state;
}

function makePlayer(state, team, i) {
  const slot = FORMATION[i];
  return {
    id: `${team}-${i}`,
    team,
    role: slot.role,
    num: i + 1,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    fx: team === 0 ? 1 : -1, // facing
    fy: 0,
    stamina: 100,
    charge: 0,
    charging: false,
    holdT: 0, // seconds this player has carried the ball without a break
    stealCd: 0,
    tackleCd: 0,
    controlCd: 0,
    shieldT: 0,
    diveT: 0,
    homeX: slot.x,
    homeY: slot.y,
    controlled: false,
  };
}

function placeFormation(state, team) {
  const dir = team === 0 ? 1 : -1;
  for (const p of state.teams[team].players) {
    const fx = dir === 1 ? p.homeX : 1 - p.homeX;
    p.x = PITCH.x + fx * PITCH.w;
    p.y = PITCH.y + p.homeY * PITCH.h;
    p.vx = 0;
    p.vy = 0;
    p.fx = dir;
    p.fy = 0;
    p.charge = 0;
    p.charging = false;
  }
}

function nearestToBall(state, team) {
  let best = null;
  let bestD = Infinity;
  for (const p of state.teams[team].players) {
    const d = dist2(p.x, p.y, state.ball.x, state.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Step the match one fixed step. Returns the events that happened. */
export function stepMatch(state, inputFor, dt = STEP) {
  const evs = [];
  state.events = evs;
  if (state.phase === 'fulltime') return evs;

  if (state.phase === 'celebrate') {
    state.celebrateT -= dt;
    updateCelebration(state, dt);
    if (state.celebrateT <= 0) {
      kickoff(state, state.celebrateScorer === 0 ? 1 : 0);
      evs.push({ type: 'kickoff', team: state.celebrateScorer === 0 ? 1 : 0 });
    }
    return evs;
  }

  // The clock only runs while the ball is in play.
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    state.phase = 'fulltime';
    evs.push({ type: 'whistle', kind: 'fulltime' });
    return evs;
  }
  if (state.kickoffT > 0) state.kickoffT -= dt;

  // Possession time.
  if (state.ball.owner) state.stats.possession[state.ball.owner.team] += dt;

  // Move every player from its input.
  for (let t = 0; t < 2; t++) {
    for (const p of state.teams[t].players) {
      const input = inputFor(p, state) || {};
      stepPlayer(state, p, input, dt, evs);
    }
  }

  // The ball: carried, or free and flying.
  stepBall(state, dt, evs);

  // Who is each side driving now? The carrier, or the nearest to a loose ball.
  for (let t = 0; t < 2; t++) {
    const ctrl = state.ball.owner && state.ball.owner.team === t
      ? state.ball.owner
      : nearestToBall(state, t);
    state.controlled[t] = ctrl;
  }
  return evs;
}

function stepPlayer(state, p, input, dt, evs) {
  const teamDef = state.teams[p.team].def;
  p.stealCd = Math.max(0, p.stealCd - dt);
  p.tackleCd = Math.max(0, p.tackleCd - dt);
  p.controlCd = Math.max(0, p.controlCd - dt);
  p.shieldT = Math.max(0, p.shieldT - dt);
  p.diveT = Math.max(0, p.diveT - dt);

  const hasBall = state.ball.owner === p;
  if (hasBall) p.holdT += dt;
  else p.holdT = 0;
  let mx = clamp(input.mx || 0, -1, 1);
  let my = clamp(input.my || 0, -1, 1);
  const mag = Math.hypot(mx, my);
  if (mag > 1) {
    mx /= mag;
    my /= mag;
  }

  // Sprint: faster, but it burns stamina; empty stamina means no sprint.
  const wantSprint = !!input.sprint && p.stamina > 1 && mag > 0.1;
  const speed = BASE_SPEED * teamDef.speed * (hasBall ? DRIBBLE_FACTOR : 1) * (wantSprint ? 1.45 : 1);
  if (wantSprint) p.stamina = Math.max(0, p.stamina - SPRINT_DRAIN * dt);
  else p.stamina = Math.min(100, p.stamina + SPRINT_REGEN * dt);

  // A diving keeper covers ground fast for a beat.
  if (input.dive && p.diveT <= 0) p.diveT = 0.35;
  const diveBoost = p.diveT > 0 ? 1.6 : 1;
  const accel = 2400;
  p.vx += mx * accel * dt;
  p.vy += my * accel * dt;
  const vmag = Math.hypot(p.vx, p.vy);
  const maxV = speed * diveBoost;
  if (vmag > maxV) {
    p.vx = (p.vx / vmag) * maxV;
    p.vy = (p.vy / vmag) * maxV;
  }
  // Friction when no input.
  if (mag < 0.1) {
    p.vx *= Math.pow(0.0001, dt);
    p.vy *= Math.pow(0.0001, dt);
  }
  p.x = clamp(p.x + p.vx * dt, PITCH.x - 10, PITCH.x + PITCH.w + 10);
  p.y = clamp(p.y + p.vy * dt, PITCH.y - 10, PITCH.y + PITCH.h + 10);
  if (mag > 0.1) {
    p.fx = mx / (mag || 1);
    p.fy = my / (mag || 1);
  }

  // The ball carrier: pass, or charge a shot.
  if (hasBall) {
    if (input.pass) doPass(state, p, input, evs);
    if (input.shootHeld) {
      p.charging = true;
      p.charge = Math.min(1, p.charge + dt / MAX_SHOT_CHARGE);
      if (p.charge >= 1 && !p.overcharged) {
        p.overcharged = true;
        doShoot(state, p, input, evs);
      }
    } else if (p.charging && input.shootReleased) {
      p.charging = false;
      doShoot(state, p, input, evs);
    } else if (!input.shootHeld) {
      p.charging = false;
      p.charge = 0;
      p.overcharged = false;
    }
  }

  // Tackle lunge when the player does not have the ball.
  if (!hasBall && input.pass && p.tackleCd <= 0) {
    p.tackleCd = 1.5;
    const b = state.ball;
    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (d < 64) {
      p.vx += ((b.x - p.x) / (d || 1)) * 260;
      p.vy += ((b.y - p.y) / (d || 1)) * 260;
      trySteal(state, p, 0.3, evs);
    }
  }

  // Pressing steal: a defender tight on the carrier can poke it loose.
  if (!hasBall && state.ball.owner && state.ball.owner.team !== p.team && p.stealCd <= 0) {
    const carrier = state.ball.owner;
    const d = Math.hypot(carrier.x - p.x, carrier.y - p.y);
    if (d < STEAL_RADIUS && carrier.shieldT <= 0) {
      p.stealCd = 1.5;
      trySteal(state, p, 0.06, evs);
    }
  }

  // Pick up a loose ball.
  const b = state.ball;
  if (!b.owner && b.z < 30 && p.controlCd <= 0) {
    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (d < CONTROL_RADIUS) {
      takeBall(state, p, evs);
    }
  }
}

function trySteal(state, defender, chance, evs) {
  const carrier = state.ball.owner;
  if (!carrier) return;
  if (state.rng() < chance) {
    const b = state.ball;
    b.owner = null;
    b.target = null;
    b.shot = null;
    // Pop it loose sideways, away from the carrier's goal.
    const away = carrier.team === 0 ? -1 : 1;
    const a = state.rng() * Math.PI * 2;
    b.vx = Math.cos(a) * 190 + away * 60;
    b.vy = Math.sin(a) * 190;
    b.vz = 60;
    b.looseT = 0;
    carrier.controlCd = 0.35;
    defender.controlCd = 0.1;
    state.stats.steals[defender.team] += 1;
    evs.push({ type: 'steal', team: defender.team, x: b.x, y: b.y });
  }
}

function takeBall(state, p, evs) {
  const b = state.ball;
  // An interception of a pass in flight counts for the passer’s rival.
  if (b.target && b.target !== p && b.lastTouch !== p.team) {
    evs.push({ type: 'intercept', team: p.team, x: b.x, y: b.y });
  }
  if (b.target === p) {
    state.stats.completedPasses[p.team] += 1;
  }
  b.owner = p;
  b.target = null;
  b.shot = null;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.z = 0;
  b.lastTouch = p.team;
  p.shieldT = 0.9;
  p.controlCd = 0.2;
}

function doPass(state, p, input, evs) {
  const b = state.ball;
  const mates = state.teams[p.team].players.filter((m) => m !== p);
  const attackDir = p.team === 0 ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - p.x;
    const dy = m.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const forward = (dx * attackDir) / d; // 1 = straight upfield
    // Openness: how far is the nearest opponent from this mate?
    let nearestOpp = Infinity;
    for (const o of state.teams[1 - p.team].players) {
      nearestOpp = Math.min(nearestOpp, Math.hypot(o.x - m.x, o.y - m.y));
    }
    const facing = (dx * p.fx + dy * p.fy) / d; // 1 = in the direction we face
    const score = forward * 2.2 + Math.min(nearestOpp, 220) / 110 + facing * 1.4 - d * 0.0022;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  if (!best) return;
  // Lead the pass into the space ahead of the receiver.
  const tx = best.x + best.vx * 0.35;
  const ty = best.y + best.vy * 0.35;
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = clamp(d / 0.32, 300, 700);
  b.owner = null;
  b.target = best;
  b.shot = null;
  b.vx = (dx / d) * speed;
  b.vy = (dy / d) * speed;
  b.vz = 0;
  b.lastTouch = p.team;
  p.controlCd = 0.25;
  p.tackleCd = Math.max(p.tackleCd, 0.3); // do not lunge right after passing
  state.stats.passes[p.team] += 1;
  evs.push({ type: 'pass', team: p.team, x: b.x, y: b.y });
}

/** Fire a charged shot at the opponent's goal. */
function doShoot(state, p, input, evs) {
  const b = state.ball;
  const teamDef = state.teams[p.team].def;
  const charge = p.charge;
  const attackDir = p.team === 0 ? 1 : -1;
  const goalX = attackDir === 1 ? PITCH.x + PITCH.w : PITCH.x;
  const dxGoal = goalX - b.x;
  const distGoal = Math.hypot(dxGoal, PITCH.centerY - b.y);

  // Aim: the shooter picks a spot in the mouth. The move direction nudges it
  // up or down; a full charge is powerful but wild, a tap is tame but true.
  const aim = clamp(input.aim || 0, -1, 1);
  const mouthHalf = PITCH.goalMouth / 2 - 14;
  const baseAim = PITCH.centerY + aim * mouthHalf * 0.85;
  const error = (state.rng() * 2 - 1) * (6 + charge * 30);
  const crossY = clamp(baseAim + error, goalMouthTop() - 26, goalMouthBottom() + 26);
  const power = (0.55 + 0.95 * charge) * teamDef.shot;
  const speed = clamp(560 + power * 620, 560, 1250);
  const flightT = distGoal / speed;
  // Height at the line: a hard charge lobs it up. The estimate mirrors the
  // physics (vz up, gravity 1500 down, z = vz*t - 750*t^2), so the keeper's
  // read of it matches the ball that actually arrives.
  const vz = charge * 380;
  const crossZ = Math.max(0, vz * flightT - 750 * flightT * flightT);
  const dirX = dxGoal / (distGoal || 1);
  const dirY = (crossY - b.y) / (distGoal || 1);
  b.owner = null;
  b.target = null;
  b.vx = dirX * speed;
  b.vy = dirY * speed;
  b.vz = vz;
  b.z = 0;
  b.lastTouch = p.team;
  b.shot = { team: p.team, power, crossY, crossZ, speed, counted: false };
  p.controlCd = 0.3;
  p.tackleCd = Math.max(p.tackleCd, 0.3); // do not lunge right after shooting
  p.charge = 0;
  p.charging = false;
  p.overcharged = false;
  state.stats.shots[p.team] += 1;
  evs.push({ type: 'shot', team: p.team, charge, x: b.x, y: b.y, crossY });
}

function stepBall(state, dt, evs) {
  const b = state.ball;
  if (b.owner) {
    // Glued to the carrier's feet, just ahead of them.
    const o = b.owner;
    b.x = o.x + o.fx * 16;
    b.y = o.y + o.fy * 16;
    b.z = 0;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    return;
  }
  b.looseT += dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  b.vz -= GRAVITY * dt;
  if (b.z <= 0) {
    b.z = 0;
    if (b.vz < -60) b.vz = -b.vz * 0.42;
    else b.vz = 0;
  }
  const friction = b.z > 1 ? AIR_FRICTION : BALL_FRICTION;
  b.vx *= Math.pow(friction, dt * 60);
  b.vy *= Math.pow(friction, dt * 60);

  // Walls: the sidelines and the goal line outside the mouth bounce the ball.
  if (b.y < PITCH.y + BALL_RADIUS) {
    b.y = PITCH.y + BALL_RADIUS;
    b.vy = Math.abs(b.vy) * 0.62;
  }
  if (b.y > PITCH.y + PITCH.h - BALL_RADIUS) {
    b.y = PITCH.y + PITCH.h - BALL_RADIUS;
    b.vy = -Math.abs(b.vy) * 0.62;
  }
  const inMouth = b.y > goalMouthTop() && b.y < goalMouthBottom();
  if (b.x < PITCH.x + BALL_RADIUS) {
    if (inMouth && b.z < PITCH.crossbarZ) {
      goalScored(state, 1, evs);
      return;
    }
    b.x = PITCH.x + BALL_RADIUS;
    b.vx = Math.abs(b.vx) * 0.62;
    if (b.shot) {
      b.shot = null;
      evs.push({ type: 'post', team: b.lastTouch, x: b.x, y: b.y });
    }
  }
  if (b.x > PITCH.x + PITCH.w - BALL_RADIUS) {
    if (inMouth && b.z < PITCH.crossbarZ) {
      goalScored(state, 0, evs);
      return;
    }
    b.x = PITCH.x + PITCH.w - BALL_RADIUS;
    b.vx = -Math.abs(b.vx) * 0.62;
    if (b.shot) {
      b.shot = null;
      evs.push({ type: 'post', team: b.lastTouch, x: b.x, y: b.y });
    }
  }

  // A shot flying at a goal: does the keeper get there?
  if (b.shot) {
    const shot = b.shot;
    const defending = 1 - shot.team;
    const goalX = shot.team === 0 ? PITCH.x + PITCH.w : PITCH.x;
    const distToLine = Math.abs(goalX - b.x);
    if (distToLine < 74) {
      resolveShotAtLine(state, shot, defending, evs);
      if (state.phase !== 'play') return;
    }
  }

  // A pass that arrives at its receiver is taken; a pass nobody meets dies
  // out when it slows down.
  if (b.target) {
    const t = b.target;
    const d = Math.hypot(t.x - b.x, t.y - b.y);
    if (d < 26 && b.z < 26) {
      takeBall(state, t, evs);
      return;
    }
    if (Math.hypot(b.vx, b.vy) < 90) {
      b.target = null;
    }
  }
}

function resolveShotAtLine(state, shot, defending, evs) {
  const b = state.ball;
  const keeper = state.teams[defending].players[0];
  const reach = clamp(56 - (shot.speed - 700) * 0.02, 28, 56);
  const dy = Math.abs(keeper.y - shot.crossY);
  const high = shot.crossZ > 58;
  const onTarget = shot.crossY > goalMouthTop() && shot.crossY < goalMouthBottom();
  if (!shot.counted) {
    shot.counted = true;
    if (onTarget) state.stats.onTarget[shot.team] += 1;
  }
  if (!onTarget) {
    // Wide or over: the shot dies on the wall; no save, no goal.
    b.shot = null;
    evs.push({ type: 'miss', team: shot.team, x: b.x, y: b.y });
    return;
  }
  if (!high && dy < reach) {
    // The keeper gets a glove to it.
    state.stats.saves[defending] += 1;
    b.shot = null;
    if (shot.speed < 640) {
      // Caught cleanly.
      takeBall(state, keeper, evs);
      evs.push({ type: 'save', team: defending, kind: 'catch', x: b.x, y: b.y });
    } else {
      // Parried back out into the field, away from the goal.
      const out = defending === 0 ? 1 : -1; // +1 = to the right, -1 = to the left
      const spread = (state.rng() * 2 - 1) * 0.7;
      b.vx = Math.cos(spread) * 320 * out;
      b.vy = Math.sin(spread) * 320;
      b.vz = 130;
      b.x += out * 14;
      evs.push({ type: 'save', team: defending, kind: 'parry', x: b.x, y: b.y });
    }
  }
  // Otherwise the ball carries on: stepBall's wall check will score it.
}

function goalScored(state, scoringTeam, evs) {
  const b = state.ball;
  state.teams[scoringTeam].score += 1;
  state.phase = 'celebrate';
  state.celebrateT = 2.6;
  state.celebrateScorer = scoringTeam;
  b.shot = null;
  b.owner = null;
  b.target = null;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  evs.push({
    type: 'goal',
    team: scoringTeam,
    score: [state.teams[0].score, state.teams[1].score],
    x: b.x,
    y: b.y,
  });
}

function updateCelebration(state, dt) {
  // The crowd keeps bouncing; nothing else moves during a goal celebration.
  void state;
  void dt;
}

function kickoff(state, kickingTeam) {
  placeFormation(state, 0);
  placeFormation(state, 1);
  state.ball.x = PITCH.centerX;
  state.ball.y = PITCH.centerY;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
  state.ball.owner = state.teams[kickingTeam].players[4];
  state.ball.lastTouch = kickingTeam;
  state.ball.target = null;
  state.ball.shot = null;
  state.phase = 'play';
  state.celebrateT = 0;
  state.kickoffT = 0.8;
  state.controlled[0] = state.ball.owner.team === 0 ? state.ball.owner : nearestToBall(state, 0);
  state.controlled[1] = state.ball.owner.team === 1 ? state.ball.owner : nearestToBall(state, 1);
}

export function scoreLine(state) {
  return `${state.teams[0].score} - ${state.teams[1].score}`;
}

export function clockText(state) {
  const total = Math.max(0, Math.ceil(state.timeLeft));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
