import React, {useEffect, useRef, useState} from 'react';
import {Repeat, RotateCcw, Scissors} from 'lucide-react';
import {formatTimecode} from '../services/audioEngine';
import {MixSettings} from '../types/studio';

interface WaveformEditorProps {
  peaks: number[];
  duration: number;
  currentTime: number;
  mix: MixSettings;
  onSeek: (time: number) => void;
  onChangeMix: (next: MixSettings) => void;
}

type DragTarget = 'playhead' | 'loopStart' | 'loopEnd' | null;

export function WaveformEditor({
  peaks,
  duration,
  currentTime,
  mix,
  onSeek,
  onChangeMix,
}: WaveformEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [widthVersion, setWidthVersion] = useState(0);
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);

  const effectiveLoopEnd =
    mix.loopEnd > mix.loopStart + 0.5 && mix.loopEnd <= duration
      ? mix.loopEnd
      : duration;

  const effectiveLoopStart = Math.max(
    0,
    Math.min(mix.loopStart, Math.max(0, effectiveLoopEnd - 2))
  );

  useEffect(() => {
    const observer = new ResizeObserver(() => setWidthVersion(v => v + 1));
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Render high-DPI waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(200, Math.floor(rect.width));
      const height = 164;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Clear studio dark background
      ctx.fillStyle = '#0D1015';
      ctx.fillRect(0, 0, width, height);

      // Subtle center zero-line & horizontal reference lines
      ctx.strokeStyle = 'rgba(38, 46, 59, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.moveTo(0, height * 0.25);
      ctx.lineTo(width, height * 0.25);
      ctx.moveTo(0, height * 0.75);
      ctx.lineTo(width, height * 0.75);
      ctx.stroke();

      const safeDuration = Math.max(0.01, duration);
      const loopStartX = (effectiveLoopStart / safeDuration) * width;
      const loopEndX = (effectiveLoopEnd / safeDuration) * width;
      const playheadX = (currentTime / safeDuration) * width;

      // Loop shaded zone
      if (mix.loopEnabled) {
        ctx.fillStyle = 'rgba(46, 196, 182, 0.10)';
        ctx.fillRect(loopStartX, 0, Math.max(2, loopEndX - loopStartX), height);

        // Dim outside loop region
        ctx.fillStyle = 'rgba(8, 10, 14, 0.48)';
        ctx.fillRect(0, 0, loopStartX, height);
        ctx.fillRect(loopEndX, 0, width - loopEndX, height);
      }

      // Fade-in & fade-out visual envelope curves (when not bypassed)
      if (!mix.bypassFx && !mix.loopEnabled && (mix.fadeIn > 0 || mix.fadeOut > 0)) {
        ctx.strokeStyle = 'rgba(229, 160, 36, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const regionStart = mix.loopEnabled ? effectiveLoopStart : 0;
        const regionEnd = mix.loopEnabled ? effectiveLoopEnd : safeDuration;
        const fadeInX = ((regionStart + mix.fadeIn) / safeDuration) * width;
        const fadeOutX = ((regionEnd - mix.fadeOut) / safeDuration) * width;
        const startX = (regionStart / safeDuration) * width;
        const endX = (regionEnd / safeDuration) * width;

        if (mix.fadeIn > 0) {
          ctx.moveTo(startX, height);
          ctx.lineTo(Math.min(endX, fadeInX), 10);
        }
        if (mix.fadeOut > 0) {
          ctx.moveTo(Math.max(startX, fadeOutX), 10);
          ctx.lineTo(endX, height);
        }
        ctx.stroke();
      }

      // Draw mirrored waveform bars
      const barCount = peaks.length || 200;
      const step = width / barCount;
      const barW = Math.max(1.5, step - 1.2);
      const midY = height / 2;
      const maxBarHalf = height * 0.42;

      for (let i = 0; i < barCount; i++) {
        const x = i * step;
        const amp = peaks[i] ?? 0.08;
        const h = Math.max(2, amp * maxBarHalf);
        const barTime = ((i + 0.5) / barCount) * safeDuration;

        const inLoop =
          mix.loopEnabled &&
          barTime >= effectiveLoopStart &&
          barTime <= effectiveLoopEnd;
        const isPlayed = x <= playheadX;

        if (isPlayed) {
          ctx.fillStyle = inLoop ? '#2EC4B6' : '#E5A024';
        } else {
          ctx.fillStyle = inLoop ? 'rgba(46, 196, 182, 0.42)' : '#374457';
        }

        ctx.fillRect(x, midY - h, barW, h * 2);
      }

      // Loop boundary markers
      if (mix.loopEnabled) {
        ctx.strokeStyle = '#2EC4B6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(loopStartX, 0);
        ctx.lineTo(loopStartX, height);
        ctx.moveTo(loopEndX, 0);
        ctx.lineTo(loopEndX, height);
        ctx.stroke();

        // Small triangular flags at top of loop markers
        ctx.fillStyle = '#2EC4B6';
        ctx.beginPath();
        ctx.moveTo(loopStartX, 0);
        ctx.lineTo(loopStartX + 10, 0);
        ctx.lineTo(loopStartX, 11);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(loopEndX, 0);
        ctx.lineTo(loopEndX - 10, 0);
        ctx.lineTo(loopEndX, 11);
        ctx.closePath();
        ctx.fill();
      }

      // Playhead needle
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, height);
      ctx.stroke();

      ctx.fillStyle = '#E5A024';
      ctx.beginPath();
      ctx.arc(playheadX, 6, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    draw();
  }, [
    widthVersion,
    peaks,
    duration,
    currentTime,
    mix.loopEnabled,
    effectiveLoopStart,
    effectiveLoopEnd,
    mix.fadeIn,
    mix.fadeOut,
    mix.bypassFx,
  ]);

  const timeFromClientX = (clientX: number): number => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const clickX = e.clientX - rect.left;
    const startX = (effectiveLoopStart / duration) * rect.width;
    const endX = (effectiveLoopEnd / duration) * rect.width;

    if (mix.loopEnabled && Math.abs(clickX - startX) <= 12) {
      setDragTarget('loopStart');
    } else if (mix.loopEnabled && Math.abs(clickX - endX) <= 12) {
      setDragTarget('loopEnd');
    } else {
      setDragTarget('playhead');
      onSeek(timeFromClientX(e.clientX));
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragTarget || duration <= 0) return;
    const t = timeFromClientX(e.clientX);

    if (dragTarget === 'playhead') {
      onSeek(t);
    } else if (dragTarget === 'loopStart') {
      const clamped = Math.max(0, Math.min(t, effectiveLoopEnd - 2));
      onChangeMix({
        ...mix,
        loopStart: Number(clamped.toFixed(2)),
        loopEnd: Number(effectiveLoopEnd.toFixed(2)),
      });
    } else if (dragTarget === 'loopEnd') {
      const clamped = Math.min(duration, Math.max(t, effectiveLoopStart + 2));
      onChangeMix({
        ...mix,
        loopStart: Number(effectiveLoopStart.toFixed(2)),
        loopEnd: Number(clamped.toFixed(2)),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragTarget) {
      setDragTarget(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const toggleLoop = () => {
    onChangeMix({...mix, loopEnabled: !mix.loopEnabled});
  };

  const resetLoopRange = () => {
    onChangeMix({
      ...mix,
      loopStart: 0,
      loopEnd: duration,
    });
  };

  const rulerTicks = [0, 0.25, 0.5, 0.75, 1];
  const loopSpan = Math.max(0, effectiveLoopEnd - effectiveLoopStart);

  return (
    <div className="bg-[#13171D] border border-[#262E3B] rounded-lg overflow-hidden">
      {/* Header strip */}
      <div className="px-4 py-2.5 border-b border-[#262E3B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-[#E6EAF0] inline-flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 text-[#2EC4B6]" />
            波形与循环裁切
          </span>
          <span className="text-[#8B95A5] hidden sm:inline">
            点击或用方向键定位 · 开启循环后拖动青色标尺
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={mix.loopEnabled}
            onClick={toggleLoop}
            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              mix.loopEnabled
                ? 'bg-[#2EC4B6]/15 border-[#2EC4B6] text-[#2EC4B6]'
                : 'bg-[#0B0D10] border-[#262E3B] text-[#9AA4B2] hover:text-[#E6EAF0]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            {mix.loopEnabled ? '循环裁切已开启' : '开启循环裁切'}
          </button>

          {mix.loopEnabled && (
            <button
              type="button"
              onClick={resetLoopRange}
              className="px-2.5 py-1.5 text-xs rounded border border-[#262E3B] bg-[#0B0D10] text-[#9AA4B2] hover:text-[#E6EAF0] transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              全曲范围
            </button>
          )}
        </div>
      </div>

      {/* Time ruler */}
      <div className="px-4 pt-2 pb-1 bg-[#0D1015] flex items-center justify-between text-[10px] font-mono tabular-nums text-[#6B778C] select-none">
        {rulerTicks.map((ratio) => (
          <span key={ratio}>{formatTimecode(duration * ratio)}</span>
        ))}
      </div>

      {/* Interactive Canvas */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="px-4 pb-3 bg-[#0D1015] cursor-crosshair select-none touch-none"
      >
        <canvas
          role="slider" tabIndex={0} aria-label="播放位置（秒）"
          aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Math.min(duration, currentTime)}
          onKeyDown={e => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              onSeek(currentTime + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 5 : 1));
            }
          }}
          ref={canvasRef}
          className="w-full h-[164px] block rounded-sm"
        />
      </div>

      {/* Loop numeric bar */}
      <div className="px-4 py-2 border-t border-[#262E3B] bg-[#13171D] flex flex-wrap items-center justify-between gap-4 text-[11px] font-mono tabular-nums text-[#8B95A5]">
        <div className="flex items-center gap-4">
          <span>
            当前位置{' '}
            <strong className="text-[#F8FAFC] font-medium">
              {formatTimecode(currentTime)}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            总时长{' '}
            <strong className="text-[#D1D8E3] font-medium">
              {formatTimecode(duration)}
            </strong>
          </span>
        </div>

        {mix.loopEnabled && (
          <div className="flex flex-wrap items-center gap-3">
            {(['loopStart', 'loopEnd'] as const).map((field) => {
              const start = field === 'loopStart';
              const value = start ? effectiveLoopStart : effectiveLoopEnd;
              const min = start ? 0 : Math.min(duration, effectiveLoopStart + 2);
              const max = start ? Math.max(0, effectiveLoopEnd - 2) : duration;
              return (
                <label key={field} className="flex items-center gap-1">
                  {start ? '起点' : '终点'}
                  <input type="number" min={min} max={max} step="0.01"
                    key={value} defaultValue={value.toFixed(2)}
                    className="w-20 rounded border border-studio-border bg-studio-bg p-2 text-studio-teal"
                    onKeyDown={e => {
                      if (e.key === 'Escape') e.currentTarget.value = value.toFixed(2);
                      if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
                    }}
                    onBlur={e => {
                      const raw = e.target.valueAsNumber;
                      const next = Number.isFinite(raw)
                        ? Math.max(min, Math.min(max, Math.round(raw * 100) / 100)) : value;
                      e.target.value = next.toFixed(2);
                      onChangeMix({...mix, [field]: next});
                    }} /> 秒
                </label>
              );
            })}
            <span>选区 {loopSpan.toFixed(2)} 秒 · 最短 {Math.min(2,duration).toFixed(2)} 秒</span>
          </div>
        )}
      </div>
    </div>
  );
}
