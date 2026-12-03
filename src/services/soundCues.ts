export type SoundCueType = 'buzz' | 'solve' | 'artist' | 'miss' | 'step';

class SoundCueEngine {
  private ctx: AudioContext | null = null;
  private gain = 1;

  setVolume(nextGain: number): void {
    this.gain = Math.max(0, Math.min(1, nextGain));
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Autoplay restriction before first interaction
      });
    }
    return this.ctx;
  }

  private tone(
    ctx: AudioContext,
    startOffset: number,
    durationSec: number,
    freqStart: number,
    freqEnd: number,
    type: OscillatorType,
    peakGain: number,
  ): void {
    const start = ctx.currentTime + startOffset;
    const stop = start + durationSec;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), stop);
    }

    const scaledPeak = Math.max(0.001, peakGain * this.gain);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(scaledPeak, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, stop);

    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(start);
    osc.stop(stop + 0.01);
  }

  play(cue: SoundCueType): void {
    if (this.gain <= 0.005) return;
    const ctx = this.getContext();
    if (!ctx) return;

    switch (cue) {
      case 'buzz':
        this.tone(ctx, 0, 0.075, 520, 680, 'triangle', 0.24);
        this.tone(ctx, 0.065, 0.11, 780, 920, 'sine', 0.2);
        break;
      case 'solve':
        this.tone(ctx, 0, 0.11, 523.25, 523.25, 'triangle', 0.2);
        this.tone(ctx, 0.08, 0.12, 659.25, 659.25, 'triangle', 0.2);
        this.tone(ctx, 0.16, 0.22, 783.99, 783.99, 'sine', 0.24);
        break;
      case 'artist':
        this.tone(ctx, 0, 0.08, 440, 440, 'sine', 0.16);
        this.tone(ctx, 0.09, 0.12, 554.37, 554.37, 'sine', 0.18);
        break;
      case 'miss':
        this.tone(ctx, 0, 0.18, 210, 125, 'sawtooth', 0.12);
        break;
      case 'step':
        this.tone(ctx, 0, 0.055, 880, 880, 'sine', 0.09);
        break;
    }
  }
}

export const soundCues = new SoundCueEngine();

