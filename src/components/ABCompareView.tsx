import React, {useEffect} from 'react';
import {
  ArrowRightLeft,
  Pause,
  Play,
  Upload,
  Sparkles,
} from 'lucide-react';
import {formatDurationCompact, formatTimecode} from '../services/audioEngine';
import {ABSlot, TrackRecord} from '../types/studio';

interface ABCompareViewProps {
  tracks: TrackRecord[];
  slotAId: string | null;
  slotBId: string | null;
  activeSlot: ABSlot;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onSelectSlotA: (id: string) => void;
  onSelectSlotB: (id: string) => void;
  onSwitchActiveSlot: (slot: ABSlot) => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onGoToStudio: () => void;
  onImportLocalAudio: (file: File) => Promise<void>;
}

function StaticWaveformStrip({
  peaks,
  progress,
  color,
  isActive,
  onClickRatio,
}: {
  peaks: number[];
  progress: number;
  color: string;
  isActive: boolean;
  onClickRatio: (ratio: number) => void;
}) {
  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onClickRatio(ratio);
  };

  const sampled = peaks.length > 0 ? peaks : new Array(140).fill(0.15);
  const step = Math.max(1, Math.floor(sampled.length / 120));
  const bars: number[] = [];
  for (let i = 0; i < sampled.length; i += step) {
    bars.push(sampled[i]);
  }

  return (
    <div
      onClick={handleClick}
      className={`relative h-24 px-3 py-2 rounded-md border bg-[#0B0D10] flex items-center gap-px sm:gap-[2px] cursor-pointer overflow-hidden transition-colors ${
        isActive ? 'border-[#3A4659]' : 'border-[#262E3B] opacity-70'
      }`}
    >
      {bars.map((amp, idx) => {
        const barRatio = idx / bars.length;
        const played = barRatio <= progress;
        const heightPct = Math.max(10, Math.round(amp * 88));
        return (
          <div
            key={idx}
            className="flex-1 rounded-[1px]"
            style={{
              height: `${heightPct}%`,
              backgroundColor: played
                ? color
                : isActive
                  ? '#334155'
                  : '#222B38',
            }}
          />
        );
      })}
      <div
        className="absolute top-0 bottom-0 w-[1.5px] bg-[#F8FAFC] pointer-events-none"
        style={{left: `${Math.max(0, Math.min(100, progress * 100))}%`}}
      />
    </div>
  );
}

export function ABCompareView({
  tracks,
  slotAId,
  slotBId,
  activeSlot,
  isPlaying,
  currentTime,
  duration,
  onSelectSlotA,
  onSelectSlotB,
  onSwitchActiveSlot,
  onTogglePlay,
  onSeek,
  onGoToStudio,
  onImportLocalAudio,
}: ABCompareViewProps) {
  const trackA = tracks.find((t) => t.id === slotAId) || null;
  const trackB = tracks.find((t) => t.id === slotBId) || null;

  // Keyboard shortcut A / B for rapid studio auditioning
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tracks.length < 2 || e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'a' || e.key === 'A') {
        onSwitchActiveSlot('A');
      } else if (e.key === 'b' || e.key === 'B') {
        onSwitchActiveSlot('B');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onSwitchActiveSlot, tracks.length]);

  if (tracks.length < 2) {
    return (
      <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center">
        <div className="max-w-lg w-full bg-[#13171D] border border-[#262E3B] rounded-lg p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-md bg-[#1A2029] border border-[#262E3B] mx-auto flex items-center justify-center">
            <ArrowRightLeft className="w-5 h-5 text-[#2EC4B6]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              至少需要 2 首曲目才能开启 A/B 同步对比
            </h2>
            <p className="text-xs text-[#8B95A5] leading-relaxed">
              你可以先在创作台生成原曲与 AI 变奏版本，或直接导入两段本地音频，在同一时间轴上按键盘 A / B 键切换试听。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoToStudio}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              前往创作台生成
            </button>
            <label className="px-4 py-2 text-xs font-medium rounded-md border border-[#262E3B] bg-[#1A2029] text-[#E6EAF0] hover:border-[#2EC4B6] transition-colors inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#2EC4B6]" />
              导入本地音频
              <input
                type="file"
                accept="audio/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await onImportLocalAudio(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>
    );
  }



  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top Control Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-[#F8FAFC]">
              A/B 同步时间轴对比台
            </h1>
            <p className="text-xs text-[#8B95A5] mt-1">
              按 A / B 切换原始音轨，空格播放或暂停。对比不含混音，较短的音轨结束后静音。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!duration} onClick={onTogglePlay}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  暂停同步试听
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  开始同步对比
                </>
              )}
            </button>

            <div className="flex items-center p-1 rounded-md bg-[#13171D] border border-[#262E3B]">
              <button
                type="button"
                aria-pressed={activeSlot === 'A'} onClick={() => onSwitchActiveSlot('A')}
                className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeSlot === 'A'
                    ? 'bg-[#E5A024] text-[#0B0D10]'
                    : 'text-[#8B95A5] hover:text-[#E6EAF0]'
                }`}
              >
                听 A 轨
              </button>
              <button
                type="button"
                aria-pressed={activeSlot === 'B'} onClick={() => onSwitchActiveSlot('B')}
                className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeSlot === 'B'
                    ? 'bg-[#2EC4B6] text-[#0B0D10]'
                    : 'text-[#8B95A5] hover:text-[#E6EAF0]'
                }`}
              >
                听 B 轨
              </button>
            </div>
          </div>
        </div>

        {/* Dual Synchronized Decks */}
        <div className="bg-[#13171D] border border-[#262E3B] rounded-lg divide-y divide-[#262E3B]">
          {/* Deck A */}
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  aria-pressed={activeSlot === 'A'} onClick={() => onSwitchActiveSlot('A')}
                  className={`w-7 h-7 rounded text-xs font-mono font-bold transition-colors shrink-0 cursor-pointer ${
                    activeSlot === 'A'
                      ? 'bg-[#E5A024] text-[#0B0D10]'
                      : 'bg-[#0B0D10] border border-[#262E3B] text-[#8B95A5]'
                  }`}
                >
                  A
                </button>
                <select
                  aria-label="选择 A 对比通道曲目"
                  value={slotAId ?? ''}
                  onChange={(e) => onSelectSlotA(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] focus:outline-none focus:border-[#E5A024] min-w-0 max-w-[45vw] sm:max-w-sm"
                >
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({formatDurationCompact(t.duration)})
                    </option>
                  ))}
                </select>
                {activeSlot === 'A' && (
                  <span className="text-xs text-[#E5A024] font-medium whitespace-nowrap">
                    {trackA && currentTime >= trackA.duration ? '已结束' : isPlaying ? '当前发声' : '已选中'}
                  </span>
                )}
              </div>

              {trackA && (
                <div className="text-xs text-[#8B95A5] font-mono tabular-nums">
                  {trackA.sourceType === 'imported' ? '本地音频' : `${trackA.params.genre} · ${trackA.params.musicalKey} · ${trackA.params.bpm} BPM`}
                </div>
              )}
            </div>

            {trackA && (
              <StaticWaveformStrip
                peaks={trackA.peaks}
                progress={Math.min(1, currentTime / trackA.duration)}
                color="#E5A024"
                isActive={activeSlot === 'A'}
                onClickRatio={(ratio) => onSeek(ratio * trackA.duration)}
              />
            )}
          </div>

          {/* Deck B */}
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  aria-pressed={activeSlot === 'B'} onClick={() => onSwitchActiveSlot('B')}
                  className={`w-7 h-7 rounded text-xs font-mono font-bold transition-colors shrink-0 cursor-pointer ${
                    activeSlot === 'B'
                      ? 'bg-[#2EC4B6] text-[#0B0D10]'
                      : 'bg-[#0B0D10] border border-[#262E3B] text-[#8B95A5]'
                  }`}
                >
                  B
                </button>
                <select
                  aria-label="选择 B 对比通道曲目"
                  value={slotBId ?? ''}
                  onChange={(e) => onSelectSlotB(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-md bg-[#0B0D10] border border-[#262E3B] text-[#F8FAFC] focus:outline-none focus:border-[#2EC4B6] min-w-0 max-w-[45vw] sm:max-w-sm"
                >
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({formatDurationCompact(t.duration)})
                    </option>
                  ))}
                </select>
                {activeSlot === 'B' && (
                  <span className="text-xs text-[#2EC4B6] font-medium whitespace-nowrap">
                    {trackB && currentTime >= trackB.duration ? '已结束' : isPlaying ? '当前发声' : '已选中'}
                  </span>
                )}
              </div>

              {trackB && (
                <div className="text-xs text-[#8B95A5] font-mono tabular-nums">
                  {trackB.sourceType === 'imported' ? '本地音频' : `${trackB.params.genre} · ${trackB.params.musicalKey} · ${trackB.params.bpm} BPM`}
                </div>
              )}
            </div>

            {trackB && (
              <StaticWaveformStrip
                peaks={trackB.peaks}
                progress={Math.min(1, currentTime / trackB.duration)}
                color="#2EC4B6"
                isActive={activeSlot === 'B'}
                onClickRatio={(ratio) => onSeek(ratio * trackB.duration)}
              />
            )}
          </div>

          {/* Synced Timeline Readout */}
          <div className="px-4 py-2.5 flex items-center justify-between text-xs font-mono tabular-nums text-[#8B95A5]">
            <span>同步时间位置：{formatTimecode(currentTime)}</span>
            <span>最长轨总时长：{formatTimecode(duration)}</span>
          </div>
        </div>

        {/* Structured Diff Table */}
        {trackA && trackB && (
          <div className="bg-[#13171D] border border-[#262E3B] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#262E3B] text-xs font-semibold text-[#D1D8E3]">
              编曲与规格对照表{[trackA, trackB].some(t => t.sourceType === 'imported') && ' · 导入曲目显示导入时的作曲设置，未分析原音频'}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#262E3B] text-[#8B95A5] bg-[#0E1116]">
                    <th className="py-2.5 px-4 font-medium w-32">维度</th>
                    <th className="py-2.5 px-4 font-medium text-[#E5A024]">
                      A 轨 · {trackA.title}
                    </th>
                    <th className="py-2.5 px-4 font-medium text-[#2EC4B6]">
                      B 轨 · {trackB.title}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#262E3B] text-[#D1D8E3]">
                  <tr>
                    <td className="py-2.5 px-4 text-[#8B95A5]">题材与场景</td>
                    <td className="py-2.5 px-4">
                      {trackA.params.genre} · {trackA.params.scene}
                    </td>
                    <td className="py-2.5 px-4">
                      {trackB.params.genre} · {trackB.params.scene}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#8B95A5]">速度与调性</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {trackA.params.bpm} BPM · {trackA.params.musicalKey}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {trackB.params.bpm} BPM · {trackB.params.musicalKey}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#8B95A5]">情绪与能量</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {trackA.params.mood} · 能量 {trackA.params.energy}/100
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {trackB.params.mood} · 能量 {trackB.params.energy}/100
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#8B95A5]">配器组合</td>
                    <td className="py-2.5 px-4">
                      {trackA.params.instruments.join('、') || '—'}
                    </td>
                    <td className="py-2.5 px-4">
                      {trackB.params.instruments.join('、') || '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 text-[#8B95A5]">曲目时长</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {formatTimecode(trackA.duration)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {formatTimecode(trackB.duration)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
