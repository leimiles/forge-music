import React, {useRef, useState} from 'react';
import {
  AudioLines,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
  X,
  Wand2,
} from 'lucide-react';
import {
  GAME_GENRES,
  INSTRUMENT_PALETTE,
  MOOD_OPTIONS,
  MUSICAL_KEYS,
  SCENE_PRESETS,
  STRUCTURE_PRESETS,
  VOCAL_MODE_OPTIONS,
} from '../data/presets';
import {BackendHealth, CompositionParams, ScenePreset} from '../types/studio';

interface ComposerSidebarProps {
  busy: boolean;
  online: boolean;
  params: CompositionParams;
  onChangeParams: (next: CompositionParams) => void;
  conceptImageFile: File | null;
  conceptImagePreview: string | null;
  onSelectConceptFile: (file: File | null, previewUrl: string | null) => void;
  onAnalyzeConceptImage: () => Promise<void>;
  onGenerate: () => Promise<void>;
  isAnalyzingImage: boolean;
  isGenerating: boolean;
  onImportLocalAudio: (file: File) => Promise<void>;
  backendHealth?: BackendHealth | null;
  referenceAudioFile: File | null;
  referenceAudioUrl: string | null;
  referenceAudioStrength: number;
  onSelectReferenceAudio: (file: File | null, previewUrl: string | null) => void;
  onChangeReferenceStrength: (strength: number) => void;
}

export function ComposerSidebar({
  params,
  onChangeParams, busy, online,
  conceptImagePreview,
  onSelectConceptFile,
  onAnalyzeConceptImage,
  onGenerate,
  isAnalyzingImage,
  isGenerating,
  onImportLocalAudio,
  backendHealth,
  referenceAudioFile,
  referenceAudioUrl,
  referenceAudioStrength,
  onSelectReferenceAudio,
  onChangeReferenceStrength,
}: ComposerSidebarProps) {
  const isStableAudio = backendHealth?.engine === 'stable-audio';
  const supportsA2A = backendHealth?.supportsAudioToAudio ?? isStableAudio;
  const nativeMaxSec = backendHealth?.nativeMaxSeconds ?? (isStableAudio ? 47 : 30);
  const engineLabel = isStableAudio ? 'Stable Audio' : backendHealth?.engine ? 'MusicGen' : 'AI';
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const refAudioInputRef = useRef<HTMLInputElement>(null);
  const [imgError, setImgError] = useState(false);

  const sampleConceptPresets = SCENE_PRESETS.filter((p) => p.conceptImageUrl);

  const applyPreset = (preset: ScenePreset) => {
    onChangeParams({...preset.params});
    if (preset.conceptImageUrl) {
      setImgError(false);
      onSelectConceptFile(null, preset.conceptImageUrl);
    } else {
      onSelectConceptFile(null, null);
    }
  };

  const toggleInstrument = (inst: string) => {
    const exists = params.instruments.includes(inst);
    const next = exists
      ? params.instruments.filter((item) => item !== inst)
      : [...params.instruments, inst];
    onChangeParams({...params, instruments: next});
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImgError(false);
    const objectUrl = URL.createObjectURL(file);
    onSelectConceptFile(file, objectUrl);
    onChangeParams({...params, conceptImageUrl: objectUrl});
    e.target.value = '';
  };

  const handleLocalAudioChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await onImportLocalAudio(file);
    e.target.value = '';
  };

  const handleReferenceAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (referenceAudioUrl) {
      URL.revokeObjectURL(referenceAudioUrl);
    }
    const url = URL.createObjectURL(file);
    onSelectReferenceAudio(file, url);
    e.target.value = '';
  };

  const refKeepPct = Math.round((1 - referenceAudioStrength) * 100);
  const refStrengthLabel =
    referenceAudioStrength <= 0.4
      ? `参考权重 ${refKeepPct}% · 轻度微调`
      : referenceAudioStrength <= 0.65
        ? `参考权重 ${refKeepPct}% · 同骨重编`
        : `参考权重 ${refKeepPct}% · 创意重构`;

  const activeStructureId =
    STRUCTURE_PRESETS.find(
      (s) => s.stages.join('|') === params.structure.join('|')
    )?.id ?? STRUCTURE_PRESETS[0].id;

  return (
    <aside className="w-full md:w-[316px] xl:w-[360px] shrink-0 bg-[#13171D] border-b md:border-b-0 md:border-r border-[#262E3B] flex flex-col md:min-h-0">
      <div inert={busy} className="md:flex-1 md:overflow-y-auto divide-y divide-[#262E3B]">
        {/* Section 1: Game Scene Presets */}
        <section className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#D1D8E3]">
              游戏场景模板
            </h2>
            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              className="text-xs text-[#2EC4B6] hover:text-[#43D9CB] transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3 h-3" />
              导入本地音频
            </button>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*"
              onChange={handleLocalAudioChange}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            {SCENE_PRESETS.map((preset) => {
              const selected =
                params.genre === preset.params.genre &&
                params.scene === preset.params.scene;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected} onClick={() => applyPreset(preset)}
                  className={`w-full text-left px-3 py-2 rounded-md border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1A2029] border-[#E5A024] text-[#F8FAFC]'
                      : 'bg-[#0E1116] border-[#262E3B] text-[#C8D0DC] hover:border-[#3A4659]'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">
                    {preset.name}
                  </div>
                  <div className="text-[11px] text-[#8B95A5] font-mono tabular-nums mt-0.5 truncate">
                    {preset.summary}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 2: Multimodal Concept Art Reference */}
        <section className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#D1D8E3]">
              概念图参考（以图生乐）
            </h2>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="text-xs text-[#E5A024] hover:text-[#F4B942] transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              上传原画
            </button>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
          </div>

          {conceptImagePreview ? (
            <div className="space-y-2.5">
              <div className="relative aspect-video rounded-md overflow-hidden border border-[#262E3B] bg-[#0B0D10]">
                {!imgError ? (
                  <img
                    src={conceptImagePreview}
                    alt="游戏场景概念图参考"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[#8B95A5] text-xs gap-1.5 bg-gradient-to-br from-[#13171D] to-[#0B0D10]">
                    <ImageIcon className="w-5 h-5" />
                    <span>图片无法加载，请换一张图片</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSelectConceptFile(null, null);
                    onChangeParams({...params, conceptImageUrl: undefined});
                  }}
                  aria-label="移除概念图"
                  className="absolute top-2 right-2 p-1 rounded bg-[#0B0D10]/85 text-[#E6EAF0] hover:text-[#EF4444] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                disabled={!online || busy || imgError}
                onClick={onAnalyzeConceptImage}
                className="w-full py-2 px-3 rounded-md text-xs font-medium bg-[#1A2029] border border-[#262E3B] hover:border-[#E5A024] text-[#E6EAF0] transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isAnalyzingImage ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5A024]" />
                    正在解析画面氛围与配器...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3.5 h-3.5 text-[#E5A024]" />
                    解析画面并更新作曲参数
                  </>
                )}
              </button>
              <p className="text-xs text-slate-400">先解析图片，再检查生成的参数。作曲时使用这些参数。</p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-[#8B95A5] leading-relaxed">
                上传概念图后点击解析，或选择示例图载入对应模板。
              </p>
              <div className="grid grid-cols-3 gap-2">
                {sampleConceptPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="group relative aspect-video rounded overflow-hidden border border-[#262E3B] hover:border-[#E5A024] transition-colors cursor-pointer bg-[#0B0D10]"
                    title={`载入 ${preset.name}`}
                  >
                    <img
                      src={preset.conceptImageUrl}
                      alt={preset.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Section 2.5: Reference Audio (Audio-to-Audio) */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#D1D8E3] inline-flex items-center gap-1.5">
              <AudioLines className="w-3.5 h-3.5 text-[#2EC4B6]" />
              参考音频（以曲生乐 · 可选）
            </h2>
            <button
              type="button"
              disabled={!supportsA2A}
              onClick={() => refAudioInputRef.current?.click()}
              className="text-xs text-[#2EC4B6] hover:text-[#43D9CB] transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3 h-3" />
              {referenceAudioFile ? '更换参考曲' : '上传参考曲'}
            </button>
            <input
              ref={refAudioInputRef}
              type="file"
              accept="audio/*"
              onChange={handleReferenceAudioUpload}
              className="hidden"
            />
          </div>

          {referenceAudioFile && referenceAudioUrl ? (
            <div className="p-2.5 rounded-md bg-[#0B0D10] border border-[#2EC4B6]/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#E6EAF0] truncate font-medium">
                  {referenceAudioFile.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(referenceAudioUrl);
                    onSelectReferenceAudio(null, null);
                  }}
                  aria-label="移除参考音频"
                  className="text-[#8B95A5] hover:text-[#F8FAFC] cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <audio
                controls
                src={referenceAudioUrl}
                className="w-full h-7 opacity-90"
              />
              <div className="space-y-1 pt-0.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-[#8B95A5]">贴近原曲 ↔ 大幅重编</span>
                  <span className="font-mono text-[#E5A024]">
                    {refStrengthLabel}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={0.85}
                  step={0.05}
                  aria-label="参考曲重编强度" value={referenceAudioStrength}
                  onChange={(e) =>
                    onChangeReferenceStrength(Number(e.target.value))
                  }
                  className="w-full studio-slider"
                />
              </div>
              {!supportsA2A && (
                <p className="text-[10px] text-[#F59E0B] leading-relaxed">
                  提示：当前引擎不支持音频重绘，请在 Colab ② 切换为 Stable Audio Open 1.0。
                </p>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-[#6B7688] leading-relaxed">
              {supportsA2A ? '上传 MP3 / WAV 作为底稿，最多使用前 47 秒。' : '切换至 Stable Audio Open 后可使用参考音频。'}
            </p>
          )}
        </section>

        {/* Section 3: Core Musical Parameters */}
        <section className="p-4 space-y-3.5">
          <h2 className="text-xs font-semibold text-[#D1D8E3]">
            曲目规格与情绪参数
          </h2>

          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="track-title-input"
                className="block text-[11px] text-[#8B95A5] mb-1"
              >
                曲目名称
              </label>
              <input
                id="track-title-input"
                type="text"
                value={params.title}
                onChange={(e) =>
                  onChangeParams({...params, title: e.target.value})
                }
                placeholder="例如：灰烬王座的挽歌"
                className="w-full px-3 py-2 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] placeholder-[#5B6678] focus:outline-none focus:border-[#E5A024]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="genre-select"
                  className="block text-[11px] text-[#8B95A5] mb-1"
                >
                  游戏题材
                </label>
                <select
                  id="genre-select"
                  value={params.genre}
                  onChange={(e) =>
                    onChangeParams({...params, genre: e.target.value})
                  }
                  className="w-full px-2.5 py-2 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] focus:outline-none focus:border-[#E5A024]"
                >
                  {GAME_GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="mood-select"
                  className="block text-[11px] text-[#8B95A5] mb-1"
                >
                  情绪主调
                </label>
                <select
                  id="mood-select"
                  value={params.mood}
                  onChange={(e) =>
                    onChangeParams({...params, mood: e.target.value})
                  }
                  className="w-full px-2.5 py-2 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] focus:outline-none focus:border-[#E5A024]"
                >
                  {MOOD_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="scene-input"
                className="block text-[11px] text-[#8B95A5] mb-1"
              >
                场景定位
              </label>
              <input
                id="scene-input"
                type="text"
                value={params.scene}
                onChange={(e) =>
                  onChangeParams({...params, scene: e.target.value})
                }
                placeholder="如：雷暴夜古堡 Boss 战、主城黄昏过场"
                className="w-full px-3 py-2 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] placeholder-[#5B6678] focus:outline-none focus:border-[#E5A024]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="key-select"
                  className="block text-[11px] text-[#8B95A5] mb-1"
                >
                  调性 (Key)
                </label>
                <select
                  id="key-select"
                  value={params.musicalKey}
                  onChange={(e) =>
                    onChangeParams({...params, musicalKey: e.target.value})
                  }
                  className="w-full px-2.5 py-2 text-xs font-mono rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] focus:outline-none focus:border-[#E5A024]"
                >
                  {MUSICAL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-[#8B95A5]">速度 (BPM)</span>
                  <span className="font-mono tabular-nums text-[#E5A024] font-medium">
                    {params.bpm}
                  </span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={180}
                  step={1}
                  aria-label="作曲速度" value={params.bpm}
                  onChange={(e) =>
                    onChangeParams({...params, bpm: Number(e.target.value)})
                  }
                  className="w-full studio-slider mt-1.5"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#8B95A5]">能量与张力强度</span>
                <span className="font-mono tabular-nums text-[#E6EAF0]">
                  {params.energy} / 100
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={1}
                aria-label="能量与张力" value={params.energy}
                onChange={(e) =>
                  onChangeParams({...params, energy: Number(e.target.value)})
                }
                className="w-full studio-slider"
              />
            </div>
          </div>
        </section>

        {/* Section 4: Narrative Structure & Duration */}
        <section className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#D1D8E3]">
              曲目叙事结构与时长
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-[#E5A024]">
              {params.durationSeconds ?? 30}s
            </span>
          </div>

          <div className="grid grid-cols-6 gap-1 p-1 rounded-md bg-[#0B0D10] border border-[#262E3B]">
            {[15, 30, 45, 60, 90, 120].map((sec) => {
              const active = (params.durationSeconds ?? 30) === sec;
              return (
                <button
                  key={sec} aria-pressed={active}
                  type="button"
                  onClick={() =>
                    onChangeParams({...params, durationSeconds: sec})
                  }
                  className={`py-1.5 text-[11px] font-mono tabular-nums rounded transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#E5A024]/20 text-[#F4B942] font-semibold'
                      : 'text-[#8B95A5] hover:text-[#D1D8E3]'
                  }`}
                >
                  {sec}s
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-[#6B7688] leading-relaxed">
            {!online ? '本地模式可调整参数、导入和编辑音频。' : !backendHealth?.engine ? '时长为生成目标，实际长度由模型决定。' : (params.durationSeconds ?? 30) <= nativeMaxSec
              ? `${engineLabel} 单段原生直出（${nativeMaxSec}s 内最快、连贯度最高）`
              : '多段叙事自动拼接与等功率交叉淡化（耗时较长）'}
          </p>

          <select
            aria-label="选择完整曲目叙事结构"
            value={activeStructureId}
            onChange={(e) => {
              const found = STRUCTURE_PRESETS.find(
                (s) => s.id === e.target.value
              );
              if (found) {
                onChangeParams({...params, structure: [...found.stages]});
              }
            }}
            className="w-full px-2.5 py-2 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] focus:outline-none focus:border-[#E5A024]"
          >
            {STRUCTURE_PRESETS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[#8B95A5] leading-relaxed">
            {params.structure.join('  →  ')}
          </p>
        </section>

        {/* Section 5: Instrumentation & Vocal Mode */}
        <section className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#D1D8E3]">
              配器编排
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-[#8B95A5]">
              已选 {params.instruments.length} 项
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {INSTRUMENT_PALETTE.map((inst) => {
              const active = params.instruments.includes(inst);
              return (
                <button
                  key={inst} aria-pressed={active}
                  type="button"
                  onClick={() => toggleInstrument(inst)}
                  className={`px-2.5 py-1.5 text-[11px] rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#E5A024]/15 border-[#E5A024] text-[#F4B942] font-medium'
                      : 'bg-[#0B0D10] border-[#262E3B] text-[#9AA4B2] hover:text-[#E6EAF0] hover:border-[#3A4659]'
                  }`}
                >
                  {inst}
                </button>
              );
            })}
          </div>

          <div className="pt-1 space-y-1.5">
            <span className="block text-[11px] text-[#8B95A5]">声部形式</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#0B0D10] border border-[#262E3B]">
              {VOCAL_MODE_OPTIONS.map((opt) => {
                const active = params.vocalMode === opt.value;
                return (
                  <button
                    key={opt.value} aria-pressed={active}
                    type="button"
                    onClick={() =>
                      onChangeParams({...params, vocalMode: opt.value})
                    }
                    title={opt.desc}
                    className={`py-1.5 px-2 text-[11px] rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                      active
                        ? 'bg-[#1A2029] text-[#F8FAFC] font-medium'
                        : 'text-[#8B95A5] hover:text-[#D1D8E3]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-prompt-input"
              className="block text-[11px] text-[#8B95A5] mb-1"
            >
              补充作曲描述（建议使用英文）
            </label>
            <textarea
              id="custom-prompt-input"
              rows={3}
              value={params.customPrompt}
              onChange={(e) =>
                onChangeParams({...params, customPrompt: e.target.value})
              }
              placeholder="描述乐器进入顺序、旋律走向、空间氛围或参考质感..."
              className="w-full px-3 py-2 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] placeholder-[#5B6678] focus:outline-none focus:border-[#E5A024] resize-none leading-relaxed"
            />
          </div>
        </section>
      </div>

      {/* Fixed Bottom Action */}
      <div className="p-4 border-t border-[#262E3B] bg-[#13171D]">
        <button
          type="button"
          disabled={!online || busy || Boolean(referenceAudioFile && !supportsA2A)}
          onClick={onGenerate}
          className="w-full py-2.5 px-4 rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] disabled:opacity-60 font-semibold text-xs transition-colors inline-flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A024]"
        >
          {!online ? '连接生成服务后可作曲' : isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              正在编曲与渲染完整音轨...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              {referenceAudioFile && supportsA2A
                ? `基于参考音频生成（${params.durationSeconds ?? 30}s）`
                : `${engineLabel} 生成配乐（${params.durationSeconds ?? 30}s）`}
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
