// render.js — everything Senja Cup v2 draws: the sunset pitch, the teams, the
// ball and its shadow, the crowd that jumps when a goal goes in, confetti,
// the scoreboard and every screen. Canvas 2D only, system fonts, no assets.

import { PITCH, TEAMS, clamp, goalMouthBottom, goalMouthTop, mulberry32 } from './util.js';

export const CANVAS_W = 1280;
export const CANVAS_H = 800;
const GOAL_X = PITCH.x + PITCH.w; // the right-hand goal line

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const crowdRng = mulberry32(20261207);
  const crowd = [];
  // Two stands: a slim one above the pitch, a deeper one below it.
  for (let i = 0; i < 260; i++) {
    const top = i < 110;
    crowd.push({
      x: 60 + crowdRng() * 1160,
      y: top ? 66 + crowdRng() * 44 : 712 + crowdRng() * 72,
      color: ['#ffd166', '#ef476f', '#06d6a0', '#f4f1de', '#8ecae6', '#ff9e00'][Math.floor(crowdRng() * 6)],
      phase: crowdRng() * Math.PI * 2,
      speed: 2.2 + crowdRng() * 2.4,
    });
  }
  return {
    ctx,
    canvas,
    crowd,
    confetti: [],
    excitement: 0, // 0..1, spikes on a goal and decays
    bannerT: 0,
    bannerText: '',
    bannerColor: '#f5b301',
    time: 0,
  };
}

export function spawnGoalFx(r, teamColor, text) {
  r.excitement = 1;
  r.bannerT = 2.6;
  r.bannerText = text;
  r.bannerColor = teamColor;
  const rng = mulberry32((Math.random() * 1e9) | 0);
  for (let i = 0; i < 160; i++) {
    r.confetti.push({
      x: 320 + rng() * 640,
      y: 180 + rng() * 120,
      vx: (rng() - 0.5) * 260,
      vy: 60 + rng() * 160,
      rot: rng() * Math.PI * 2,
      vr: (rng() - 0.5) * 9,
      color: ['#ffd166', '#ef476f', '#06d6a0', '#f4f1de', '#118ab2', '#ff9e00'][Math.floor(rng() * 6)],
      size: 5 + rng() * 7,
      life: 2.4 + rng() * 1.2,
    });
  }
}

export function updateFx(r, dt) {
  r.time += dt;
  r.excitement = Math.max(0, r.excitement - dt * 0.45);
  r.bannerT = Math.max(0, r.bannerT - dt);
  for (const c of r.confetti) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 260 * dt;
    c.rot += c.vr * dt;
    c.life -= dt;
  }
  r.confetti = r.confetti.filter((c) => c.life > 0 && c.y < CANVAS_H + 20);
}

function drawSky(r) {
  const { ctx } = r;
  const g = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  g.addColorStop(0, '#2b1055');
  g.addColorStop(0.35, '#7597de');
  g.addColorStop(0.62, '#ff7e5f');
  g.addColorStop(1, '#feb47b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  // A low sun over the stands.
  const sun = ctx.createRadialGradient(640, 96, 6, 640, 96, 90);
  sun.addColorStop(0, 'rgba(255, 236, 160, 0.95)');
  sun.addColorStop(0.5, 'rgba(255, 170, 80, 0.55)');
  sun.addColorStop(1, 'rgba(255, 170, 80, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(480, 0, 320, 200);
}

function drawCrowd(r) {
  const { ctx } = r;
  for (const c of r.crowd) {
    const bounce = Math.sin(r.time * c.speed + c.phase) * (2 + r.excitement * 9);
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(c.x, c.y - Math.max(0, bounce), 5, 0, Math.PI * 2);
    ctx.fill();
    // A tiny body under the head.
    ctx.fillStyle = 'rgba(20, 16, 40, 0.85)';
    ctx.fillRect(c.x - 4, c.y - Math.max(0, bounce) + 5, 8, 7);
  }
}

function drawPitch(r) {
  const { ctx } = r;
  // Mowing stripes.
  for (let i = 0; i < 11; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3da33d' : '#359636';
    ctx.fillRect(PITCH.x + (i * PITCH.w) / 11, PITCH.y, PITCH.w / 11 + 1, PITCH.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(PITCH.centerX, PITCH.y);
  ctx.lineTo(PITCH.centerX, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.centerX, PITCH.centerY, 72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(PITCH.centerX, PITCH.centerY, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes.
  ctx.strokeRect(PITCH.x, PITCH.centerY - 130, 130, 260);
  ctx.strokeRect(PITCH.x + PITCH.w - 130, PITCH.centerY - 130, 130, 260);
  ctx.strokeRect(PITCH.x, PITCH.centerY - 62, 52, 124);
  ctx.strokeRect(PITCH.x + PITCH.w - 52, PITCH.centerY - 62, 52, 124);
  // Corner arcs.
  for (const [cx, cy, a0] of [
    [PITCH.x, PITCH.y, 0],
    [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2],
    [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI],
    [PITCH.x, PITCH.y + PITCH.h, -Math.PI / 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 18, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
  drawGoal(r, PITCH.x, -1);
  drawGoal(r, PITCH.x + PITCH.w, 1);
}

function drawGoal(r, x, side) {
  const { ctx } = r;
  const top = goalMouthTop();
  const bottom = goalMouthBottom();
  // Net, behind the line.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x + (side === -1 ? -PITCH.goalDepth : 0), top, PITCH.goalDepth, bottom - top);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (let gy = top; gy <= bottom; gy += 12) {
    ctx.beginPath();
    ctx.moveTo(x + (side === -1 ? -PITCH.goalDepth : 0), gy);
    ctx.lineTo(x + (side === -1 ? 0 : PITCH.goalDepth), gy);
    ctx.stroke();
  }
  // Posts and crossbar.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x, bottom);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, top, 5, 0, Math.PI * 2);
  ctx.arc(x, bottom, 5, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer(r, p, team, isControlled, isCarrier) {
  const { ctx } = r;
  const x = p.x;
  const y = p.y;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(x + 3, y + 10, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.fillStyle = team.color;
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // A darker cap for the keeper, so the eye finds them.
  if (p.role === 'GK') {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.arc(x, y - 4, 15, Math.PI, 0);
    ctx.fill();
  }
  // Number.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), x, y + 0.5);
  // Facing tick.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + p.fx * 20, y + p.fy * 20);
  ctx.stroke();
  // The controlled player gets a ring and a stamina arc.
  if (isControlled) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 21, 0, Math.PI * 2);
    ctx.stroke();
    const a0 = -Math.PI / 2;
    const a1 = a0 + (p.stamina / 100) * Math.PI * 2;
    ctx.strokeStyle = p.stamina > 30 ? '#7CFC00' : '#ff5252';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, 25, a0, a1);
    ctx.stroke();
  }
  if (isCarrier) {
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Charged shot: a power bar above the player.
  if (p.charging && p.charge > 0.02) {
    const w = 44;
    const h = 7;
    const bx = x - w / 2;
    const by = y - 34;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
    const hue = p.charge < 0.5 ? '#7CFC00' : p.charge < 0.85 ? '#ffcf3f' : '#ff5252';
    ctx.fillStyle = hue;
    ctx.fillRect(bx, by, w * p.charge, h);
    if (p.charge >= 0.99) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText('MAX!', x, by - 8);
    }
  }
}

function drawBall(r, ball) {
  const { ctx } = r;
  const z = ball.z || 0;
  const scale = 1 + z / 260;
  // Shadow stays on the grass and shrinks as the ball climbs.
  const shadowR = 9 * Math.max(0.45, 1 - z / 320);
  ctx.fillStyle = `rgba(0,0,0,${0.32 * Math.max(0.3, 1 - z / 320)})`;
  ctx.beginPath();
  ctx.ellipse(ball.x + 4, ball.y + 8, shadowR, shadowR * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  // The ball itself, lifted by its height.
  const bx = ball.x;
  const by = ball.y - z * 0.55;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(bx, by, 9 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(bx - 2.5, by - 2, 2.4, 0, Math.PI * 2);
  ctx.arc(bx + 3, by + 2.5, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawConfetti(r) {
  const { ctx } = r;
  for (const c of r.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.globalAlpha = clamp(c.life / 1.2, 0, 1);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 3, c.size, c.size * 0.66);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawBanner(r) {
  if (r.bannerT <= 0) return;
  const { ctx } = r;
  const a = clamp(r.bannerT / 0.4, 0, 1);
  const pop = 1 + (1 - clamp((2.6 - r.bannerT) / 0.25, 0, 1)) * 0.12;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(CANVAS_W / 2, 330);
  ctx.scale(pop, pop);
  ctx.fillStyle = 'rgba(10, 8, 24, 0.82)';
  const w = 520;
  const h = 92;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = r.bannerColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = r.bannerColor;
  ctx.font = '900 56px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(r.bannerText, 0, 2);
  ctx.restore();
}

function drawHud(r, left, right, clock, modeLabel, extra) {
  const { ctx } = r;
  // Top bar.
  ctx.fillStyle = 'rgba(12, 10, 28, 0.88)';
  ctx.fillRect(0, 0, CANVAS_W, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(left.name, 250, 29);
  ctx.fillText(right.name, 1030, 29);
  ctx.fillStyle = left.color;
  ctx.beginPath();
  ctx.arc(150, 29, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = right.color;
  ctx.beginPath();
  ctx.arc(1130, 29, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(`${left.score}  -  ${right.score}`, 640, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(clock, 640, 46);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(modeLabel, 18, 29);
  if (extra) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(extra, CANVAS_W - 18, 29);
  }
  ctx.textAlign = 'center';
}

function drawHint(r, text) {
  const { ctx } = r;
  ctx.font = '14px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 28;
  ctx.fillStyle = 'rgba(10, 8, 24, 0.66)';
  ctx.fillRect(CANVAS_W / 2 - w / 2, 760, w, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, CANVAS_W / 2, 772);
}

// ---- screens ----

export function renderMatch(r, match, ui) {
  const { ctx } = r;
  drawSky(r);
  drawCrowd(r);
  drawPitch(r);
  const ball = match.ball;
  // Players, sorted so the lower ones draw on top.
  const all = [...match.teams[0].players, ...match.teams[1].players].sort((a, b) => a.y - b.y);
  for (const p of all) {
    const team = match.teams[p.team].def;
    const controlled = match.controlled[0] === p;
    drawPlayer(r, p, team, controlled, ball.owner === p);
  }
  drawBall(r, ball);
  drawConfetti(r);
  drawBanner(r);
  const left = { name: match.teams[0].def.short, score: match.teams[0].score, color: match.teams[0].def.color };
  const right = { name: match.teams[1].def.short, score: match.teams[1].score, color: match.teams[1].def.color };
  const clock = match.phase === 'fulltime' ? 'FT' : formatClock(match.timeLeft);
  drawHud(r, left, right, clock, 'LAGA 2 MENIT', `Tembakan ${match.stats.shots[0] + match.stats.shots[1]}`);
  if (match.phase === 'celebrate') {
    drawHint(r, 'Gol! Perayaan berlangsung…');
  } else if (ui && ui.hint) {
    drawHint(r, ui.hint);
  } else {
    drawHint(r, 'Gerak: WASD / panah   •   Operan: Spasi   •   Tembak (tahan = isi daya): K   •   Sprint: Shift   •   Ulang: R   •   Menu: M');
  }
  if (match.phase === 'fulltime') renderFulltimePanel(r, match);
}

function formatClock(t) {
  const total = Math.max(0, Math.ceil(t));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function renderFulltimePanel(r, match) {
  const { ctx } = r;
  const s = match.stats;
  const possTotal = s.possession[0] + s.possession[1] || 1;
  const p0 = Math.round((s.possession[0] / possTotal) * 100);
  ctx.fillStyle = 'rgba(10, 8, 24, 0.88)';
  const w = 640;
  const h = 340;
  const x = (CANVAS_W - w) / 2;
  const y = 190;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#ffd94d';
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText('FULL TIME', CANVAS_W / 2, y + 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(`${match.teams[0].def.short}  ${match.teams[0].score} - ${match.teams[1].score}  ${match.teams[1].def.short}`, CANVAS_W / 2, y + 112);
  const rows = [
    ['Tembakan', s.shots[0], s.shots[1]],
    ['Tepat sasaran', s.onTarget[0], s.onTarget[1]],
    ['Operan', s.passes[0], s.passes[1]],
    ['Rebutan menang', s.steals[0], s.steals[1]],
    ['Penyelamatan', s.saves[0], s.saves[1]],
    ['Penguasaan bola', `${p0}%`, `${100 - p0}%`],
  ];
  ctx.font = '17px system-ui, sans-serif';
  let ry = y + 158;
  for (const [label, a, b] of rows) {
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(a), CANVAS_W / 2 - 190, ry);
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(label, CANVAS_W / 2, ry);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(b), CANVAS_W / 2 + 190, ry);
    ry += 26;
  }
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText('Main lagi: R      •      Menu: M', CANVAS_W / 2, y + h - 24);
}

export function renderShootout(r, so, ui) {
  const { ctx } = r;
  drawSky(r);
  drawCrowd(r);
  drawPitch(r);
  // Only the right goal is in play; dim the left one.
  ctx.fillStyle = 'rgba(20, 16, 40, 0.35)';
  ctx.fillRect(PITCH.x, PITCH.y, 130, PITCH.h);
  // The keeper on the line.
  const keeperY = so.keeperY;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0b3a75';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(GOAL_X - 16, keeperY, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0b3a75';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('1', GOAL_X - 16, keeperY);
  // The kicker.
  const kickerColor = so.turn === 'player' ? '#ffd94d' : '#7db4f5';
  ctx.fillStyle = kickerColor;
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(so.ball.x - 44, PITCH.centerY, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#222';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(so.turn === 'player' ? 'K' : 'A', so.ball.x - 44, PITCH.centerY);
  // Aim marker across the mouth (player kicking).
  if (so.phase === 'aim' && so.turn === 'player') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(GOAL_X - 8, so.aimY, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(GOAL_X - 8, so.aimY, 3, 0, Math.PI * 2);
    ctx.fill();
    // Power bar.
    const w = 220;
    const h = 14;
    const bx = CANVAS_W / 2 - w / 2;
    const by = 640;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(bx - 2, by - 2, w + 4, h + 4);
    ctx.fillStyle = so.power < 0.5 ? '#7CFC00' : so.power < 0.85 ? '#ffcf3f' : '#ff5252';
    ctx.fillRect(bx, by, w * so.power, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('TAHAN K UNTUK ISI DAYA — LEPAS UNTUK MENEMBAK', CANVAS_W / 2, by - 14);
  }
  drawBall(r, so.ball);
  drawConfetti(r);
  drawBanner(r);
  const left = { name: 'KAMU', score: so.score[0], color: '#ffd94d' };
  const right = { name: 'LAWAN', score: so.score[1], color: '#2f7fe0' };
  const roundLabel = so.suddenDeath ? `SUDDEN DEATH` : `RONDE ${so.round} / 5`;
  drawHud(r, left, right, roundLabel, 'ADU PENALTI', `Tendangan ${so.kicks[0] + so.kicks[1]}`);
  // Goals already show the FX banner ("GOOOL!"), so only saves and misses
  // need their own result text here; otherwise the two overlap.
  if (so.phase === 'result' && so.lastResult && so.lastResult !== 'goal') {
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px system-ui, sans-serif';
    const text = so.lastResult === 'save' ? 'DITANGKAP!' : 'MELESET!';
    ctx.fillText(text, CANVAS_W / 2, 250);
  }
  if (so.phase === 'done') {
    ctx.fillStyle = 'rgba(10, 8, 24, 0.88)';
    ctx.fillRect(340, 230, 600, 220);
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    ctx.strokeRect(340, 230, 600, 220);
    ctx.fillStyle = '#ffd94d';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText(so.winner === 'player' ? 'KAMU MENANG!' : 'LAWAN MENANG', CANVAS_W / 2, 300);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillText(`${so.score[0]} - ${so.score[1]}`, CANVAS_W / 2, 360);
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#ffd94d';
    ctx.fillText('Main lagi: R      •      Menu: M', CANVAS_W / 2, 410);
  } else if (so.phase === 'aim') {
    drawHint(r, so.turn === 'player'
      ? 'Kamu menendang: ← → bidik, tahan K isi daya, lepas untuk menembak'
      : 'Kamu jadi kiper: ← → geser, K untuk melompat (tekan saat penendang menendang)');
  }
}

export function renderTitle(r, ui) {
  const { ctx } = r;
  drawSky(r);
  drawCrowd(r);
  drawPitch(r);
  // Title.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10, 8, 24, 0.72)';
  ctx.fillRect(240, 150, 800, 150);
  ctx.strokeStyle = '#ffd94d';
  ctx.lineWidth = 3;
  ctx.strokeRect(240, 150, 800, 150);
  ctx.fillStyle = '#ffd94d';
  ctx.font = '900 72px system-ui, sans-serif';
  ctx.fillText('SENJA CUP', 640, 218);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Sepak bola 5 lawan 5 di bawah langit senja — lalu adu penalti.', 640, 262);
  // Team cards.
  const cardW = 250;
  const cardH = 150;
  const gap = 30;
  const totalW = cardW * 3 + gap * 2;
  let cx = (CANVAS_W - totalW) / 2;
  const cy = 340;
  ui.teamRects = [];
  TEAMS.forEach((t, i) => {
    const selected = ui.selectedTeam === t.id;
    ctx.fillStyle = selected ? 'rgba(255, 217, 77, 0.25)' : 'rgba(10, 8, 24, 0.8)';
    ctx.fillRect(cx, cy, cardW, cardH);
    ctx.strokeStyle = selected ? '#ffd94d' : t.color;
    ctx.lineWidth = selected ? 4 : 2;
    ctx.strokeRect(cx, cy, cardW, cardH);
    ctx.fillStyle = t.color;
    ctx.beginPath();
    ctx.arc(cx + cardW / 2, cy + 42, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(t.name, cx + cardW / 2, cy + 96);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#dddddd';
    ctx.fillText(t.blurb, cx + cardW / 2, cy + 122);
    if (selected) {
      ctx.fillStyle = '#ffd94d';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText('★ TIM KAMU', cx + cardW / 2, cy + 18);
    }
    ui.teamRects.push({ x: cx, y: cy, w: cardW, h: cardH, id: t.id });
    cx += cardW + gap;
  });
  // Mode buttons.
  const bw = 300;
  const bh = 64;
  const by = 540;
  ui.modeRects = [];
  const modes = [
    { id: 'match', label: '⚽  LAGA 2 MENIT', sub: 'Lima lawan lima, skor terbanyak menang' },
    { id: 'shootout', label: '🎯  ADU PENALTI', sub: 'Lima ronde, giliran menendang & menjaga' },
  ];
  let bx = (CANVAS_W - (bw * 2 + 40)) / 2;
  for (const m of modes) {
    ctx.fillStyle = 'rgba(255, 217, 77, 0.92)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#1a1430';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillText(m.label, bx + bw / 2, by + 27);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#333';
    ctx.fillText(m.sub, bx + bw / 2, by + 50);
    ui.modeRects.push({ x: bx, y: by, w: bw, h: bh, id: m.id });
    bx += bw + 40;
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('Pilih tim (klik / tombol 1-3), lalu pilih mode. Gerak: WASD / panah • Operan: Spasi • Tembak: tahan K • Sprint: Shift', 640, 660);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Tembakan yang ditahan lebih lama lebih keras dan lebih melambung — tapi lebih liar. Kiper membaca arah tembakan dan melompat.', 640, 686);
}
