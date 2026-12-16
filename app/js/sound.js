// Soft generative sound. Off until the person turns it on.
// A quiet drone whose notes follow the species, swelling with movement,
// plus gentle plucks when the dish is touched.

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]; // pentatonic steps

export class Sound {
  constructor() {
    this.ctx = null;
    this.on = false;
    this.voices = [];
  }

  async enable(genes) {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.filter = ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 900;
      this.filter.Q.value = 0.4;
      // a simple echo for a sense of space
      this.delay = ctx.createDelay(1.5);
      this.delay.delayTime.value = 0.45;
      this.feedback = ctx.createGain();
      this.feedback.gain.value = 0.35;
      this.delay.connect(this.feedback).connect(this.delay);
      this.filter.connect(this.master);
      this.filter.connect(this.delay);
      this.delay.connect(this.master);
      this.master.connect(ctx.destination);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.on = true;
    this.setGenes(genes);
    this.master.gain.setTargetAtTime(0.22, this.ctx.currentTime, 0.8);
    return true;
  }

  disable() {
    this.on = false;
    if (this.ctx) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
      setTimeout(() => { if (!this.on && this.ctx) this.ctx.suspend(); }, 1200);
    }
  }

  setGenes(genes) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    for (const v of this.voices) {
      v.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
      v.osc.stop(ctx.currentTime + 2);
    }
    this.voices = [];
    const root = 110 * Math.pow(2, (genes.seed % 5) / 12);
    const count = Math.min(genes.n, 5);
    for (let s = 0; s < count; s++) {
      const step = SCALE[(genes.h[s] >> 4) % SCALE.length];
      const osc = ctx.createOscillator();
      osc.type = s % 2 ? 'sine' : 'triangle';
      osc.frequency.value = root * Math.pow(2, step / 12) * (s % 3 === 2 ? 2 : 1);
      osc.detune.value = (s - 2) * 4;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain).connect(this.filter);
      osc.start();
      this.voices.push({ osc, gain, base: root });
    }
    this.root = root;
  }

  // speeds: per species average speed in reaches per second
  update(perSpecies, reach) {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.voices.forEach((v, s) => {
      const sp = (perSpecies[s] || 0) / reach;
      const level = 0.05 + Math.min(0.12, sp * 0.03);
      v.gain.gain.setTargetAtTime(level / Math.max(1, this.voices.length / 2), t, 0.6);
    });
  }

  pluck(xNorm) {
    if (!this.on || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const step = SCALE[Math.max(0, Math.min(SCALE.length - 1, Math.floor(xNorm * SCALE.length)))];
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = this.root * 4 * Math.pow(2, step / 12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    osc.connect(g).connect(this.filter);
    osc.start(t);
    osc.stop(t + 1.7);
  }
}
