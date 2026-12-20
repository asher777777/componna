import React, { useState } from 'react';
import {
  CreditCard,
  Receipt,
  Clock,
  Settings,
  Sun,
  Moon,
} from 'lucide-react';
import { useSystemConnection } from '../../core/connection/SystemConnectionContext';
import { NedarimProvider, useNedarimContext } from './context/NedarimContext';
import { NedarimQuickMetricsBar } from './components/NedarimQuickMetricsBar';
import { NedarimTerminalTab } from './components/NedarimTerminalTab';
import { NedarimManualReceiptsTab } from './components/NedarimManualReceiptsTab';
import { NedarimTransactionsLogTab } from './components/NedarimTransactionsLogTab';
import { NedarimSettingsTab } from './components/NedarimSettingsTab';

const KosNedarimInnerContent: React.FC = () => {
  const { apiKeys } = useSystemConnection();
  const { isDark, toggleTheme } = useNedarimContext();
  const [activeTab, setActiveTab] = useState<'terminal' | 'manual_receipts' | 'reports' | 'settings'>('terminal');

  const isConfigured = Boolean(apiKeys.nedarimMosadId?.trim() && apiKeys.nedarimApiValid?.trim());
  const isNedarimActiveProvider = apiKeys.paymentProvider === 'nedarim';

  return (
    <div
      className={`min-h-screen transition-colors duration-200 p-4 sm:p-6 lg:p-8 ${
        isDark ? 'bg-[#0b0f19] text-white' : 'bg-slate-50 text-slate-900'
      }`}
      dir="rtl"
    >
      <div className="max-w-7xl mx-auto space-y-4">
        {/* סרגל בקרה עליון: מיתוג, מצב יום/לילה, סטטוס חיבור לנדרים פלוס */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-0.5 bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 rounded-full text-xs font-bold">
              KosNedarim v2.0 Pro
            </span>
            <h1 className={`text-sm sm:text-base font-black ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
              קושנדרים — נדרים פלוס
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 mr-auto">
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'מעבר למצב יום (בהיר)' : 'מעבר למצב לילה (כהה)'}
              aria-label={isDark ? 'מעבר למצב יום (בהיר)' : 'מעבר למצב לילה (כהה)'}
              className={`p-2 sm:px-3 sm:py-1.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer shadow-sm ${
                isDark
                  ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-amber-300'
                  : 'bg-white hover:bg-slate-100 border-slate-200 text-indigo-600'
              }`}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600 shrink-0" />
              )}
              <span className="hidden sm:inline font-semibold">{isDark ? 'יום' : 'לילה'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                isConfigured
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/20'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-500 hover:bg-amber-500/20'
              }`}
            >
              <div className={`w-2 h-2 rounded-full ${isConfigured ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              <span>{isConfigured ? 'מסוף נדרים מחובר' : 'נדרים: לא מוגדר (הגדר)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                isNedarimActiveProvider
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/20'
                  : isDark
                  ? 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600'
                  : 'bg-slate-100 border-slate-200 text-slate-500 hover:border-slate-300'
              }`}
            >
              <div className={`w-2 h-2 rounded-full ${isNedarimActiveProvider ? 'bg-emerald-500' : 'bg-slate-400'}`} />
              <span>{isNedarimActiveProvider ? 'ספק סליקה פעיל' : 'הפעל כספק פעיל'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`px-3.5 py-1.5 border font-bold rounded-xl text-xs transition flex items-center gap-2 cursor-pointer shadow-sm ${
                isDark
                  ? 'bg-indigo-600/20 hover:bg-indigo-600/30 border-indigo-500/40 text-indigo-300'
                  : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700'
              }`}
            >
              <Settings className="w-4 h-4 text-indigo-500" />
              <span>הגדרות API</span>
            </button>
          </div>
        </div>

        {/* באנר מדדים פיננסיים מהירים */}
        <NedarimQuickMetricsBar />

        {/* תפריט לשוניות (Tabs) */}
        <div
          className={`flex overflow-x-auto gap-2 p-1.5 border rounded-2xl backdrop-blur-md ${
            isDark
              ? 'bg-[#141824]/90 border-slate-800/80'
              : 'bg-white/90 border-slate-200 shadow-sm'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('terminal')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'terminal'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            מסוף סליקה מהיר (אשראי / Bit / הו&quot;ק)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('manual_receipts')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'manual_receipts'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Receipt className="w-4 h-4" />
            הפקת קבלה / חשבונית ידנית (405/400/320)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'reports'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Clock className="w-4 h-4" />
            יומן עסקאות וקופות פעילות
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'settings'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Settings className="w-4 h-4" />
            הגדרות חיבור ו-API
          </button>
        </div>

        {/* תוכן הטאב הפעיל */}
        <div className="pt-2">
          {activeTab === 'terminal' && <NedarimTerminalTab />}
          {activeTab === 'manual_receipts' && <NedarimManualReceiptsTab />}
          {activeTab === 'reports' && <NedarimTransactionsLogTab />}
          {activeTab === 'settings' && <NedarimSettingsTab />}
        </div>
      </div>
    </div>
  );
};

export const KosNedarimStandaloneView: React.FC = () => {
  return (
    <NedarimProvider>
      <KosNedarimInnerContent />
    </NedarimProvider>
  );
};
