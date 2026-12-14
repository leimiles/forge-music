import {Plus} from 'lucide-react';
import {BackendHealth, WorkspaceTab} from '../types/studio';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onNewTrack: () => void;
  trackCount: number;
  backendHealth?: BackendHealth | null;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onNewTrack,
  trackCount,
  backendHealth,
}: TopBarProps) {
  const shortModel = backendHealth?.model
    ? backendHealth.model.replace(/^(facebook|stabilityai)\//, '')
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
    <header className="h-14 shrink-0 bg-[#0B0D10] border-b border-[#262E3B] px-6 flex items-center justify-between gap-6">
      {/* Zone 1: Brand Wordmark + Engine Status */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('studio')}
          className="text-base font-bold tracking-tight text-[#F8FAFC] hover:text-[#E5A024] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E5A024] rounded-sm"
        >
          OSTForge
        </button>
        {shortModel && (
          <span
            title={`后端引擎：${backendHealth?.model}${backendHealth?.gpu ? ` · ${backendHealth.gpu}` : ''}`}
            className="hidden lg:inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-mono rounded border border-[#262E3B] bg-[#13171D] text-[#8B95A5]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#2EC4B6]" />
            {shortModel}
            {backendHealth?.gpu ? ` · ${backendHealth.gpu.replace(/^NVIDIA\s+/i, '')}` : ''}
          </span>
        )}
      </div>

      {/* Zone 2: Clean single-line text navigation */}
      <nav
        aria-label="主工作区导航"
        className="flex items-center gap-7 h-full overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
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
          onClick={onNewTrack}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#E5A024] text-[#0B0D10] hover:bg-[#F4B942] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A024]"
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          新建配乐
        </button>
      </div>
    </header>
  );
}
