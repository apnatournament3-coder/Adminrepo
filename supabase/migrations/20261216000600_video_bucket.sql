-- Result proof is a full screen recording; the private `proofs` bucket only accepts
-- images up to 12 MB, so video uploads always failed. Add a dedicated video bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 209715200, array['video/mp4','video/webm','video/quicktime','video/x-matroska','video/3gpp'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists videos_insert on storage.objects;
create policy videos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists videos_read on storage.objects;
create policy videos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'videos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_checker() or public.is_admin()
    )
  );

drop policy if exists videos_delete on storage.objects;
create policy videos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);
