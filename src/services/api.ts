import {BackendHealth, CompositionParams, VocalMode} from '../types/studio';

export async function fetchBackendHealth(): Promise<BackendHealth | null> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return null;
    return (await res.json()) as BackendHealth;
  } catch {
    return null;
  }
}

export interface AnalyzedConceptParams {
  title: string;
  genre: string;
  scene: string;
  mood: string;
  energy: number;
  bpm: number;
  musicalKey: string;
  instruments: string[];
  vocalMode: VocalMode;
  customPrompt: string;
  analyzer?: string;
}

export interface GeneratedAudioResult {
  audioBlob: Blob;
  mimeType: string;
  lyrics: string;
  resolvedPrompt: string;
}

export async function urlOrFileToBase64(
  input: File | string
): Promise<{base64: string; mimeType: string; previewUrl: string}> {
  if (typeof input === 'string') {
    const response = await fetch(input);
    if (!response.ok) {
      throw new Error('读取概念图失败，请重试。');
    }
    const blob = await response.blob();
    const dataUrl = await blobToDataUrl(blob);
    const [header, base64] = dataUrl.split(',');
    const mimeMatch = header.match(/data:([^;]+);base64/);
    return {
      base64,
      mimeType: mimeMatch?.[1] || blob.type || 'image/jpeg',
      previewUrl: input,
    };
  }

  const dataUrl = await blobToDataUrl(input);
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);base64/);
  return {
    base64,
    mimeType: mimeMatch?.[1] || input.type || 'image/jpeg',
    previewUrl: dataUrl,
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackMime = 'audio/mpeg'): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mimeType = mimeMatch?.[1] || fallbackMime;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], {type: mimeType});
}

export async function analyzeConceptImage(
  imageBase64: string,
  imageMimeType: string
): Promise<AnalyzedConceptParams> {
  const res = await fetch('/api/music/analyze-image', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({imageBase64, imageMimeType}),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.detail || '概念图氛围解析失败');
  }
  return {
    ...(data.analysis as AnalyzedConceptParams),
    analyzer: data.analyzer,
  };
}

export async function generateFullTrack(
  params: CompositionParams,
  imagePayload?: {base64: string; mimeType: string},
  referenceAudio?: {base64: string; strength: number}
): Promise<GeneratedAudioResult> {
  const res = await fetch('/api/music/generate', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      ...params,
      durationSeconds: params.durationSeconds ?? 30,
      imageBase64: imagePayload?.base64,
      imageMimeType: imagePayload?.mimeType,
      referenceAudioBase64: referenceAudio?.base64,
      audioStrength: referenceAudio?.strength,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.detail || '配乐生成失败');
  }

  return {
    audioBlob: dataUrlToBlob(data.audioDataUrl, data.mimeType),
    mimeType: data.mimeType || 'audio/mpeg',
    lyrics: data.lyrics || '',
    resolvedPrompt: data.resolvedPrompt || '',
  };
}

export async function generateThemeVariation(payload: {
  originalParams: CompositionParams;
  originalPrompt: string;
  variationType: string;
  variationDirection: string;
  targetBpm: number;
  targetEnergy: number;
  durationSeconds?: number;
  referenceAudioBase64?: string;
  audioStrength?: number;
}): Promise<GeneratedAudioResult> {
  const res = await fetch('/api/music/variation', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.detail || 'AI 主题变奏生成失败');
  }

  return {
    audioBlob: dataUrlToBlob(data.audioDataUrl, data.mimeType),
    mimeType: data.mimeType || 'audio/mpeg',
    lyrics: data.lyrics || '',
    resolvedPrompt: data.resolvedPrompt || '',
  };
}
