// Every sound in Senja Cup is synthesised with WebAudio — a kick thump, the
// referee's whistle, a goal horn and a crowd swell — so the game ships no audio
// files and makes no network request. The context is created on the first user
// gesture; M toggles mute.
export function createSound() {
  let ctx = null;
  let master = null;
  let muted = false;
  let cheerNodes = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return true;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, vol, slideTo = null, when = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, vol, filterFreq, when = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
  }

  const api = {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    kick(power = 1) {
      if (!ensure()) return;
      tone(150, 0.09, 'sine', 0.5 * power, 60);
      noiseBurst(0.06, 0.25 * power, 900);
    },
    trap() {
      if (!ensure()) return;
      noiseBurst(0.05, 0.14, 500);
    },
    whistle(blasts = 1) {
      if (!ensure()) return;
      for (let i = 0; i < blasts; i += 1) {
        tone(2350, 0.28, 'square', 0.12, 2150, i * 0.36);
        tone(2480, 0.28, 'square', 0.07, 2280, i * 0.36);
      }
    },
    goalCheer() {
      if (!ensure()) return;
      tone(392, 0.5, 'sawtooth', 0.1, 523);
      tone(523, 0.5, 'sawtooth', 0.1, 659, 0.08);
      noiseBurst(1.6, 0.5, 1100);
      noiseBurst(1.2, 0.35, 700, 0.15);
    },
    postClang() {
      if (!ensure()) return;
      tone(620, 0.22, 'triangle', 0.3, 310);
      tone(930, 0.16, 'triangle', 0.16, 470);
    },
    /** A low crowd bed that swells while a goal is celebrated. */
    startCheerBed() {
      if (!ensure() || cheerNodes) return;
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 0.4);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
      cheerNodes = { src, gain };
    },
    stopCheerBed() {
      if (!cheerNodes) return;
      const { src, gain } = cheerNodes;
      cheerNodes = null;
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5);
      setTimeout(() => {
        try { src.stop(); } catch { /* already stopped */ }
      }, 600);
    },
  };
  return api;
}
