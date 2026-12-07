// The brains of Senja Cup: how every player who is not the human moves, and when
// they pass or shoot. The same decisions drive the blue team, the gold teammates,
// and — for the staged screenshots — the human's own player, so a screenshot is a
// real passage of play, not a pose.
import { attackGoal, CENTRE, clampToPitch, distanceToGoal, PITCH } from './pitch.js';
import { strikeBall } from './ball.js';
import { wantedSpot } from './squads.js';

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function nearestTeammate(player, players, excludeBall = false) {
  let best = null;
  let bestD = Infinity;
  for (const other of players) {
    if (other === player || other.team !== player.team || other.role === 'GK') continue;
    if (excludeBall && other.hasBall) continue;
    const d = dist(player.x, player.y, other.x, other.y);
    if (d < bestD) {
      bestD = d;
      best = other;
    }
  }
  return best;
}

/** The teammate a pass should go to: the most open one ahead of the passer, with a
 *  bonus for a run toward goal. Returns null when nobody is a good idea. */
export function pickPassTarget(player, players, ball) {
  let best = null;
  let bestScore = -Infinity;
  const goal = attackGoal(player.team);
  for (const mate of players) {
    if (mate === player || mate.team !== player.team || mate.role === 'GK') continue;
    const ahead = player.team === 'home' ? mate.x - player.x : player.x - mate.x;
    if (ahead < -30) continue;
    let nearestFoe = Infinity;
    for (const foe of players) {
      if (foe.team === player.team) continue;
      nearestFoe = Math.min(nearestFoe, dist(mate.x, mate.y, foe.x, foe.y));
    }
    const toGoal = dist(mate.x, mate.y, goal.x, CENTRE.y);
    const score = nearestFoe * 1.4 + ahead * 0.35 - toGoal * 0.12 - dist(player.x, player.y, mate.x, mate.y) * 0.08;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** A pass is worth trying when a presser is close or a teammate is clearly open. */
function shouldPass(player, players, ball) {
  let presser = Infinity;
  for (const foe of players) {
    if (foe.team !== player.team) presser = Math.min(presser, dist(player.x, player.y, foe.x, foe.y));
  }
  const target = pickPassTarget(player, players, ball);
  if (!target) return false;
  // A close presser forces the pass; otherwise only a clearly open teammate is
  // worth it — a carrier with space ahead should dribble, not ping the ball on.
  if (presser < 38) return true;
  let targetSpace = Infinity;
  for (const foe of players) {
    if (foe.team !== player.team) targetSpace = Math.min(targetSpace, dist(target.x, target.y, foe.x, foe.y));
  }
  return targetSpace > 120 && presser < 110;
}

/** A shot is worth trying from here: close enough for the role — forwards shoot
 *  from range, midfielders from the edge, defenders only from point blank — facing
 *  the goal, and with a lane worth the risk. */
function shouldShoot(player, ball, rng) {
  const maxRange = player.role === 'FW' ? 280 : player.role === 'MF' ? 240 : player.role === 'DF' ? 140 : 0;
  const d = distanceToGoal(player.x, player.y, player.team);
  if (d > maxRange) return false;
  const goal = attackGoal(player.team);
  const dx = goal.x - player.x;
  const dy = CENTRE.y - player.y;
  const facing = Math.abs(Math.atan2(dy, player.team === 'home' ? dx : -dx));
  if (facing > 0.7) return false;
  if (d > 180) return rng.chance(0.5);
  return true;
}

/** Aim a shot: mostly at the far post, sometimes near, never straight at the
 *  keeper — and with a shooter's error, so some fly wide or kiss the woodwork. */
function aimShot(player, rng) {
  const goal = attackGoal(player.team);
  const far = player.y < CENTRE.y ? goal.bottom - 26 : goal.top + 26;
  const near = player.y < CENTRE.y ? goal.top + 30 : goal.bottom - 30;
  let targetY = rng.chance(0.7) ? far : near;
  targetY += rng.range(-20, 20);
  if (rng.chance(0.14)) targetY += player.y < CENTRE.y ? 52 : -52;
  return { x: goal.x, y: targetY };
}

/** One AI decision for a player who has the ball: returns 'pass', 'shoot' or null. */
export function decideWithBall(player, players, ball, rng) {
  if (player.kickCooldown > 0) return null;
  if (shouldShoot(player, ball, rng)) return 'shoot';
  if (shouldPass(player, players, ball)) return 'pass';
  return null;
}

/** Carry out a pass or a shot for any player (human or AI). */
export function executeAction(player, action, players, ball, rng, sound) {
  if (action === 'shoot') {
    const aim = aimShot(player, rng);
    const d = distanceToGoal(player.x, player.y, player.team);
    const power = Math.min(860, 600 + d * 0.8);
    strikeBall(ball, player.x, player.y, aim.x, aim.y, power, rng.range(150, 300));
    ball.lastKickTeam = player.team;
    player.kickCooldown = 0.45;
    sound.kick(1);
    return 'shoot';
  }
  const target = pickPassTarget(player, players, ball);
  if (!target) return null;
  // Lead the receiver a step ahead so the pass travels to meet them.
  const leadX = target.x + target.vx * 0.25;
  const leadY = target.y + target.vy * 0.25;
  const d = dist(player.x, player.y, leadX, leadY);
  const speed = Math.min(640, Math.max(400, d * 1.9));
  strikeBall(ball, player.x, player.y, leadX, leadY, speed, d > 320 ? 90 : 0);
  ball.lastKickTeam = player.team;
  player.kickCooldown = 0.35;
  sound.kick(0.7);
  return 'pass';
}

/** Where an off-ball player runs, and how hard: chase the loose ball, press the
 *  carrier, or hold the team's shape. Returns a move vector and a sprint flag. */
export function moveWithoutBall(player, match, rng) {
  const { ball, players } = match;
  const ourBall = match.carrier && match.carrier.team === player.team;
  const theirBall = match.carrier && match.carrier.team !== player.team;
  const spot = wantedSpot(player, ball, ourBall, theirBall);
  let tx = spot.x;
  let ty = spot.y;
  let sprint = false;

  if (!match.carrier) {
    // Loose ball: the nearest player of each team chases it.
    let nearest = null;
    let nearestD = Infinity;
    for (const other of players) {
      if (other.team !== player.team || other.role === 'GK') continue;
      const d = dist(other.x, other.y, ball.x, ball.y);
      if (d < nearestD) {
        nearestD = d;
        nearest = other;
      }
    }
    if (nearest === player) {
      tx = ball.x;
      ty = ball.y;
      sprint = nearestD > 140;
    }
  } else if (theirBall) {
    // Press: the nearest outfielder hunts the carrier; the rest tuck in.
    let nearest = null;
    let nearestD = Infinity;
    for (const other of players) {
      if (other.team !== player.team || other.role === 'GK') continue;
      const d = dist(other.x, other.y, match.carrier.x, match.carrier.y);
      if (d < nearestD) {
        nearestD = d;
        nearest = other;
      }
    }
    if (nearest === player) {
      tx = match.carrier.x;
      ty = match.carrier.y;
      sprint = nearestD > 60;
    } else {
      // Goal-side of the ball, between carrier and our goal.
      const goal = player.team === 'home'
        ? { x: PITCH.x, y: CENTRE.y }
        : { x: PITCH.x + PITCH.w, y: CENTRE.y };
      tx = (match.carrier.x + goal.x) / 2 + (player.anchorX - CENTRE.x) * 0.35;
      ty = (match.carrier.y + goal.y) / 2 + (player.anchorY - CENTRE.y) * 0.35;
    }
  } else if (ourBall) {
    // Attacking shape: push up, and the forward makes runs in behind.
    if (player.role === 'FW') {
      const dir = player.team === 'home' ? 1 : -1;
      tx = match.carrier.x + dir * 190;
      ty = CENTRE.y + (player.anchorY - CENTRE.y) * 1.4;
    } else {
      tx = spot.x;
      ty = spot.y;
    }
  }

  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 6) return { mx: 0, my: 0, sprint: false };
  return { mx: dx / d, my: dy / d, sprint };
}

/** The keeper's own movement: shuffle on the line, rush a loose ball that is
 *  rolling toward goal within reach, and cut across to meet a shot — reading where
 *  the ball will cross the keeper's line and getting there first. */
export function moveKeeper(player, match) {
  const { ball } = match;
  const spot = wantedSpot(player, ball, false, false);
  const towardGoal = ball.vx * (player.team === 'home' ? -1 : 1);
  const ballComing = towardGoal > 300 && dist(ball.x, ball.y, player.x, player.y) < 320 && ball.z < 30;
  let tx = spot.x;
  let ty = spot.y;
  if (ballComing) {
    // Where the ball crosses the keeper's line, and how long it takes to get there.
    // The read is not perfect: a well-placed shot beats a keeper who guessed wrong.
    const lineX = player.team === 'home' ? PITCH.x + 14 : PITCH.x + PITCH.w - 14;
    const t = Math.abs((lineX - ball.x) / (ball.vx || 1));
    tx = lineX;
    ty = ball.y + ball.vy * t + match.rng.range(-26, 26);
    const goal = player.team === 'home'
      ? { top: CENTRE.y - 78, bottom: CENTRE.y + 78 }
      : { top: CENTRE.y - 78, bottom: CENTRE.y + 78 };
    ty = Math.min(goal.bottom + 30, Math.max(goal.top - 30, ty));
  } else if (!match.carrier && dist(ball.x, ball.y, player.x, player.y) < 170) {
    tx = ball.x;
    ty = ball.y;
  }
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) return { mx: 0, my: 0, sprint: false };
  return { mx: dx / d, my: dy / d, sprint: d > 90 };
}

/** Autopilot for the staged screenshots: plays the human's gold player with the
 *  same brain as everyone else — chase, pass into space, shoot when it is on. */
export function autopilotMove(player, match, rng) {
  if (match.carrier === player) {
    const decision = decideWithBall(player, match.players, match.ball, rng);
    if (decision) return { mx: 0, my: 0, sprint: false, action: decision };
    // Dribble toward goal, veering away from the nearest presser.
    const goal = attackGoal(player.team);
    let mx = goal.x - player.x;
    let my = CENTRE.y - player.y;
    let nearestFoe = null;
    let nearestD = Infinity;
    for (const foe of match.players) {
      if (foe.team === player.team) continue;
      const d = dist(player.x, player.y, foe.x, foe.y);
      if (d < nearestD) {
        nearestD = d;
        nearestFoe = foe;
      }
    }
    if (nearestFoe && nearestD < 70) {
      mx += (player.x - nearestFoe.x) * 1.2;
      my += (player.y - nearestFoe.y) * 1.2;
    }
    const len = Math.hypot(mx, my) || 1;
    return { mx: mx / len, my: my / len, sprint: nearestD < 55, action: null };
  }
  const move = player.role === 'GK' ? moveKeeper(player, match) : moveWithoutBall(player, match, rng);
  return { ...move, action: null };
}

/** Clamp a player inside the grass after moving. */
export function keepOnPitch(player) {
  const pos = clampToPitch(player.x, player.y);
  player.x = pos.x;
  player.y = pos.y;
}
