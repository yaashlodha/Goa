import { useMemo, useState } from 'react';
import { Pencil, Search, Trash2 } from 'lucide-react';
import { formatMoney } from '../lib/currency';
import { Profile, Transaction } from '../types/database';

interface ExpenseFeedProps {
  transactions: Transaction[];
  profiles: Profile[];
  currentUserId: string;
  baseCurrency: string;
  onEdit: (tx: Transaction) => void;
  onDelete: (txId: string) => Promise<void>;
}

export function ExpenseFeed({
  transactions,
  profiles,
  currentUserId,
  baseCurrency,
  onEdit,
  onDelete,
}: ExpenseFeedProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [paidByFilter, setPaidByFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const filtered = useMemo(() => {
    return transactions.filter((tx) => {
      const matchesSearch = tx.description.toLowerCase().includes(searchQuery.trim().toLowerCase());
      const matchesPayer = paidByFilter === 'all' || tx.paid_by === paidByFilter;
      return matchesSearch && matchesPayer;
    });
  }, [transactions, searchQuery, paidByFilter]);

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDelete(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search expenses (e.g. cab, hotel, dinner)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={paidByFilter}
          onChange={(e) => setPaidByFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">Paid by: Anyone</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              Paid by: {p.display_name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <p className="text-slate-600 font-medium">No expenses found</p>
          <p className="text-sm text-slate-400 mt-1">
            {transactions.length === 0
              ? 'Tap "Add Expense" to log your first trip expense.'
              : 'Try adjusting your search or filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((tx) => {
            const payer = profileMap.get(tx.paid_by);
            const logger = profileMap.get(tx.created_by);
            const isOwner = tx.created_by === currentUserId;
            const isForeign = tx.currency !== baseCurrency;
            const splitEntries = Object.entries(tx.splits || {});

            return (
              <div
                key={tx.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-400">
                        {new Date(tx.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 capitalize">
                        {tx.split_type} split
                      </span>
                      {isForeign && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          {tx.currency} @ {tx.exchange_rate}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-slate-900 break-words">
                      {tx.description}
                    </h3>

                    <p className="text-xs text-slate-600">
                      Paid by{' '}
                      <span className="font-semibold text-slate-800">
                        {payer?.display_name ?? 'Unknown'}
                        {tx.paid_by === currentUserId ? ' (You)' : ''}
                      </span>
                      {tx.paid_by !== tx.created_by && (
                        <span className="text-slate-400">
                          {' '}
                          â€¢ Logged by {logger?.display_name ?? 'Unknown'}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <div className="sm:text-right">
                      <p className="text-lg font-bold text-slate-900">
                        {formatMoney(Number(tx.base_amount), baseCurrency)}
                      </p>
                      {isForeign && (
                        <p className="text-xs text-slate-500">
                          {formatMoney(Number(tx.original_amount), tx.currency)}
                        </p>
                      )}
                    </div>

                    {isOwner && (
                      <div className="flex items-center gap-1.5">
                        {confirmDeleteId === tx.id ? (
                          <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                            <span className="text-xs font-medium text-rose-700">Delete?</span>
                            <button
                              type="button"
                              disabled={deletingId === tx.id}
                              onClick={() => handleConfirmDelete(tx.id)}
                              className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                            >
                              {deletingId === tx.id ? '...' : 'Yes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-xs font-medium text-slate-500 hover:underline cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onEdit(tx)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:text-indigo-600 hover:border-indigo-200 hover:bg-indigo-50 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {splitEntries.map(([memberId, share]) => {
                    const member = profileMap.get(memberId);
                    return (
                      <span
                        key={memberId}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border ${
                          memberId === currentUserId
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-800 font-semibold'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <span>{member?.display_name ?? 'Member'}:</span>
                        <span className="font-semibold">
                          {formatMoney(Number(share), baseCurrency)}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}