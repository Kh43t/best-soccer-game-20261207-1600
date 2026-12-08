// sound.js — every sound Senja Cup v2 makes, synthesised with WebAudio.
// No audio files, no network: a kick is a filtered thump, a whistle is two
// tones, a goal is a horn over a crowd swell. Created lazily on the first
// user gesture, so browsers allow it.

let ctx = null;
let master = null;
let enabled = true;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

export function setSoundEnabled(v) {
  enabled = !!v;
}

function tone(freq, dur, type, vol, slideTo) {
  if (!enabled) return;
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, vol, filterFreq, type) {
  if (!enabled) return;
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = type || 'bandpass';
  filter.frequency.value = filterFreq || 1200;
  filter.Q.value = 0.8;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(t0);
  src.stop(t0 + dur);
}

export const sfx = {
  kick(power) {
    noise(0.09, 0.5, 300 + power * 500, 'lowpass');
    tone(160 - power * 60, 0.12, 'sine', 0.55, 55);
  },
  pass() {
    noise(0.06, 0.32, 900, 'bandpass');
    tone(300, 0.07, 'triangle', 0.22, 210);
  },
  bounce() {
    tone(120, 0.06, 'sine', 0.18, 70);
  },
  whistle(kind) {
    // kind: 'start' (one blast), 'fulltime' (three blasts), 'goal' (short chirp)
    const blasts = kind === 'fulltime' ? [0, 0.28, 0.56] : [0];
    for (const off of blasts) {
      setTimeout(() => {
        tone(2350, 0.32, 'square', 0.12);
        tone(2450, 0.32, 'square', 0.08);
      }, off * 1000);
    }
  },
  goalHorn() {
    // A rising horn chord over a crowd swell.
    tone(220, 1.1, 'sawtooth', 0.16, 330);
    tone(277, 1.1, 'sawtooth', 0.14, 415);
    tone(330, 1.1, 'sawtooth', 0.12, 495);
    noise(1.4, 0.4, 900, 'bandpass');
    noise(1.4, 0.3, 2400, 'highpass');
  },
  cheer() {
    noise(1.1, 0.34, 1000, 'bandpass');
    noise(0.9, 0.22, 2600, 'highpass');
  },
  save() {
    noise(0.14, 0.4, 500, 'lowpass');
    tone(180, 0.16, 'sine', 0.4, 90);
    noise(0.5, 0.2, 1400, 'bandpass');
  },
  click() {
    tone(660, 0.05, 'triangle', 0.25);
  },
  post() {
    tone(1180, 0.28, 'triangle', 0.3, 1150);
    tone(1760, 0.2, 'sine', 0.14, 1700);
  },
};
