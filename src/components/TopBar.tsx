import {Plus} from 'lucide-react';
import {WorkspaceTab} from '../types/studio';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onNewTrack: () => void;
  trackCount: number;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onNewTrack,
  trackCount,
}: TopBarProps) {
  const navItems: Array<{id: WorkspaceTab; label: string}> = [
    {id: 'studio', label: '创作与精修'},
    {id: 'compare', label: 'A/B 对比台'},
    {
      id: 'library',
      label: trackCount > 0 ? `作品库 (${trackCount})` : '作品库',
    },
  ];

  return (
    <header className="h-14 shrink-0 bg-[#0B0D10] border-b border-[#262E3B] px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Single-element Brand Wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('studio')}
        className="text-base font-bold tracking-tight text-[#F8FAFC] hover:text-[#E5A024] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E5A024] rounded-sm"
      >
        OSTForge
      </button>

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
