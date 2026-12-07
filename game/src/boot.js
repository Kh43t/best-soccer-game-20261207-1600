// Boot and the one loop: input is read every frame, the match advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The match moves between title, countdown, play, goal,
// full time and paused screens.
//
// ?seed=N fixes the match's random numbers. ?shot=kickoff|rally|goal|fulltime
// (with &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { createControls } from './controls.js';
import { createMatch, clockText, startMatch, stepMatch, STEP } from './match.js';
import { createRenderer } from './render.js';
import { createRng } from './rng.js';
import { createSound } from './sound.js';
import { SHOTS, stageScene } from './scenes.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;
const FIELD_W = 1280;
const FIELD_H = 800;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
canvas.width = FIELD_W;
canvas.height = FIELD_H;

const sound = createSound();
const input = createControls(canvas);
const rng = createRng(seed ^ 0x51ab);
const renderer = createRenderer(canvas, rng);

/** Fit the 1280x800 field into the window, keeping its shape, centred. */
function fitCanvas() {
  const scale = Math.min(window.innerWidth / FIELD_W, window.innerHeight / FIELD_H);
  canvas.style.width = `${Math.floor(FIELD_W * scale)}px`;
  canvas.style.height = `${Math.floor(FIELD_H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

window.addEventListener('pointerdown', () => sound.unlock(), { once: true });
window.addEventListener('keydown', () => sound.unlock(), { once: true });

function announce(match) {
  const phase = match.phase === 'play' ? 'playing'
    : match.phase === 'goal' ? 'goal'
    : match.phase === 'fulltime' ? 'full time'
    : match.phase;
  status.textContent = `Senja Cup: Senja Emas ${match.score.home}, Biru Langit ${match.score.away}, `
    + `clock ${clockText(match)}, ${phase}.`;
}

if (shot && SHOTS.includes(shot)) {
  // Staged screenshot: play the scene forward, paint it twice, signal readiness.
  const match = stageScene(shot, seed, sound);
  renderer.render(match, 1.2);
  renderer.render(match, 1.2);
  announce(match);
  window.__shotReady = true;
} else {
  const match = createMatch(seed);
  let last = performance.now();
  let acc = 0;
  let lastAnnounce = 0;
  function frame(now) {
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    acc += elapsed;
    while (acc >= STEP) {
      stepMatch(match, input, false, STEP, sound);
      acc -= STEP;
    }
    renderer.render(match, now / 1000);
    if (now - lastAnnounce > 1000) {
      lastAnnounce = now;
      announce(match);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
