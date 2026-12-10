import React from 'react';
import { useHomeBrain, MainTab, SubScreen } from '../../context/HomeBrainContext';
import { buildBreadcrumbs } from '../../lib/navigation';
import { ArrowLeft, ChevronRight, Home } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  showBack?: boolean;
  onBack?: () => void;
  badge?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  actions,
  showBack = true,
  onBack,
  badge
}) => {
  const { activeTab, activeSubScreen, setActiveTab, navigateToSubScreen, goBack } = useHomeBrain();

  const breadcrumbs = buildBreadcrumbs(activeTab, activeSubScreen);
  // Stop breadcrumb at the parent so it doesn't repeat the page title directly underneath it
  const parentCrumbs = breadcrumbs.length > 1
    ? breadcrumbs.slice(0, -1)
    : [{ label: 'Dashboard', tab: 'dashboard' as MainTab, sub: 'none' as SubScreen }];

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      goBack();
    }
  };

  const handleBreadcrumbClick = (tab: MainTab, sub: SubScreen) => {
    if (sub === 'none') {
      setActiveTab(tab);
      navigateToSubScreen('none');
    } else {
      setActiveTab(tab);
      navigateToSubScreen(sub);
    }
  };

  return (
    <div className="mb-6 space-y-3">
      {/* Breadcrumb row & Back button */}
      <div className="flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap text-slate-500 dark:text-slate-400">
          {showBack && (
            <button
              onClick={handleBack}
              className="mr-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#141C2E] hover:bg-brand-50 dark:hover:bg-[#1A243B] text-slate-700 dark:text-slate-200 hover:text-brand-800 dark:hover:text-white font-bold transition-all border border-[#eadfbe] dark:border-white/10 shadow-sm hover:scale-105"
              title="Return to previous screen"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
              <span>Back</span>
            </button>
          )}

          {parentCrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />}
              <button
                onClick={() => handleBreadcrumbClick(crumb.tab, crumb.sub)}
                className="hover:text-brand-700 dark:hover:text-brand-300 flex items-center gap-1 truncate max-w-[140px] sm:max-w-xs text-slate-500 dark:text-slate-400 font-mono"
              >
                {idx === 0 && <Home className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />}
                <span>{crumb.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>

        {badge && <div>{badge}</div>}
      </div>

      {/* Main Title & Action Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-[#eadfbe] dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2 font-mono">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
              {subtitle}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex items-center gap-2 self-stretch sm:self-auto shrink-0">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
};
export default PageHeader;
