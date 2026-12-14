import * as XLSX from 'xlsx';
import { MemberBalance, Profile, SettlementTransfer, Transaction, TripSettings } from '../types/database';
import { round2 } from './currency';

export function exportTripToExcel(
  tripSettings: TripSettings,
  profiles: Profile[],
  transactions: Transaction[],
  balances: MemberBalance[],
  transfers: SettlementTransfer[]
): void {
  const baseCurrency = tripSettings.base_currency;
  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  const sortedTransactions = [...transactions].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  const expenseHeaders = [
    'Date',
    'Description',
    'Paid By',
    'Logged By',
    'Original Amount',
    'Currency',
    'Exchange Rate',
    `Base Currency Total (${baseCurrency})`,
    'Split Type',
    ...profiles.map((p) => `${p.display_name} (${baseCurrency})`),
  ];

  const memberTotals = new Array<number>(profiles.length).fill(0);
  let grandTotalBase = 0;

  const expenseRows = sortedTransactions.map((tx) => {
    const paidByName = profileMap.get(tx.paid_by)?.display_name ?? 'Unknown';
    const loggedByName = profileMap.get(tx.created_by)?.display_name ?? 'Unknown';
    const baseAmt = round2(Number(tx.base_amount));
    grandTotalBase = round2(grandTotalBase + baseAmt);

    const memberShares = profiles.map((p, idx) => {
      const share = round2(Number(tx.splits?.[p.id] ?? 0));
      memberTotals[idx] = round2(memberTotals[idx] + share);
      return share;
    });

    return [
      new Date(tx.created_at).toLocaleDateString('en-CA'),
      tx.description,
      paidByName,
      loggedByName,
      round2(Number(tx.original_amount)),
      tx.currency,
      Number(tx.exchange_rate),
      baseAmt,
      tx.split_type === 'equal' ? 'Equal' : 'Exact',
      ...memberShares,
    ];
  });

  const totalsRow = [
    'TOTAL',
    `${sortedTransactions.length} Expense(s)`,
    '',
    '',
    '',
    '',
    '',
    grandTotalBase,
    '',
    ...memberTotals,
  ];

  const expensesSheetData = [expenseHeaders, ...expenseRows, [], totalsRow];
  const wsExpenses = XLSX.utils.aoa_to_sheet(expensesSheetData);

  wsExpenses['!cols'] = [
    { wch: 12 },
    { wch: 30 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 10 },
    { wch: 14 },
    { wch: 24 },
    { wch: 11 },
    ...profiles.map(() => ({ wch: 16 })),
  ];

  const summaryRows: (string | number)[][] = [
    [`${tripSettings.trip_name} â€” Settlement Summary (${baseCurrency})`],
    [],
    ['MEMBER BALANCES'],
    [
      'Member',
      'Username',
      `Total Paid (${baseCurrency})`,
      `Total Share (${baseCurrency})`,
      `Net Balance (${baseCurrency})`,
      'Status',
    ],
    ...balances.map((b) => {
      const net = round2(b.netBalance);
      const status = net > 0 ? 'Gets Back' : net < 0 ? 'Owes' : 'Settled';
      return [
        b.profile.display_name,
        b.profile.username,
        round2(b.totalPaid),
        round2(b.totalShare),
        net,
        status,
      ];
    }),
    [],
    ['SIMPLIFIED SETTLEMENT TRANSFERS (WHO PAYS WHOM)'],
    ['From (Debtor)', 'To (Creditor)', `Amount (${baseCurrency})`],
    ...(transfers.length > 0
      ? transfers.map((t) => [t.from.display_name, t.to.display_name, round2(t.amount)])
      : [['All balances are settled!', '', 0]]),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 22 },
    { wch: 20 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 14 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsExpenses, 'Expenses');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Settlement Summary');

  const safeName = tripSettings.trip_name.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${safeName || 'Trip'}_Expenses_${today}.xlsx`);
}