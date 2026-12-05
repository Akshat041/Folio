create table public.posts (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  entry jsonb not null check (jsonb_typeof(entry) = 'object')
);
create index posts_owner_date on public.posts (user_id, created_at desc, id);
alter table public.posts enable row level security;
create policy "Owners manage their posts" on public.posts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 52428800);
create policy "Owners manage their files" on storage.objects for all to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
