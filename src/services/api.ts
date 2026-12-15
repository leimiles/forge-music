import {BackendHealth, CompositionParams, VocalMode} from '../types/studio';

export async function fetchBackendHealth(): Promise<BackendHealth | null> {
  try {
    const res = await fetch('/api/health', {signal: AbortSignal.timeout(6000), cache: 'no-store'});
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

async function musicRequest(endpoint: string, payload: unknown, signal?: AbortSignal) {
  const response = await fetch('/api/music/' + endpoint, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
    signal,
  }).catch(() => {
    throw new Error(signal?.aborted ? '已停止等待，服务器可能仍在处理任务。' : '无法连接生成服务，请检查网络或重新连接。');
  });
  const data = await response.json().catch(() => {
    throw new Error(response.status === 413 ? '上传文件过大，请缩小文件后重试。' : '服务未响应，请确认后端正在运行，重新连接后再试。');
  });
  if (!response.ok) {
    const message = data.error || data.detail;
    throw new Error(typeof message === 'string' ? message : '参数无效，请检查作曲设置后重试。');
  }
  return data;
}

export async function analyzeConceptImage(
  imageBase64: string,
  imageMimeType: string,
  signal?: AbortSignal,
  templateGenre?: string
): Promise<AnalyzedConceptParams> {
  const data = await musicRequest('analyze-image', {imageBase64, imageMimeType, templateGenre}, signal);
  return {
    ...(data.analysis as AnalyzedConceptParams),
    analyzer: data.analyzer,
  };
}

export async function generateFullTrack(
  params: CompositionParams,
  imagePayload?: {base64: string; mimeType: string},
  referenceAudio?: {base64: string; strength: number},
  signal?: AbortSignal
): Promise<GeneratedAudioResult> {
  return audioResult(await musicRequest('generate', {
    ...params,
    durationSeconds: params.durationSeconds ?? 30,
    imageBase64: imagePayload?.base64,
    imageMimeType: imagePayload?.mimeType,
    referenceAudioBase64: referenceAudio?.base64,
    audioStrength: referenceAudio?.strength,
  }, signal));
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
}, signal?: AbortSignal): Promise<GeneratedAudioResult> {
  return audioResult(await musicRequest('variation', payload, signal));
}

function audioResult(data: {
  audioDataUrl: string;
  mimeType?: string;
  lyrics?: string;
  resolvedPrompt?: string;
}): GeneratedAudioResult {
  if (!data.audioDataUrl?.startsWith('data:audio/')) {
    throw new Error('服务没有返回有效音频，请重新生成。');
  }
  return {
    audioBlob: dataUrlToBlob(data.audioDataUrl, data.mimeType),
    mimeType: data.mimeType || 'audio/mpeg',
    lyrics: data.lyrics || '',
    resolvedPrompt: data.resolvedPrompt || '',
  };
}
