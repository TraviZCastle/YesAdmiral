// Tactile Web Audio API sound synthesizer (zero external audio files)

class SoundFX {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  playTone(freq, duration = 0.12, type = 'sine', volume = 0.08, delay = 0) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.playTone(620, 0.05, 'triangle', 0.05);
  }

  playTear() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    // Crisp filtered noise burst mimicking tearing a foil booster pack
    const dur = 0.22;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.sin((i / data.length) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, this.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(4200, this.ctx.currentTime + dur);
    filter.Q.value = 1.4;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.22;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  playFlip() {
    this.playTone(340, 0.08, 'sine', 0.06);
    this.playTone(520, 0.09, 'triangle', 0.05, 0.04);
  }

  playRarity(rarity) {
    if (!this.enabled) return;
    if (rarity === 'N') {
      this.playTone(440, 0.12, 'triangle', 0.05);
    } else if (rarity === 'R') {
      this.playTone(523.25, 0.15, 'triangle', 0.07, 0);
      this.playTone(659.25, 0.2, 'triangle', 0.07, 0.07);
    } else if (rarity === 'SR') {
      [523.25, 659.25, 783.99].forEach((f, i) => this.playTone(f, 0.22, 'triangle', 0.08, i * 0.065));
    } else if (rarity === 'SSR') {
      [587.33, 739.99, 880, 1174.66].forEach((f, i) => this.playTone(f, 0.3, 'triangle', 0.09, i * 0.07));
    } else if (rarity === 'UR') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) =>
        this.playTone(f, 0.38, 'sine', 0.1, i * 0.06)
      );
    }
  }

  playChest() {
    [440, 554.37, 659.25, 880].forEach((f, i) => this.playTone(f, 0.24, 'triangle', 0.08, i * 0.07));
  }
}

export const sound = new SoundFX();
