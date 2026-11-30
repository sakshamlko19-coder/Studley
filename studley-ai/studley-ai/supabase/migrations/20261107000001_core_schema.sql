create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);

create table public.study_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  collection_id uuid,
  title text not null check (length(trim(title)) between 1 and 240),
  original_filename text not null,
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 0 and 52428800),
  source_url text,
  tags text[] not null default '{}',
  processing_status text not null default 'pending'
    check (processing_status in ('pending', 'processing', 'ready', 'failed', 'unsupported')),
  processing_error text,
  extracted_at timestamptz,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (storage_path),
  foreign key (collection_id, user_id)
    references public.collections (id, user_id) on delete set null (collection_id)
);

create table public.material_chunks (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  material_id uuid not null,
  chunk_index integer not null check (chunk_index >= 0),
  content text not null check (length(content) > 0),
  search_vector tsvector generated always as (to_tsvector('english', content)) stored,
  created_at timestamptz not null default now(),
  unique (material_id, chunk_index),
  foreign key (material_id, user_id)
    references public.study_materials (id, user_id) on delete cascade
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  material_id uuid,
  collection_id uuid,
  title text not null default 'Untitled note' check (length(title) <= 240),
  content text not null default '',
  note_type text not null default 'note'
    check (note_type in ('note', 'summary', 'revision', 'chapter')),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (material_id, user_id)
    references public.study_materials (id, user_id) on delete set null (material_id),
  foreign key (collection_id, user_id)
    references public.collections (id, user_id) on delete set null (collection_id)
);

create table public.flashcard_decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  material_id uuid,
  title text not null check (length(trim(title)) between 1 and 240),
  topic text,
  difficulty text not null default 'mixed'
    check (difficulty in ('easy', 'medium', 'hard', 'mixed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (material_id, user_id)
    references public.study_materials (id, user_id) on delete set null (material_id)
);

create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  deck_id uuid not null,
  front text not null check (length(trim(front)) between 1 and 4000),
  back text not null check (length(trim(back)) between 1 and 8000),
  difficulty text not null default 'medium'
    check (difficulty in ('easy', 'medium', 'hard')),
  mastered boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (deck_id, user_id)
    references public.flashcard_decks (id, user_id) on delete cascade
);

create table public.flashcard_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  flashcard_id uuid not null,
  confidence smallint not null check (confidence between 1 and 5),
  reviewed_at timestamptz not null default now(),
  foreign key (flashcard_id, user_id)
    references public.flashcards (id, user_id) on delete cascade
);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  material_id uuid,
  title text not null check (length(trim(title)) between 1 and 240),
  difficulty text not null default 'medium'
    check (difficulty in ('easy', 'medium', 'hard')),
  question_types text[] not null default '{multiple_choice}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (material_id, user_id)
    references public.study_materials (id, user_id) on delete set null (material_id)
);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  quiz_id uuid not null,
  question_type text not null
    check (question_type in ('multiple_choice', 'true_false', 'short_answer')),
  prompt text not null check (length(trim(prompt)) between 1 and 4000),
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  correct_answer text not null,
  explanation text not null default '',
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  unique (quiz_id, position),
  unique (id, quiz_id, user_id),
  foreign key (quiz_id, user_id)
    references public.quizzes (id, user_id) on delete cascade
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  quiz_id uuid not null,
  score numeric(5, 2) check (score between 0 and 100),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  foreign key (quiz_id, user_id)
    references public.quizzes (id, user_id) on delete cascade,
  unique (id, quiz_id, user_id),
  check (completed_at is null or completed_at >= started_at)
);

create table public.quiz_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  attempt_id uuid not null,
  quiz_id uuid not null,
  question_id uuid not null,
  answer text not null default '',
  is_correct boolean,
  feedback text not null default '',
  created_at timestamptz not null default now(),
  unique (attempt_id, question_id),
  foreign key (attempt_id, quiz_id, user_id)
    references public.quiz_attempts (id, quiz_id, user_id) on delete cascade,
  foreign key (question_id, quiz_id, user_id)
    references public.quiz_questions (id, quiz_id, user_id) on delete cascade
);

create table public.mind_maps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  material_id uuid,
  title text not null check (length(trim(title)) between 1 and 240),
  graph jsonb not null default '{"nodes":[],"edges":[]}'::jsonb
    check (jsonb_typeof(graph) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (material_id, user_id)
    references public.study_materials (id, user_id) on delete set null (material_id)
);

create table public.podcasts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  material_id uuid,
  title text not null check (length(trim(title)) between 1 and 240),
  script text not null default '',
  audio_path text,
  status text not null default 'script_pending'
    check (status in ('script_pending', 'script_ready', 'audio_pending', 'ready', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (material_id, user_id)
    references public.study_materials (id, user_id) on delete set null (material_id)
);

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  material_id uuid,
  topic text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  foreign key (material_id, user_id)
    references public.study_materials (id, user_id) on delete set null (material_id),
  check (ended_at is null or ended_at >= started_at)
);

create index study_materials_user_created_idx on public.study_materials (user_id, created_at desc);
create index study_materials_user_collection_idx on public.study_materials (user_id, collection_id);
create index study_materials_user_status_idx on public.study_materials (user_id, processing_status);
create index material_chunks_search_idx on public.material_chunks using gin (search_vector);
create index material_chunks_user_material_idx on public.material_chunks (user_id, material_id);
create index notes_user_updated_idx on public.notes (user_id, updated_at desc);
create index flashcard_decks_user_created_idx on public.flashcard_decks (user_id, created_at desc);
create index flashcards_deck_idx on public.flashcards (user_id, deck_id);
create index flashcard_reviews_user_reviewed_idx on public.flashcard_reviews (user_id, reviewed_at desc);
create index quizzes_user_created_idx on public.quizzes (user_id, created_at desc);
create index quiz_questions_quiz_position_idx on public.quiz_questions (user_id, quiz_id, position);
create index quiz_attempts_user_completed_idx on public.quiz_attempts (user_id, completed_at desc);
create index mind_maps_user_updated_idx on public.mind_maps (user_id, updated_at desc);
create index podcasts_user_created_idx on public.podcasts (user_id, created_at desc);
create index study_sessions_user_started_idx on public.study_sessions (user_id, started_at desc);
create index study_sessions_user_topic_idx on public.study_sessions (user_id, topic);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'user_settings',
    'collections',
    'study_materials',
    'notes',
    'flashcard_decks',
    'flashcards',
    'quizzes',
    'mind_maps',
    'podcasts'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      table_name || '_set_updated_at',
      table_name
    );
  end loop;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', '')
  );
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon;
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'user_settings',
    'collections',
    'study_materials',
    'material_chunks',
    'notes',
    'flashcard_decks',
    'flashcards',
    'flashcard_reviews',
    'quizzes',
    'quiz_questions',
    'quiz_attempts',
    'quiz_answers',
    'mind_maps',
    'podcasts',
    'study_sessions'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('grant all on public.%I to service_role', table_name);
    execute format(
      'create policy users_manage_own_rows on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      table_name
    );
  end loop;
end;
$$;
