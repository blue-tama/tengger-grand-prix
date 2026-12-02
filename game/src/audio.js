// audio.js — all sound is synthesised with WebAudio oscillators and noise.
// No audio files, no network. Sound starts only after the player interacts
// (browser autoplay rule) and can be muted with M or the mute button.

export function makeAudio() {
  return {
    ctx: null,
    muted: false,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    skidGain: null,
    skidSrc: null,
    started: false,
  };
}

// Create the audio graph on first user gesture.
export function ensureAudio(audio) {
  if (audio.ctx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio.ctx = new AC();
    // Engine: two detuned sawtooth oscillators through a low-pass filter.
    audio.engineOsc = audio.ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 60;
    const osc2 = audio.ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 90;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(filter);
    osc2.connect(filter);
    filter.connect(audio.engineGain);
    audio.engineGain.connect(audio.ctx.destination);
    audio.engineOsc.start();
    osc2.start();
    audio.engineOsc2 = osc2;
    // Skid: looped white noise through a band-pass filter.
    const len = audio.ctx.sampleRate;
    const buffer = audio.ctx.createBuffer(1, len, len);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audio.skidSrc = audio.ctx.createBufferSource();
    audio.skidSrc.buffer = buffer;
    audio.skidSrc.loop = true;
    const bp = audio.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 0.8;
    audio.skidGain = audio.ctx.createGain();
    audio.skidGain.gain.value = 0;
    audio.skidSrc.connect(bp);
    bp.connect(audio.skidGain);
    audio.skidGain.connect(audio.ctx.destination);
    audio.skidSrc.start();
    audio.started = true;
  } catch (e) {
    // No audio on this machine: the game plays silently.
    audio.ctx = null;
  }
}

// Called every frame while racing: engine pitch follows speed, skid noise
// follows drifting. Everything is silent when muted or paused.
export function updateAudio(audio, speedFrac, drifting, racing) {
  if (!audio.ctx || audio.muted) {
    if (audio.engineGain) audio.engineGain.gain.value = 0;
    if (audio.skidGain) audio.skidGain.gain.value = 0;
    return;
  }
  if (audio.ctx.state === 'suspended') audio.ctx.resume();
  const t = audio.ctx.currentTime;
  const target = racing ? 0.05 + speedFrac * 0.06 : 0;
  audio.engineGain.gain.setTargetAtTime(target, t, 0.08);
  const freq = 55 + speedFrac * 165;
  audio.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
  audio.engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 4, t, 0.06);
  audio.skidGain.gain.setTargetAtTime(drifting && racing ? 0.045 : 0, t, 0.05);
}

// A short beep: countdown lights and the chequered flag.
export function beep(audio, freq, seconds, when = 0) {
  if (!audio.ctx || audio.muted) return;
  try {
    const t = audio.ctx.currentTime + when;
    const osc = audio.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  } catch (e) {
    // Ignore: sound is decoration, never a blocker.
  }
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (!audio.ctx) return;
  if (muted) {
    if (audio.engineGain) audio.engineGain.gain.value = 0;
    if (audio.skidGain) audio.skidGain.gain.value = 0;
  }
}
