// The four staged scenes behind ?shot=...&seed=N, for the screenshots. Each one
// plays the real match forward from a fresh kick-off with the autopilot driving
// every player — including the human's — so the frame is a moment a real game
// actually reaches, and the same seed always gives the same frame. After staging,
// boot paints the frame and sets window.__shotReady for the screenshot tool.
import { createMatch, startMatch, stepMatch, STEP } from './match.js';

/** A dummy input: no human presses anything while a scene is staged. */
function dummyInput() {
  return {
    moveX: 0,
    moveY: 0,
    sprint: false,
    consumeEdges: () => ({
      pass: false, shoot: false, pause: false,
      restart: false, mute: false, confirm: false,
    }),
  };
}

/** Run the match forward until `stopAt(match)` is true, or `maxSeconds` pass. */
function simulate(match, sound, maxSeconds, stopAt) {
  const input = dummyInput();
  const steps = Math.ceil(maxSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepMatch(match, input, true, STEP, sound);
    if (stopAt && stopAt(match)) return true;
  }
  return stopAt ? stopAt(match) : true;
}

export const SHOTS = ['kickoff', 'rally', 'goal', 'fulltime'];

/** Stage one scene on a fresh match and return it, ready to paint. */
export function stageScene(shot, seed, sound) {
  if (shot === 'kickoff') {
    const match = createMatch(seed);
    startMatch(match, sound);
    simulate(match, sound, 0.6, null);
    return match;
  }
  if (shot === 'rally') {
    const match = createMatch(seed);
    startMatch(match, sound);
    // Thirty-odd seconds of open play: the ball has travelled, the shape has
    // shifted, and the clock and scoreboard are both live.
    simulate(match, sound, 34, null);
    return match;
  }
  if (shot === 'goal') {
    // Try seeds in turn until a goal is actually scored, then freeze a second
    // into the celebration, when the banner, the confetti and the jumping crowd
    // are all at their best.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const match = createMatch(seed + attempt * 1000);
      startMatch(match, sound);
      const scored = simulate(match, sound, 130, (m) => m.phase === 'goal');
      if (scored) {
        simulate(match, sound, 1.0, null);
        return match;
      }
    }
    // No goal in six matches: fall back to a rally frame rather than nothing.
    const match = createMatch(seed);
    startMatch(match, sound);
    simulate(match, sound, 34, null);
    return match;
  }
  // fulltime: play the whole two minutes, then show the result screen.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const match = createMatch(seed + attempt * 500);
    startMatch(match, sound);
    const done = simulate(match, sound, 160, (m) => m.phase === 'fulltime');
    if (done && (match.score.home > 0 || match.score.away > 0)) return match;
    if (done && attempt === 3) return match;
  }
  const match = createMatch(seed);
  startMatch(match, sound);
  simulate(match, sound, 160, (m) => m.phase === 'fulltime');
  return match;
}
