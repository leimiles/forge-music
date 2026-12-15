import {useMemo, useState} from 'react';
import {
  Download,
  FolderOpen,
  ArrowUpRight,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {formatDurationCompact} from '../services/audioEngine';
import {TrackRecord} from '../types/studio';

interface LibraryViewProps {
  tracks: TrackRecord[];
  activeTrackId: string | null;
  onOpenInStudio: (trackId: string) => void;
  onAssignAB: (slot: 'A' | 'B', trackId: string) => void;
  onToggleFavorite: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onDownloadOriginal: (track: TrackRecord) => void;
  onImportLocalAudio: (file: File) => Promise<void>;
  onGoToStudio: () => void;
}

type FilterKey = 'all' | 'favorite' | 'ai' | 'variation' | 'imported';

export function LibraryView({
  tracks,
  activeTrackId,
  onOpenInStudio,
  onAssignAB,
  onToggleFavorite,
  onDeleteTrack,
  onDownloadOriginal,
  onImportLocalAudio,
  onGoToStudio,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks.filter((t) => {
      if (filter === 'favorite' && !t.favorite) return false;
      if (filter === 'ai' && t.sourceType !== 'ai') return false;
      if (filter === 'variation' && t.sourceType !== 'variation') return false;
      if (filter === 'imported' && t.sourceType !== 'imported') return false;

      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.sourceType !== 'imported' && (t.params.genre.toLowerCase().includes(q) ||
        t.params.scene.toLowerCase().includes(q) ||
        t.params.mood.toLowerCase().includes(q)))
      );
    });
  }, [tracks, query, filter]);

  const filterTabs: Array<{id: FilterKey; label: string}> = [
    {id: 'all', label: '全部曲目'},
    {id: 'favorite', label: '已收藏'},
    {id: 'ai', label: 'AI 原曲'},
    {id: 'variation', label: 'AI 变奏'},
    {id: 'imported', label: '本地导入'},
  ];

  const sourceLabel = (t: TrackRecord) => {
    if (t.sourceType === 'variation') return t.variationLabel || 'AI 变奏';
    if (t.sourceType === 'imported') return '本地导入';
    return 'AI 原曲';
  };

  return (
    <div className="library flex-1 overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header & Search/Filter Toolbar */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-[#F8FAFC]">
              本地作品库
            </h1>
            <p className="text-xs text-[#8B95A5] mt-1">
              作品与混音保存在此浏览器。清除网站数据前，请下载要保留的音频。
            </p>
          </div>

          <label className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#262E3B] bg-[#13171D] text-[#E6EAF0] hover:border-[#2EC4B6] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5 text-[#2EC4B6]" />
            导入本地音频 (MP3 / WAV)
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

        {/* Search & Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-md bg-[#13171D] border border-[#262E3B] overflow-x-auto">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[#1A2029] text-[#F8FAFC] font-medium'
                    : 'text-[#8B95A5] hover:text-[#D1D8E3]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#6B778C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search" aria-label="搜索作品"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索曲目名、场景、情绪..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-md bg-[#13171D] border border-[#262E3B] text-[#F8FAFC] placeholder-[#5B6678] focus:outline-none focus:border-[#E5A024]"
            />
          </div>
        </div>

        {/* Empty State */}
        {tracks.length === 0 ? (
          <div className="bg-[#13171D] border border-[#262E3B] rounded-lg p-12 text-center space-y-4">
            <div className="w-11 h-11 rounded-md bg-[#1A2029] border border-[#262E3B] mx-auto flex items-center justify-center">
              <FolderOpen className="w-5 h-5 text-[#E5A024]" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                作品库暂无配乐资产
              </h2>
              <p className="text-xs text-[#8B95A5] max-w-md mx-auto leading-relaxed">
                在创作台使用 AI 生成配乐，或导入已有音频文件进行实时混音微调与循环裁切。
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onGoToStudio}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                创作第一首配乐
              </button>
            </div>
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="bg-[#13171D] border border-[#262E3B] rounded-lg p-8 text-center text-xs text-[#8B95A5]">
            没有符合条件的曲目。
            <button className="text-studio-teal underline" onClick={() => {setQuery(''); setFilter('all');}}>清除筛选</button>
          </div>
        ) : (
          /* High-Density Studio Table */
          <div className="bg-[#13171D] border border-[#262E3B] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#262E3B] bg-[#0E1116] text-[11px] text-[#8B95A5]">
                    <th className="py-2.5 px-4 font-medium">曲目名称与规格</th>
                    <th className="py-2.5 px-4 font-medium">来源 / 版本</th>
                    <th className="py-2.5 px-4 font-medium text-right">时长</th>
                    <th className="py-2.5 px-4 font-medium text-right">创建时间</th>
                    <th className="py-2.5 px-4 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#262E3B] text-xs">
                  {filteredTracks.map((track) => {
                    const isCurrent = track.id === activeTrackId;
                    const dateStr = new Date(track.createdAt).toLocaleString(
                      'zh-CN',
                      {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      }
                    );
                    return (
                      <tr
                        key={track.id}
                        className={`transition-colors ${
                          isCurrent
                            ? 'bg-[#1A2029]'
                            : 'hover:bg-[#171C24]'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => onOpenInStudio(track.id)}
                              aria-label={`在工作台打开 ${track.title}`}
                              className="w-7 h-7 rounded bg-[#0B0D10] border border-[#262E3B] hover:border-[#E5A024] text-[#E5A024] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5 fill-current" />
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenInStudio(track.id)}
                                className="font-semibold text-[#F8FAFC] hover:text-[#E5A024] transition-colors truncate block max-w-[260px] text-left cursor-pointer"
                              >
                                {track.title}
                              </button>
                              <div className="text-[11px] text-[#8B95A5] font-mono tabular-nums truncate max-w-[340px]">
                                {track.sourceType === 'imported' ? track.mimeType :
                                  `${track.params.genre} · ${track.params.musicalKey} · ${track.params.bpm} BPM · ${track.params.mood}`}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 text-[#C8D0DC] whitespace-nowrap">
                          {sourceLabel(track)}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#E6EAF0] whitespace-nowrap">
                          {formatDurationCompact(track.duration)}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#8B95A5] whitespace-nowrap">
                          {dateStr}
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onAssignAB('A', track.id)}
                              title="载入 A/B 对比台 A 通道"
                              className="px-2 py-1 text-[11px] font-mono font-semibold rounded border border-[#262E3B] bg-[#0B0D10] text-[#E5A024] hover:border-[#E5A024] transition-colors cursor-pointer"
                            >
                              A
                            </button>
                            <button
                              type="button"
                              onClick={() => onAssignAB('B', track.id)}
                              title="载入 A/B 对比台 B 通道"
                              className="px-2 py-1 text-[11px] font-mono font-semibold rounded border border-[#262E3B] bg-[#0B0D10] text-[#2EC4B6] hover:border-[#2EC4B6] transition-colors cursor-pointer"
                            >
                              B
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(track.id)}
                              aria-pressed={track.favorite} aria-label="收藏曲目"
                              className={`p-1.5 rounded border border-[#262E3B] bg-[#0B0D10] transition-colors cursor-pointer ${
                                track.favorite
                                  ? 'text-[#E5A024] border-[#E5A024]/50'
                                  : 'text-[#8B95A5] hover:text-[#E6EAF0]'
                              }`}
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  track.favorite ? 'fill-current' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDownloadOriginal(track)}
                              aria-label="下载原版音频"
                              className="p-1.5 rounded border border-[#262E3B] bg-[#0B0D10] text-[#8B95A5] hover:text-[#E6EAF0] transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTrack(track.id)}
                              aria-label="删除曲目"
                              className="p-1.5 rounded border border-[#262E3B] bg-[#0B0D10] text-[#8B95A5] hover:text-[#EF4444] hover:border-[#EF4444]/50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
