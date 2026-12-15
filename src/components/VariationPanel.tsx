import {useEffect, useState} from 'react';
import {AudioLines, GitBranch, ArrowRightLeft, Loader2, Sparkles} from 'lucide-react';
import {VARIATION_PRESETS} from '../data/presets';
import {TrackRecord, VariationPreset} from '../types/studio';

function describeRemixStrength(strength: number): string {
  const keepPct = Math.round((1 - strength) * 100);
  if (strength <= 0.4) return `参考权重 ${keepPct}% · 轻度微调`;
  if (strength <= 0.65) return `参考权重 ${keepPct}% · 同骨重编（推荐）`;
  return `参考权重 ${keepPct}% · 创意重构`;
}

interface VariationPanelProps {
  disabled: boolean;
  online: boolean;
  track: TrackRecord;
  relatedTracks: TrackRecord[];
  isGeneratingVariation: boolean;
  supportsAudioToAudio?: boolean;
  onGenerateVariation: (payload: {
    presetLabel: string;
    directive: string;
    targetBpm: number;
    targetEnergy: number;
    useAudioRef: boolean;
    audioStrength: number;
  }) => Promise<void>;
  onSelectTrack: (trackId: string) => void;
  onLoadABCompare: (trackAId: string, trackBId: string) => void;
}

export function VariationPanel({
  track,
  relatedTracks, disabled, online,
  isGeneratingVariation,
  supportsAudioToAudio = false,
  onGenerateVariation,
  onSelectTrack,
  onLoadABCompare,
}: VariationPanelProps) {
  const [selectedPreset, setSelectedPreset] = useState<VariationPreset>(
    VARIATION_PRESETS[0]
  );
  const [customDirective, setCustomDirective] = useState('');
  const [useAudioRef, setUseAudioRef] = useState<boolean>(supportsAudioToAudio);
  const [audioStrength, setAudioStrength] = useState<number>(0.55);

  useEffect(() => {
    setUseAudioRef(supportsAudioToAudio);
  }, [supportsAudioToAudio]);

  const hasLoopSlice =
    track.mix.loopEnabled && track.mix.loopEnd > track.mix.loopStart + 0.5;
  const loopSpan = hasLoopSlice
    ? (track.mix.loopEnd - track.mix.loopStart).toFixed(1)
    : null;

  const targetBpm = Math.max(
    60,
    Math.min(180, track.params.bpm + selectedPreset.bpmDelta)
  );

  const handleSubmit = async () => {
    const combinedDirective = customDirective.trim()
      ? `${selectedPreset.directive} Extra user direction: ${customDirective.trim()}`
      : selectedPreset.directive;

    await onGenerateVariation({
      presetLabel: selectedPreset.label,
      directive: combinedDirective,
      targetBpm,
      targetEnergy: selectedPreset.energyTarget,
      useAudioRef: supportsAudioToAudio && useAudioRef,
      audioStrength,
    });

  };

  return (
    <section className="bg-[#13171D] border border-[#262E3B] rounded-lg overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#262E3B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <GitBranch className="w-3.5 h-3.5 text-[#E5A024]" />
          <h3 className="font-semibold text-[#E6EAF0]">
            AI 主题变奏
          </h3>
        </div>
        <span className="text-[11px] text-[#8B95A5]">
          基于「{track.title}」· {track.params.musicalKey}
        </span>
      </div>

      <div className="p-4 space-y-4">
        {/* Audio-to-Audio Waveform Conditioning Bar */}
        <div className="p-3 rounded-md bg-[#0B0D10] border border-[#262E3B] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              className={`inline-flex items-center gap-2 text-xs ${
                supportsAudioToAudio
                  ? 'text-[#E6EAF0] cursor-pointer'
                  : 'text-[#6B7688] cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={supportsAudioToAudio && useAudioRef}
                disabled={!supportsAudioToAudio}
                onChange={(e) => setUseAudioRef(e.target.checked)}
                className="accent-[#E5A024] rounded"
              />
              <AudioLines className="w-3.5 h-3.5 text-[#2EC4B6]" />
              <span className="font-medium">
                基于当前音频波形重绘（生成相似乐曲）
              </span>
            </label>

            {supportsAudioToAudio && useAudioRef && hasLoopSlice && (
              <span className="text-[10px] px-2 py-0.5 rounded bg-[#2EC4B6]/15 border border-[#2EC4B6]/40 text-[#2EC4B6] font-mono tabular-nums">
                选区 {loopSpan} 秒 · 最多取前 47 秒，生成至少 8 秒
              </span>
            )}
            {!supportsAudioToAudio && (
              <span className="text-[10px] text-[#8B95A5]">
                {online ? '当前按文字参数变奏，不读取原音频。波形重绘需 Stable Audio Open。' : '本地模式下无法生成变奏，连接服务后可用。'}
              </span>
            )}
          </div>

          {supportsAudioToAudio && useAudioRef && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#8B95A5]">贴近原曲 ↔ 大幅重编</span>
                <span className="font-mono text-[#E5A024]">
                  {describeRemixStrength(audioStrength)}
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={0.85}
                step={0.05}
                aria-label="变奏重编强度" value={audioStrength}
                onChange={(e) => setAudioStrength(Number(e.target.value))}
                className="w-full studio-slider"
              />
            </div>
          )}
        </div>
        {/* 4 Preset Variation Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {VARIATION_PRESETS.map((preset) => {
            const active = selectedPreset.id === preset.id;
            const previewBpm = Math.max(
              60,
              Math.min(180, track.params.bpm + preset.bpmDelta)
            );
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active} onClick={() => setSelectedPreset(preset)}
                className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1A2029] border-[#E5A024]'
                    : 'bg-[#0B0D10] border-[#262E3B] hover:border-[#3A4659]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                    {preset.label}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[#E5A024] shrink-0">
                    {previewBpm} BPM
                  </span>
                </div>
                <p className="text-[11px] text-[#8B95A5] mt-1.5 leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Custom directive + submit row */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            aria-label="变奏补充指令"
            type="text"
            value={customDirective}
            onChange={(e) => setCustomDirective(e.target.value)}
            placeholder="可选：补充定向微调指令（例如“加入独奏小提琴过渡段”“弱化鼓点突出管风琴”）"
            className="flex-1 px-3 py-2 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] placeholder-[#5B6678] focus:outline-none focus:border-[#E5A024]"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={handleSubmit}
            className="px-4 py-2 text-xs font-semibold rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {!online ? '连接服务后可变奏' : isGeneratingVariation ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                正在生成主题变奏...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                派生「{selectedPreset.label}」
              </>
            )}
          </button>
        </div>

        {/* Related Version Family Tree */}
        {relatedTracks.length > 1 && (
          <div className="pt-3 border-t border-[#262E3B] space-y-2">
            <div className="text-[11px] font-medium text-[#8B95A5]">
              同主题版本家族（点击切换或一键进入 A/B 同步对比）
            </div>
            <div className="divide-y divide-[#262E3B] border border-[#262E3B] rounded-md bg-[#0B0D10]">
              {relatedTracks.map((item) => {
                const isCurrent = item.id === track.id;
                return (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTrack(item.id)}
                      className="text-left flex items-center gap-2 hover:text-[#E5A024] transition-colors cursor-pointer min-w-0"
                    >
                      <span
                        className={`font-medium truncate ${
                          isCurrent ? 'text-[#E5A024]' : 'text-[#E6EAF0]'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="text-[11px] text-[#8B95A5] font-mono tabular-nums whitespace-nowrap">
                        {item.variationLabel || '原始母带'} · {item.params.bpm}{' '}
                        BPM
                      </span>
                    </button>

                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onLoadABCompare(track.id, item.id)}
                        className="px-2.5 py-1 text-[11px] rounded border border-[#262E3B] text-[#2EC4B6] hover:border-[#2EC4B6] transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        与当前曲 A/B 对比
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
