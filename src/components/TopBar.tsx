import {Plus} from 'lucide-react';
import {BackendHealth, WorkspaceTab} from '../types/studio';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onNewTrack: () => void;
  trackCount: number;
  checking: boolean;
  busy: boolean;
  onReconnect: () => void;
  backendHealth?: BackendHealth | null;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onNewTrack,
  trackCount, checking, busy, onReconnect,
  backendHealth,
}: TopBarProps) {
  const shortModel = backendHealth?.model
    ? backendHealth.model.split('/').pop()
    : null;
  const navItems: Array<{id: WorkspaceTab; label: string}> = [
    {id: 'studio', label: '创作与精修'},
    {id: 'compare', label: 'A/B 对比台'},
    {
      id: 'library',
      label: trackCount > 0 ? `作品库 (${trackCount})` : '作品库',
    },
  ];

  return (
    <header className="min-h-14 flex-wrap lg:flex-nowrap shrink-0 bg-[#0B0D10] border-b border-[#262E3B] px-3 sm:px-6 pt-2 lg:pt-0 flex items-center justify-between gap-2">
      {/* Zone 1: Brand Wordmark + Engine Status */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('studio')}
          className="text-base font-bold tracking-tight text-[#F8FAFC] hover:text-[#E5A024] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E5A024] rounded-sm"
        >
          OSTForge
        </button>
        <button onClick={onReconnect} disabled={checking || busy}
          title="点击重新检查生成服务" className="text-xs text-studio-teal truncate max-w-[40vw] lg:max-w-[220px]">
          {checking ? '正在连接…' : backendHealth?.hasApiKey === false ? '未配置密钥 · 重试' :
            backendHealth?.ok ? `● ${shortModel || 'Gemini'}${backendHealth.gpu?.includes('CPU') ? ' · CPU' : ''}` : '本地模式 · 重连'}
        </button>
      </div>

      {/* Zone 2: Clean single-line text navigation */}
      <nav
        aria-label="主工作区导航"
        className="flex items-center gap-2 lg:gap-7 h-10 lg:h-14 order-last lg:order-none w-full lg:w-auto justify-between"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              aria-current={isActive ? 'page' : undefined}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative h-full flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E5A024] ${
                isActive
                  ? 'text-[#F8FAFC]'
                  : 'text-[#8B95A5] hover:text-[#D1D8E3]'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#E5A024]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single Primary Action */}
      <div className="shrink-0">
        <button
          type="button"
          disabled={busy} onClick={onNewTrack}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A024]"
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          新建配乐
        </button>
      </div>
    </header>
  );
}
