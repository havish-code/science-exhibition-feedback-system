export type AppRoute = 'visitor' | 'admin';

interface TopNavProps {
  schoolName: string;
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

/**
 * Clean Top Bar:
 * Single-line Brand wordmark only for regular visitors.
 */
export function TopNav({ schoolName, onNavigate }: TopNavProps) {
  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onNavigate('visitor')}
          className="text-base sm:text-lg font-bold tracking-tight text-[#0B1528] truncate max-w-[260px] sm:max-w-[420px] whitespace-nowrap shrink-0 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-2 rounded"
        >
          {schoolName}
        </button>
      </div>
    </header>
  );
}
