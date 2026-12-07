// The two squads of Senja Cup: Senja Emas (gold, the player's team, attacks right)
// and Biru Langit (blue, attacks left). Five a side: a keeper, two defenders, one
// midfielder, one forward. Each player has a home anchor in a 2-1-1 shape; the match
// shifts the anchors with the ball, so the team stretches when it attacks and drops
// when it defends.
import { CENTRE, PITCH } from './pitch.js';

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Senja Emas',
    short: 'SEN',
    shirt: '#f2a81d',
    shirtDark: '#c47f0a',
    shorts: '#20242e',
    socks: '#f2a81d',
    number: '#20242e',
  },
  away: {
    key: 'away',
    name: 'Biru Langit',
    short: 'BIR',
    shirt: '#2f9df0',
    shirtDark: '#1d6fb8',
    shorts: '#f4f6f8',
    socks: '#2f9df0',
    number: '#ffffff',
  },
};

/** Formation anchors as fractions of the pitch (0..1 across, 0..1 down), from the
 *  perspective of the team attacking to the right; away mirrors them. */
const SHAPE = [
  { role: 'GK', num: 1, fx: 0.04, fy: 0.5 },
  { role: 'DF', num: 2, fx: 0.22, fy: 0.24 },
  { role: 'DF', num: 3, fx: 0.22, fy: 0.76 },
  { role: 'MF', num: 4, fx: 0.46, fy: 0.5 },
  { role: 'FW', num: 5, fx: 0.68, fy: 0.5 },
];

function anchorFor(slot, team) {
  const fx = team === 'home' ? slot.fx : 1 - slot.fx;
  return { x: PITCH.x + fx * PITCH.w, y: PITCH.y + slot.fy * PITCH.h };
}

export function makeSquads() {
  const players = [];
  for (const team of ['home', 'away']) {
    for (const slot of SHAPE) {
      const anchor = anchorFor(slot, team);
      players.push({
        id: `${team}-${slot.num}`,
        team,
        role: slot.role,
        num: slot.num,
        x: anchor.x,
        y: anchor.y,
        vx: 0,
        vy: 0,
        faceX: team === 'home' ? 1 : -1,
        faceY: 0,
        anchorX: anchor.x,
        anchorY: anchor.y,
        stamina: 100,
        // Keepers are steadier on their line; forwards are the quickest.
        pace: slot.role === 'GK' ? 188 : slot.role === 'FW' ? 248 : 232,
        controlled: false,
        pressure: 0,
        kickCooldown: 0,
        trapCooldown: 0,
        celebrate: 0,
      });
    }
  }
  return players;
}

/** Where a player wants to stand right now: their anchor, pulled toward the ball
 *  when their team is pressing or building, and tucked toward their own goal when
 *  the other team has it. Keepers stay on their line and shuffle with the ball. */
export function wantedSpot(player, ball, hasPossession, theirBall) {
  const tilt = hasPossession ? 0.16 : theirBall ? -0.14 : 0.04;
  const dir = player.team === 'home' ? 1 : -1;
  let x = player.anchorX + tilt * dir * PITCH.w * 0.35;
  let y = player.anchorY + (ball.y - CENTRE.y) * 0.22;
  if (player.role === 'GK') {
    const goalX = player.team === 'home' ? PITCH.x + 26 : PITCH.x + PITCH.w - 26;
    x = goalX;
    y = CENTRE.y + (ball.y - CENTRE.y) * 0.42;
    y = Math.min(CENTRE.y + 95, Math.max(CENTRE.y - 95, y));
  }
  // Forwards push high when their team has the ball; defenders sit deeper.
  if (player.role === 'FW' && hasPossession) x += dir * 70;
  if (player.role === 'DF' && theirBall) x -= dir * 40;
  return { x, y };
}
