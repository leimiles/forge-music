import {
  Download,
  Loader2,
  Power,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import {DEFAULT_MIX_SETTINGS, MixSettings, ReverbPreset} from '../types/studio';

interface MixerRackProps {
  mix: MixSettings;
  duration: number;
  onChangeMix: (next: MixSettings) => void;
  onExportMp3: () => void;
  onExportWav: () => Promise<void>;
  isExportingWav: boolean;
}

const REVERB_OPTIONS: Array<{value: ReverbPreset; label: string}> = [
  {value: 'off', label: '干声'},
  {value: 'hall', label: '音乐厅'},
  {value: 'cavern', label: '幽暗洞穴'},
  {value: 'cathedral', label: '哥特教堂'},
];

function formatDb(val: number): string {
  if (val > 0) return `+${val.toFixed(1)} dB`;
  return `${val.toFixed(1)} dB`;
}

export function MixerRack({
  mix,
  duration,
  onChangeMix,
  onExportMp3,
  onExportWav,
  isExportingWav,
}: MixerRackProps) {
  const resetMix = () => {
    onChangeMix({
      ...DEFAULT_MIX_SETTINGS,
      loopEnabled: mix.loopEnabled,
      loopStart: mix.loopStart,
      loopEnd: mix.loopEnd > 0 ? mix.loopEnd : duration,
    });
  };

  return (
    <section className="bg-[#13171D] border border-[#262E3B] rounded-lg overflow-hidden">
      {/* Mixer Top Bar */}
      <div className="px-4 py-2.5 border-b border-[#262E3B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <Sliders className="w-3.5 h-3.5 text-[#E5A024]" />
          <h3 className="font-semibold text-[#E6EAF0]">
            实时混音
          </h3>
          {mix.bypassFx && (
            <span className="text-[11px] text-[#E5A024] font-medium">
              · 正在试听原声，导出也将跳过效果
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeMix({...mix, bypassFx: !mix.bypassFx})}
            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              mix.bypassFx
                ? 'bg-[#E5A024]/15 border-[#E5A024] text-[#F4B942]'
                : 'bg-[#0B0D10] border-[#262E3B] text-[#9AA4B2] hover:text-[#E6EAF0]'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {mix.bypassFx ? '恢复混音' : '试听原声'}
          </button>

          <button
            type="button"
            onClick={resetMix}
            className="px-2.5 py-1.5 text-xs rounded border border-[#262E3B] bg-[#0B0D10] text-[#9AA4B2] hover:text-[#E6EAF0] transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            重置混音
          </button>

          <div className="h-4 w-px bg-[#262E3B] mx-0.5 hidden sm:block" />

          <button
            type="button"
            onClick={onExportMp3}
            className="px-3 py-1.5 text-xs font-medium rounded border border-[#262E3B] bg-[#1A2029] text-[#E6EAF0] hover:border-[#3A4659] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            下载原文件
          </button>

          <button
            type="button"
            disabled={isExportingWav}
            onClick={onExportWav}
            className="px-3 py-1.5 text-xs font-semibold rounded bg-[#2EC4B6] text-[#0B0D10] hover:bg-[#43D9CB] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {isExportingWav ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                正在离线渲染 WAV...
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                {mix.loopEnabled ? '导出选区 WAV' : '导出全曲 WAV'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* 3-Column Studio Rack */}
      <div
        inert={mix.bypassFx}
        className={`grid grid-cols-1 xl:grid-cols-3 divide-y xl:divide-y-0 xl:divide-x divide-[#262E3B] transition-opacity ${
          mix.bypassFx ? 'opacity-50' : 'opacity-100'
        }`}
      >
        {/* Rack 1: 3-Band EQ */}
        <div className="p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#D1D8E3]">
              三段均衡器 (3-Band EQ)
            </span>
            <span className="text-[11px] font-mono text-[#6B778C]">
              ±12 dB
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#8B95A5]">低频低音 · 120 Hz</span>
                <span className="font-mono tabular-nums text-[#E6EAF0]">
                  {formatDb(mix.eqLow)}
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                aria-label="低频" value={mix.eqLow}
                onChange={(e) =>
                  onChangeMix({...mix, eqLow: Number(e.target.value)})
                }
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#8B95A5]">中频主体 · 1.2 kHz</span>
                <span className="font-mono tabular-nums text-[#E6EAF0]">
                  {formatDb(mix.eqMid)}
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                aria-label="中频" value={mix.eqMid}
                onChange={(e) =>
                  onChangeMix({...mix, eqMid: Number(e.target.value)})
                }
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#8B95A5]">高频空气感 · 6.5 kHz</span>
                <span className="font-mono tabular-nums text-[#E6EAF0]">
                  {formatDb(mix.eqHigh)}
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                aria-label="高频" value={mix.eqHigh}
                onChange={(e) =>
                  onChangeMix({...mix, eqHigh: Number(e.target.value)})
                }
                className="w-full studio-slider"
              />
            </div>
          </div>
        </div>

        {/* Rack 2: Spatial Convolution Reverb */}
        <div className="p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#D1D8E3]">
              空间混响 (Acoustic Space)
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[#2EC4B6]">
              {mix.reverbPreset === 'off'
                ? 'Dry'
                : `Wet ${Math.round(mix.reverbWet * 100)}%`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {REVERB_OPTIONS.map((opt) => {
              const active = mix.reverbPreset === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onChangeMix({...mix, reverbPreset: opt.value})
                  }
                  className={`py-2 px-2.5 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#2EC4B6]/15 border-[#2EC4B6] text-[#2EC4B6] font-medium'
                      : 'bg-[#0B0D10] border-[#262E3B] text-[#9AA4B2] hover:text-[#E6EAF0]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="pt-1">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-[#8B95A5]">混响干湿比 (Wet Mix)</span>
              <span className="font-mono tabular-nums text-[#E6EAF0]">
                {Math.round(mix.reverbWet * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.85}
              step={0.01}
              disabled={mix.reverbPreset === 'off'}
              aria-label="混响量" value={mix.reverbWet}
              onChange={(e) =>
                onChangeMix({...mix, reverbWet: Number(e.target.value)})
              }
              className="w-full studio-slider studio-slider-teal disabled:opacity-40"
            />
          </div>
        </div>

        {/* Rack 3: Envelope & Playback Speed */}
        <div className="p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#D1D8E3]">
              {mix.loopEnabled ? '循环时停用淡入淡出' : '淡入淡出与变速试听'}
            </span>
            {Math.abs(mix.playbackRate - 1) > 0.005 && (
              <button
                type="button"
                onClick={() => onChangeMix({...mix, playbackRate: 1.0})}
                className="text-[11px] text-[#E5A024] hover:underline cursor-pointer"
              >
                恢复 1.00x
              </button>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#8B95A5]">淡入时长 (Fade In)</span>
                <span className="font-mono tabular-nums text-[#E6EAF0]">
                  {mix.fadeIn.toFixed(1)} s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={0.5}
                disabled={mix.loopEnabled} aria-label="淡入" value={mix.fadeIn}
                onChange={(e) =>
                  onChangeMix({...mix, fadeIn: Number(e.target.value)})
                }
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#8B95A5]">淡出时长 (Fade Out)</span>
                <span className="font-mono tabular-nums text-[#E6EAF0]">
                  {mix.fadeOut.toFixed(1)} s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                step={0.5}
                disabled={mix.loopEnabled} aria-label="淡出" value={mix.fadeOut}
                onChange={(e) =>
                  onChangeMix({...mix, fadeOut: Number(e.target.value)})
                }
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-[#8B95A5]">变速 / 移调倍率</span>
                <span className="font-mono tabular-nums text-[#E5A024] font-medium">
                  {mix.playbackRate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.35}
                step={0.01}
                aria-label="播放速度" value={mix.playbackRate}
                onChange={(e) =>
                  onChangeMix({...mix, playbackRate: Number(e.target.value)})
                }
                className="w-full studio-slider"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
