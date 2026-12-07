// The match itself: phases, the clock, the score, stamina, who has the ball and
// what happens when it crosses the line. The boot loop calls stepMatch once per
// fixed step; the renderer only reads this state, it never changes it.
import { BALL_RADIUS, ballSpeed, makeBall, resetBall, stepBall } from './ball.js';
import { CENTRE, GOAL_AWAY, GOAL_HOME, PITCH, attackGoal, defendGoal } from './pitch.js';
import { makeSquads, TEAMS } from './squads.js';
import { autopilotMove, decideWithBall, executeAction, keepOnPitch, moveKeeper, moveWithoutBall } from './brain.js';
import { createRng } from './rng.js';

export const MATCH_LENGTH = 120; // seconds of football
export const STEP = 1 / 60;

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function createMatch(seed) {
  const rng = createRng(seed);
  const players = makeSquads();
  const ball = makeBall();
  return {
    rng,
    players,
    ball,
    seed,
    phase: 'title', // title | countdown | play | goal | fulltime | paused
    phaseBeforePause: 'play',
    phaseT: 0,
    clock: 0,
    score: { home: 0, away: 0 },
    carrier: null,
    lastTouch: null,
    controlledId: 'home-4',
    goalFlash: 0,
    scorer: null,
    crowdExcite: 0,
    shake: 0,
    confetti: [],
    floaters: [],
    kicks: 0,
    passes: 0,
    shots: 0,
    muted: false,
    banner: null,
    bannerT: 0,
  };
}

/** Put both teams on their marks for a kick-off; `team` takes the ball. */
export function resetKickoff(match, team) {
  const fresh = makeSquads();
  for (let i = 0; i < match.players.length; i += 1) {
    const p = match.players[i];
    const f = fresh[i];
    p.x = f.x;
    p.y = f.y;
    p.vx = 0;
    p.vy = 0;
    p.stamina = 100;
    p.pressure = 0;
    p.kickCooldown = 0;
    p.trapCooldown = 0;
    p.celebrate = 0;
    p.faceX = f.faceX;
    p.faceY = 0;
  }
  resetBall(match.ball);
  match.carrier = null;
  match.lastTouch = null;
  const taker = match.players.find((p) => p.team === team && p.role === 'FW');
  match.carrier = taker;
  match.ball.x = taker.x + (team === 'home' ? 16 : -16);
  match.ball.y = taker.y;
  match.ball.loose = false;
  match.phase = 'countdown';
  match.phaseT = 0;
  match.banner = 'KICK OFF';
  match.bannerT = 0;
  if (team === 'home') match.controlledId = 'home-4';
}

/** Start a fresh match from the title screen. */
export function startMatch(match, sound) {
  match.score = { home: 0, away: 0 };
  match.clock = 0;
  match.kicks = 0;
  match.passes = 0;
  match.shots = 0;
  match.confetti.length = 0;
  match.floaters.length = 0;
  match.crowdExcite = 0;
  match.goalFlash = 0;
  resetKickoff(match, 'home');
  sound.whistle(1);
}

/** The human's player: the nearest gold outfielder to the ball, re-picked whenever
 *  possession changes or the ball goes loose. */
export function pickControlled(match) {
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.team !== 'home' || p.role === 'GK') continue;
    const d = dist(p.x, p.y, match.ball.x, match.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) {
    for (const p of match.players) p.controlled = false;
    best.controlled = true;
    match.controlledId = best.id;
  }
  return best;
}

function controlledPlayer(match) {
  return match.players.find((p) => p.id === match.controlledId) || pickControlled(match);
}

function movePlayer(player, mx, my, sprint, dt, paceScale = 1) {
  const wantSprint = sprint && player.stamina > 12;
  const speed = player.pace * paceScale * (wantSprint ? 1.32 : 1) * (0.55 + 0.45 * (player.stamina / 100));
  player.vx = mx * speed;
  player.vy = my * speed;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  if (mx !== 0 || my !== 0) {
    player.faceX = mx;
    player.faceY = my;
  }
  if (wantSprint && (mx !== 0 || my !== 0)) player.stamina = Math.max(0, player.stamina - 26 * dt);
  else player.stamina = Math.min(100, player.stamina + (mx === 0 && my === 0 ? 20 : 11) * dt);
  player.kickCooldown = Math.max(0, player.kickCooldown - dt);
  player.trapCooldown = Math.max(0, player.trapCooldown - dt);
  keepOnPitch(player);
}

/** A carrier dribbles: the ball sits a step ahead of their feet, and a sprinting
 *  carrier knocks it a little further, so a chase can catch them. */
function dribbleCarrier(match, dt) {
  const carrier = match.carrier;
  if (!carrier) return;
  const ahead = carrier.stamina > 12 && Math.hypot(carrier.vx, carrier.vy) > 260 ? 20 : 13;
  const len = Math.hypot(carrier.faceX, carrier.faceY) || 1;
  match.ball.x = carrier.x + (carrier.faceX / len) * ahead;
  match.ball.y = carrier.y + (carrier.faceY / len) * ahead;
  match.ball.z = 0;
  match.ball.vx = carrier.vx;
  match.ball.vy = carrier.vy;
}

/** How fast a carrier may run: dribbling is slower than running free, and a
 *  presser leaning on them slows them further — pressing has to matter. */
function carrierPaceScale(match, player) {
  let scale = 0.88;
  for (const foe of match.players) {
    if (foe.team === player.team) continue;
    if (dist(foe.x, foe.y, player.x, player.y) < 32) {
      scale *= 0.8;
      break;
    }
  }
  return scale;
}

/** Whoever is closest to a loose, low ball traps it. A keeper reads faster balls
 *  than anyone else; a fierce shot is parried wide, not caught, so the rebound
 *  stays live instead of ending every attack in the keeper's gloves. */
function tryTrap(match, sound) {
  const { ball } = match;
  if (ball.z > 16) return;
  const speed = ballSpeed(ball);
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.trapCooldown > 0) continue;
    const reach = p.role === 'GK' ? 20 : 22;
    const maxSpeed = p.role === 'GK' ? 780 : 430;
    if (speed >= maxSpeed) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < reach && d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (!best) return;
  if (best.role === 'GK' && speed > 560) {
    const away = best.team === 'home' ? 1 : -1;
    ball.vx = away * (Math.abs(ball.vx) * 0.4 + 120);
    ball.vy = (match.rng.chance(0.5) ? 1 : -1) * match.rng.range(180, 320);
    ball.vz = 60;
    ball.loose = true;
    best.trapCooldown = 0.6;
    sound.postClang();
    return;
  }
  match.carrier = best;
  match.lastTouch = best.team;
  ball.loose = false;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  best.trapCooldown = 0.25;
  if (best.team === 'home') pickControlled(match);
  sound.trap();
}

/** A defender leaning on the carrier for a while forces the ball loose. */
function tryPressSteal(match, dt, rng) {
  const carrier = match.carrier;
  if (!carrier) return;
  for (const foe of match.players) {
    if (foe.team === carrier.team) continue;
    const d = dist(foe.x, foe.y, carrier.x, carrier.y);
    if (d < 24) {
      foe.pressure += dt;
      const sprintingIn = Math.hypot(foe.vx, foe.vy) > 270;
      if (foe.pressure > 0.55 || (sprintingIn && foe.pressure > 0.3)) {
        foe.pressure = 0;
        carrier.pressure = 0;
        const dir = rng.range(0, Math.PI * 2);
        const speed = rng.range(180, 300);
        match.ball.vx = Math.cos(dir) * speed;
        match.ball.vy = Math.sin(dir) * speed;
        match.ball.loose = true;
        match.carrier = null;
        foe.trapCooldown = 0.12;
        return;
      }
    } else {
      foe.pressure = Math.max(0, foe.pressure - dt * 2);
    }
  }
}

/** A goal: score it, celebrate, then kick off again for the other team. */
function onGoal(match, side, sound) {
  const scoringTeam = side === 'goal-home' ? 'home' : 'away';
  match.score[scoringTeam] += 1;
  match.scorer = scoringTeam;
  match.phase = 'goal';
  match.phaseT = 0;
  match.goalFlash = 1;
  match.crowdExcite = 1;
  match.shake = 6;
  match.banner = 'GOOOL!';
  match.bannerT = 0;
  const goal = scoringTeam === 'home' ? GOAL_AWAY : GOAL_HOME;
  match.floaters.push({ x: goal.x, y: CENTRE.y - 60, text: '+1', t: 0, life: 1.4 });
  for (const p of match.players) {
    p.celebrate = p.team === scoringTeam ? 2.2 : 0;
  }
  for (let i = 0; i < 130; i += 1) {
    match.confetti.push({
      x: match.rng.range(PITCH.x, PITCH.x + PITCH.w),
      y: match.rng.range(PITCH.y, PITCH.y + 160),
      vx: match.rng.range(-30, 30),
      vy: match.rng.range(40, 130),
      color: match.rng.pick(['#f2a81d', '#2f9df0', '#ffffff', '#ff5d73', '#7ee081']),
      size: match.rng.range(3, 7),
      t: 0,
      life: match.rng.range(1.2, 2.4),
    });
  }
  sound.goalCheer();
  sound.startCheerBed();
}

/** One fixed step of the match while the ball is in play. `edges` are this frame's
 *  button presses, consumed once by stepMatch so a press is never eaten twice. */
function stepPlay(match, input, autopilot, dt, sound, edges) {
  match.clock += dt;
  const { ball, players, rng } = match;

  // The human's player, or the autopilot when a screenshot is staged.
  const human = controlledPlayer(match);
  if (match.carrier === human) {
    if (edges.pass) {
      const done = executeAction(human, 'pass', players, ball, rng, sound);
      if (done) match.passes += 1;
    } else if (edges.shoot) {
      executeAction(human, 'shoot', players, ball, rng, sound);
      match.shots += 1;
    }
  }
  if (autopilot) {
    const auto = autopilotMove(human, match, rng);
    const scale = match.carrier === human ? carrierPaceScale(match, human) : 1;
    movePlayer(human, auto.mx, auto.my, auto.sprint, dt, scale);
    if (auto.action && match.carrier === human) {
      executeAction(human, auto.action, players, ball, rng, sound);
      if (auto.action === 'pass') match.passes += 1;
      else match.shots += 1;
    }
  } else {
    const scale = match.carrier === human ? carrierPaceScale(match, human) : 1;
    movePlayer(human, input.moveX, input.moveY, input.sprint, dt, scale);
  }

  // Everyone else: keepers on their line, the rest by the brain.
  for (const p of players) {
    if (p === human) continue;
    if (match.carrier === p) {
      const decision = decideWithBall(p, players, ball, rng);
      if (decision) {
        executeAction(p, decision, players, ball, rng, sound);
        if (decision === 'pass') match.passes += 1;
        else match.shots += 1;
        continue;
      }
      const move = autopilotMove(p, match, rng);
      movePlayer(p, move.mx, move.my, move.sprint, dt, carrierPaceScale(match, p));
    } else if (p.role === 'GK') {
      const move = moveKeeper(p, match);
      movePlayer(p, move.mx, move.my, move.sprint, dt);
    } else {
      const move = moveWithoutBall(p, match, rng);
      movePlayer(p, move.mx, move.my, move.sprint, dt);
    }
  }

  // A carrier keeps the ball at their feet; a loose ball rolls and can be trapped.
  if (match.carrier) {
    dribbleCarrier(match, dt);
    tryPressSteal(match, dt, rng);
  } else {
    const result = stepBall(ball, dt);
    if (result) {
      onGoal(match, result, sound);
      return;
    }
    tryTrap(match, sound);
  }

  // The clock runs out: full time.
  if (match.clock >= MATCH_LENGTH) {
    match.phase = 'fulltime';
    match.phaseT = 0;
    match.banner = 'FULL TIME';
    match.bannerT = 0;
    match.carrier = null;
    sound.whistle(3);
    sound.stopCheerBed();
  }
}

/** One fixed step of the whole match, whatever phase it is in. */
export function stepMatch(match, input, autopilot, dt, sound) {
  match.phaseT += dt;
  match.bannerT += dt;
  match.goalFlash = Math.max(0, match.goalFlash - dt * 0.55);
  match.crowdExcite = Math.max(0, match.crowdExcite - dt * 0.18);
  match.shake = Math.max(0, match.shake - dt * 14);
  for (const c of match.confetti) {
    c.t += dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 30 * dt;
  }
  match.confetti = match.confetti.filter((c) => c.t < c.life);
  for (const f of match.floaters) f.t += dt;
  match.floaters = match.floaters.filter((f) => f.t < f.life);
  for (const p of match.players) p.celebrate = Math.max(0, p.celebrate - dt);

  const edges = input.consumeEdges();
  if (edges.mute) match.muted = sound.toggleMute();
  if (match.phase === 'title') {
    if (edges.confirm || edges.pass || edges.shoot) {
      startMatch(match, sound);
    }
    return;
  }
  if (match.phase === 'paused') {
    if (edges.pause || edges.confirm) {
      match.phase = match.phaseBeforePause;
      match.phaseT = 0;
    }
    return;
  }
  if (edges.pause) {
    match.phaseBeforePause = match.phase;
    match.phase = 'paused';
    return;
  }
  if (match.phase === 'countdown') {
    if (match.phaseT > 1.1) {
      match.phase = 'play';
      match.phaseT = 0;
      match.banner = null;
      pickControlled(match);
    }
    return;
  }
  if (match.phase === 'goal') {
    // Players drift back toward their marks during the celebration.
    for (const p of match.players) {
      const dx = p.anchorX - p.x;
      const dy = p.anchorY - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 8) {
        p.x += (dx / d) * 60 * dt;
        p.y += (dy / d) * 60 * dt;
      }
    }
    if (match.phaseT > 2.6) {
      sound.stopCheerBed();
      const conceding = match.scorer === 'home' ? 'away' : 'home';
      resetKickoff(match, conceding);
    }
    return;
  }
  if (match.phase === 'fulltime') {
    if (edges.restart || edges.confirm) {
      startMatch(match, sound);
    }
    return;
  }
  if (match.phase === 'play') {
    stepPlay(match, input, autopilot, dt, sound, edges);
  }
}

/** Human-readable clock, MM:SS, counting up to 02:00. */
export function clockText(match) {
  const total = Math.min(MATCH_LENGTH, Math.floor(match.clock));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** The result line for the full-time screen. */
export function resultText(match) {
  const { home, away } = match.score;
  if (home > away) return 'SENJA EMAS WIN!';
  if (away > home) return 'BIRU LANGIT WIN!';
  return 'IT IS A DRAW!';
}

export { TEAMS, attackGoal, defendGoal };
