import { formatMoney } from '../lib/currency';
import { MemberBalance } from '../types/database';

interface SummaryCardsProps {
  totalTripSpend: number;
  myBalance?: MemberBalance;
  baseCurrency: string;
}

export function SummaryCards({ totalTripSpend, myBalance, baseCurrency }: SummaryCardsProps) {
  const paid = myBalance?.totalPaid ?? 0;
  const share = myBalance?.totalShare ?? 0;
  const net = myBalance?.netBalance ?? 0;

  const netTone =
    Math.round(net * 100) > 0
      ? 'text-emerald-600'
      : Math.round(net * 100) < 0
        ? 'text-rose-600'
        : 'text-slate-700';

  const netLabel =
    Math.round(net * 100) > 0
      ? 'You get back'
      : Math.round(net * 100) < 0
        ? 'You owe'
        : 'All settled';

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Total Trip Spend</p>
        <p className="text-lg sm:text-2xl font-bold text-slate-900 mt-1">
          {formatMoney(totalTripSpend, baseCurrency)}
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">You Paid</p>
        <p className="text-lg sm:text-2xl font-bold text-indigo-600 mt-1">
          {formatMoney(paid, baseCurrency)}
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Your Share</p>
        <p className="text-lg sm:text-2xl font-bold text-slate-800 mt-1">
          {formatMoney(share, baseCurrency)}
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{netLabel}</p>
        <p className={`text-lg sm:text-2xl font-bold mt-1 ${netTone}`}>
          {formatMoney(Math.abs(net), baseCurrency)}
        </p>
      </div>
    </div>
  );
}