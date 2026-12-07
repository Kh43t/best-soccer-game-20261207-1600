// The ball: position, height above the grass (z), velocity and a short trail so a
// fast ball still reads. A pass stays low, a shot climbs and drops; the shadow stays
// on the grass so the eye can always tell where the ball will land.
import { CENTRE, GOAL_AWAY, GOAL_HOME, PITCH } from './pitch.js';

export const BALL_RADIUS = 8;

export function makeBall() {
  return {
    x: CENTRE.x,
    y: CENTRE.y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    trail: [],
    spin: 0,
    lastKickTeam: null,
    loose: true,
  };
}

/** Put the ball at the centre spot, still, for a kick-off. */
export function resetBall(ball) {
  ball.x = CENTRE.x;
  ball.y = CENTRE.y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.trail.length = 0;
  ball.loose = true;
  ball.lastKickTeam = null;
}

/** Strike the ball from (x, y) toward (tx, ty) at `speed`, optionally lofted. */
export function strikeBall(ball, x, y, tx, ty, speed, loft = 0) {
  const dx = tx - x;
  const dy = ty - y;
  const len = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / len) * speed;
  ball.vy = (dy / len) * speed;
  ball.vz = loft;
  ball.z = Math.max(ball.z, 0);
  ball.loose = true;
  ball.trail.length = 0;
}

/** Advance the ball one step: roll with friction, fly with gravity, bounce off the
 *  posts, and stay inside the stands. Returns 'goal-home' / 'goal-away' when the
 *  ball crosses a goal line inside the mouth, else null. */
export function stepBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= 900 * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
      // A bouncing ball loses a little pace when it lands.
      ball.vx *= 0.92;
      ball.vy *= 0.92;
    }
  }
  const drag = Math.exp(-1.05 * dt);
  ball.vx *= drag;
  ball.vy *= drag;
  if (Math.hypot(ball.vx, ball.vy) < 6) {
    ball.vx = 0;
    ball.vy = 0;
  }
  // Posts: a hard little circle the ball bounces off.
  for (const post of [
    { x: GOAL_HOME.x, y: GOAL_HOME.top },
    { x: GOAL_HOME.x, y: GOAL_HOME.bottom },
    { x: GOAL_AWAY.x, y: GOAL_AWAY.top },
    { x: GOAL_AWAY.x, y: GOAL_AWAY.bottom },
  ]) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const d = Math.hypot(dx, dy);
    if (d < BALL_RADIUS + 6 && d > 0.01 && ball.z < 26) {
      const nx = dx / d;
      const ny = dy / d;
      const into = ball.vx * nx + ball.vy * ny;
      if (into < 0) {
        ball.vx -= 2 * into * nx;
        ball.vy -= 2 * into * ny;
        ball.vx *= 0.82;
        ball.vy *= 0.82;
      }
      ball.x = post.x + nx * (BALL_RADIUS + 6);
      ball.y = post.y + ny * (BALL_RADIUS + 6);
    }
  }
  // Goal-line crossings inside the mouth.
  if (ball.x < GOAL_HOME.x - 4 && ball.y > GOAL_HOME.top && ball.y < GOAL_HOME.bottom && ball.z < 40) return 'goal-away';
  if (ball.x > GOAL_AWAY.x + 4 && ball.y > GOAL_AWAY.top && ball.y < GOAL_AWAY.bottom && ball.z < 40) return 'goal-home';
  // The stands stop the ball: it rolls back in off the touchlines.
  const minX = PITCH.x - 26;
  const maxX = PITCH.x + PITCH.w + 26;
  const minY = PITCH.y - 26;
  const maxY = PITCH.y + PITCH.h + 26;
  if (ball.x < minX) { ball.x = minX; ball.vx = Math.abs(ball.vx) * 0.55; }
  if (ball.x > maxX) { ball.x = maxX; ball.vx = -Math.abs(ball.vx) * 0.55; }
  if (ball.y < minY) { ball.y = minY; ball.vy = Math.abs(ball.vy) * 0.55; }
  if (ball.y > maxY) { ball.y = maxY; ball.vy = -Math.abs(ball.vy) * 0.55; }
  // Trail: only a fast ball leaves one, so it reads as speed.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 380) {
    ball.trail.unshift({ x: ball.x, y: ball.y, z: ball.z });
    if (ball.trail.length > 7) ball.trail.pop();
  } else if (ball.trail.length > 0) {
    ball.trail.pop();
  }
  ball.spin += speed * dt * 0.02;
  return null;
}

/** How fast the ball is travelling across the grass right now. */
export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}
