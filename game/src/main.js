// main.js — Senja Cup v2 entry point: the game loop, keyboard and mouse input,
// the screens (title, match, shootout, full time) and the deterministic
// screenshot scenes (?shot=cover|shootout|goal|fulltime&seed=N).

import { createMatch, stepMatch, clockText } from './world.js';
import { aiInput } from './ai.js';
import { createShootout, stepShootout } from './shootout.js';
import {
  CANVAS_H,
  CANVAS_W,
  createRenderer,
  renderMatch,
  renderShootout,
  renderTitle,
  spawnGoalFx,
  updateFx,
} from './render.js';
import { sfx, unlockAudio } from './sound.js';
import { TEAMS, mulberry32 } from './util.js';

const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || 1) || 1;
const SHOT = params.get('shot') || '';

const canvas = document.getElementById('game');
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;
const renderer = createRenderer(canvas);

// ---- game state ----
const game = {
  screen: 'title', // title | match | shootout
  selectedTeam: 'emas',
  opponentTeam: 'langit',
  match: null,
  shootout: null,
  shotMode: SHOT,
  ui: { selectedTeam: 'emas', teamRects: [], modeRects: [], hint: '' },
};

function opponentFor(teamId) {
  const i = TEAMS.findIndex((t) => t.id === teamId);
  return TEAMS[(i + 1) % TEAMS.length].id;
}

function startMatch(seed) {
  game.opponentTeam = opponentFor(game.selectedTeam);
  game.match = createMatch(seed, game.selectedTeam, game.opponentTeam);
  game.screen = 'match';
  game.ui.hint = '';
  sfx.whistle('start');
}

function startShootout(seed) {
  game.shootout = createShootout(seed, game.selectedTeam, game.opponentTeam);
  game.screen = 'shootout';
  sfx.whistle('start');
}

function backToTitle() {
  game.match = null;
  game.shootout = null;
  game.screen = 'title';
}

// ---- input ----
const keys = {};
const pressed = {}; // edge-triggered keys, consumed once per frame
let mouse = { x: 0, y: 0, clicked: false };

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (!keys[e.key]) pressed[e.key] = true;
  keys[e.key] = true;
  unlockAudio();
});
addEventListener('keyup', (e) => {
  keys[e.key] = false;
});
canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - rect.left) * (CANVAS_W / rect.width);
  mouse.y = (e.clientY - rect.top) * (CANVAS_H / rect.height);
  mouse.clicked = true;
  unlockAudio();
});

function key(...names) {
  return names.some((n) => keys[n]);
}
function hit(...names) {
  return names.some((n) => pressed[n]);
}

function moveVector() {
  let mx = 0;
  let my = 0;
  if (key('ArrowLeft', 'a', 'A')) mx -= 1;
  if (key('ArrowRight', 'd', 'D')) mx += 1;
  if (key('ArrowUp', 'w', 'W')) my -= 1;
  if (key('ArrowDown', 's', 'S')) my += 1;
  return { mx, my };
}

/** The input for the human-controlled player this frame. */
function humanMatchInput() {
  const { mx, my } = moveVector();
  return {
    mx,
    my,
    sprint: key('Shift'),
    pass: hit(' ', 'j', 'J'),
    shootHeld: key('k', 'K', 'x', 'X'),
    shootReleased: hit('k', 'K', 'x', 'X') === false && releasedShoot,
    aim: clampAim(my),
  };
}
let releasedShoot = false;
function clampAim(my) {
  return Math.max(-1, Math.min(1, my));
}

/** The input for the shootout this frame. */
function humanShootoutInput() {
  const { mx } = moveVector();
  const diveKey = hit('k', 'K', ' ', 'x', 'X');
  return {
    move: mx,
    aim: mx,
    shootHeld: key('k', 'K', 'x', 'X'),
    shootReleased: releasedShoot,
    dive: diveKey ? (mx !== 0 ? Math.sign(mx) : 0) : 0,
  };
}

function handleSounds(events) {
  for (const ev of events) {
    if (ev.type === 'goal') {
      const team = game.match.teams[ev.team];
      spawnGoalFx(renderer, team.def.color, 'GOOOL!');
      sfx.goalHorn();
      sfx.cheer();
    } else if (ev.type === 'shot') {
      sfx.kick(ev.charge || 0.5);
    } else if (ev.type === 'pass') {
      sfx.pass();
    } else if (ev.type === 'save') {
      sfx.save();
    } else if (ev.type === 'post') {
      sfx.post();
    } else if (ev.type === 'whistle') {
      sfx.whistle(ev.kind);
    } else if (ev.type === 'steal') {
      sfx.kick(0.2);
    }
  }
}

function handleTitleKeys() {
  if (hit('1')) game.selectedTeam = 'emas';
  if (hit('2')) game.selectedTeam = 'langit';
  if (hit('3')) game.selectedTeam = 'merapi';
  game.ui.selectedTeam = game.selectedTeam;
  if (hit('Enter', 'm', 'M')) startMatch(SEED);
  if (hit('p', 'P')) startShootout(SEED);
  if (mouse.clicked) {
    mouse.clicked = false;
    for (const r of game.ui.teamRects) {
      if (mouse.x >= r.x && mouse.x <= r.x + r.w && mouse.y >= r.y && mouse.y <= r.y + r.h) {
        game.selectedTeam = r.id;
        game.ui.selectedTeam = r.id;
        sfx.click();
      }
    }
    for (const r of game.ui.modeRects) {
      if (mouse.x >= r.x && mouse.x <= r.x + r.w && mouse.y >= r.y && mouse.y <= r.y + r.h) {
        if (r.id === 'match') startMatch(SEED);
        else startShootout(SEED);
        sfx.click();
      }
    }
  }
}

function handleMatchKeys() {
  if (hit('r', 'R')) startMatch(SEED + 1);
  if (hit('m', 'M')) backToTitle();
}

// ---- the loop ----
let last = performance.now();
let acc = 0;
const STEP = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;
  // Track the shoot button's release edge before the keys are consumed.
  releasedShoot = !key('k', 'K', 'x', 'X') && wasShooting;
  wasShooting = key('k', 'K', 'x', 'X');
  acc += dt;
  let steps = 0;
  while (acc >= STEP && steps < 5) {
    step(STEP);
    acc -= STEP;
    steps++;
  }
  updateFx(renderer, dt);
  draw();
  // Consume the edge-triggered keys.
  for (const k of Object.keys(pressed)) pressed[k] = false;
  mouse.clicked = false;
}
let wasShooting = false;

function step(dt) {
  if (game.screen === 'title') {
    handleTitleKeys();
    return;
  }
  if (game.screen === 'match' && game.match) {
    handleMatchKeys();
    // The keys may have left the match (menu) or restarted it: re-read
    // the state instead of trusting the object captured before the keys.
    if (game.screen !== 'match' || !game.match) return;
    const match = game.match;
    const human = humanMatchInput();
    const events = stepMatch(match, (p) => {
      if (match.controlled[0] === p && match.phase === 'play') return human;
      return aiInput(p, match);
    }, dt);
    handleSounds(events);
    return;
  }
  if (game.screen === 'shootout' && game.shootout) {
    handleMatchKeys();
    // Same guard as the match branch: the keys may have left the shootout.
    if (game.screen !== 'shootout' || !game.shootout) return;
    const so = game.shootout;
    // A screenshot scene stays frozen, so its power bar and aim marker
    // render exactly as set up; a live game steps normally.
    if (!game.shotMode) {
      const human = humanShootoutInput();
      stepShootout(so, human, dt);
    }
    if (so.lastResult === 'goal' && so.phase === 'result' && !so.fxDone) {
      so.fxDone = true;
      spawnGoalFx(renderer, '#ffd94d', 'GOOOL!');
      sfx.goalHorn();
      sfx.cheer();
    }
    if (so.lastResult === 'save' && so.phase === 'result' && !so.fxDone) {
      so.fxDone = true;
      sfx.save();
    }
    if (so.phase === 'aim') so.fxDone = false;
  }
}

function draw() {
  if (game.screen === 'title') {
    renderTitle(renderer, game.ui);
  } else if (game.screen === 'match' && game.match) {
    renderMatch(renderer, game.match, game.ui);
  } else if (game.screen === 'shootout' && game.shootout) {
    renderShootout(renderer, game.shootout, game.ui);
  }
}

// ---- deterministic screenshot scenes ----
function setupShotScene() {
  if (!SHOT) return;
  const rng = mulberry32(SEED);
  if (SHOT === 'cover' || SHOT === 'goal' || SHOT === 'fulltime') {
    game.selectedTeam = 'emas';
    game.opponentTeam = 'langit';
    const match = createMatch(SEED, 'emas', 'langit');
    game.match = match;
    game.screen = 'match';
    if (SHOT === 'cover') {
      // A live attack: 1-0, twelve minutes gone, the ball at a forward's
      // feet on the edge of the box, defenders closing in.
      match.teams[0].score = 1;
      match.timeLeft = 72;
      const inputFor = (p) => aiInput(p, match);
      for (let i = 0; i < 100; i++) stepMatch(match, inputFor, STEP);
      // Put the ball at the home forward's feet, driving at goal.
      const fw = match.teams[0].players[4];
      fw.x = 940;
      fw.y = 380;
      fw.fx = 1;
      fw.fy = 0;
      match.ball.owner = fw;
      match.ball.x = fw.x + 16;
      match.ball.y = fw.y;
      match.timeLeft = 72;
    } else if (SHOT === 'goal') {
      match.teams[0].score = 2;
      match.teams[1].score = 1;
      match.timeLeft = 41;
      match.phase = 'celebrate';
      match.celebrateT = 2.6;
      match.celebrateScorer = 0;
      spawnGoalFx(renderer, '#f5b301', 'GOOOL!');
    } else if (SHOT === 'fulltime') {
      match.teams[0].score = 2;
      match.teams[1].score = 1;
      match.timeLeft = 0;
      match.phase = 'fulltime';
      match.stats.shots = [16, 15];
      match.stats.onTarget = [11, 10];
      match.stats.passes = [21, 19];
      match.stats.steals = [13, 12];
      match.stats.saves = [10, 9];
      match.stats.possession = [62, 58];
    }
  } else if (SHOT === 'shootout') {
    game.selectedTeam = 'emas';
    game.opponentTeam = 'langit';
    const so = createShootout(SEED, 'emas', 'langit');
    so.score = [2, 1];
    so.kicks = [2, 2];
    so.round = 3;
    so.turn = 'player';
    so.aimY = 345;
    so.power = 0.62;
    so.charging = true;
    so.keeperDive = 0;
    so.keeperY = 410;
    game.shootout = so;
    game.screen = 'shootout';
  }
  // Render one frame immediately so a headless capture sees the scene.
  updateFx(renderer, 0.016);
  draw();
  void rng;
  void clockText;
}

setupShotScene();
requestAnimationFrame(frame);
