// The pitch Senja Cup is played on: every distance, line and zone in one place, so
// the physics, the AI and the renderer all agree on where things are. The pitch is
// drawn top-down; home (Senja Emas, gold) attacks to the right, away (Biru Langit,
// blue) attacks to the left. Coordinates are logical pixels on a 1280x800 field.
export const FIELD = {
  width: 1280,
  height: 800,
  // The green rectangle itself.
  pitch: { x: 150, y: 110, w: 980, h: 580 },
  // Goal mouths, centred vertically on the pitch.
  goalHalf: 78,
  goalDepth: 30,
  // Where the crowd stands: bands above and below the pitch.
  standTop: { y: 18, h: 62 },
  standBottom: { y: 718, h: 62 },
};

export const PITCH = FIELD.pitch;
export const CENTRE = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };
export const GOAL_HOME = { x: PITCH.x, top: CENTRE.y - FIELD.goalHalf, bottom: CENTRE.y + FIELD.goalHalf };
export const GOAL_AWAY = { x: PITCH.x + PITCH.w, top: CENTRE.y - FIELD.goalHalf, bottom: CENTRE.y + FIELD.goalHalf };
// The two posts of each goal, for bounce checks and for drawing the net.
export const POSTS = [
  { x: GOAL_HOME.x, y: GOAL_HOME.top },
  { x: GOAL_HOME.x, y: GOAL_HOME.bottom },
  { x: GOAL_AWAY.x, y: GOAL_AWAY.top },
  { x: GOAL_AWAY.x, y: GOAL_AWAY.bottom },
];

/** Clamp a point inside the pitch rectangle (players never leave the grass). */
export function clampToPitch(x, y, margin = 14) {
  return {
    x: Math.min(PITCH.x + PITCH.w - margin, Math.max(PITCH.x + margin, x)),
    y: Math.min(PITCH.y + PITCH.h - margin, Math.max(PITCH.y + margin, y)),
  };
}

/** True when the point is inside the goal mouth of the given side. */
export function insideMouth(y, side) {
  const goal = side === 'home' ? GOAL_HOME : GOAL_AWAY;
  return y > goal.top && y < goal.bottom;
}

/** The goal a team shoots at: home shoots right, away shoots left. */
export function attackGoal(team) {
  return team === 'home' ? GOAL_AWAY : GOAL_HOME;
}

/** The goal a team defends. */
export function defendGoal(team) {
  return team === 'home' ? GOAL_HOME : GOAL_AWAY;
}

/** Distance from a point to the centre of the goal a team attacks. */
export function distanceToGoal(x, y, team) {
  const goal = attackGoal(team);
  return Math.hypot(goal.x - x, CENTRE.y - y);
}

/** Signed angle (radians) from a point to the goal centre, 0 = straight at it. */
export function angleToGoal(x, y, team) {
  const goal = attackGoal(team);
  const dx = goal.x - x;
  const dy = CENTRE.y - y;
  return Math.atan2(dy, team === 'home' ? dx : -dx);
}
