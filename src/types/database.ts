export type SplitType = 'equal' | 'exact';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_color: string;
  created_at: string;
}

export interface TripSettings {
  id: number;
  trip_name: string;
  base_currency: string;
  created_at: string;
  updated_at: string;
}

export type SplitsMap = Record<string, number>;

export interface Transaction {
  id: string;
  created_by: string;
  paid_by: string;
  description: string;
  original_amount: number;
  currency: string;
  exchange_rate: number;
  base_amount: number;
  split_type: SplitType;
  splits: SplitsMap;
  created_at: string;
  updated_at: string;
}

export interface MemberBalance {
  profile: Profile;
  totalPaid: number;
  totalShare: number;
  netBalance: number;
}

export interface SettlementTransfer {
  from: Profile;
  to: Profile;
  amount: number;
}