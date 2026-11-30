create table public.rupeeya_wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rupeeya_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount integer not null check (amount <> 0),
  transaction_type text not null check (transaction_type in ('earned', 'spent')),
  description text not null check (length(trim(description)) between 1 and 200),
  reference_type text not null check (reference_type in ('focus_session', 'ai_feature')),
  reference_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, reference_type, reference_id)
);

create table public.study_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) between 3 and 120),
  target_minutes integer not null check (
    target_minutes between 30 and 180
    and target_minutes % 30 = 0
  ),
  reward_rupeeya integer generated always as ((target_minutes / 30) * 10) stored,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.study_focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  mode text not null check (mode in ('stopwatch', 'timer')),
  target_minutes integer check (target_minutes between 1 and 180),
  challenge_id uuid,
  status text not null default 'running'
    check (status in ('running', 'completed', 'cancelled')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  awarded_rupeeya integer not null default 0 check (awarded_rupeeya >= 0),
  created_at timestamptz not null default now(),
  foreign key (challenge_id, user_id)
    references public.study_challenges (id, user_id) on delete cascade,
  check (
    (mode = 'stopwatch' and target_minutes is null and challenge_id is null)
    or (mode = 'timer' and target_minutes is not null)
  )
);

create unique index study_focus_sessions_one_running_per_user_idx
  on public.study_focus_sessions (user_id)
  where status = 'running';
create index study_challenges_user_created_idx
  on public.study_challenges (user_id, created_at desc);
create index rupeeya_transactions_user_created_idx
  on public.rupeeya_transactions (user_id, created_at desc);

create table public.ai_feature_unlocks (
  user_id uuid not null references auth.users (id) on delete cascade,
  feature_key text not null check (feature_key = 'ai_tutor'),
  price_rupeeya integer not null check (price_rupeeya between 10 and 300),
  purchased_at timestamptz not null default now(),
  primary key (user_id, feature_key)
);

create or replace function public.set_rupeeya_wallet_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger rupeeya_wallets_set_updated_at
  before update on public.rupeeya_wallets
  for each row execute function public.set_rupeeya_wallet_updated_at();

alter table public.rupeeya_wallets enable row level security;
alter table public.rupeeya_transactions enable row level security;
alter table public.study_challenges enable row level security;
alter table public.study_focus_sessions enable row level security;
alter table public.ai_feature_unlocks enable row level security;

revoke all on public.rupeeya_wallets, public.rupeeya_transactions,
  public.study_challenges, public.study_focus_sessions, public.ai_feature_unlocks
  from public, anon, authenticated;
grant select on public.rupeeya_wallets, public.rupeeya_transactions,
  public.study_challenges, public.study_focus_sessions, public.ai_feature_unlocks
  to authenticated;
grant all on public.rupeeya_wallets, public.rupeeya_transactions,
  public.study_challenges, public.study_focus_sessions, public.ai_feature_unlocks
  to service_role;

create policy rupeeya_wallets_select_own on public.rupeeya_wallets
  for select to authenticated using (user_id = (select auth.uid()));
create policy rupeeya_transactions_select_own on public.rupeeya_transactions
  for select to authenticated using (user_id = (select auth.uid()));
create policy study_challenges_select_own on public.study_challenges
  for select to authenticated using (user_id = (select auth.uid()));
create policy study_focus_sessions_select_own on public.study_focus_sessions
  for select to authenticated using (user_id = (select auth.uid()));
create policy ai_feature_unlocks_select_own on public.ai_feature_unlocks
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.get_rupeeya_balance()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_balance integer;
begin
  if current_user_id is null then
    raise exception 'Sign in to access your Rupeeya wallet.';
  end if;

  insert into public.rupeeya_wallets (user_id)
  values (current_user_id)
  on conflict (user_id) do nothing;

  select balance into current_balance
  from public.rupeeya_wallets
  where user_id = current_user_id;

  return current_balance;
end;
$$;

create or replace function public.create_study_challenge(
  p_title text,
  p_target_minutes integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  challenge_id uuid;
begin
  if current_user_id is null then
    raise exception 'Sign in to create a challenge.';
  end if;
  if p_title is null or length(trim(p_title)) not between 3 and 120 then
    raise exception 'Challenge titles must be 3 to 120 characters.';
  end if;
  if p_target_minutes is null
    or p_target_minutes < 30
    or p_target_minutes > 180
    or p_target_minutes % 30 <> 0 then
    raise exception 'Challenges must use 30-minute increments from 30 to 180 minutes.';
  end if;

  insert into public.rupeeya_wallets (user_id)
  values (current_user_id)
  on conflict (user_id) do nothing;

  insert into public.study_challenges (user_id, title, target_minutes)
  values (current_user_id, trim(p_title), p_target_minutes)
  returning id into challenge_id;

  return challenge_id;
end;
$$;

create or replace function public.start_focus_session(
  p_mode text,
  p_target_minutes integer default null,
  p_challenge_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  session_id uuid;
  challenge_minutes integer;
begin
  if current_user_id is null then
    raise exception 'Sign in to start a focus session.';
  end if;
  if p_mode not in ('stopwatch', 'timer') then
    raise exception 'Choose stopwatch or timer mode.';
  end if;
  if exists (
    select 1 from public.study_focus_sessions
    where user_id = current_user_id and status = 'running'
  ) then
    raise exception 'Finish or discard your current focus session first.';
  end if;

  if p_challenge_id is not null then
    if p_mode <> 'timer' then
      raise exception 'Challenge sessions use the countdown timer.';
    end if;
    select target_minutes into challenge_minutes
    from public.study_challenges
    where id = p_challenge_id
      and user_id = current_user_id
      and completed_at is null
    for update;
    if not found then
      raise exception 'This challenge is unavailable or already completed.';
    end if;
    p_target_minutes := challenge_minutes;
  elsif p_mode = 'timer' then
    if p_target_minutes is null or p_target_minutes < 1 or p_target_minutes > 180 then
      raise exception 'Choose a timer duration from 1 to 180 minutes.';
    end if;
  elsif p_target_minutes is not null then
    raise exception 'Stopwatch sessions do not use a target duration.';
  end if;

  insert into public.study_focus_sessions (
    user_id, mode, target_minutes, challenge_id
  )
  values (
    current_user_id, p_mode, p_target_minutes, p_challenge_id
  )
  returning id into session_id;

  return session_id;
end;
$$;

create or replace function public.complete_focus_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  focus_session public.study_focus_sessions%rowtype;
  elapsed_seconds integer;
  reward integer := 0;
  current_balance integer;
begin
  if current_user_id is null then
    raise exception 'Sign in to complete a focus session.';
  end if;

  select * into focus_session
  from public.study_focus_sessions
  where id = p_session_id and user_id = current_user_id
  for update;
  if not found then
    raise exception 'This focus session could not be found.';
  end if;
  if focus_session.status = 'completed' then
    select balance into current_balance
    from public.rupeeya_wallets where user_id = current_user_id;
    return jsonb_build_object(
      'awarded_rupeeya', focus_session.awarded_rupeeya,
      'balance', current_balance
    );
  end if;
  if focus_session.status <> 'running' then
    raise exception 'This focus session was already discarded.';
  end if;

  elapsed_seconds := greatest(
    0,
    floor(extract(epoch from (clock_timestamp() - focus_session.started_at)))::integer
  );
  if focus_session.mode = 'timer'
    and elapsed_seconds < focus_session.target_minutes * 60 then
    raise exception 'The countdown has not finished yet.';
  end if;

  if focus_session.challenge_id is not null then
    if elapsed_seconds < focus_session.target_minutes * 60 then
      raise exception 'Complete the full challenge duration before claiming its reward.';
    end if;
    reward := (focus_session.target_minutes / 30) * 10;
    update public.study_challenges
    set completed_at = clock_timestamp()
    where id = focus_session.challenge_id
      and user_id = current_user_id
      and completed_at is null;
    if not found then
      raise exception 'This challenge has already been completed.';
    end if;
  else
    reward := (elapsed_seconds / 1800) * 10;
  end if;

  update public.study_focus_sessions
  set status = 'completed',
      completed_at = clock_timestamp(),
      awarded_rupeeya = reward
  where id = p_session_id;

  insert into public.rupeeya_wallets (user_id)
  values (current_user_id)
  on conflict (user_id) do nothing;

  update public.rupeeya_wallets
  set balance = balance + reward
  where user_id = current_user_id
  returning balance into current_balance;

  if reward > 0 then
    insert into public.rupeeya_transactions (
      user_id, amount, transaction_type, description, reference_type, reference_id
    )
    values (
      current_user_id,
      reward,
      'earned',
      case
        when focus_session.challenge_id is not null then 'Completed a study challenge'
        else 'Completed a focus session'
      end,
      'focus_session',
      p_session_id
    );
  end if;

  return jsonb_build_object(
    'awarded_rupeeya', reward,
    'balance', current_balance
  );
end;
$$;

create or replace function public.cancel_focus_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Sign in to discard a focus session.';
  end if;
  update public.study_focus_sessions
  set status = 'cancelled',
      completed_at = clock_timestamp()
  where id = p_session_id
    and user_id = current_user_id
    and status = 'running';
  if not found then
    raise exception 'This active focus session could not be found.';
  end if;
end;
$$;

create or replace function public.purchase_ai_feature(p_feature_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  feature_price integer;
  current_balance integer;
begin
  if current_user_id is null then
    raise exception 'Sign in to purchase an AI feature.';
  end if;
  if p_feature_key is distinct from 'ai_tutor' then
    raise exception 'This AI feature is not available for purchase yet.';
  end if;
  feature_price := 30;

  insert into public.rupeeya_wallets (user_id)
  values (current_user_id)
  on conflict (user_id) do nothing;

  if exists (
    select 1 from public.ai_feature_unlocks
    where user_id = current_user_id and feature_key = p_feature_key
  ) then
    select balance into current_balance
    from public.rupeeya_wallets where user_id = current_user_id;
    return jsonb_build_object('balance', current_balance, 'already_unlocked', true);
  end if;

  select balance into current_balance
  from public.rupeeya_wallets
  where user_id = current_user_id
  for update;
  if current_balance < feature_price then
    raise exception 'You need % Rupeeya to unlock the AI Tutor.', feature_price;
  end if;

  update public.rupeeya_wallets
  set balance = balance - feature_price
  where user_id = current_user_id
  returning balance into current_balance;

  insert into public.ai_feature_unlocks (user_id, feature_key, price_rupeeya)
  values (current_user_id, p_feature_key, feature_price);

  insert into public.rupeeya_transactions (
    user_id, amount, transaction_type, description, reference_type, reference_id
  )
  select
    current_user_id,
    -feature_price,
    'spent',
    'Permanently unlocked AI Tutor',
    'ai_feature',
    gen_random_uuid();

  return jsonb_build_object('balance', current_balance, 'already_unlocked', false);
end;
$$;

revoke all on function public.get_rupeeya_balance() from public, anon;
revoke all on function public.create_study_challenge(text, integer) from public, anon;
revoke all on function public.start_focus_session(text, integer, uuid) from public, anon;
revoke all on function public.complete_focus_session(uuid) from public, anon;
revoke all on function public.cancel_focus_session(uuid) from public, anon;
revoke all on function public.purchase_ai_feature(text) from public, anon;
grant execute on function public.get_rupeeya_balance() to authenticated;
grant execute on function public.create_study_challenge(text, integer) to authenticated;
grant execute on function public.start_focus_session(text, integer, uuid) to authenticated;
grant execute on function public.complete_focus_session(uuid) to authenticated;
grant execute on function public.cancel_focus_session(uuid) to authenticated;
grant execute on function public.purchase_ai_feature(text) to authenticated;
