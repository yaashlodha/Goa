import { MemberBalance, Profile, SettlementTransfer, Transaction } from '../types/database';

export function computeBalancesAndSettlements(
  profiles: Profile[],
  transactions: Transaction[]
): {
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
  totalTripSpend: number;
} {
  const paidCentsMap = new Map<string, number>();
  const shareCentsMap = new Map<string, number>();

  for (const p of profiles) {
    paidCentsMap.set(p.id, 0);
    shareCentsMap.set(p.id, 0);
  }

  let totalSpendCents = 0;

  for (const tx of transactions) {
    const baseCents = Math.round(Number(tx.base_amount) * 100);
    totalSpendCents += baseCents;

    paidCentsMap.set(tx.paid_by, (paidCentsMap.get(tx.paid_by) ?? 0) + baseCents);

    for (const [memberId, share] of Object.entries(tx.splits || {})) {
      const shareCents = Math.round(Number(share) * 100);
      shareCentsMap.set(memberId, (shareCentsMap.get(memberId) ?? 0) + shareCents);
    }
  }

  const balances: MemberBalance[] = profiles.map((profile) => {
    const paidCents = paidCentsMap.get(profile.id) ?? 0;
    const shareCents = shareCentsMap.get(profile.id) ?? 0;
    const netCents = paidCents - shareCents;

    return {
      profile,
      totalPaid: paidCents / 100,
      totalShare: shareCents / 100,
      netBalance: netCents / 100,
    };
  });

  const creditors = balances
    .filter((b) => Math.round(b.netBalance * 100) > 0)
    .map((b) => ({ profile: b.profile, cents: Math.round(b.netBalance * 100) }));

  const debtors = balances
    .filter((b) => Math.round(b.netBalance * 100) < 0)
    .map((b) => ({ profile: b.profile, cents: Math.round(-b.netBalance * 100) }));

  const transfers: SettlementTransfer[] = [];

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort((a, b) => b.cents - a.cents);
    debtors.sort((a, b) => b.cents - a.cents);

    const topCreditor = creditors[0];
    const topDebtor = debtors[0];
    const settleCents = Math.min(topCreditor.cents, topDebtor.cents);

    if (settleCents > 0) {
      transfers.push({
        from: topDebtor.profile,
        to: topCreditor.profile,
        amount: settleCents / 100,
      });
    }

    topCreditor.cents -= settleCents;
    topDebtor.cents -= settleCents;

    if (topCreditor.cents === 0) creditors.shift();
    if (topDebtor.cents === 0) debtors.shift();
  }

  return {
    balances,
    transfers,
    totalTripSpend: totalSpendCents / 100,
  };
}