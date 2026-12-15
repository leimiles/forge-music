import {ABSlot, DEFAULT_MIX_SETTINGS, MixSettings, ReverbPreset} from '../types/studio';

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatDurationCompact(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (secs === 60) return `${String(mins + 1).padStart(2, '0')}:00`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function extractWaveformPeaks(buffer: AudioBuffer, bars = 240): number[] {
  const channelCount = buffer.numberOfChannels;
  const length = buffer.length;
  if (length === 0 || bars <= 0) return new Array(bars).fill(0.05);

  const blockSize = Math.max(1, Math.floor(length / bars));
  const peaks: number[] = new Array(bars).fill(0);
  let maxPeak = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(length, start + blockSize);
    let peak = 0;
    const stride = Math.max(1, Math.floor((end - start) / 120));

    for (let ch = 0; ch < channelCount; ch++) {
      const data = buffer.getChannelData(ch);
      for (let j = start; j < end; j += stride) {
        const amp = Math.abs(data[j]);
        if (amp > peak) peak = amp;
      }
    }
    peaks[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Math.max(0.04, Number((p / maxPeak).toFixed(3))));
}

/**
 * Generates realistic studio stereo impulse responses for Hall, Cavern, and Cathedral spaces.
 */
export function createImpulseResponse(
  ctx: BaseAudioContext,
  preset: ReverbPreset
): AudioBuffer | null {
  if (preset === 'off') return null;

  const configMap: Record<
    Exclude<ReverbPreset, 'off'>,
    {duration: number; decay: number; preDelay: number; damping: number}
  > = {
    hall: {duration: 2.2, decay: 2.6, preDelay: 0.018, damping: 0.32},
    cavern: {duration: 3.4, decay: 2.1, preDelay: 0.032, damping: 0.55},
    cathedral: {duration: 4.5, decay: 2.9, preDelay: 0.04, damping: 0.24},
  };

  const cfg = configMap[preset];
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * cfg.duration);
  const preDelaySamples = Math.floor(sampleRate * cfg.preDelay);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / (length - preDelaySamples);
      const env = Math.pow(1 - t, cfg.decay);
      const white = Math.random() * 2 - 1;
      // Progressive low-pass damping mimics acoustic air absorption
      const alpha = Math.max(0.08, 1 - cfg.damping * (0.4 + 0.6 * t));
      lp = lp + alpha * (white - lp);
      data[i] = lp * env * 0.65;
    }
  }
  return impulse;
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private irCache = new Map<ReverbPreset, AudioBuffer>();

  // Playback state
  private mode: 'studio' | 'ab' = 'studio';
  private isPlaying = false;
  private currentTime = 0;
  private duration = 0;
  private startedAtCtxTime = 0;
  private startOffset = 0;
  private masterVolume = 0.85;

  // Studio single-deck state
  private activeBuffer: AudioBuffer | null = null;
  private activeMix: MixSettings = {...DEFAULT_MIX_SETTINGS};
  private studioSource: AudioBufferSourceNode | null = null;
  private eqLowNode: BiquadFilterNode | null = null;
  private eqMidNode: BiquadFilterNode | null = null;
  private eqHighNode: BiquadFilterNode | null = null;
  private convolverNode: ConvolverNode | null = null;
  private dryGainNode: GainNode | null = null;
  private wetGainNode: GainNode | null = null;
  private bypassDryGain: GainNode | null = null;
  private processedBusGain: GainNode | null = null;
  private fadeGainNode: GainNode | null = null;

  // A/B synced dual-deck state
  private bufferA: AudioBuffer | null = null;
  private bufferB: AudioBuffer | null = null;
  private sourceA: AudioBufferSourceNode | null = null;
  private sourceB: AudioBufferSourceNode | null = null;
  private gainA: GainNode | null = null;
  private gainB: GainNode | null = null;
  private activeABSlot: ABSlot = 'A';

  // Shared master output & real-time stereo metering
  private masterGainNode: GainNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private meterBufferL = new Float32Array(256);
  private meterBufferR = new Float32Array(256);
  private onEndedCallback: (() => void) | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext})
          .webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGainNode = this.ctx.createGain();
      this.masterGainNode.gain.value = this.masterVolume;

      const splitter = this.ctx.createChannelSplitter(2);
      this.analyserL = this.ctx.createAnalyser();
      this.analyserR = this.ctx.createAnalyser();
      this.analyserL.fftSize = 512;
      this.analyserR.fftSize = 512;
      this.analyserL.smoothingTimeConstant = 0.72;
      this.analyserR.smoothingTimeConstant = 0.72;

      this.masterGainNode.connect(splitter);
      splitter.connect(this.analyserL, 0);
      splitter.connect(this.analyserR, 1);
      this.masterGainNode.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public async decodeTrack(trackId: string, blob: Blob): Promise<AudioBuffer> {
    const cached = this.bufferCache.get(trackId);
    if (cached) return cached;

    const ctx = this.ensureContext();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    // Keep the current track and a pair of comparison buffers.
    if (this.bufferCache.size >= 3) {
      const oldest = this.bufferCache.keys().next().value;
      if (oldest !== undefined) this.bufferCache.delete(oldest);
    }
    this.bufferCache.set(trackId, decoded);
    return decoded;
  }

  public setOnEnded(cb: (() => void) | null): void {
    this.onEndedCallback = cb;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGainNode && this.ctx) {
      this.masterGainNode.gain.setTargetAtTime(
        this.masterVolume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public loadStudioTrack(buffer: AudioBuffer, mix: MixSettings): void {
    this.stopSourcesOnly();
    this.mode = 'studio';
    this.activeBuffer = buffer;
    this.activeMix = {...mix};
    this.duration = buffer.duration;
    this.currentTime = mix.loopEnabled ? mix.loopStart : 0;
    this.isPlaying = false;
  }

  public loadABTracks(
    bufA: AudioBuffer | null,
    bufB: AudioBuffer | null,
    activeSlot: ABSlot
  ): void {
    this.stopSourcesOnly();
    this.mode = 'ab';
    this.bufferA = bufA;
    this.bufferB = bufB;
    this.activeABSlot = activeSlot;
    this.duration = Math.max(bufA?.duration ?? 0, bufB?.duration ?? 0);
    this.currentTime = 0;
    this.isPlaying = false;
  }

  public setABSlot(slot: ABSlot): void {
    this.activeABSlot = slot;
    if (this.mode !== 'ab' || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.gainA) {
      this.gainA.gain.setTargetAtTime(slot === 'A' ? 1 : 0, now, 0.015);
    }
    if (this.gainB) {
      this.gainB.gain.setTargetAtTime(slot === 'B' ? 1 : 0, now, 0.015);
    }
  }

  public updateMix(nextMix: MixSettings): void {
    const prevMix = this.activeMix;
    // Read the playhead using the previous clock before changing rate or bounds.
    const position = this.getCurrentTime();
    this.activeMix = {...nextMix};
    if (this.mode !== 'studio') return;
    const outsideLoop = nextMix.loopEnabled &&
      (position < nextMix.loopStart || position >= nextMix.loopEnd);
    if (outsideLoop) this.currentTime = nextMix.loopStart;
    if (!this.ctx || !this.isPlaying) return;

    const now = this.ctx.currentTime;
    const reverbPresetChanged = prevMix.reverbPreset !== nextMix.reverbPreset;
    // Rebuild scheduled fades and source timing when their inputs change.
    if (prevMix.playbackRate !== nextMix.playbackRate ||
        prevMix.bypassFx !== nextMix.bypassFx ||
        prevMix.fadeIn !== nextMix.fadeIn || prevMix.fadeOut !== nextMix.fadeOut ||
        prevMix.loopEnabled !== nextMix.loopEnabled ||
        prevMix.loopStart !== nextMix.loopStart || prevMix.loopEnd !== nextMix.loopEnd) {
      this.play(outsideLoop ? nextMix.loopStart : position);
      return;
    }

    if (this.eqLowNode) {
      this.eqLowNode.gain.setTargetAtTime(nextMix.eqLow, now, 0.02);
    }
    if (this.eqMidNode) {
      this.eqMidNode.gain.setTargetAtTime(nextMix.eqMid, now, 0.02);
    }
    if (this.eqHighNode) {
      this.eqHighNode.gain.setTargetAtTime(nextMix.eqHigh, now, 0.02);
    }

    if (reverbPresetChanged && this.convolverNode) {
      const ir = this.getCachedIR(nextMix.reverbPreset);
      if (ir) {
        this.convolverNode.buffer = ir;
      }
    }

    if (this.dryGainNode && this.wetGainNode) {
      const wet = nextMix.reverbPreset === 'off' ? 0 : nextMix.reverbWet;
      this.wetGainNode.gain.setTargetAtTime(wet, now, 0.03);
      this.dryGainNode.gain.setTargetAtTime(1 - wet * 0.45, now, 0.03);
    }

    if (this.bypassDryGain && this.processedBusGain) {
      this.bypassDryGain.gain.setTargetAtTime(nextMix.bypassFx ? 1 : 0, now, 0.015);
      this.processedBusGain.gain.setTargetAtTime(nextMix.bypassFx ? 0 : 1, now, 0.015);
    }
  }

  private getCachedIR(preset: ReverbPreset): AudioBuffer | null {
    if (preset === 'off' || !this.ctx) return null;
    let ir = this.irCache.get(preset);
    if (!ir) {
      const generated = createImpulseResponse(this.ctx, preset);
      if (generated) {
        this.irCache.set(preset, generated);
        ir = generated;
      }
    }
    return ir ?? null;
  }

  public play(fromTime?: number): void {
    const ctx = this.ensureContext();
    if (typeof fromTime === 'number') {
      this.currentTime = Math.max(0, Math.min(fromTime, Math.max(0, this.duration - 0.05)));
    }

    if (this.mode === 'studio') {
      this.startStudioPlayback(ctx);
    } else {
      this.startABPlayback(ctx);
    }
  }

  private startStudioPlayback(ctx: AudioContext): void {
    if (!this.activeBuffer || !this.masterGainNode) return;
    this.stopSourcesOnly();

    const buf = this.activeBuffer;
    const mix = this.activeMix;
    const effectiveLoopEnd =
      mix.loopEnd > mix.loopStart + 0.5
        ? Math.min(mix.loopEnd, buf.duration)
        : buf.duration;

    let offset = this.currentTime;
    if (mix.loopEnabled) {
      if (offset < mix.loopStart || offset >= effectiveLoopEnd) {
        offset = mix.loopStart;
      }
    } else if (offset >= buf.duration - 0.05) {
      offset = 0;
    }

    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.playbackRate.value = mix.bypassFx ? 1 : mix.playbackRate;
    source.loop = mix.loopEnabled;
    source.loopStart = Math.max(0, mix.loopStart);
    source.loopEnd = effectiveLoopEnd;

    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 120;
    eqLow.gain.value = mix.eqLow;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1200;
    eqMid.Q.value = 1.1;
    eqMid.gain.value = mix.eqMid;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 6500;
    eqHigh.gain.value = mix.eqHigh;

    const convolver = ctx.createConvolver();
    const ir = this.getCachedIR(mix.reverbPreset === 'off' ? 'hall' : mix.reverbPreset);
    if (ir) convolver.buffer = ir;

    const wet = mix.reverbPreset === 'off' ? 0 : mix.reverbWet;
    const dryGain = ctx.createGain();
    dryGain.gain.value = 1 - wet * 0.45;
    const wetGain = ctx.createGain();
    wetGain.gain.value = wet;

    const processedBus = ctx.createGain();
    processedBus.gain.value = mix.bypassFx ? 0 : 1;

    const bypassBus = ctx.createGain();
    bypassBus.gain.value = mix.bypassFx ? 1 : 0;

    const fadeGain = ctx.createGain();
    const now = ctx.currentTime;

    // Apply live fade-in / fade-out envelope when not bypassed
    const fadeIn = Math.min(mix.fadeIn, buf.duration * 0.45);
    const fadeOut = Math.min(mix.fadeOut, buf.duration * 0.45);
    if (!mix.bypassFx && !mix.loopEnabled && fadeIn > 0 && offset < fadeIn) {
      const remainingFadeIn = (fadeIn - offset) / mix.playbackRate;
      const startGain = Math.max(0.001, offset / fadeIn);
      fadeGain.gain.setValueAtTime(startGain, now);
      fadeGain.gain.linearRampToValueAtTime(1, now + remainingFadeIn);
    } else {
      fadeGain.gain.setValueAtTime(1, now);
    }

    if (!mix.bypassFx && !mix.loopEnabled && fadeOut > 0) {
      const fadeOutStartTrack = Math.max(offset, buf.duration - fadeOut);
      const delayUntilFade = (fadeOutStartTrack - offset) / mix.playbackRate;
      const fadeDur = (buf.duration - fadeOutStartTrack) / mix.playbackRate;
      if (fadeDur > 0.02) {
        fadeGain.gain.setValueAtTime(Math.min(1, (buf.duration - offset) / fadeOut), now + delayUntilFade);
        fadeGain.gain.linearRampToValueAtTime(0.001, now + delayUntilFade + fadeDur);
      }
    }

    // Wire FX graph
    source.connect(eqLow);
    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);

    eqHigh.connect(dryGain);
    eqHigh.connect(convolver);
    convolver.connect(wetGain);

    dryGain.connect(processedBus);
    wetGain.connect(processedBus);

    source.connect(bypassBus);

    processedBus.connect(fadeGain);
    bypassBus.connect(fadeGain);
    fadeGain.connect(this.masterGainNode);

    this.studioSource = source;
    this.eqLowNode = eqLow;
    this.eqMidNode = eqMid;
    this.eqHighNode = eqHigh;
    this.convolverNode = convolver;
    this.dryGainNode = dryGain;
    this.wetGainNode = wetGain;
    this.processedBusGain = processedBus;
    this.bypassDryGain = bypassBus;
    this.fadeGainNode = fadeGain;

    this.startOffset = offset;
    this.startedAtCtxTime = now;
    this.isPlaying = true;

    source.onended = () => {
      if (this.studioSource === source && this.isPlaying && !mix.loopEnabled) {
        this.isPlaying = false;
        this.currentTime = 0;
        this.onEndedCallback?.();
      }
    };

    source.start(now, offset);
  }

  private startABPlayback(ctx: AudioContext): void {
    if ((!this.bufferA && !this.bufferB) || !this.masterGainNode) return;
    this.stopSourcesOnly();

    const now = ctx.currentTime;
    const offset =
      this.currentTime >= this.duration - 0.05 ? 0 : this.currentTime;

    if (this.bufferA && offset < this.bufferA.duration) {
      const srcA = ctx.createBufferSource();
      srcA.buffer = this.bufferA;
      const gA = ctx.createGain();
      gA.gain.value = this.activeABSlot === 'A' ? 1 : 0;
      srcA.connect(gA);
      gA.connect(this.masterGainNode);
      srcA.start(now, offset);
      this.sourceA = srcA;
      this.gainA = gA;
    }

    if (this.bufferB && offset < this.bufferB.duration) {
      const srcB = ctx.createBufferSource();
      srcB.buffer = this.bufferB;
      const gB = ctx.createGain();
      gB.gain.value = this.activeABSlot === 'B' ? 1 : 0;
      srcB.connect(gB);
      gB.connect(this.masterGainNode);
      srcB.start(now, offset);
      this.sourceB = srcB;
      this.gainB = gB;
    }

    const longestSrc =
      (this.bufferA?.duration ?? 0) >= (this.bufferB?.duration ?? 0)
        ? this.sourceA
        : this.sourceB;
    if (longestSrc) {
      longestSrc.onended = () => {
        if (this.isPlaying) {
          this.isPlaying = false;
          this.currentTime = 0;
          this.onEndedCallback?.();
        }
      };
    }

    this.startOffset = offset;
    this.startedAtCtxTime = now;
    this.isPlaying = true;
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.currentTime = this.getCurrentTime();
    this.stopSourcesOnly();
    this.isPlaying = false;
  }

  public stop(): void {
    this.stopSourcesOnly();
    this.isPlaying = false;
    this.currentTime =
      this.mode === 'studio' && this.activeMix.loopEnabled
        ? this.activeMix.loopStart
        : 0;
  }

  public seek(seconds: number): void {
    const clamped = Math.max(0, Math.min(seconds, Math.max(0, this.duration - 0.01)));
    if (this.mode === 'studio' && this.activeMix.loopEnabled &&
        (clamped < this.activeMix.loopStart || clamped >= this.activeMix.loopEnd)) {
      seconds = this.activeMix.loopStart;
    } else seconds = clamped;
    this.currentTime = seconds;
    if (this.isPlaying) {
      this.play(seconds);
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getDuration(): number {
    return this.duration;
  }

  public getCurrentTime(): number {
    if (!this.isPlaying || !this.ctx) return this.currentTime;
    const rate = this.mode === 'studio' && !this.activeMix.bypassFx ? this.activeMix.playbackRate : 1;
    const elapsed = (this.ctx.currentTime - this.startedAtCtxTime) * rate;
    let pos = this.startOffset + elapsed;

    if (this.mode === 'studio' && this.activeMix.loopEnabled && this.activeBuffer) {
      const start = Math.max(0, this.activeMix.loopStart);
      const end =
        this.activeMix.loopEnd > start + 0.5
          ? Math.min(this.activeMix.loopEnd, this.activeBuffer.duration)
          : this.activeBuffer.duration;
      const span = end - start;
      if (pos >= start) {
        pos = start + ((pos - start) % span);
      }
    } else {
      pos = Math.min(pos, this.duration);
    }
    return pos;
  }

  public getStereoLevels(): {left: number; right: number} {
    if (!this.isPlaying || !this.analyserL || !this.analyserR) {
      return {left: 0, right: 0};
    }
    this.analyserL.getFloatTimeDomainData(this.meterBufferL);
    this.analyserR.getFloatTimeDomainData(this.meterBufferR);

    let sumL = 0;
    let sumR = 0;
    for (let i = 0; i < this.meterBufferL.length; i++) {
      sumL += this.meterBufferL[i] * this.meterBufferL[i];
      sumR += this.meterBufferR[i] * this.meterBufferR[i];
    }
    const rmsL = Math.sqrt(sumL / this.meterBufferL.length);
    const rmsR = Math.sqrt(sumR / this.meterBufferR.length);
    return {
      left: Math.min(1, rmsL * 2.6),
      right: Math.min(1, rmsR * 2.6),
    };
  }

  private stopSourcesOnly(): void {
    const safeStop = (node: AudioBufferSourceNode | null) => {
      if (!node) return;
      try {
        node.onended = null;
        node.stop();
        node.disconnect();
      } catch {
        // already stopped
      }
    };
    safeStop(this.studioSource);
    safeStop(this.sourceA);
    safeStop(this.sourceB);
    this.fadeGainNode?.disconnect();
    this.gainA?.disconnect();
    this.gainB?.disconnect();
    this.studioSource = null;
    this.sourceA = null;
    this.sourceB = null;
  }
}

/**
 * OfflineAudioContext renderer that bakes EQ, Reverb, Fade In/Out, Speed, and Loop Trim into 16-bit PCM Stereo WAV.
 */
export async function renderProcessedWav(
  sourceBuffer: AudioBuffer,
  mix: MixSettings
): Promise<Blob> {
  const sampleRate = sourceBuffer.sampleRate;
  const trimStart = mix.loopEnabled ? Math.max(0, mix.loopStart) : 0;
  const trimEnd =
    mix.loopEnabled && mix.loopEnd > trimStart + 0.5
      ? Math.min(mix.loopEnd, sourceBuffer.duration)
      : sourceBuffer.duration;

  const sourceSpan = trimEnd - trimStart;
  const playbackRate = mix.bypassFx ? 1.0 : mix.playbackRate;
  const reverbTail = !mix.bypassFx && mix.reverbPreset !== 'off' && mix.reverbWet > 0 && !mix.loopEnabled ? 1.2 : 0;
  const outputSeconds = sourceSpan / playbackRate + reverbTail;
  const frameCount = Math.ceil(outputSeconds * sampleRate);

  const offline = new OfflineAudioContext(2, frameCount, sampleRate);
  const src = offline.createBufferSource();
  src.buffer = sourceBuffer;
  src.playbackRate.value = playbackRate;

  const fadeGain = offline.createGain();
  const effectiveDur = sourceSpan / playbackRate;

  if (!mix.bypassFx) {
    const eqLow = offline.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 120;
    eqLow.gain.value = mix.eqLow;

    const eqMid = offline.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1200;
    eqMid.Q.value = 1.1;
    eqMid.gain.value = mix.eqMid;

    const eqHigh = offline.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 6500;
    eqHigh.gain.value = mix.eqHigh;

    src.connect(eqLow);
    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);

    const ir = createImpulseResponse(offline, mix.reverbPreset);
    if (ir && mix.reverbPreset !== 'off') {
      const convolver = offline.createConvolver();
      convolver.buffer = ir;
      const dryGain = offline.createGain();
      const wetGain = offline.createGain();
      dryGain.gain.value = 1 - mix.reverbWet * 0.45;
      wetGain.gain.value = mix.reverbWet;

      eqHigh.connect(dryGain);
      eqHigh.connect(convolver);
      convolver.connect(wetGain);
      dryGain.connect(fadeGain);
      wetGain.connect(fadeGain);
    } else {
      eqHigh.connect(fadeGain);
    }

    const fadeInDur = Math.min(mix.fadeIn / playbackRate, effectiveDur * 0.45);
    const fadeOutDur = Math.min(mix.fadeOut / playbackRate, effectiveDur * 0.45);

    if (!mix.loopEnabled && fadeInDur > 0.01) {
      fadeGain.gain.setValueAtTime(0.0001, 0);
      fadeGain.gain.linearRampToValueAtTime(1, fadeInDur);
    } else {
      fadeGain.gain.setValueAtTime(1, 0);
    }

    if (!mix.loopEnabled && fadeOutDur > 0.01) {
      const fadeOutStart = Math.max(fadeInDur, effectiveDur - fadeOutDur);
      fadeGain.gain.setValueAtTime(1, fadeOutStart);
      fadeGain.gain.linearRampToValueAtTime(0.0001, effectiveDur);
    }
  } else {
    src.connect(fadeGain);
  }

  fadeGain.connect(offline.destination);
  src.start(0, trimStart, sourceSpan);

  const rendered = await offline.startRendering();
  return encodeAudioBufferToWav(rendered);
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataLength = buffer.length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  const left = buffer.getChannelData(0);
  const right = numChannels > 1 ? buffer.getChannelData(1) : left;

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    const sL = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const sR = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], {type: 'audio/wav'});
}

/**
 * Decodes any browser-supported audio Blob (MP3/WAV/M4A/OGG), optionally slices
 * [startSec, endSec] (capped at maxSec), resamples to 44.1kHz stereo WAV, and
 * returns base64 for Audio-to-Audio remixing.
 */
export async function sliceAudioBlobToWavBase64(
  blob: Blob,
  startSec = 0,
  endSec = 0,
  maxSec = 47
): Promise<{base64: string; durationSeconds: number}> {
  const arrayBuf = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext})
      .webkitAudioContext;
  const decodeCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const trimStart = Math.max(0, Math.min(startSec, Math.max(0, decoded.duration - 0.5)));
  const rawEnd =
    endSec > trimStart ? Math.min(endSec, decoded.duration) : decoded.duration;
  const span = Math.max(1, Math.min(maxSec, rawEnd - trimStart));

  const targetSr = 44100;
  const offline = new OfflineAudioContext(2, Math.ceil(span * targetSr), targetSr);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0, trimStart, span);

  const rendered = await offline.startRendering();
  const wavBlob = encodeAudioBufferToWav(rendered);

  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = String(reader.result || '');
      resolve(str.includes(',') ? str.split(',')[1] : str);
    };
    reader.onerror = () => reject(new Error('参考音频编码失败'));
    reader.readAsDataURL(wavBlob);
  });

  return {base64, durationSeconds: Number(span.toFixed(2))};
}

export const studioAudioEngine = new StudioAudioEngine();
