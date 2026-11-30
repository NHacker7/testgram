// Procedural Web Audio API music & ambient soundscape synthesizer (Zero 404 external audio files)

class AudioSynthService {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private loopTimer: number | null = null;
  private step = 0;
  private isPlaying = false;
  private currentPreset = 'lofi_midnight';
  private volume = 0.45;
  private rainNode: AudioNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setVolume(vol: number) {
    this.volume = Math.min(1, Math.max(0, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public playPreset(preset: string) {
    this.stop();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.currentPreset = preset;
    this.isPlaying = true;
    this.step = 0;

    // Gentle filtered noise bed for rainy/ambient presets
    if (preset === 'rain_piano' || preset === 'lofi_midnight') {
      this.startRainBed(ctx);
    }

    const chordsByPreset: Record<string, number[][]> = {
      lofi_midnight: [
        [261.63, 329.63, 392.0, 493.88], // Cmaj7
        [220.0, 261.63, 329.63, 392.0],  // Am7
        [174.61, 220.0, 261.63, 329.63], // Fmaj7
        [196.0, 246.94, 293.66, 349.23], // G7
      ],
      rain_piano: [
        [246.94, 293.66, 369.99, 440.0], // Bm7
        [196.0, 246.94, 293.66, 369.99], // Gmaj7
        [293.66, 369.99, 440.0, 554.37], // Dmaj7
        [220.0, 277.18, 329.63, 415.3],  // Amaj7
      ],
      warm_rhodes: [
        [233.08, 293.66, 349.23, 440.0], // Bbmaj7
        [196.0, 233.08, 293.66, 349.23], // Gm7
        [174.61, 207.65, 261.63, 311.13], // Fm7
        [207.65, 261.63, 311.13, 392.0], // Abmaj7
      ],
      starlight_pad: [
        [261.63, 311.13, 392.0, 466.16], // Cm7
        [207.65, 261.63, 311.13, 392.0], // Abmaj7
        [155.56, 196.0, 233.08, 293.66], // Ebmaj7
        [196.0, 246.94, 293.66, 392.0],  // Gsus4
      ],
    };

    const chords = chordsByPreset[preset] || chordsByPreset.lofi_midnight;
    const tempoMs = preset === 'starlight_pad' ? 2400 : 1800;

    const triggerChord = () => {
      if (!this.isPlaying || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const chord = chords[this.step % chords.length];
      this.step += 1;

      chord.forEach((freq, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = preset === 'starlight_pad' ? 'sine' : idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);

        const attack = preset === 'starlight_pad' ? 0.5 : 0.08;
        const decay = tempoMs / 1000;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.085 / chord.length, now + attack);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + decay);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + idx * 0.04);
        osc.stop(now + decay + 0.05);
      });
    };

    triggerChord();
    this.loopTimer = window.setInterval(triggerChord, tempoMs);
  }

  private startRainBed(ctx: AudioContext) {
    if (!this.masterGain) return;
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }

    const whiteNoise = ctx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;
    whiteNoise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 650;

    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.035;

    whiteNoise.connect(filter);
    filter.connect(bedGain);
    bedGain.connect(this.masterGain);
    whiteNoise.start();
    this.rainNode = whiteNoise;
  }

  public playChime(tone: 'gift' | 'match' | 'reaction' = 'reaction') {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const notes =
      tone === 'gift'
        ? [523.25, 659.25, 783.99, 1046.5]
        : tone === 'match'
          ? [440, 554.37, 659.25, 880]
          : [587.33, 783.99];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(0.001, now + i * 0.07);
      gain.gain.linearRampToValueAtTime(0.09, now + i * 0.07 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + i * 0.07 + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.48);
    });
  }

  public stop() {
    this.isPlaying = false;
    if (this.loopTimer !== null) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.rainNode) {
      try {
        (this.rainNode as AudioBufferSourceNode).stop();
      } catch {
        // Ignore if already stopped
      }
      this.rainNode = null;
    }
  }

  public getStatus() {
    return { isPlaying: this.isPlaying, currentPreset: this.currentPreset };
  }
}

export const audioSynth = new AudioSynthService();
