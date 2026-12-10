import React, { useState } from 'react';
import { useHomeBrain } from '../../context/HomeBrainContext';
import { ImportantReminders } from './ImportantReminders';
import { CognitiveCommandCenter } from './CognitiveCommandCenter';
import { HouseholdActivityFeed } from './HouseholdActivityFeed';
import { CalendarCard } from '../modules/CalendarModule';
import { DocumentVaultCard } from '../modules/DocumentVaultModule';
import { GroceryCard } from '../modules/SmartGroceryModule';
import { MedicineCard } from '../modules/MedicineManagerModule';
import { ExpenseCard } from '../modules/ExpenseBillModule';
import { KnowledgeCard } from '../modules/FamilyKnowledgeModule';
import { Users, Pill, CreditCard, ShoppingCart, FileText, Calendar } from 'lucide-react';
import { formatINR } from '../../lib/display';

export const DashboardScreen: React.FC = () => {
  const {
    familyMembers,
    medicines,
    medicineLogs,
    expenses,
    bills,
    groceries,
    documents,
    events,
    navigateToSubScreen,
    dashboardView
  } = useHomeBrain();

  // Summary Metrics calculations
  const totalSpend = (expenses || []).reduce((acc, e) => acc + (Number(e?.amount) || 0), 0);
  const unpaidBills = (bills || []).filter(b => b && !b.isPaid);
  const pendingGroceries = (groceries || []).filter(g => g && !g.isPurchased);
  const expiringDocs = (documents || []).filter(d => {
    if (!d?.expiryDate) return false;
    const days = Math.ceil((new Date(d.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    return days <= 60;
  });

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6 pb-12">
      {/* 1. Household Core Summary Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3.5">
        {/* Metric 1: Family Members & Household Hub */}
        <div
          onClick={() => navigateToSubScreen('family-hub')}
          className="spatial-card p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3 cursor-pointer hover:border-brand-300 dark:hover:border-brand-600 transition-all group"
        >
          <div className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 group-hover:scale-105 transition-transform shrink-0">
            <Users className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">Household</p>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {(familyMembers || []).length} Members
            </p>
          </div>
        </div>

        {/* Metric 2: Clinical Adherence */}
        <div
          onClick={() => navigateToSubScreen('medicine')}
          className="spatial-card p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3 cursor-pointer hover:border-brand-300 dark:hover:border-brand-600 transition-all group"
        >
          <div className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 group-hover:scale-105 transition-transform shrink-0">
            <Pill className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">Prescriptions</p>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {(medicines || []).length} Active
            </p>
          </div>
        </div>

        {/* Metric 3: Monthly Expenses */}
        <div
          onClick={() => navigateToSubScreen('expense')}
          className="spatial-card p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3 cursor-pointer hover:border-brand-300 dark:hover:border-brand-600 transition-all group"
        >
          <div className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400 group-hover:scale-105 transition-transform shrink-0">
            <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">Expenses & Bills</p>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {formatINR(totalSpend)}
            </p>
          </div>
        </div>

        {/* Metric 4: Pantry Depletion */}
        <div
          onClick={() => navigateToSubScreen('grocery')}
          className="spatial-card p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3 cursor-pointer hover:border-brand-300 dark:hover:border-brand-600 transition-all group"
        >
          <div className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400 group-hover:scale-105 transition-transform shrink-0">
            <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">Pantry Restock</p>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {pendingGroceries.length} To Buy
            </p>
          </div>
        </div>

        {/* Metric 5: Document Vault */}
        <div
          onClick={() => navigateToSubScreen('documents')}
          className="spatial-card p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3 cursor-pointer hover:border-brand-300 dark:hover:border-brand-600 transition-all group"
        >
          <div className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400 group-hover:scale-105 transition-transform shrink-0">
            <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">Document Vault</p>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {(documents || []).length} Records {expiringDocs.length > 0 && <span className="text-xs text-rose-500 font-semibold">• {expiringDocs.length} Alert</span>}
            </p>
          </div>
        </div>

        {/* Metric 6: Family Calendar */}
        <div
          onClick={() => navigateToSubScreen('calendar')}
          className="spatial-card p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3 cursor-pointer hover:border-brand-300 dark:hover:border-brand-600 transition-all group"
        >
          <div className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-cyan-50 text-cyan-600 dark:bg-cyan-950/60 dark:text-cyan-400 group-hover:scale-105 transition-transform shrink-0">
            <Calendar className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">Family Calendar</p>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {(events || []).length} Scheduled
            </p>
          </div>
        </div>
      </div>

      {/* Main Content Area based on Navigation View (Dashboard vs Module Cards) */}
      {dashboardView === 'command-center' ? (
        <div className="space-y-6">
          <CognitiveCommandCenter />

          {/* Household Activity Feed & Reminders Side-by-Side Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <HouseholdActivityFeed />
            <ImportantReminders />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Feature Cards Grid (Instant Access to All 6 Household Engines) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <CalendarCard />
            <DocumentVaultCard />
            <GroceryCard />
            <MedicineCard />
            <ExpenseCard />
            <KnowledgeCard />
          </div>
        </div>
      )}
    </div>
  );
};
export default DashboardScreen;
