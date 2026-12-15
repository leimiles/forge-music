import {useRef} from 'react';
import {
  Download,
  Pause,
  Play,
  Repeat,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {formatTimecode} from '../services/audioEngine';
import {ABSlot, TrackRecord, WorkspaceTab} from '../types/studio';

interface TransportBarProps {
  exporting: boolean;
  activeTab: WorkspaceTab;
  activeTrack: TrackRecord | null;
  abActiveSlot: ABSlot;
  abTrackTitle: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  loopEnabled: boolean;
  masterVolume: number;
  levels: {left: number; right: number};
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onChangeVolume: (val: number) => void;
  onSwitchABSlot: (slot: ABSlot) => void;
  onQuickExportWav: () => void;
}

export function TransportBar({
  activeTab,
  activeTrack,
  abActiveSlot,
  abTrackTitle,
  isPlaying,
  currentTime,
  duration,
  loopEnabled,
  masterVolume,
  levels,
  onTogglePlay,
  onStop,
  onToggleLoop,
  onChangeVolume,
  onSwitchABSlot,
  exporting, onQuickExportWav,
}: TransportBarProps) {
  const isCompareMode = activeTab === 'compare';
  const hasPlayable = duration > 0;
  const previousVolume = useRef(0.85);

  return (
    <footer className="h-16 shrink-0 bg-[#0E1116] border-t border-[#262E3B] px-5 flex items-center justify-between gap-4">
      {/* Left: Active Track Identity */}
      <div className="min-w-0 w-1/3 flex flex-col justify-center">
        {isCompareMode ? (
          <>
            <div className="text-xs font-semibold text-[#F8FAFC] truncate">
              {abTrackTitle ? `A/B 对比 · 通道 ${abActiveSlot}：${abTrackTitle}` : 'A/B 对比台未载入双轨'}
            </div>
            <div className="text-[11px] text-[#8B95A5] truncate">
              快捷键 A / B 瞬时切换发声通道
            </div>
          </>
        ) : activeTrack ? (
          <>
            <div className="text-xs font-semibold text-[#F8FAFC] truncate">
              {activeTrack.title}
            </div>
            <div className="text-[11px] text-[#8B95A5] font-mono tabular-nums truncate">
              {activeTrack.sourceType === 'imported' ? '本地音频' :
                `${activeTrack.params.genre} · ${activeTrack.params.musicalKey} · ${activeTrack.params.bpm} BPM`}
            </div>
          </>
        ) : (
          <>
            <div className="text-xs font-medium text-[#8B95A5]">
              未加载音轨
            </div>
            <div className="text-[11px] text-[#5B6678] truncate">
              生成配乐或导入本地音频后即可在此试听
            </div>
          </>
        )}
      </div>

      {/* Center: Studio Transport Controls & Tabular Timecode */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          disabled={!hasPlayable}
          onClick={onStop}
          aria-label="停止播放"
          className="w-8 h-8 rounded border border-[#262E3B] bg-[#13171D] text-[#C8D0DC] hover:text-[#F8FAFC] hover:border-[#3A4659] disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
        </button>

        <button
          type="button"
          disabled={!hasPlayable}
          onClick={onTogglePlay}
          aria-label={isPlaying ? '暂停' : '播放'}
          className="w-10 h-10 rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        {isCompareMode ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!hasPlayable} onClick={() => onSwitchABSlot('A')}
              className={`w-7 h-8 rounded text-xs font-mono font-bold transition-colors cursor-pointer ${
                abActiveSlot === 'A'
                  ? 'bg-[#E5A024] text-[#0B0D10]'
                  : 'bg-[#13171D] border border-[#262E3B] text-[#8B95A5]'
              }`}
            >
              A
            </button>
            <button
              type="button"
              disabled={!hasPlayable} onClick={() => onSwitchABSlot('B')}
              className={`w-7 h-8 rounded text-xs font-mono font-bold transition-colors cursor-pointer ${
                abActiveSlot === 'B'
                  ? 'bg-[#2EC4B6] text-[#0B0D10]'
                  : 'bg-[#13171D] border border-[#262E3B] text-[#8B95A5]'
              }`}
            >
              B
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!hasPlayable}
            aria-pressed={loopEnabled} onClick={onToggleLoop}
            aria-label="开关循环播放"
            className={`w-8 h-8 rounded border flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
              loopEnabled
                ? 'bg-[#2EC4B6]/15 border-[#2EC4B6] text-[#2EC4B6]'
                : 'bg-[#13171D] border-[#262E3B] text-[#8B95A5] hover:text-[#E6EAF0]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="hidden sm:flex items-center px-3 py-1.5 rounded bg-[#0B0D10] border border-[#262E3B] font-mono tabular-nums text-xs text-[#E6EAF0] min-w-[136px] justify-center">
          <span>{formatTimecode(currentTime)}</span>
          <span className="text-[#5B6678] mx-1.5">/</span>
          <span className="text-[#8B95A5]">{formatTimecode(duration)}</span>
        </div>
      </div>

      {/* Right: Real Stereo Audio Level Meter + Master Output + Export */}
      <div className="w-1/3 flex items-center justify-end gap-4">
        {/* Real Web Audio Analyser Stereo VU Meter */}
        <div
          className="hidden md:flex flex-col gap-1 w-24"
          aria-label="实时立体声输出电平"
        >
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono text-[#6B778C] w-2">L</span>
            <div className="flex-1 h-1.5 bg-[#0B0D10] border border-[#262E3B] rounded-[1px] overflow-hidden">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(levels.left * 100)}%`,
                  backgroundColor:
                    levels.left > 0.88
                      ? '#EF4444'
                      : levels.left > 0.65
                        ? '#E5A024'
                        : '#2EC4B6',
                }}
              />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono text-[#6B778C] w-2">R</span>
            <div className="flex-1 h-1.5 bg-[#0B0D10] border border-[#262E3B] rounded-[1px] overflow-hidden">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(levels.right * 100)}%`,
                  backgroundColor:
                    levels.right > 0.88
                      ? '#EF4444'
                      : levels.right > 0.65
                        ? '#E5A024'
                        : '#2EC4B6',
                }}
              />
            </div>
          </div>
        </div>

        {/* Master Volume */}
        <div className="hidden lg:flex items-center gap-2 w-28">
          <button
            type="button"
            onClick={() => {
              if (masterVolume > 0) previousVolume.current = masterVolume;
              onChangeVolume(masterVolume > 0 ? 0 : previousVolume.current);
            }}
            aria-label={masterVolume === 0 ? '取消静音' : '静音'}
            className="text-[#8B95A5] hover:text-[#E6EAF0] cursor-pointer"
          >
            {masterVolume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={masterVolume}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            aria-label="主输出音量"
            className="w-full studio-slider"
          />
        </div>

        {/* Quick Export */}
        {activeTrack && !isCompareMode && (
          <button
            type="button"
            disabled={exporting} onClick={onQuickExportWav}
            className="px-3 py-1.5 text-xs font-medium rounded border border-[#262E3B] bg-[#13171D] text-[#E6EAF0] hover:border-[#2EC4B6] hover:text-[#2EC4B6] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? '导出中…' : loopEnabled ? '导出选区' : '导出 WAV'}
          </button>
        )}
      </div>
    </footer>
  );
}
