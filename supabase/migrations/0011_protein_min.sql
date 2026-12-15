-- Run this in the Supabase SQL editor (or `supabase db push` if the CLI is linked).

-- A second weekly protein goal: the minimum that still counts as done. Same
-- shape as the other goals (see 0002_goals.sql); null `protein_min_value`
-- means no minimum is set.
alter table goals
  add column if not exists protein_min_value numeric check (protein_min_value >= 0),
  add column if not exists protein_min_anchor_week timestamptz,
  add column if not exists protein_min_step numeric not null default 0,
  add column if not exists protein_min_step_mode text not null default 'flat'
    check (protein_min_step_mode in ('flat', 'percent'));
