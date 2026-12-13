-- Task Organizer image references: private Supabase Storage bucket.
-- Run once in Supabase Dashboard → SQL Editor after schema.sql has installed
-- public.is_owner(). Safe to re-run.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-images', 'task-images', false, 3145728, array['image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "task images owner select" on storage.objects;
create policy "task images owner select" on storage.objects
  for select to authenticated
  using (bucket_id = 'task-images' and public.is_owner());

drop policy if exists "task images owner insert" on storage.objects;
create policy "task images owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'task-images' and public.is_owner());

drop policy if exists "task images owner update" on storage.objects;
create policy "task images owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'task-images' and public.is_owner())
  with check (bucket_id = 'task-images' and public.is_owner());

drop policy if exists "task images owner delete" on storage.objects;
create policy "task images owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'task-images' and public.is_owner());
