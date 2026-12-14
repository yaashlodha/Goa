import { useCallback, useEffect, useMemo, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import { ReceiptText, Scale } from 'lucide-react';
import { ExpenseFeed } from './components/ExpenseFeed';
import { ExpenseFormModal } from './components/ExpenseFormModal';
import { Header } from './components/Header';
import { LoginScreen } from './components/LoginScreen';
import { SettleUpView } from './components/SettleUpView';
import { SummaryCards } from './components/SummaryCards';
import { exportTripToExcel } from './lib/excelExport';
import { computeBalancesAndSettlements } from './lib/settlement';
import { supabase } from './lib/supabase';
import { Profile, Transaction, TripSettings } from './types/database';

type ActiveTab = 'expenses' | 'settle';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [tripSettings, setTripSettings] = useState<TripSettings | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('expenses');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchTripData = useCallback(async () => {
    if (!session) return;
    setLoadingData(true);
    setDataError(null);

    try {
      const [profilesRes, settingsRes, txRes] = await Promise.all([
        supabase.from('profiles').select('*').order('display_name', { ascending: true }),
        supabase.from('trip_settings').select('*').eq('id', 1).single(),
        supabase.from('transactions').select('*').order('created_at', { ascending: false }),
      ]);

      if (profilesRes.error) throw profilesRes.error;
      if (settingsRes.error) throw settingsRes.error;
      if (txRes.error) throw txRes.error;

      setProfiles(profilesRes.data as Profile[]);
      setTripSettings(settingsRes.data as TripSettings);
      setTransactions(txRes.data as Transaction[]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load trip data.';
      setDataError(msg);
    } finally {
      setLoadingData(false);
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      fetchTripData();
    } else {
      setProfiles([]);
      setTripSettings(null);
      setTransactions([]);
    }
  }, [session, fetchTripData]);

  const currentUser = useMemo(
    () => profiles.find((p) => p.id === session?.user?.id) ?? null,
    [profiles, session]
  );

  const { balances, transfers, totalTripSpend } = useMemo(
    () => computeBalancesAndSettlements(profiles, transactions),
    [profiles, transactions]
  );

  const myBalance = useMemo(
    () => balances.find((b) => b.profile.id === currentUser?.id),
    [balances, currentUser]
  );

  const handleDeleteTransaction = async (txId: string) => {
    const { error } = await supabase.from('transactions').delete().eq('id', txId);
    if (error) {
      alert(`Delete failed: ${error.message}`);
      return;
    }
    await fetchTripData();
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const handleOpenAdd = () => {
    setEditingTx(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (tx: Transaction) => {
    setEditingTx(tx);
    setIsModalOpen(true);
  };

  const handleDownloadExcel = () => {
    if (!tripSettings) return;
    exportTripToExcel(tripSettings, profiles, transactions, balances, transfers);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Loading session...
      </div>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  if (loadingData && !tripSettings) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Loading trip ledger...
      </div>
    );
  }

  if (dataError || !tripSettings || !currentUser) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-4 text-center">
        <div className="max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <p className="text-rose-600 font-semibold">
            {dataError || 'Your account is not configured as one of the 6 trip members.'}
          </p>
          <div className="flex justify-center gap-2">
            <button
              onClick={fetchTripData}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold cursor-pointer"
            >
              Retry
            </button>
            <button
              onClick={handleSignOut}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <Header
        tripSettings={tripSettings}
        currentUser={currentUser}
        onAddExpense={handleOpenAdd}
        onDownloadExcel={handleDownloadExcel}
        onSignOut={handleSignOut}
      />

      <main className="max-w-6xl mx-auto px-4 pt-5 space-y-5">
        <SummaryCards
          totalTripSpend={totalTripSpend}
          myBalance={myBalance}
          baseCurrency={tripSettings.base_currency}
        />

        <div className="flex items-center gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('expenses')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'expenses'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ReceiptText className="w-4 h-4" />
            <span>Expenses ({transactions.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settle')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'settle'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Scale className="w-4 h-4" />
            <span>Settle Up ({transfers.length})</span>
          </button>
        </div>

        {activeTab === 'expenses' ? (
          <ExpenseFeed
            transactions={transactions}
            profiles={profiles}
            currentUserId={currentUser.id}
            baseCurrency={tripSettings.base_currency}
            onEdit={handleOpenEdit}
            onDelete={handleDeleteTransaction}
          />
        ) : (
          <SettleUpView
            balances={balances}
            transfers={transfers}
            baseCurrency={tripSettings.base_currency}
            currentUserId={currentUser.id}
          />
        )}
      </main>

      <ExpenseFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSaved={fetchTripData}
        profiles={profiles}
        currentUser={currentUser}
        baseCurrency={tripSettings.base_currency}
        transactions={transactions}
        editingTransaction={editingTx}
      />
    </div>
  );
}