insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'study-materials',
  'study-materials',
  false,
  52428800,
  array[
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'image/jpeg',
    'image/png',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav',
    'video/mp4'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'study-audio',
  'study-audio',
  false,
  52428800,
  array['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy study_materials_select_own
  on storage.objects for select to authenticated
  using (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy study_materials_insert_own
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy study_materials_update_own
  on storage.objects for update to authenticated
  using (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy study_materials_delete_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy study_audio_select_own
  on storage.objects for select to authenticated
  using (
    bucket_id = 'study-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy study_audio_insert_own
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'study-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy study_audio_update_own
  on storage.objects for update to authenticated
  using (
    bucket_id = 'study-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'study-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy study_audio_delete_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'study-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
