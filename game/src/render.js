// Everything Senja Cup paints: the stands and their crowd, the striped pitch with
// its markings, the two goals, the players and the ball, the scoreboard and clock,
// and the title, goal and full-time screens. It only reads the match; it never
// changes it, so a screenshot is exactly what a player sees.
import { BALL_RADIUS } from './ball.js';
import { CENTRE, FIELD, GOAL_AWAY, GOAL_HOME, PITCH } from './pitch.js';
import { TEAMS } from './squads.js';
import { clockText, resultText } from './match.js';

const STRIPES = 14;
const CROWD_COLORS = ['#f2a81d', '#2f9df0', '#f4f6f8', '#ff5d73', '#7ee081', '#e8b4ff', '#ffd166'];

/** The crowd is one fixed set of dots per stand, seeded once, so it never shimmers. */
function makeCrowd(rng, count, band) {
  const dots = [];
  for (let i = 0; i < count; i += 1) {
    dots.push({
      x: PITCH.x + rng.range(0, PITCH.w),
      y: band.y + rng.range(4, band.h - 6),
      r: rng.range(2.4, 4.2),
      color: rng.pick(CROWD_COLORS),
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(2.2, 4.2),
    });
  }
  return dots;
}

export function createRenderer(canvas, rng) {
  const ctx = canvas.getContext('2d');
  const crowdTop = makeCrowd(rng, 420, FIELD.standTop);
  const crowdBottom = makeCrowd(rng, 420, FIELD.standBottom);

  function drawCrowd(dots, time, excite) {
    for (const dot of dots) {
      const jump = excite > 0
        ? Math.abs(Math.sin(time * dot.speed + dot.phase)) * 10 * excite
        : Math.abs(Math.sin(time * 1.4 + dot.phase)) * 1.6;
      ctx.fillStyle = dot.color;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y - jump, dot.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawStands(time, excite) {
    ctx.fillStyle = '#1d2733';
    ctx.fillRect(0, 0, FIELD.width, FIELD.standTop.y + FIELD.standTop.h);
    ctx.fillRect(0, FIELD.standBottom.y, FIELD.width, FIELD.height - FIELD.standBottom.y);
    ctx.fillStyle = '#26313f';
    ctx.fillRect(PITCH.x - 8, FIELD.standTop.y + FIELD.standTop.h - 6, PITCH.w + 16, 6);
    ctx.fillRect(PITCH.x - 8, FIELD.standBottom.y, PITCH.w + 16, 6);
    drawCrowd(crowdTop, time, excite);
    drawCrowd(crowdBottom, time, excite);
    // Hoardings between the stands and the grass.
    ctx.fillStyle = '#f2a81d';
    ctx.fillRect(PITCH.x, FIELD.standTop.y + FIELD.standTop.h - 14, PITCH.w, 4);
    ctx.fillRect(PITCH.x, FIELD.standBottom.y + 10, PITCH.w, 4);
  }

  function drawPitch() {
    // Mow stripes.
    for (let i = 0; i < STRIPES; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#3d9e4d' : '#359245';
      ctx.fillRect(PITCH.x + (i * PITCH.w) / STRIPES, PITCH.y, PITCH.w / STRIPES + 1, PITCH.h);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(CENTRE.x, PITCH.y);
    ctx.lineTo(CENTRE.x, PITCH.y + PITCH.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CENTRE.x, CENTRE.y, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(CENTRE.x, CENTRE.y, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, six-yard boxes, spots and arcs, both ends.
    for (const side of [0, 1]) {
      const left = side === 0;
      const boxW = 150;
      const boxH = 300;
      const sixW = 62;
      const sixH = 170;
      const boxX = left ? PITCH.x : PITCH.x + PITCH.w - boxW;
      const boxY = CENTRE.y - boxH / 2;
      ctx.strokeRect(boxX, boxY, boxW, boxH);
      const sixX = left ? PITCH.x : PITCH.x + PITCH.w - sixW;
      ctx.strokeRect(sixX, CENTRE.y - sixH / 2, sixW, sixH);
      const spotX = left ? PITCH.x + 108 : PITCH.x + PITCH.w - 108;
      ctx.beginPath();
      ctx.arc(spotX, CENTRE.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      const arcX = left ? spotX : spotX;
      ctx.arc(arcX, CENTRE.y, 62, left ? -Math.PI / 3 : Math.PI - Math.PI / 3, left ? Math.PI / 3 : Math.PI + Math.PI / 3);
      ctx.stroke();
    }
    // Corner arcs.
    for (const [cx, cy, a0, a1] of [
      [PITCH.x, PITCH.y, 0, Math.PI / 2],
      [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2, Math.PI],
      [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI, Math.PI * 1.5],
      [PITCH.x, PITCH.y + PITCH.h, Math.PI * 1.5, Math.PI * 2],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 14, a0, a1);
      ctx.stroke();
    }
  }

  function drawGoal(goal, side) {
    const dir = side === 'home' ? -1 : 1;
    const x0 = goal.x;
    const x1 = goal.x + dir * FIELD.goalDepth;
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(Math.min(x0, x1), goal.top, FIELD.goalDepth, goal.bottom - goal.top);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let y = goal.top; y <= goal.bottom; y += 12) {
      ctx.beginPath();
      ctx.moveTo(Math.min(x0, x1), y);
      ctx.lineTo(Math.max(x0, x1), y);
      ctx.stroke();
    }
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 10) {
      ctx.beginPath();
      ctx.moveTo(x, goal.top);
      ctx.lineTo(x, goal.bottom);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(x0 - 3, goal.top - 3, 6, 6);
    ctx.fillRect(x0 - 3, goal.bottom - 3, 6, 6);
    ctx.fillRect(x0 - 3, goal.top - 3, 6, goal.bottom - goal.top + 6);
  }

  function drawPlayer(player, time) {
    const team = TEAMS[player.team];
    const jump = player.celebrate > 0 ? Math.abs(Math.sin(time * 9 + player.num)) * 10 : 0;
    const y = player.y - jump;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + 12, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled player: a bright ring and a stamina bar.
    if (player.controlled) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, y, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#f2a81d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, y, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (player.stamina / 100));
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(player.x - 18, y - 34, 36, 6);
      ctx.fillStyle = player.stamina > 30 ? '#7ee081' : '#ff5d73';
      ctx.fillRect(player.x - 17, y - 33, 34 * (player.stamina / 100), 4);
    }
    // Body: a shirt circle with a darker trim and the squad number.
    ctx.fillStyle = team.shirtDark;
    ctx.beginPath();
    ctx.arc(player.x, y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(player.x, y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.number;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(player.num), player.x, y + 0.5);
    // Facing tick: which way the player is looking.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(player.x + player.faceX * 12, y + player.faceY * 12);
    ctx.lineTo(player.x + player.faceX * 17, y + player.faceY * 17);
    ctx.stroke();
  }

  function drawBall(ball) {
    // Trail: fading ghosts of where a fast ball has been.
    for (let i = ball.trail.length - 1; i >= 0; i -= 1) {
      const t = ball.trail[i];
      const alpha = 0.28 * (1 - i / ball.trail.length);
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y - t.z, BALL_RADIUS * (1 - i * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
    // Shadow on the grass, shrinking as the ball climbs.
    const shadowScale = Math.max(0.4, 1 - ball.z / 220);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 6, BALL_RADIUS * shadowScale + 2, 4 * shadowScale + 1, 0, 0, Math.PI * 2);
    ctx.fill();
    // The ball itself, growing slightly as it rises toward the camera.
    const r = BALL_RADIUS * (1 + ball.z / 260);
    const by = ball.y - ball.z;
    ctx.fillStyle = '#111418';
    ctx.beginPath();
    ctx.arc(ball.x, by, r + 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x, by, r, 0, Math.PI * 2);
    ctx.fill();
    // Spots that spin with the ball, so its roll reads at speed.
    ctx.fillStyle = '#111418';
    for (let i = 0; i < 3; i += 1) {
      const a = ball.spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(ball.x + Math.cos(a) * r * 0.55, by + Math.sin(a) * r * 0.55, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawScoreboard(match) {
    const w = 340;
    const h = 52;
    const x = (FIELD.width - w) / 2;
    const y = 8;
    ctx.fillStyle = 'rgba(10,14,20,0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = TEAMS.home.shirt;
    ctx.fillText('SEN', x + 66, y + h / 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = TEAMS.away.shirt;
    ctx.fillText('BIR', x + w - 66, y + h / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(`${match.score.home}  -  ${match.score.away}`, x + w / 2, y + h / 2 - 9);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(clockText(match), x + w / 2, y + h / 2 + 13);
  }

  function drawHintBar(match) {
    ctx.fillStyle = 'rgba(10,14,20,0.72)';
    ctx.fillRect(0, FIELD.height - 26, FIELD.width, 26);
    ctx.fillStyle = '#dfe6ee';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const hint = match.phase === 'title'
      ? 'ENTER — kick off    ·    M — mute'
      : 'WASD / Arrows — move    ·    SHIFT — sprint (stamina)    ·    SPACE / Click — pass    ·    X / Right-click — shoot    ·    P — pause    ·    M — mute';
    ctx.fillText(hint, FIELD.width / 2, FIELD.height - 13);
  }

  function drawBanner(match) {
    if (!match.banner) return;
    const age = match.bannerT;
    if (age > 2.4) return;
    const scale = age < 0.18 ? 0.6 + (age / 0.18) * 0.4 : 1;
    const alpha = age > 1.9 ? Math.max(0, 1 - (age - 1.9) / 0.5) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(FIELD.width / 2, 300);
    ctx.scale(scale, scale);
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(10,14,20,0.85)';
    ctx.strokeText(match.banner, 0, 0);
    ctx.fillStyle = match.banner === 'GOOOL!' ? '#ffd166' : '#ffffff';
    ctx.fillText(match.banner, 0, 0);
    ctx.restore();
    if (match.banner === 'GOOOL!' && match.scorer) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${TEAMS[match.scorer].name} score!  ${match.score.home} - ${match.score.away}`, FIELD.width / 2, 356);
      ctx.restore();
    }
  }

  function drawConfetti(match) {
    for (const c of match.confetti) {
      ctx.fillStyle = c.color;
      ctx.fillRect(c.x, c.y, c.size, c.size * 0.6);
    }
  }

  function drawFloaters(match) {
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of match.floaters) {
      ctx.globalAlpha = Math.max(0, 1 - f.t / f.life);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(10,14,20,0.8)';
      ctx.strokeText(f.text, f.x, f.y - f.t * 34);
      ctx.fillStyle = '#ffd166';
      ctx.fillText(f.text, f.x, f.y - f.t * 34);
    }
    ctx.globalAlpha = 1;
  }

  function overlayPanel(title, lines, accent) {
    ctx.fillStyle = 'rgba(8,12,18,0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = 'rgba(10,14,20,0.92)';
    const w = 620;
    const h = 150 + lines.length * 34;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText(title, FIELD.width / 2, y + 62);
    ctx.fillStyle = '#e8edf3';
    ctx.font = '20px system-ui, sans-serif';
    lines.forEach((line, i) => {
      ctx.fillText(line, FIELD.width / 2, y + 122 + i * 34);
    });
  }

  function drawTitle(match) {
    overlayPanel('SENJA CUP', [
      'Five-a-side football under the evening lights.',
      'Senja Emas (gold) vs Biru Langit (blue) — two minutes, most goals wins.',
      'Pass into space, sprint with care, and shoot when the lane opens.',
      'Press ENTER to kick off',
    ], '#f2a81d');
  }

  function drawFullTime(match) {
    const lines = [
      resultText(match),
      `Final score   SEN ${match.score.home}  -  ${match.score.away} BIR`,
      `Passes ${match.passes}   ·   Shots ${match.shots}`,
      'Press R to play again',
    ];
    overlayPanel('FULL TIME', lines, '#2f9df0');
  }

  function drawPaused() {
    overlayPanel('PAUSED', ['Take a breath. The match waits for you.', 'Press P to carry on'], '#f4f6f8');
  }

  return {
    render(match, time) {
      ctx.save();
      if (match.shake > 0) {
        // Deterministic shake from the clock, so a staged frame is stable.
        ctx.translate(Math.sin(time * 91.7) * match.shake, Math.cos(time * 113.3) * match.shake);
      }
      ctx.fillStyle = '#22301f';
      ctx.fillRect(-20, -20, FIELD.width + 40, FIELD.height + 40);
      drawStands(time, match.crowdExcite);
      drawPitch();
      drawGoal(GOAL_HOME, 'home');
      drawGoal(GOAL_AWAY, 'away');
      // Goal flash: the net glows for a beat after a goal.
      if (match.goalFlash > 0) {
        ctx.fillStyle = `rgba(255,209,102,${(match.goalFlash * 0.25).toFixed(2)})`;
        ctx.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
      }
      // Players and ball, sorted so lower things draw over higher ones — except
      // the human's player, who always draws last so they are never hidden
      // behind the opponent they are pressing.
      const controlled = match.players.find((p) => p.controlled);
      const actors = match.players
        .filter((p) => p !== controlled)
        .map((p) => ({ y: p.y, draw: () => drawPlayer(p, time) }));
      actors.push({ y: match.ball.y, draw: () => drawBall(match.ball) });
      actors.sort((a, b) => a.y - b.y);
      for (const actor of actors) actor.draw();
      if (controlled) drawPlayer(controlled, time);
      drawConfetti(match);
      drawFloaters(match);
      ctx.restore();
      drawScoreboard(match);
      drawBanner(match);
      drawHintBar(match);
      if (match.phase === 'title') drawTitle(match);
      if (match.phase === 'fulltime') drawFullTime(match);
      if (match.phase === 'paused') drawPaused();
    },
  };
}
