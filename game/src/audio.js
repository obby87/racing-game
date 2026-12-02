// Ember Ridge Grand Prix — sound, synthesized live with WebAudio. No audio
// files: the engine is two detuned oscillators, the skid is filtered noise,
// and the countdown, lap chime and finish fanfare are plain beeps.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidSource = null;
    this.skidGain = null;
    this.skidFilter = null;
  }

  // Must be called from a user gesture (click / keypress) — browsers gate audio.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    // Engine: a sawtooth plus a square a fifth up, through a low-pass.
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 60;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 90;
    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.4;
    this.engineOsc1.connect(filter);
    this.engineOsc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc1.start();
    this.engineOsc2.start();

    // Skid: looped white noise through a band-pass.
    const noiseLength = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, noiseLength, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
    this.skidSource = this.ctx.createBufferSource();
    this.skidSource.buffer = buffer;
    this.skidSource.loop = true;
    this.skidFilter = this.ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1100;
    this.skidFilter.Q.value = 1.2;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSource.connect(this.skidFilter);
    this.skidFilter.connect(this.skidGain);
    this.skidGain.connect(this.ctx.destination);
    this.skidSource.start();
  }

  // Called every frame while racing: engine pitch follows speed, skid follows drift.
  updateEngine(speedRatio, drifting, racing) {
    if (!this.ctx || this.muted) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      if (this.skidGain) this.skidGain.gain.value = 0;
      return;
    }
    const t = this.ctx.currentTime;
    const rpm = 55 + speedRatio * 165;
    this.engineOsc1.frequency.setTargetAtTime(rpm, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 4, t, 0.05);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + speedRatio * 0.05 : 0, t, 0.08);
    this.skidGain.gain.setTargetAtTime(drifting ? 0.09 : 0, t, 0.05);
  }

  beep(frequency, duration, type = 'sine', volume = 0.16, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  countdownTick(final) {
    this.beep(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12);
  }

  lapChime() {
    this.beep(660, 0.14, 'sine', 0.14);
    this.beep(880, 0.22, 'sine', 0.14, 0.12);
  }

  finishFanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.28, 'triangle', 0.16, i * 0.13));
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
