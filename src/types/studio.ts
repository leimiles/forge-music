export type VocalMode = 'instrumental' | 'choir' | 'theme_vocal';

export type ReverbPreset = 'off' | 'hall' | 'cavern' | 'cathedral';

export type WorkspaceTab = 'studio' | 'compare' | 'library';

export type ABSlot = 'A' | 'B';

export interface CompositionParams {
  title: string;
  genre: string;
  scene: string;
  mood: string;
  energy: number; // 0 - 100
  bpm: number; // 60 - 180
  musicalKey: string;
  instruments: string[];
  vocalMode: VocalMode;
  structure: string[];
  customPrompt: string;
  conceptImageUrl?: string;
  durationSeconds?: number; // 15 - 120 seconds (MusicGen)
}

export interface BackendHealth {
  ok: boolean;
  hasApiKey?: boolean;
  engine?: string;
  model?: string;
  nativeMaxSeconds?: number;
  supportsAudioToAudio?: boolean;
  asyncJobs?: boolean;
  gpu?: string;
  vramGb?: number;
  modelLoaded?: boolean;
  dataDir?: string | null;
}

export interface MixSettings {
  eqLow: number; // -12 to +12 dB (120Hz shelf)
  eqMid: number; // -12 to +12 dB (1.2kHz peaking)
  eqHigh: number; // -12 to +12 dB (6.5kHz shelf)
  reverbPreset: ReverbPreset;
  reverbWet: number; // 0 to 1
  fadeIn: number; // 0 to 10 seconds
  fadeOut: number; // 0 to 12 seconds
  playbackRate: number; // 0.75 to 1.35
  loopEnabled: boolean;
  loopStart: number; // seconds
  loopEnd: number; // seconds (0 means full duration)
  bypassFx: boolean;
}

export interface TrackRecord {
  id: string;
  title: string;
  createdAt: number;
  duration: number;
  mimeType: string;
  audioBlob: Blob;
  peaks: number[];
  params: CompositionParams;
  resolvedPrompt: string;
  lyrics?: string;
  mix: MixSettings;
  parentId?: string;
  variationLabel?: string;
  sourceType: 'ai' | 'variation' | 'imported';
  favorite: boolean;
}

export interface ScenePreset {
  id: string;
  name: string;
  summary: string;
  conceptImageUrl?: string;
  params: CompositionParams;
}

export interface VariationPreset {
  id: string;
  label: string;
  description: string;
  bpmDelta: number;
  energyTarget: number;
  directive: string;
}

export const DEFAULT_MIX_SETTINGS: MixSettings = {
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  reverbPreset: 'off',
  reverbWet: 0.28,
  fadeIn: 0,
  fadeOut: 0,
  playbackRate: 1.0,
  loopEnabled: false,
  loopStart: 0,
  loopEnd: 0,
  bypassFx: false,
};
