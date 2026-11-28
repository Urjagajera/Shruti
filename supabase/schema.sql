-- Shruti database setup. Paste this into Supabase → SQL Editor → New query → Run.
-- Safe to run again after updates: it only adds what is missing.

create table if not exists public.books (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '',
  author text not null default '',
  cover_color text,
  texture text,
  font text,
  font_size int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create table if not exists public.pages (
  id uuid primary key,
  book_id uuid not null references public.books (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  position double precision not null default 0,
  text text not null default '',
  image_path text,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);
alter table public.pages add column if not exists chapter_title text not null default '';
alter table public.books add column if not exists cover_path text;
alter table public.books add column if not exists category text not null default '';

-- Bookmarks (kind = 'bookmark') and highlighted passages with notes (kind = 'note')
create table if not exists public.marks (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  page_id uuid not null,
  kind text not null default 'bookmark',
  start_pos int not null default 0,
  end_pos int not null default 0,
  quote text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- Saved words
create table if not exists public.vocab (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  word text not null,
  lang text,
  translations jsonb not null default '[]',
  definition text not null default '',
  sentence text not null default '',
  book_id uuid,
  learned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists books_user_updated on public.books (user_id, updated_at);
create index if not exists pages_user_updated on public.pages (user_id, updated_at);
create index if not exists marks_user_updated on public.marks (user_id, updated_at);
create index if not exists vocab_user_updated on public.vocab (user_id, updated_at);

-- Each user can only see and change their own rows.
alter table public.books enable row level security;
alter table public.pages enable row level security;
alter table public.marks enable row level security;
alter table public.vocab enable row level security;

drop policy if exists "own books" on public.books;
create policy "own books" on public.books
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own pages" on public.pages;
create policy "own pages" on public.pages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own marks" on public.marks;
create policy "own marks" on public.marks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own vocab" on public.vocab;
create policy "own vocab" on public.vocab
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Private bucket for page photos, stored as <user id>/<page id>.jpg
insert into storage.buckets (id, name, public)
values ('page-images', 'page-images', false)
on conflict (id) do nothing;

drop policy if exists "own page images" on storage.objects;
create policy "own page images" on storage.objects
  for all to authenticated
  using (bucket_id = 'page-images' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'page-images' and (storage.foldername(name))[1] = auth.uid()::text);
