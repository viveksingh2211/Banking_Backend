-- =============================================================
-- Banking Web Application — Supabase / Postgres schema
-- Run this in: Supabase dashboard → SQL Editor → New query → Run.
-- Safe to re-run: it drops and recreates everything.
-- =============================================================

-- ---- Clean slate (children first) ----
drop function if exists transfer_funds(bigint, bigint, numeric, text, varchar) cascade;
drop function if exists set_updated_at() cascade;
drop table if exists transactions  cascade;
drop table if exists beneficiaries cascade;
drop table if exists accounts      cascade;
drop table if exists users         cascade;
drop type  if exists txn_status     cascade;
drop type  if exists txn_type       cascade;
drop type  if exists account_status cascade;
drop type  if exists account_type   cascade;
drop type  if exists user_role      cascade;

-- ---- Enums ----
create type user_role      as enum ('CUSTOMER', 'ADMIN');
create type account_type   as enum ('SAVINGS', 'CHECKING');
create type account_status as enum ('ACTIVE', 'FROZEN', 'CLOSED');
create type txn_type        as enum ('TRANSFER', 'DEPOSIT', 'WITHDRAWAL');
create type txn_status      as enum ('PENDING', 'SUCCESS', 'FAILED');

-- ---- users: customers and admins share one table, split by role ----
create table users (
  id            bigint generated always as identity primary key,
  name          varchar(100) not null,
  email         varchar(150) not null unique,
  password_hash varchar(255) not null,
  phone         varchar(20),
  role          user_role    not null default 'CUSTOMER',
  is_active     boolean      not null default true,
  created_at    timestamptz  not null default now(),
  updated_at    timestamptz  not null default now()
);
create index idx_users_role on users(role);

-- ---- accounts: one per user (created at registration) ----
-- numeric(15,2) for money — never float/double.
create table accounts (
  id             bigint generated always as identity primary key,
  user_id        bigint not null,
  account_number char(12) not null unique,
  account_type   account_type   not null default 'SAVINGS',
  balance        numeric(15,2)  not null default 0.00,
  currency       char(3)        not null default 'INR',
  status         account_status not null default 'ACTIVE',
  created_at     timestamptz    not null default now(),
  constraint fk_accounts_user foreign key (user_id) references users(id) on delete cascade
);
create index idx_accounts_user on accounts(user_id);

-- ---- beneficiaries: saved payees ----
create table beneficiaries (
  id             bigint generated always as identity primary key,
  user_id        bigint not null,
  name           varchar(100) not null,
  account_number varchar(20)  not null,
  bank_name      varchar(100) not null,
  ifsc           varchar(11),
  nickname       varchar(50),
  created_at     timestamptz not null default now(),
  constraint fk_beneficiaries_user foreign key (user_id) references users(id) on delete cascade,
  constraint uq_user_beneficiary unique (user_id, account_number)
);
create index idx_beneficiaries_user on beneficiaries(user_id);

-- ---- transactions: immutable ledger ----
-- to_account_id is NULL for transfers to external (off-platform) beneficiaries.
-- Constraints are named so PostgREST can disambiguate the two account FKs.
create table transactions (
  id              bigint generated always as identity primary key,
  from_account_id bigint not null,
  to_account_id   bigint,
  beneficiary_id  bigint,
  type            txn_type   not null,
  amount          numeric(15,2) not null,
  status          txn_status not null default 'PENDING',
  reference_no    varchar(30) not null unique,
  description     varchar(255),
  balance_after   numeric(15,2),
  created_at      timestamptz not null default now(),
  constraint fk_txn_from_account foreign key (from_account_id) references accounts(id),
  constraint fk_txn_to_account   foreign key (to_account_id)   references accounts(id),
  constraint fk_txn_beneficiary  foreign key (beneficiary_id)  references beneficiaries(id) on delete set null
);
create index idx_txn_from   on transactions(from_account_id, created_at);
create index idx_txn_to     on transactions(to_account_id, created_at);
create index idx_txn_status on transactions(status);
create index idx_txn_type   on transactions(type);

-- ---- updated_at trigger for users ----
create function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_users_updated_at
  before update on users
  for each row execute function set_updated_at();

-- =============================================================
-- ACID fund transfer — the crown jewel.
-- A Postgres function runs in a single implicit transaction. We lock both
-- account rows with SELECT ... FOR UPDATE (in ascending id order to avoid
-- deadlocks between crossing transfers), validate against the LOCKED
-- balances, debit/credit, and insert the SUCCESS ledger row — all atomic.
-- On any RAISE the whole thing rolls back and nothing is written.
-- Called from Node via supabase.rpc('transfer_funds', { ... }).
-- =============================================================
create function transfer_funds(
  p_user_id        bigint,
  p_beneficiary_id bigint,
  p_amount         numeric,
  p_description    text,
  p_reference_no   varchar
) returns transactions
language plpgsql
as $$
declare
  v_beneficiary beneficiaries%rowtype;
  v_sender      accounts%rowtype;
  v_recipient   accounts%rowtype;
  v_sender_id   bigint;
  v_recipient_id bigint;
  v_txn         transactions%rowtype;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  -- Ownership: the beneficiary must belong to the caller.
  select * into v_beneficiary
    from beneficiaries
   where id = p_beneficiary_id and user_id = p_user_id;
  if not found then
    raise exception 'BENEFICIARY_NOT_FOUND';
  end if;

  -- Caller's own account (the sender).
  select id into v_sender_id from accounts where user_id = p_user_id;
  if v_sender_id is null then
    raise exception 'SENDER_NOT_FOUND';
  end if;

  -- Resolve the recipient from the beneficiary's account number. This is a
  -- CLOSED platform: every transfer must land in a real account. If the number
  -- matches none, reject — never debit the sender with nobody to credit
  -- (that would silently destroy money).
  select id into v_recipient_id
    from accounts where account_number = v_beneficiary.account_number;

  if v_recipient_id is null then
    raise exception 'RECIPIENT_NOT_FOUND';
  end if;
  if v_recipient_id = v_sender_id then
    raise exception 'SELF_TRANSFER';
  end if;

  -- Lock BOTH rows FOR UPDATE, in ascending id order so two crossing transfers
  -- (A->B while B->A) can't deadlock.
  if v_sender_id < v_recipient_id then
    select * into v_sender    from accounts where id = v_sender_id    for update;
    select * into v_recipient from accounts where id = v_recipient_id for update;
  else
    select * into v_recipient from accounts where id = v_recipient_id for update;
    select * into v_sender    from accounts where id = v_sender_id    for update;
  end if;

  -- Business rules — checked against the locked balances.
  if v_sender.status <> 'ACTIVE' then
    raise exception 'SENDER_INACTIVE';
  end if;
  if v_recipient.status <> 'ACTIVE' then
    raise exception 'RECIPIENT_INACTIVE';
  end if;
  if v_sender.balance < p_amount then
    raise exception 'INSUFFICIENT_FUNDS';
  end if;

  -- Exactly two balance changes: DEBIT sender, CREDIT recipient.
  update accounts set balance = balance - p_amount
   where id = v_sender_id
   returning * into v_sender;

  update accounts set balance = balance + p_amount
   where id = v_recipient_id;

  -- Ledger row, then the function commits.
  insert into transactions (
    from_account_id, to_account_id, beneficiary_id, type, amount,
    status, reference_no, description, balance_after
  ) values (
    v_sender_id, v_recipient_id, p_beneficiary_id, 'TRANSFER', p_amount,
    'SUCCESS', p_reference_no,
    coalesce(p_description, 'Transfer to ' || v_beneficiary.name),
    v_sender.balance
  ) returning * into v_txn;

  return v_txn;
end;
$$;

-- =============================================================
-- Row Level Security: enable on every table with NO policies.
-- The service_role key used by the API bypasses RLS, so the backend keeps
-- full access; the public anon key gets nothing.
-- =============================================================
alter table users         enable row level security;
alter table accounts      enable row level security;
alter table beneficiaries enable row level security;
alter table transactions  enable row level security;
