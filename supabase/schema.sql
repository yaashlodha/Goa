-- ============================================================================
-- TRIP EXPENSE TRACKER SCHEMA & STRICT ROW-LEVEL SECURITY (RLS)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles table (strictly stores the 6 fixed trip members)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.-]{2,30}$'),
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) > 0),
  avatar_color TEXT NOT NULL DEFAULT '#4f46e5',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Trip Settings singleton table
CREATE TABLE IF NOT EXISTS public.trip_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  trip_name TEXT NOT NULL DEFAULT 'Goa & Bangkok Trip 2026',
  base_currency TEXT NOT NULL DEFAULT 'INR' CHECK (char_length(trim(base_currency)) = 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Transactions table
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE RESTRICT,
  paid_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE RESTRICT,
  description TEXT NOT NULL CHECK (char_length(trim(description)) > 0),
  original_amount NUMERIC(12, 2) NOT NULL CHECK (original_amount > 0),
  currency TEXT NOT NULL CHECK (char_length(trim(currency)) = 3),
  exchange_rate NUMERIC(12, 6) NOT NULL DEFAULT 1.0 CHECK (exchange_rate > 0),
  base_amount NUMERIC(12, 2) NOT NULL CHECK (base_amount > 0),
  split_type TEXT NOT NULL CHECK (split_type IN ('equal', 'exact')),
  splits JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_created_by ON public.transactions (created_by);
CREATE INDEX IF NOT EXISTS idx_transactions_paid_by ON public.transactions (paid_by);

-- ============================================================================
-- HELPER FUNCTION: Verify caller is one of the 6 seeded trip members
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_trip_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
  );
$$;

-- ============================================================================
-- TRIGGER FUNCTION: Enforce data integrity, split math & immutable creator
-- ============================================================================
CREATE OR REPLACE FUNCTION public.validate_and_prepare_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base_currency TEXT;
  v_split_key TEXT;
  v_split_val TEXT;
  v_split_num NUMERIC;
  v_split_sum NUMERIC := 0;
  v_member_count INTEGER := 0;
  v_uuid UUID;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.created_by <> OLD.created_by THEN
      RAISE EXCEPTION 'created_by cannot be modified';
    END IF;
    NEW.updated_at := NOW();
  END IF;

  NEW.currency := UPPER(TRIM(NEW.currency));

  SELECT base_currency INTO v_base_currency
  FROM public.trip_settings
  WHERE id = 1;

  IF v_base_currency IS NULL THEN
    RAISE EXCEPTION 'trip_settings is not initialized';
  END IF;

  IF NEW.currency = v_base_currency THEN
    NEW.exchange_rate := 1.0;
  END IF;

  IF ROUND(NEW.original_amount * NEW.exchange_rate, 2) <> ROUND(NEW.base_amount, 2) THEN
    RAISE EXCEPTION 'base_amount (%) does not match ROUND(original_amount * exchange_rate, 2) (%)',
      NEW.base_amount, ROUND(NEW.original_amount * NEW.exchange_rate, 2);
  END IF;

  IF NEW.splits IS NULL OR jsonb_typeof(NEW.splits) <> 'object' THEN
    RAISE EXCEPTION 'splits must be a JSON object mapping user_id to base_amount share';
  END IF;

  FOR v_split_key, v_split_val IN
    SELECT key, value FROM jsonb_each_text(NEW.splits)
  LOOP
    BEGIN
      v_uuid := v_split_key::UUID;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid user_id key in splits: %', v_split_key;
    END;

    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uuid) THEN
      RAISE EXCEPTION 'Split user_id % is not a registered trip member', v_split_key;
    END IF;

    v_split_num := v_split_val::NUMERIC;
    IF v_split_num < 0 THEN
      RAISE EXCEPTION 'Split share cannot be negative for user %', v_split_key;
    END IF;

    v_split_sum := v_split_sum + ROUND(v_split_num, 2);
    v_member_count := v_member_count + 1;
  END LOOP;

  IF v_member_count = 0 THEN
    RAISE EXCEPTION 'At least one trip member must be included in splits';
  END IF;

  IF ROUND(v_split_sum, 2) <> ROUND(NEW.base_amount, 2) THEN
    RAISE EXCEPTION 'Sum of splits (%) must equal base_amount (%)',
      ROUND(v_split_sum, 2), ROUND(NEW.base_amount, 2);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_transaction ON public.transactions;
CREATE TRIGGER trg_validate_transaction
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_and_prepare_transaction();

-- ============================================================================
-- ENABLE STRICT ROW-LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view profiles" ON public.profiles;
CREATE POLICY "Trip members can view profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.is_trip_member());

DROP POLICY IF EXISTS "Trip members can view trip settings" ON public.trip_settings;
CREATE POLICY "Trip members can view trip settings"
  ON public.trip_settings FOR SELECT
  TO authenticated
  USING (public.is_trip_member());

DROP POLICY IF EXISTS "Trip members can read all transactions" ON public.transactions;
CREATE POLICY "Trip members can read all transactions"
  ON public.transactions FOR SELECT
  TO authenticated
  USING (public.is_trip_member());

DROP POLICY IF EXISTS "Trip members can insert own transactions" ON public.transactions;
CREATE POLICY "Trip members can insert own transactions"
  ON public.transactions FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_trip_member()
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "Creators can update own transactions" ON public.transactions;
CREATE POLICY "Creators can update own transactions"
  ON public.transactions FOR UPDATE
  TO authenticated
  USING (
    public.is_trip_member()
    AND created_by = auth.uid()
  )
  WITH CHECK (
    public.is_trip_member()
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "Creators can delete own transactions" ON public.transactions;
CREATE POLICY "Creators can delete own transactions"
  ON public.transactions FOR DELETE
  TO authenticated
  USING (
    public.is_trip_member()
    AND created_by = auth.uid()
  );