import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { formatMoney } from '../lib/currency';
import { MemberBalance, SettlementTransfer } from '../types/database';

interface SettleUpViewProps {
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
  baseCurrency: string;
  currentUserId: string;
}

export function SettleUpView({
  balances,
  transfers,
  baseCurrency,
  currentUserId,
}: SettleUpViewProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
        <div className="mb-4">
          <h2 className="text-lg font-bold text-slate-900">Simplified Settlement Plan</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Minimum transfers required across all 6 members to settle every trip debt.
          </p>
        </div>

        {transfers.length === 0 ? (
          <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-800">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <div>
              <p className="font-semibold text-sm">All square!</p>
              <p className="text-xs text-emerald-700">No pending payments between any members.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {transfers.map((t, idx) => {
              const involvesMe = t.from.id === currentUserId || t.to.id === currentUserId;
              return (
                <div
                  key={`${t.from.id}-${t.to.id}-${idx}`}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    involvesMe
                      ? 'bg-indigo-50/60 border-indigo-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center flex-wrap gap-2 text-sm">
                    <span className="font-bold text-rose-600">
                      {t.from.display_name}
                      {t.from.id === currentUserId ? ' (You)' : ''}
                    </span>
                    <span className="text-slate-400 text-xs">pays</span>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                    <span className="font-bold text-emerald-700">
                      {t.to.display_name}
                      {t.to.id === currentUserId ? ' (You)' : ''}
                    </span>
                  </div>
                  <div className="text-base font-bold text-slate-900">
                    {formatMoney(t.amount, baseCurrency)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Member-by-Member Breakdown</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <th className="px-4 py-3 font-semibold">Member</th>
                <th className="px-4 py-3 font-semibold text-right">Total Paid</th>
                <th className="px-4 py-3 font-semibold text-right">Total Share</th>
                <th className="px-4 py-3 font-semibold text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {balances.map((b) => {
                const netCents = Math.round(b.netBalance * 100);
                const isMe = b.profile.id === currentUserId;
                return (
                  <tr key={b.profile.id} className={isMe ? 'bg-indigo-50/40' : ''}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: b.profile.avatar_color }}
                        />
                        <span>
                          {b.profile.display_name}
                          {isMe && (
                            <span className="ml-1.5 text-xs font-semibold text-indigo-600">(You)</span>
                          )}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 font-medium">
                      {formatMoney(b.totalPaid, baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 font-medium">
                      {formatMoney(b.totalShare, baseCurrency)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-bold ${
                        netCents > 0
                          ? 'text-emerald-600'
                          : netCents < 0
                            ? 'text-rose-600'
                            : 'text-slate-500'
                      }`}
                    >
                      {netCents > 0 ? '+' : netCents < 0 ? '-' : ''}
                      {formatMoney(Math.abs(b.netBalance), baseCurrency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}