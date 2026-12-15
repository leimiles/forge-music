import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Loader2,
  Music2,
  Star,
  Upload,
  X,
} from 'lucide-react';
import {ABCompareView} from './components/ABCompareView';
import {ComposerSidebar} from './components/ComposerSidebar';
import {LibraryView} from './components/LibraryView';
import {MixerRack} from './components/MixerRack';
import {TopBar} from './components/TopBar';
import {TransportBar} from './components/TransportBar';
import {VariationPanel} from './components/VariationPanel';
import {WaveformEditor} from './components/WaveformEditor';
import {SCENE_PRESETS} from './data/presets';
import {
  analyzeConceptImage,
  fetchBackendHealth,
  generateFullTrack,
  generateThemeVariation,
  urlOrFileToBase64,
} from './services/api';
import {
  extractWaveformPeaks,
  formatDurationCompact,
  renderProcessedWav,
  sliceAudioBlobToWavBase64,
  studioAudioEngine,
} from './services/audioEngine';
import {
  deleteTrack,
  getAllTracks,
  saveTrack,
  updateTrackMeta,
  updateTrackMix,
} from './services/db';
import {
  ABSlot,
  BackendHealth,
  CompositionParams,
  DEFAULT_MIX_SETTINGS,
  MixSettings,
  TrackRecord,
  WorkspaceTab,
} from './types/studio';

interface NoticeBanner {
  type: 'info' | 'success' | 'error';
  text: string;
}

function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');
  const [tracks, setTracks] = useState<TrackRecord[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);

  // Composer form state
  const [params, setParams] = useState<CompositionParams>({
    ...SCENE_PRESETS[0].params,
  });
  const [conceptImageFile, setConceptImageFile] = useState<File | null>(null);
  const [conceptImagePreview, setConceptImagePreview] = useState<string | null>(
    SCENE_PRESETS[0].conceptImageUrl ?? null
  );
  const [referenceAudioFile, setReferenceAudioFile] = useState<File | null>(
    null
  );
  const [referenceAudioUrl, setReferenceAudioUrl] = useState<string | null>(
    null
  );
  const [referenceAudioStrength, setReferenceAudioStrength] =
    useState<number>(0.55);

  // Async workflow flags
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStage, setGenerationStage] = useState('');
  const [isGeneratingVariation, setIsGeneratingVariation] = useState(false);
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(
    null
  );

  // A/B compare slots
  const [slotAId, setSlotAId] = useState<string | null>(null);
  const [slotBId, setSlotBId] = useState<string | null>(null);
  const [abActiveSlot, setAbActiveSlot] = useState<ABSlot>('A');

  // Playback / transport state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [masterVolume, setMasterVolume] = useState(0.85);
  const [levels, setLevels] = useState({left: 0, right: 0});

  const mixSaveTimerRef = useRef<number | null>(null);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) || null,
    [tracks, activeTrackId]
  );

  const showNotice = useCallback((type: NoticeBanner['type'], text: string) => {
    setNotice({type, text});
  }, []);

  // Load persisted tracks from IndexedDB and query backend health on boot
  useEffect(() => {
    let mounted = true;
    fetchBackendHealth().then((info) => {
      if (mounted && info) setBackendHealth(info);
    });
    getAllTracks()
      .then((loaded) => {
        if (!mounted) return;
        setTracks(loaded);
        if (loaded.length > 0) {
          setActiveTrackId(loaded[0].id);
          setSlotAId(loaded[0].id);
          if (loaded.length > 1) {
            setSlotBId(loaded[1].id);
          }
        }
      })
      .catch(() => {
        if (mounted) {
          showNotice('error', '读取本地作品库失败，请检查浏览器存储权限。');
        }
      });

    studioAudioEngine.setOnEnded(() => {
      setIsPlaying(false);
      setCurrentTime(0);
      setLevels({left: 0, right: 0});
    });

    return () => {
      mounted = false;
      studioAudioEngine.stop();
    };
  }, [showNotice]);

  // Load decoded AudioBuffer into Web Audio engine whenever mode or active track changes
  useEffect(() => {
    let cancelled = false;

    async function syncEngine() {
      if (activeTab === 'compare') {
        const trackA = tracks.find((t) => t.id === slotAId) || null;
        const trackB = tracks.find((t) => t.id === slotBId) || null;
        try {
          const [bufA, bufB] = await Promise.all([
            trackA
              ? studioAudioEngine.decodeTrack(trackA.id, trackA.audioBlob)
              : Promise.resolve(null),
            trackB
              ? studioAudioEngine.decodeTrack(trackB.id, trackB.audioBlob)
              : Promise.resolve(null),
          ]);
          if (cancelled) return;
          studioAudioEngine.loadABTracks(bufA, bufB, abActiveSlot);
          setDuration(studioAudioEngine.getDuration());
          setCurrentTime(0);
          setIsPlaying(false);
        } catch {
          if (!cancelled) {
            showNotice('error', '解码对比音轨失败，请检查音频格式。');
          }
        }
        return;
      }

      if (activeTrack) {
        try {
          const buf = await studioAudioEngine.decodeTrack(
            activeTrack.id,
            activeTrack.audioBlob
          );
          if (cancelled) return;
          studioAudioEngine.loadStudioTrack(buf, activeTrack.mix);
          setDuration(buf.duration);
          setCurrentTime(
            activeTrack.mix.loopEnabled ? activeTrack.mix.loopStart : 0
          );
          setIsPlaying(false);
        } catch {
          if (!cancelled) {
            showNotice('error', '音频解码失败，请重新导入或生成。');
          }
        }
      } else {
        studioAudioEngine.stop();
        setDuration(0);
        setCurrentTime(0);
        setIsPlaying(false);
      }
    }

    void syncEngine();
    return () => {
      cancelled = true;
    };
  }, [activeTab, activeTrack?.id, slotAId, slotBId]); // intentionally keyed by IDs so mix sliders don't reload track

  // Smooth RAF polling for playhead & real stereo VU meters
  useEffect(() => {
    if (!isPlaying) {
      setLevels({left: 0, right: 0});
      return;
    }

    let rafId = 0;
    const tick = () => {
      setCurrentTime(studioAudioEngine.getCurrentTime());
      setLevels(studioAudioEngine.getStereoLevels());
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Global Spacebar Play/Pause shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (studioAudioEngine.getIsPlaying()) {
          studioAudioEngine.pause();
          setIsPlaying(false);
        } else if (studioAudioEngine.getDuration() > 0) {
          studioAudioEngine.play();
          setIsPlaying(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleTogglePlay = () => {
    if (isPlaying) {
      studioAudioEngine.pause();
      setIsPlaying(false);
    } else {
      studioAudioEngine.play();
      setIsPlaying(true);
    }
  };

  const handleStop = () => {
    studioAudioEngine.stop();
    setIsPlaying(false);
    setCurrentTime(studioAudioEngine.getCurrentTime());
  };

  const handleSeek = (time: number) => {
    studioAudioEngine.seek(time);
    setCurrentTime(time);
  };

  const handleChangeVolume = (val: number) => {
    setMasterVolume(val);
    studioAudioEngine.setMasterVolume(val);
  };

  const handleChangeMix = (nextMix: MixSettings) => {
    if (!activeTrack) return;
    studioAudioEngine.updateMix(nextMix);

    setTracks((prev) =>
      prev.map((t) => (t.id === activeTrack.id ? {...t, mix: nextMix} : t))
    );

    if (mixSaveTimerRef.current) {
      window.clearTimeout(mixSaveTimerRef.current);
    }
    const targetId = activeTrack.id;
    mixSaveTimerRef.current = window.setTimeout(() => {
      void updateTrackMix(targetId, nextMix);
    }, 300);
  };

  const handleAnalyzeConceptImage = async () => {
    if (!conceptImageFile && !conceptImagePreview) {
      showNotice('error', '请先上传或选择一张游戏概念图。');
      return;
    }

    setIsAnalyzingImage(true);
    setNotice(null);
    try {
      const img = await urlOrFileToBase64(
        conceptImageFile || conceptImagePreview!
      );
      const analysis = await analyzeConceptImage(img.base64, img.mimeType);
      setParams((prev) => ({
        ...prev,
        title: analysis.title || prev.title,
        genre: analysis.genre || prev.genre,
        scene: analysis.scene || prev.scene,
        mood: analysis.mood || prev.mood,
        energy:
          typeof analysis.energy === 'number'
            ? Math.max(10, Math.min(100, analysis.energy))
            : prev.energy,
        bpm:
          typeof analysis.bpm === 'number'
            ? Math.max(60, Math.min(180, analysis.bpm))
            : prev.bpm,
        musicalKey: analysis.musicalKey || prev.musicalKey,
        instruments:
          Array.isArray(analysis.instruments) && analysis.instruments.length > 0
            ? analysis.instruments
            : prev.instruments,
        vocalMode: analysis.vocalMode || prev.vocalMode,
        customPrompt: analysis.customPrompt || prev.customPrompt,
      }));
      const analyzerLabel = analysis.analyzer
        ? analysis.analyzer.replace(/^(Qwen|Salesforce)\//, '')
        : 'AI';
      showNotice(
        'success',
        `已完成概念图氛围解析（引擎：${analyzerLabel}），已为你自动匹配题材、调性、BPM 与配器建议。`
      );
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : '画面解析失败，请稍后重试。'
      );
    } finally {
      setIsAnalyzingImage(false);
    }
  };

  const ingestAudioAsTrack = async (options: {
    blob: Blob;
    mimeType: string;
    title: string;
    trackParams: CompositionParams;
    resolvedPrompt: string;
    lyrics?: string;
    parentId?: string;
    variationLabel?: string;
    sourceType: TrackRecord['sourceType'];
  }): Promise<TrackRecord> => {
    const id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const buffer = await studioAudioEngine.decodeTrack(id, options.blob);
    const peaks = extractWaveformPeaks(buffer, 240);

    const record: TrackRecord = {
      id,
      title: options.title,
      createdAt: Date.now(),
      duration: buffer.duration,
      mimeType: options.mimeType,
      audioBlob: options.blob,
      peaks,
      params: options.trackParams,
      resolvedPrompt: options.resolvedPrompt,
      lyrics: options.lyrics,
      mix: {
        ...DEFAULT_MIX_SETTINGS,
        loopEnd: Number(buffer.duration.toFixed(2)),
      },
      parentId: options.parentId,
      variationLabel: options.variationLabel,
      sourceType: options.sourceType,
      favorite: false,
    };

    await saveTrack(record);
    setTracks((prev) => [record, ...prev]);
    setActiveTrackId(record.id);
    if (!slotAId) {
      setSlotAId(record.id);
    } else if (!slotBId) {
      setSlotBId(record.id);
    }
    return record;
  };

  const handleGenerateTrack = async () => {
    setIsGenerating(true);
    const targetSec = params.durationSeconds ?? 30;
    setGenerationStage(`正在构建 ${targetSec} 秒游戏配乐编曲提示词...`);
    setNotice(null);

    try {
      let imagePayload: {base64: string; mimeType: string} | undefined;
      if (conceptImageFile || conceptImagePreview) {
        setGenerationStage('正在融合游戏概念图视觉氛围与作曲参数...');
        const img = await urlOrFileToBase64(
          conceptImageFile || conceptImagePreview!
        );
        imagePayload = {base64: img.base64, mimeType: img.mimeType};
      }

      let referencePayload: {base64: string; strength: number} | undefined;
      if (referenceAudioFile && backendHealth?.supportsAudioToAudio) {
        setGenerationStage('正在解码并准备参考音频底稿（44.1kHz 立体声）...');
        const sliced = await sliceAudioBlobToWavBase64(
          referenceAudioFile,
          0,
          0,
          Math.min(47, targetSec)
        );
        referencePayload = {
          base64: sliced.base64,
          strength: referenceAudioStrength,
        };
      }

      const modelLabel = backendHealth?.model
        ? backendHealth.model.replace(/^(facebook|stabilityai)\//, '')
        : 'AI 音频模型';
      setGenerationStage(
        referencePayload
          ? `${modelLabel} 正在基于参考音频重绘 ${targetSec} 秒乐曲（请稍候）...`
          : `${modelLabel} 正在 GPU 上渲染 ${targetSec} 秒音轨（请稍候）...`
      );
      const result = await generateFullTrack(
        params,
        imagePayload,
        referencePayload
      );

      setGenerationStage('正在解码波形并写入本地作品库...');
      const finalTitle =
        params.title.trim() || `${params.genre} · ${params.mood}主题曲`;

      await ingestAudioAsTrack({
        blob: result.audioBlob,
        mimeType: result.mimeType,
        title: finalTitle,
        trackParams: {
          ...params,
          title: finalTitle,
          conceptImageUrl: conceptImagePreview || undefined,
        },
        resolvedPrompt: result.resolvedPrompt,
        lyrics: result.lyrics,
        sourceType: 'ai',
      });

      setActiveTab('studio');
      showNotice('success', `「${finalTitle}」已生成并载入波形微调台。`);
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : '配乐生成失败，请检查配置。'
      );
    } finally {
      setIsGenerating(false);
      setGenerationStage('');
    }
  };

  const handleGenerateVariation = async (payload: {
    presetLabel: string;
    directive: string;
    targetBpm: number;
    targetEnergy: number;
    useAudioRef: boolean;
    audioStrength: number;
  }) => {
    if (!activeTrack) return;
    setIsGeneratingVariation(true);
    setNotice(null);

    const originId = activeTrack.id;
    const rootParentId = activeTrack.parentId || activeTrack.id;

    try {
      let refAudioB64: string | undefined;
      let targetDuration = activeTrack.params.durationSeconds ?? Math.round(activeTrack.duration);
      if (payload.useAudioRef && backendHealth?.supportsAudioToAudio) {
        const useLoop =
          activeTrack.mix.loopEnabled &&
          activeTrack.mix.loopEnd > activeTrack.mix.loopStart + 0.5;
        const sliced = await sliceAudioBlobToWavBase64(
          activeTrack.audioBlob,
          useLoop ? activeTrack.mix.loopStart : 0,
          useLoop ? activeTrack.mix.loopEnd : 0,
          47
        );
        refAudioB64 = sliced.base64;
        targetDuration = Math.max(8, Math.min(47, Math.round(sliced.durationSeconds)));
      }

      const result = await generateThemeVariation({
        originalParams: activeTrack.params,
        originalPrompt: activeTrack.resolvedPrompt,
        variationType: payload.presetLabel,
        variationDirection: payload.directive,
        targetBpm: payload.targetBpm,
        targetEnergy: payload.targetEnergy,
        durationSeconds: targetDuration,
        referenceAudioBase64: refAudioB64,
        audioStrength: payload.audioStrength,
      });

      const nextTitle = `${activeTrack.title}（${payload.presetLabel}）`;
      const created = await ingestAudioAsTrack({
        blob: result.audioBlob,
        mimeType: result.mimeType,
        title: nextTitle,
        trackParams: {
          ...activeTrack.params,
          title: nextTitle,
          bpm: payload.targetBpm,
          energy: payload.targetEnergy,
        },
        resolvedPrompt: result.resolvedPrompt,
        lyrics: result.lyrics,
        parentId: rootParentId,
        variationLabel: payload.presetLabel,
        sourceType: 'variation',
      });

      // Pre-load original and variation into A/B slots for instant comparison
      setSlotAId(originId);
      setSlotBId(created.id);
      showNotice(
        'success',
        `主题变奏「${nextTitle}」已生成！原版与变奏已自动预装至 A/B 对比台。`
      );
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'AI 变奏生成失败。'
      );
    } finally {
      setIsGeneratingVariation(false);
    }
  };

  const handleImportLocalAudio = async (file: File) => {
    setNotice(null);
    try {
      const cleanName = file.name.replace(/\.[^/.]+$/, '') || '本地导入音轨';
      await ingestAudioAsTrack({
        blob: file,
        mimeType: file.type || 'audio/mpeg',
        title: cleanName,
        trackParams: {
          ...params,
          title: cleanName,
          scene: '本地音频母带导入精修',
        },
        resolvedPrompt: `Imported local audio file: ${file.name}`,
        sourceType: 'imported',
      });
      setActiveTab('studio');
      showNotice(
        'success',
        `已导入「${cleanName}」，现可直接体验 EQ、混响、循环裁切与 WAV 导出。`
      );
    } catch {
      showNotice('error', '无法解码该音频文件，请使用标准 MP3、WAV 或 OGG 文件。');
    }
  };

  const handleExportMp3 = (track?: TrackRecord) => {
    const target = track || activeTrack;
    if (!target) return;
    const ext = target.mimeType.includes('wav')
      ? 'wav'
      : target.mimeType.includes('ogg')
        ? 'ogg'
        : 'mp3';
    triggerFileDownload(target.audioBlob, `${target.title}_original.${ext}`);
    showNotice('info', `已开始下载原版母带「${target.title}_original.${ext}」。`);
  };

  const handleExportWav = async () => {
    if (!activeTrack) return;
    setIsExportingWav(true);
    setNotice(null);
    try {
      const buffer = await studioAudioEngine.decodeTrack(
        activeTrack.id,
        activeTrack.audioBlob
      );
      const wavBlob = await renderProcessedWav(buffer, activeTrack.mix);
      const suffix = activeTrack.mix.loopEnabled ? '_loop_master' : '_master';
      triggerFileDownload(wavBlob, `${activeTrack.title}${suffix}.wav`);
      showNotice(
        'success',
        `已完成离线母带渲染并导出无损 WAV（${activeTrack.mix.loopEnabled ? '含循环区间裁切与实时效果' : '含当前实时混音效果'}）。`
      );
    } catch {
      showNotice('error', '离线 WAV 渲染失败，请重试。');
    } finally {
      setIsExportingWav(false);
    }
  };

  const handleToggleFavorite = async (trackId: string) => {
    const target = tracks.find((t) => t.id === trackId);
    if (!target) return;
    const nextFav = !target.favorite;
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? {...t, favorite: nextFav} : t))
    );
    await updateTrackMeta(trackId, {favorite: nextFav});
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (activeTrackId === trackId) {
      studioAudioEngine.stop();
      setIsPlaying(false);
    }
    await deleteTrack(trackId);
    setTracks((prev) => {
      const remaining = prev.filter((t) => t.id !== trackId);
      if (activeTrackId === trackId) {
        setActiveTrackId(remaining[0]?.id ?? null);
      }
      if (slotAId === trackId) {
        setSlotAId(remaining[0]?.id ?? null);
      }
      if (slotBId === trackId) {
        setSlotBId(remaining[1]?.id ?? remaining[0]?.id ?? null);
      }
      return remaining;
    });
    showNotice('info', '已从本地作品库移除该曲目。');
  };

  const handleLoadABCompare = (trackAId: string, trackBId: string) => {
    setSlotAId(trackAId);
    setSlotBId(trackBId);
    setAbActiveSlot('A');
    setActiveTab('compare');
  };

  const handleSwitchABSlot = (slot: ABSlot) => {
    setAbActiveSlot(slot);
    studioAudioEngine.setABSlot(slot);
  };

  const relatedTracks = useMemo(() => {
    if (!activeTrack) return [];
    const rootId = activeTrack.parentId || activeTrack.id;
    return tracks.filter((t) => t.id === rootId || t.parentId === rootId);
  }, [tracks, activeTrack]);

  const activeABTrackTitle = useMemo(() => {
    const id = abActiveSlot === 'A' ? slotAId : slotBId;
    return tracks.find((t) => t.id === id)?.title ?? null;
  }, [tracks, abActiveSlot, slotAId, slotBId]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0D10] text-[#E6EAF0]">
      {/* Strict 3-Zone Top Bar */}
      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          studioAudioEngine.pause();
          setIsPlaying(false);
          setActiveTab(tab);
        }}
        onNewTrack={() => {
          setActiveTab('studio');
          setParams({...SCENE_PRESETS[0].params});
          setConceptImageFile(null);
          setConceptImagePreview(SCENE_PRESETS[0].conceptImageUrl ?? null);
        }}
        trackCount={tracks.length}
        backendHealth={backendHealth}
      />

      {/* Actionable Notice Strip */}
      {notice && (
        <div
          role="status"
          className={`px-6 py-2 text-xs border-b flex items-center justify-between gap-4 shrink-0 ${
            notice.type === 'error'
              ? 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#FCA5A5]'
              : notice.type === 'success'
                ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#6EE7B7]'
                : 'bg-[#1A2029] border-[#262E3B] text-[#D1D8E3]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {notice.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-[#EF4444]" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#10B981]" />
            )}
            <span className="truncate">{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="关闭提示"
            className="text-[#8B95A5] hover:text-[#F8FAFC] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Workspace Area */}
      <main className="flex-1 min-h-0 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden">
        {activeTab === 'studio' && (
          <>
            <ComposerSidebar
              params={params}
              onChangeParams={setParams}
              conceptImageFile={conceptImageFile}
              conceptImagePreview={conceptImagePreview}
              onSelectConceptFile={(file, preview) => {
                setConceptImageFile(file);
                setConceptImagePreview(preview);
              }}
              onAnalyzeConceptImage={handleAnalyzeConceptImage}
              onGenerate={handleGenerateTrack}
              isAnalyzingImage={isAnalyzingImage}
              isGenerating={isGenerating}
              onImportLocalAudio={handleImportLocalAudio}
              backendHealth={backendHealth}
              referenceAudioFile={referenceAudioFile}
              referenceAudioUrl={referenceAudioUrl}
              referenceAudioStrength={referenceAudioStrength}
              onSelectReferenceAudio={(file, url) => {
                setReferenceAudioFile(file);
                setReferenceAudioUrl(url);
              }}
              onChangeReferenceStrength={setReferenceAudioStrength}
            />

            <div className="flex-1 md:min-h-0 md:overflow-y-auto p-5 lg:p-6">
              {isGenerating ? (
                <div className="h-full min-h-[420px] flex items-center justify-center">
                  <div className="max-w-md w-full bg-[#13171D] border border-[#262E3B] rounded-lg p-8 text-center space-y-4">
                    <Loader2 className="w-8 h-8 text-[#E5A024] animate-spin mx-auto" />
                    <div className="space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#F8FAFC]">
                        正在创作 2–3 分钟完整游戏配乐
                      </h2>
                      <p className="text-xs text-[#8B95A5] leading-relaxed">
                        {generationStage || '正在生成音频母带...'}
                      </p>
                    </div>
                    <div className="pt-2 text-[11px] font-mono tabular-nums text-[#6B778C]">
                      {params.genre} · {params.musicalKey} · {params.bpm} BPM
                    </div>
                  </div>
                </div>
              ) : !activeTrack ? (
                /* Zero-State Studio Canvas */
                <div className="h-full min-h-[440px] flex items-center justify-center">
                  <div className="max-w-xl w-full bg-[#13171D] border border-[#262E3B] rounded-lg p-8 space-y-6">
                    <div className="flex items-start gap-4">
                      <div className="w-11 h-11 rounded-md bg-[#1A2029] border border-[#262E3B] flex items-center justify-center shrink-0">
                        <Music2 className="w-5 h-5 text-[#E5A024]" />
                      </div>
                      <div className="space-y-1.5">
                        <h1 className="text-base font-semibold text-[#F8FAFC] text-balance">
                          开始创作你的 2–3 分钟游戏原声配乐
                        </h1>
                        <p className="text-xs text-[#8B95A5] leading-relaxed">
                          在左侧选择游戏场景模板或上传概念原画，设置调性、BPM、叙事结构与配器后点击「生成完整配乐」。生成后即可在此进行波形循环裁切、实时 EQ 与混响精修、AI 变奏衍生及 A/B 同步对比。
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#262E3B] text-xs">
                      <div className="space-y-1">
                        <div className="font-semibold text-[#E6EAF0]">
                          01. 完整叙事作曲
                        </div>
                        <p className="text-[11px] text-[#8B95A5] leading-relaxed">
                          支持四段起承转合编排与概念图氛围解析，直出 2–3 分钟原声母带。
                        </p>
                      </div>
                      <div className="space-y-1">
                        <div className="font-semibold text-[#E6EAF0]">
                          02. 零延迟后期精修
                        </div>
                        <p className="text-[11px] text-[#8B95A5] leading-relaxed">
                          Web Audio 实时调节 3 段 EQ、空间混响、变速与局内无缝 Loop 裁切。
                        </p>
                      </div>
                      <div className="space-y-1">
                        <div className="font-semibold text-[#E6EAF0]">
                          03. 变奏与 A/B 对比
                        </div>
                        <p className="text-[11px] text-[#8B95A5] leading-relaxed">
                          一键派生探索/战斗变奏，双轨同步时间轴瞬切试听并导出 16-bit WAV。
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#262E3B]">
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={handleGenerateTrack}
                        className="px-4 py-2 text-xs font-semibold rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Music2 className="w-3.5 h-3.5" />
                        按当前参数生成配乐（2–3 分钟）
                      </button>
                      <label className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#262E3B] bg-[#0B0D10] text-[#2EC4B6] hover:border-[#2EC4B6] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        导入本地音频试音
                        <input
                          type="file"
                          accept="audio/*"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (file) await handleImportLocalAudio(file);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              ) : (
                /* Active Track Studio Workbench */
                <div className="max-w-5xl mx-auto space-y-5">
                  {/* Track Identity Header (Clean unboxed metadata) */}
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2.5">
                        <h1 className="text-lg font-semibold text-[#F8FAFC] truncate">
                          {activeTrack.title}
                        </h1>
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(activeTrack.id)}
                          aria-label="收藏当前曲目"
                          className={`p-1 rounded transition-colors cursor-pointer ${
                            activeTrack.favorite
                              ? 'text-[#E5A024]'
                              : 'text-[#6B778C] hover:text-[#E6EAF0]'
                          }`}
                        >
                          <Star
                            className={`w-4 h-4 ${
                              activeTrack.favorite ? 'fill-current' : ''
                            }`}
                          />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#8B95A5] font-mono tabular-nums">
                        <span>{activeTrack.params.genre}</span>
                        <span aria-hidden="true">·</span>
                        <span>{activeTrack.params.mood}</span>
                        <span aria-hidden="true">·</span>
                        <span>{activeTrack.params.musicalKey}</span>
                        <span aria-hidden="true">·</span>
                        <span>{activeTrack.params.bpm} BPM</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDurationCompact(activeTrack.duration)}</span>
                        {activeTrack.variationLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#E5A024]">
                              {activeTrack.variationLabel}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {tracks.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            const other =
                              tracks.find((t) => t.id !== activeTrack.id) ||
                              tracks[0];
                            handleLoadABCompare(activeTrack.id, other.id);
                          }}
                          className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#262E3B] bg-[#13171D] text-[#2EC4B6] hover:border-[#2EC4B6] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          进入 A/B 对比
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Interactive Waveform & Loop Trim Editor */}
                  <WaveformEditor
                    peaks={activeTrack.peaks}
                    duration={activeTrack.duration}
                    currentTime={currentTime}
                    mix={activeTrack.mix}
                    onSeek={handleSeek}
                    onChangeMix={handleChangeMix}
                  />

                  {/* Real-time Web Audio Post-Processing Rack */}
                  <MixerRack
                    mix={activeTrack.mix}
                    duration={activeTrack.duration}
                    onChangeMix={handleChangeMix}
                    onExportMp3={() => handleExportMp3(activeTrack)}
                    onExportWav={handleExportWav}
                    isExportingWav={isExportingWav}
                  />

                  {/* AI Theme Variation Generator & Family Tree */}
                  <VariationPanel
                    track={activeTrack}
                    relatedTracks={relatedTracks}
                    isGeneratingVariation={isGeneratingVariation}
                    supportsAudioToAudio={Boolean(
                      backendHealth?.supportsAudioToAudio
                    )}
                    onGenerateVariation={handleGenerateVariation}
                    onSelectTrack={(id) => setActiveTrackId(id)}
                    onLoadABCompare={handleLoadABCompare}
                  />
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'compare' && (
          <ABCompareView
            tracks={tracks}
            slotAId={slotAId}
            slotBId={slotBId}
            activeSlot={abActiveSlot}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            onSelectSlotA={(id) => setSlotAId(id)}
            onSelectSlotB={(id) => setSlotBId(id)}
            onSwitchActiveSlot={handleSwitchABSlot}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeek}
            onGoToStudio={() => setActiveTab('studio')}
            onImportLocalAudio={handleImportLocalAudio}
          />
        )}

        {activeTab === 'library' && (
          <LibraryView
            tracks={tracks}
            activeTrackId={activeTrackId}
            onOpenInStudio={(id) => {
              setActiveTrackId(id);
              setActiveTab('studio');
            }}
            onAssignAB={(slot, id) => {
              if (slot === 'A') setSlotAId(id);
              else setSlotBId(id);
              setActiveTab('compare');
            }}
            onToggleFavorite={handleToggleFavorite}
            onDeleteTrack={handleDeleteTrack}
            onDownloadOriginal={handleExportMp3}
            onImportLocalAudio={handleImportLocalAudio}
            onGoToStudio={() => setActiveTab('studio')}
          />
        )}
      </main>

      {/* Fixed Bottom DAW Transport Bar */}
      <TransportBar
        activeTab={activeTab}
        activeTrack={activeTrack}
        abActiveSlot={abActiveSlot}
        abTrackTitle={activeABTrackTitle}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        loopEnabled={Boolean(activeTrack?.mix.loopEnabled)}
        masterVolume={masterVolume}
        levels={levels}
        onTogglePlay={handleTogglePlay}
        onStop={handleStop}
        onToggleLoop={() => {
          if (!activeTrack) return;
          handleChangeMix({
            ...activeTrack.mix,
            loopEnabled: !activeTrack.mix.loopEnabled,
          });
        }}
        onChangeVolume={handleChangeVolume}
        onSwitchABSlot={handleSwitchABSlot}
        onQuickExportWav={() => void handleExportWav()}
      />
    </div>
  );
}
