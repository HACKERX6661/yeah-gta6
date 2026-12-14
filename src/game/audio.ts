import { RadioStation, WeatherMode } from './types';

export class ViceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private oceanFilter: BiquadFilterNode | null = null;
  private oceanGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private radioTimer: number | null = null;
  private radioStep = 0;

  private muted = false;
  private voiceEnabled = true;
  private lastVoiceText = '';
  private lastVoiceAtMs = 0;
  private station: RadioStation = 'synthwave';
  private initialized = false;

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.42;
    this.masterGain.connect(this.ctx.destination);

    // 1. Engine synth
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 54;
    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 210;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engFilter);
    engFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();

    // 2. Ocean surf noise bed
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buf;
    noiseSrc.loop = true;
    this.oceanFilter = this.ctx.createBiquadFilter();
    this.oceanFilter.type = 'lowpass';
    this.oceanFilter.frequency.value = 380;
    this.oceanGain = this.ctx.createGain();
    this.oceanGain.gain.value = 0.08;
    noiseSrc.connect(this.oceanFilter);
    this.oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(this.masterGain);
    noiseSrc.start();

    // 3. Procedural FM Radio loop
    this.radioGain = this.ctx.createGain();
    this.radioGain.gain.value = 0.14;
    this.radioGain.connect(this.masterGain);
    this.startRadioLoop();

    this.initialized = true;
  }

  public speak(text: string, opts?: { priority?: 'low' | 'normal' | 'high'; rate?: number; pitch?: number }): void {
    if (!this.voiceEnabled || this.muted) return;
    if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
    const synth = window.speechSynthesis;
    const now = performance.now();
    const priority = opts?.priority ?? 'normal';

    if (text === this.lastVoiceText && now - this.lastVoiceAtMs < 4200) return;
    if (priority === 'low' && now - this.lastVoiceAtMs < 2400) return;
    if (priority !== 'high' && synth.speaking && now - this.lastVoiceAtMs < 1400) return;

    try {
      if (priority === 'high') {
        synth.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = opts?.rate ?? 1.04;
      utter.pitch = opts?.pitch ?? 0.96;
      utter.volume = 0.85;
      synth.speak(utter);
      this.lastVoiceText = text;
      this.lastVoiceAtMs = now;
    } catch {
      // Headless or speech-blocked environment fallback
    }
  }

  public setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled && typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  private startRadioLoop(): void {
    if (this.radioTimer !== null) {
      window.clearInterval(this.radioTimer);
    }
    const synthScale = [220, 261.63, 329.63, 392.0, 440, 392, 329.63, 293.66];
    const coastalScale = [196, 246.94, 293.66, 369.99, 440, 369.99, 293.66, 246.94];

    this.radioTimer = window.setInterval(() => {
      if (!this.ctx || !this.radioGain || this.muted || this.station === 'off') return;
      if (this.ctx.state !== 'running') return;

      const t = this.ctx.currentTime;
      if (this.station === 'scanner') {
        if (this.radioStep % 6 === 0) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(1180, t);
          osc.frequency.setValueAtTime(920, t + 0.08);
          g.gain.setValueAtTime(0.06, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
          osc.connect(g);
          g.connect(this.radioGain);
          osc.start(t);
          osc.stop(t + 0.24);
        }
      } else {
        const notes = this.station === 'synthwave' ? synthScale : coastalScale;
        const freq = notes[this.radioStep % notes.length];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = this.station === 'synthwave' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = this.station === 'synthwave' ? 920 : 1200;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.radioGain);
        osc.start(t);
        osc.stop(t + 0.36);
      }
      this.radioStep++;
    }, 360);
  }

  public update(dt: number, inVehicle: boolean, speedMph: number, weather: WeatherMode, distToOcean: number): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.oceanGain || !this.oceanFilter) return;
    const t = this.ctx.currentTime;

    const targetEngGain = inVehicle ? 0.14 + Math.min(0.16, speedMph * 0.0022) : 0;
    this.engineGain.gain.setTargetAtTime(targetEngGain, t, Math.max(0.03, dt));
    this.engineOsc.frequency.setTargetAtTime(48 + speedMph * 2.1, t, 0.05);

    const oceanProximity = Math.max(0.08, Math.min(1, 1 - distToOcean / 140));
    const rainBoost = weather === 'rain' ? 0.15 : 0;
    const wavePulse = 0.75 + 0.25 * Math.sin(t * 0.9);
    this.oceanGain.gain.setTargetAtTime(oceanProximity * 0.14 * wavePulse + rainBoost, t, 0.1);
    this.oceanFilter.frequency.setTargetAtTime(weather === 'rain' ? 860 : 320 + oceanProximity * 340, t, 0.1);
  }

  public playThunder(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 1.4);
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 1.65);
  }

  public playExplosion(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(24, t + 0.95);
    g.gain.setValueAtTime(0.65, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 1.05);
  }

  public playCrash(intensity = 0.6): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.22);
    g.gain.setValueAtTime(Math.min(0.45, 0.14 + intensity * 0.3), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playSplash(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.14);
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playSkiCarve(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.12);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playPunch(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.1);
    g.gain.setValueAtTime(0.26, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  public playHorn(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    for (const f of [340, 425]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    }
  }

  public playGunshot(kind: 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'rpg'): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = kind === 'shotgun' || kind === 'rpg' ? 'sawtooth' : 'square';
    const startFreq = kind === 'rpg' ? 140 : kind === 'shotgun' ? 190 : kind === 'rifle' ? 320 : 410;
    const dur = kind === 'rpg' ? 0.36 : kind === 'shotgun' ? 0.2 : 0.11;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + dur);
    g.gain.setValueAtTime(kind === 'shotgun' || kind === 'rpg' ? 0.32 : 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  public playCash(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    for (const [i, f] of [880, 1174.66].entries()) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + i * 0.06);
      g.gain.setValueAtTime(0.16, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.18);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.2);
    }
  }

  public playAlarm(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(660, t + i * 0.22);
      osc.frequency.setValueAtTime(490, t + i * 0.22 + 0.1);
      g.gain.setValueAtTime(0.14, t + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.22 + 0.2);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + i * 0.22);
      osc.stop(t + i * 0.22 + 0.21);
    }
  }

  public playClick(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  public setRadioStation(station: RadioStation): void {
    this.station = station;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
    if (muted && typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public setPaused(paused: boolean): void {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(paused || this.muted ? 0 : 0.42, this.ctx.currentTime, 0.05);
  }

  public dispose(): void {
    if (this.radioTimer !== null) window.clearInterval(this.radioTimer);
    if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
