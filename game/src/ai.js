// ai.js — the brains of Senja Cup v2: outfield positioning, pressing, passing,
// shooting decisions and a goalkeeper that reads the shot and dives for it.
// Pure logic (no DOM), so the headless simulator can drive both teams with it.
//
// aiInput(player, state) returns the input world.js expects:
//   { mx, my, sprint, pass, shootHeld, shootReleased, aim, dive }

import { PITCH, clamp, goalMouthBottom, goalMouthTop } from './util.js';

function aiMem(p) {
  if (!p.ai) p.ai = { shootT: 0, shootAim: 0, holdT: 0, wander: 0 };
  return p.ai;
}

function toward(px, py, tx, ty) {
  const dx = tx - px;
  const dy = ty - py;
  const d = Math.hypot(dx, dy) || 1;
  return { mx: dx / d, my: dy / d, dist: d };
}

function attackDir(team) {
  return team === 0 ? 1 : -1;
}

function goalX(team) {
  // The goal this team attacks.
  return team === 0 ? PITCH.x + PITCH.w : PITCH.x;
}

function ownGoalX(team) {
  return team === 0 ? PITCH.x : PITCH.x + PITCH.w;
}

/** The input for one player, from the match state. */
export function aiInput(p, state) {
  const mem = aiMem(p);
  const b = state.ball;
  const myTeam = state.teams[p.team];
  const oppTeam = state.teams[1 - p.team];
  const hasBall = b.owner === p;
  const weHaveIt = b.owner && b.owner.team === p.team;
  const input = { mx: 0, my: 0, sprint: false, pass: false, shootHeld: false, shootReleased: false, aim: 0, dive: false };

  if (p.role === 'GK') return keeperInput(p, state, input, mem);
  if (hasBall) return carrierInput(p, state, input, mem);
  if (weHaveIt) return supportInput(p, state, input, mem);
  return defenceInput(p, state, input, mem);
}

function keeperInput(p, state, input, mem) {
  const b = state.ball;
  const gx = ownGoalX(p.team);
  // A shot is flying at our goal: read where it will cross and dive for it.
  if (b.shot && b.shot.team !== p.team) {
    const targetY = clamp(b.shot.crossY, goalMouthTop() + 12, goalMouthBottom() - 12);
    const d = targetY - p.y;
    input.my = clamp(d / 60, -1, 1);
    input.mx = clamp((gx - p.x) / 40, -1, 1);
    input.sprint = true;
    if (Math.abs(d) > 26) input.dive = true;
    return input;
  }
  // Otherwise shuffle along the line, staying between the ball and the goal.
  const ballPull = clamp((b.y - PITCH.centerY) / (PITCH.goalMouth * 1.6), -1, 1);
  const homeY = PITCH.centerY + ballPull * (PITCH.goalMouth / 2 - 22);
  const homeX = gx + (p.team === 0 ? 14 : -14);
  const mv = toward(p.x, p.y, homeX, homeY);
  if (mv.dist > 8) {
    input.mx = mv.mx;
    input.my = mv.my;
  }
  // A loose ball near our box: come and claim it.
  if (!b.owner && Math.abs(b.x - gx) < 260 && Math.abs(b.y - p.y) < 200) {
    const chase = toward(p.x, p.y, b.x, b.y);
    input.mx = chase.mx;
    input.my = chase.my;
    input.sprint = chase.dist > 90;
  }
  return input;
}

function carrierInput(p, state, input, mem) {
  const b = state.ball;
  const dir = attackDir(p.team);
  const gx = goalX(p.team);
  const distGoal = Math.hypot(gx - b.x, PITCH.centerY - b.y);
  const oppGoalY = PITCH.centerY;

  // In range with a lane: charge a shot, then let it fly. Shooting comes
  // first — a carrier under pressure should shoot, not always pass.
  if (distGoal < 300 && mem.shootT <= 0) {
    mem.shootT = 0.32 + state.rng() * 0.22; // hold this long, then release
    // Aim for the corner away from the keeper.
    const keeper = state.teams[1 - p.team].players[0];
    const farSide = keeper.y > PITCH.centerY ? -1 : 1;
    mem.shootAim = farSide * (0.55 + state.rng() * 0.35);
  }
  if (mem.shootT > 0) {
    mem.shootT -= 1 / 60;
    input.shootHeld = true;
    input.aim = mem.shootAim;
    // Keep drifting toward goal while charging.
    const mv = toward(p.x, p.y, gx, oppGoalY);
    input.mx = mv.mx * 0.5;
    input.my = mv.my * 0.5;
    if (mem.shootT <= 0) {
      input.shootHeld = false;
      input.shootReleased = true;
    }
    return input;
  }

  // A defender is right on top of us and we have settled on the ball: pass.
  // Fresh off a reception the carrier holds it and dribbles instead. And a
  // carrier who has held it for a while looks for the open mate, to keep
  // the ball moving instead of dribbling into a crowd.
  let nearestOpp = Infinity;
  for (const o of state.teams[1 - p.team].players) {
    nearestOpp = Math.min(nearestOpp, Math.hypot(o.x - p.x, o.y - p.y));
  }
  const settled = p.shieldT < 0.3;
  if (settled && nearestOpp < 55 && mem.holdT <= 0) {
    input.pass = true;
    return input;
  }
  if (p.holdT > 2.2) {
    // Find the most open mate upfield; if one is clearly free, pass.
    let bestOpen = 0;
    for (const m of state.teams[p.team].players) {
      if (m === p) continue;
      let nearest = Infinity;
      for (const o of state.teams[1 - p.team].players) {
        nearest = Math.min(nearest, Math.hypot(o.x - m.x, o.y - m.y));
      }
      if (m.x * dir > p.x * dir) bestOpen = Math.max(bestOpen, nearest);
    }
    if (bestOpen > 130) {
      input.pass = true;
      return input;
    }
  }

  // Otherwise dribble upfield, steering around the nearest defender.
  let tx = gx;
  let ty = oppGoalY + (p.y - PITCH.centerY) * 0.35;
  let dodgeX = 0;
  let dodgeY = 0;
  for (const o of state.teams[1 - p.team].players) {
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    if (d < 120) {
      dodgeX += (p.x - o.x) / (d || 1);
      dodgeY += (p.y - o.y) / (d || 1);
    }
  }
  const mv = toward(p.x, p.y, tx + dodgeX * 90, ty + dodgeY * 90);
  input.mx = mv.mx;
  input.my = mv.my;
  input.sprint = distGoal > 420 && p.stamina > 35;
  return input;
}

function supportInput(p, state, input, mem) {
  const b = state.ball;
  const dir = attackDir(p.team);
  // A pass is coming to us: chase the ball and meet it.
  if (b.target === p) {
    const mv = toward(p.x, p.y, b.x + b.vx * 0.12, b.y + b.vy * 0.12);
    input.mx = mv.mx;
    input.my = mv.my;
    input.sprint = mv.dist > 90 && p.stamina > 30;
    return input;
  }
  // Spread out and push up: forwards make a run into the box, defenders hold.
  const push = p.role === 'FW' ? 0.24 : 0.08;
  const homeX = PITCH.x + (p.homeX + push * dir) * PITCH.w;
  let homeY = PITCH.y + p.homeY * PITCH.h;
  // Drift toward the ball's lane so a pass can find us, but keep our shape.
  homeY = homeY * 0.6 + b.y * 0.4;
  // The furthest forward makes a run behind the defence when the carrier
  // is in the final third.
  const carrier = b.owner;
  if (p.role === 'FW' && carrier && Math.abs(goalX(p.team) - carrier.x) < 380) {
    const runX = goalX(p.team) - dir * 130;
    const runY = PITCH.centerY + (p.num === 4 ? -95 : 95);
    const mv = toward(p.x, p.y, runX, runY);
    input.mx = mv.mx;
    input.my = mv.my;
    input.sprint = mv.dist > 120 && p.stamina > 30;
    return input;
  }
  const mv = toward(p.x, p.y, homeX, homeY);
  if (mv.dist > 26) {
    input.mx = mv.mx;
    input.my = mv.my;
  }
  return input;
}

function defenceInput(p, state, input, mem) {
  const b = state.ball;
  // The ball is loose: the nearest outfielder chases it.
  if (!b.owner) {
    let nearest = null;
    let nearestD = Infinity;
    for (const m of state.teams[p.team].players) {
      if (m.role === 'GK') continue;
      const d = Math.hypot(m.x - b.x, m.y - b.y);
      if (d < nearestD) {
        nearestD = d;
        nearest = m;
      }
    }
    if (nearest === p) {
      const mv = toward(p.x, p.y, b.x, b.y);
      input.mx = mv.mx;
      input.my = mv.my;
      input.sprint = mv.dist > 140 && p.stamina > 30;
      return input;
    }
  }
  // The two closest outfielders press the carrier; the rest hold a line
  // between the ball and our goal.
  const carrier = b.owner;
  if (carrier) {
    const mates = state.teams[p.team].players
      .filter((m) => m.role !== 'GK')
      .map((m) => ({ m, d: Math.hypot(m.x - carrier.x, m.y - carrier.y) }))
      .sort((a, b2) => a.d - b2.d);
    const pressing = mates.slice(0, 2).map((e) => e.m);
    if (pressing.includes(p)) {
      const mv = toward(p.x, p.y, carrier.x, carrier.y);
      input.mx = mv.mx;
      input.my = mv.my;
      input.sprint = mv.dist > 110 && p.stamina > 25;
      // Close enough to poke it loose: the tackle lunge.
      if (mv.dist < 40 && p.tackleCd <= 0) input.pass = true;
      return input;
    }
  }
  // Hold the defensive shape: between the ball and our goal, on our side.
  const hx = p.team === 0
    ? PITCH.x + (p.homeX * 0.7) * PITCH.w
    : PITCH.x + (1 - p.homeX * 0.7) * PITCH.w;
  const hy = PITCH.y + p.homeY * PITCH.h * 0.7 + b.y * 0.3;
  const mv = toward(p.x, p.y, hx, hy);
  if (mv.dist > 30) {
    input.mx = mv.mx;
    input.my = mv.my;
  }
  return input;
}
