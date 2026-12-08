export class AudioManager {
  constructor() {
    this.ctx = null;
    this.sfxVolume = 0.75;
    this.musicVolume = 0.45;
    this.muted = false;
    this.paused = false;
    this.unlocked = false;

    this.bgmAudio = null;
    this.windGain = null;
    this.windFilter = null;
    this._noiseBuffer = null;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended' && !this.paused) {
        this.ctx.resume().catch(() => {});
      }
      if (this.bgmAudio && this.bgmAudio.paused && !this.muted && !this.paused) {
        this.bgmAudio.play().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.unlocked = true;
      this._createNoiseBuffer();
      this._setupWindLoop();
      this._startBgm();
    } catch (_) {
      // Ignore if audio context cannot start yet
    }
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buffer;
  }

  _startBgm() {
    if (this.bgmAudio) return;
    const audio = new Audio('assets/audio/bgm_climb.mp3');
    audio.loop = true;
    audio.volume = this.muted ? 0 : this.musicVolume;
    this.bgmAudio = audio;
    if (!this.paused) {
      audio.play().catch(() => {});
    }
  }

  _setupWindLoop() {
    if (!this.ctx || !this._noiseBuffer) return;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this._noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start();

    this.windFilter = filter;
    this.windGain = gain;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) {
      this.updateWind(0);
      if (this.bgmAudio && !this.bgmAudio.paused) {
        this.bgmAudio.pause();
      }
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.bgmAudio && this.bgmAudio.paused && !this.muted && this.unlocked) {
        this.bgmAudio.play().catch(() => {});
      }
    }
  }

  setSfxVolume(v) {
    this.sfxVolume = v;
  }

  setMusicVolume(v) {
    this.musicVolume = v;
    if (this.bgmAudio) {
      this.bgmAudio.volume = this.muted ? 0 : this.musicVolume;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.bgmAudio) {
      this.bgmAudio.volume = this.muted ? 0 : this.musicVolume;
      if (!this.muted && !this.paused && this.unlocked && this.bgmAudio.paused) {
        this.bgmAudio.play().catch(() => {});
      }
    }
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  updateWind(intensity) {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    const targetVol = (this.muted || this.paused) ? 0 : clamped * this.sfxVolume * 0.26;
    this.windGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.09);
    this.windFilter.frequency.setTargetAtTime(260 + clamped * 740, this.ctx.currentTime, 0.09);
  }

  _tone(freqStart, freqEnd, duration, type = 'sine', vol = 0.2) {
    if (!this.ctx || this.muted || this.paused || this.sfxVolume <= 0) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(Math.max(0.0005, vol * this.sfxVolume), now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  _noiseBurst(duration, filterFreq, filterQ, vol, filterType = 'bandpass') {
    if (!this.ctx || !this._noiseBuffer || this.muted || this.paused || this.sfxVolume <= 0) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = filterQ;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0005, vol * this.sfxVolume), now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    const offset = Math.random() * 1.4;
    src.start(now, offset, duration);
  }

  playJump() {
    this._tone(215, 490, 0.14, 'triangle', 0.2);
    this._noiseBurst(0.08, 650, 1.2, 0.06);
  }

  playLand(impact = 0.5, surface = 'concrete') {
    const clamped = Math.max(0.1, Math.min(1, impact));
    const baseFreq = surface === 'metal' ? 185 : surface === 'wood' ? 145 : surface === 'ice' ? 260 : 120;
    this._tone(baseFreq + clamped * 35, 46, 0.12 + clamped * 0.06, 'sine', 0.14 + clamped * 0.16);
    const noiseFreq = surface === 'metal' ? 1600 : surface === 'ice' ? 2400 : surface === 'grass' ? 500 : 880;
    this._noiseBurst(0.07 + clamped * 0.06, noiseFreq, 1.4, 0.08 + clamped * 0.1);
  }

  playFootstep(surface = 'concrete') {
    const jitter = 0.92 + Math.random() * 0.16;
    switch (surface) {
      case 'metal':
        this._tone(260 * jitter, 145, 0.055, 'triangle', 0.065);
        this._noiseBurst(0.045, 2200 * jitter, 2.6, 0.055);
        break;
      case 'wood':
        this._tone(165 * jitter, 85, 0.06, 'triangle', 0.075);
        this._noiseBurst(0.04, 720 * jitter, 1.8, 0.05);
        break;
      case 'ice':
        this._tone(420 * jitter, 240, 0.045, 'sine', 0.04);
        this._noiseBurst(0.05, 3200 * jitter, 2.0, 0.065);
        break;
      case 'grass':
      case 'cloud':
        this._noiseBurst(0.065, 520 * jitter, 0.9, 0.065, 'lowpass');
        break;
      case 'stone':
        this._tone(180 * jitter, 90, 0.05, 'triangle', 0.07);
        this._noiseBurst(0.045, 1350 * jitter, 1.6, 0.055);
        break;
      default: // concrete
        this._tone(148 * jitter, 72, 0.052, 'triangle', 0.07);
        this._noiseBurst(0.042, 1100 * jitter, 1.5, 0.048);
        break;
    }
  }

  playClimbGrab() {
    this._tone(190, 110, 0.075, 'triangle', 0.12);
    this._noiseBurst(0.065, 920, 1.4, 0.075);
  }

  playBounce() {
    this._tone(180, 740, 0.26, 'sine', 0.28);
    this._tone(270, 960, 0.22, 'triangle', 0.16);
  }

  playGlider() {
    this._tone(320, 620, 0.2, 'sine', 0.15);
    this._noiseBurst(0.22, 1100, 0.9, 0.12);
  }

  playGliderRetract() {
    this._tone(520, 260, 0.14, 'sine', 0.11);
    this._noiseBurst(0.12, 800, 1.0, 0.07);
  }

  playCrumble() {
    this._tone(140, 68, 0.18, 'sawtooth', 0.11);
    this._noiseBurst(0.18, 480, 1.2, 0.1);
  }

  playMystery() {
    this._tone(440, 880, 0.22, 'triangle', 0.2);
    setTimeout(() => this._tone(660, 1180, 0.24, 'sine', 0.18), 90);
  }

  playCheckpoint() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this._tone(n, n * 1.01, 0.25, 'triangle', 0.2), idx * 75);
    });
  }

  playVictory() {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((n, idx) => {
      setTimeout(() => this._tone(n, n, 0.45, 'triangle', 0.22), idx * 110);
    });
  }

  playClick() {
    this._tone(520, 680, 0.06, 'sine', 0.14);
  }
}

window.Cloudbound = window.Cloudbound || {};
window.Cloudbound.AudioManager = AudioManager;
