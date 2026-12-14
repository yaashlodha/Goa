import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Check, Users, X } from 'lucide-react';
import {
  CURRENCIES,
  FALLBACK_RATES_TO_INR,
  calculateEqualSplits,
  formatMoney,
  round2,
} from '../lib/currency';
import { supabase } from '../lib/supabase';
import { Profile, SplitType, SplitsMap, Transaction } from '../types/database';

interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  profiles: Profile[];
  currentUser: Profile;
  baseCurrency: string;
  transactions: Transaction[];
  editingTransaction: Transaction | null;
}

export function ExpenseFormModal({
  isOpen,
  onClose,
  onSaved,
  profiles,
  currentUser,
  baseCurrency,
  transactions,
  editingTransaction,
}: ExpenseFormModalProps) {
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [currency, setCurrency] = useState(baseCurrency);
  const [exchangeRateInput, setExchangeRateInput] = useState('1');
  const [paidBy, setPaidBy] = useState(currentUser.id);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);

    if (editingTransaction) {
      setDescription(editingTransaction.description);
      setAmountInput(String(editingTransaction.original_amount));
      setCurrency(editingTransaction.currency);
      setExchangeRateInput(String(editingTransaction.exchange_rate));
      setPaidBy(editingTransaction.paid_by);
      setSplitType(editingTransaction.split_type);

      const includedIds = Object.keys(editingTransaction.splits || {});
      setSelectedIds(includedIds.length > 0 ? includedIds : profiles.map((p) => p.id));

      const nextExact: Record<string, string> = {};
      for (const p of profiles) {
        const val = editingTransaction.splits?.[p.id];
        nextExact[p.id] = val !== undefined ? val.toFixed(2) : '0.00';
      }
      setExactInputs(nextExact);
    } else {
      setDescription('');
      setAmountInput('');
      setCurrency(baseCurrency);
      setExchangeRateInput('1');
      setPaidBy(currentUser.id);
      setSelectedIds(profiles.map((p) => p.id));
      setSplitType('equal');
      const initExact: Record<string, string> = {};
      profiles.forEach((p) => (initExact[p.id] = '0.00'));
      setExactInputs(initExact);
    }
  }, [isOpen, editingTransaction, baseCurrency, currentUser.id, profiles]);

  const handleCurrencyChange = (newCurrency: string) => {
    setCurrency(newCurrency);
    if (newCurrency === baseCurrency) {
      setExchangeRateInput('1');
      return;
    }

    const lastTx = transactions.find((tx) => tx.currency === newCurrency);
    if (lastTx) {
      setExchangeRateInput(String(lastTx.exchange_rate));
    } else if (baseCurrency === 'INR' && FALLBACK_RATES_TO_INR[newCurrency]) {
      setExchangeRateInput(String(FALLBACK_RATES_TO_INR[newCurrency]));
    } else {
      setExchangeRateInput('1');
    }
  };

  const originalAmount = parseFloat(amountInput);
  const exchangeRate = currency === baseCurrency ? 1 : parseFloat(exchangeRateInput);

  const baseAmount = useMemo(() => {
    if (!Number.isFinite(originalAmount) || originalAmount <= 0) return 0;
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) return 0;
    return round2(originalAmount * exchangeRate);
  }, [originalAmount, exchangeRate]);

  const equalSplitsPreview = useMemo(() => {
    if (baseAmount <= 0 || selectedIds.length === 0) return {};
    return calculateEqualSplits(baseAmount, selectedIds);
  }, [baseAmount, selectedIds]);

  const exactSum = useMemo(() => {
    return round2(
      selectedIds.reduce((sum, id) => {
        const val = parseFloat(exactInputs[id] || '0');
        return sum + (Number.isFinite(val) && val >= 0 ? round2(val) : 0);
      }, 0)
    );
  }, [selectedIds, exactInputs]);

  const exactRemaining = round2(baseAmount - exactSum);
  const allSelected = selectedIds.length === profiles.length;

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(profiles.map((p) => p.id));
    }
  };

  const handleSwitchSplitMode = (mode: SplitType) => {
    setSplitType(mode);
    if (mode === 'exact' && baseAmount > 0 && selectedIds.length > 0) {
      const currentTotal = selectedIds.reduce((s, id) => s + (parseFloat(exactInputs[id] || '0') || 0), 0);
      if (currentTotal === 0) {
        const eq = calculateEqualSplits(baseAmount, selectedIds);
        const next: Record<string, string> = { ...exactInputs };
        selectedIds.forEach((id) => {
          next[id] = (eq[id] ?? 0).toFixed(2);
        });
        setExactInputs(next);
      }
    }
  };

  const fillRemainingToMember = (id: string) => {
    const current = parseFloat(exactInputs[id] || '0') || 0;
    const updated = Math.max(0, round2(current + exactRemaining));
    setExactInputs((prev) => ({ ...prev, [id]: updated.toFixed(2) }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError('Description is required.');
      return;
    }
    if (!Number.isFinite(originalAmount) || originalAmount <= 0) {
      setError('Please enter a valid amount greater than 0.');
      return;
    }
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
      setError('Exchange rate must be greater than 0.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Please select at least one person to split this expense.');
      return;
    }

    let finalSplits: SplitsMap = {};

    if (splitType === 'equal') {
      finalSplits = calculateEqualSplits(baseAmount, selectedIds);
    } else {
      if (Math.round(exactSum * 100) !== Math.round(baseAmount * 100)) {
        setError(
          `Exact split shares must sum to ${formatMoney(baseAmount, baseCurrency)}. Current difference: ${formatMoney(exactRemaining, baseCurrency)}`
        );
        return;
      }

      for (const id of selectedIds) {
        const val = round2(parseFloat(exactInputs[id] || '0'));
        if (!Number.isFinite(val) || val < 0) {
          setError('Exact split amounts cannot be negative.');
          return;
        }
        finalSplits[id] = val;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        paid_by: paidBy,
        description: trimmedDesc,
        original_amount: round2(originalAmount),
        currency,
        exchange_rate: currency === baseCurrency ? 1.0 : Number(exchangeRate.toFixed(6)),
        base_amount: baseAmount,
        split_type: splitType,
        splits: finalSplits,
      };

      if (editingTransaction) {
        const { error: updateErr } = await supabase
          .from('transactions')
          .update(payload)
          .eq('id', editingTransaction.id);
        if (updateErr) throw updateErr;
      } else {
        const { error: insertErr } = await supabase.from('transactions').insert({
          ...payload,
          created_by: currentUser.id,
        });
        if (insertErr) throw insertErr;
      }

      await onSaved();
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save expense.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
      <div className="w-full sm:max-w-xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {editingTransaction ? 'Edit Expense' : 'Add New Expense'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Description *</label>
            <input
              type="text"
              placeholder="e.g. Dinner at Beach Shack, Cab to Airport"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Amount *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {currency !== baseCurrency && (
            <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-indigo-900 mb-1">
                    Exchange Rate (1 {currency} = ? {baseCurrency})
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    min="0.000001"
                    value={exchangeRateInput}
                    onChange={(e) => setExchangeRateInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
                <div className="bg-white rounded-lg px-3 py-2 border border-indigo-200">
                  <span className="block text-[11px] font-medium text-slate-500">
                    Converted Base Total ({baseCurrency})
                  </span>
                  <span className="text-base font-bold text-indigo-700">
                    {formatMoney(baseAmount, baseCurrency)}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Paid By</label>
            <select
              value={paidBy}
              onChange={(e) => setPaidBy(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name} {p.id === currentUser.id ? '(You)' : ''}
                </option>
              ))}
            </select>
            {paidBy !== currentUser.id && (
              <p className="text-xs text-slate-500 mt-1">
                Note: Logged under your account ({currentUser.display_name}), so only you can edit or delete it.
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-slate-500" />
                <span>Split Between ({selectedIds.length}/{profiles.length})</span>
              </label>
              <button
                type="button"
                onClick={toggleSelectAll}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
              >
                {allSelected ? 'Clear All' : 'Select All'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {profiles.map((p) => {
                const isSelected = selectedIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleMember(p.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                    <span>{p.display_name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Split Method</label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => handleSwitchSplitMode('equal')}
                className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  splitType === 'equal'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Equal Split
              </button>
              <button
                type="button"
                onClick={() => handleSwitchSplitMode('exact')}
                className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  splitType === 'exact'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Exact Amounts ({baseCurrency})
              </button>
            </div>

            {selectedIds.length > 0 && (
              <div className="mt-3 rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50/50">
                {splitType === 'equal' ? (
                  profiles
                    .filter((p) => selectedIds.includes(p.id))
                    .map((p) => (
                      <div key={p.id} className="px-3.5 py-2 flex items-center justify-between text-sm">
                        <span className="font-medium text-slate-700">{p.display_name}</span>
                        <span className="font-semibold text-slate-900">
                          {formatMoney(equalSplitsPreview[p.id] ?? 0, baseCurrency)}
                        </span>
                      </div>
                    ))
                ) : (
                  <>
                    {profiles
                      .filter((p) => selectedIds.includes(p.id))
                      .map((p) => (
                        <div key={p.id} className="px-3.5 py-2 flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-700">{p.display_name}</span>
                          <div className="flex items-center gap-2">
                            {Math.round(exactRemaining * 100) !== 0 && (
                              <button
                                type="button"
                                onClick={() => fillRemainingToMember(p.id)}
                                className="text-[11px] font-medium text-indigo-600 hover:underline cursor-pointer"
                              >
                                +rem
                              </button>
                            )}
                            <div className="relative w-28">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={exactInputs[p.id] ?? '0.00'}
                                onChange={(e) =>
                                  setExactInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-right text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                          </div>
                        </div>
                      ))}

                    <div className="px-3.5 py-2.5 bg-white rounded-b-xl flex items-center justify-between text-xs font-semibold">
                      <span className="text-slate-500">
                        Allocated: {formatMoney(exactSum, baseCurrency)} / {formatMoney(baseAmount, baseCurrency)}
                      </span>
                      <span
                        className={
                          Math.round(exactRemaining * 100) === 0
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                        }
                      >
                        {Math.round(exactRemaining * 100) === 0
                          ? 'Matched!'
                          : `Remaining: ${formatMoney(exactRemaining, baseCurrency)}`}
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold shadow-sm cursor-pointer"
            >
              {submitting ? 'Saving...' : editingTransaction ? 'Save Changes' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}