-- Tabah Werkstatt | files of a vehicle (owner 25.12.2026 20:51: "the file stays inside the data of the car, the user can open it")
-- New folder <workshop>/fahrzeuge/ in the private bucket workshop-receipts. Who may work with vehicles (area "base") may
-- read and add there. The rules of einkauf, ausgaben and archiv stay as they are; no file can be overwritten or deleted.
begin;

update storage.buckets
   set allowed_mime_types = (select array_agg(distinct t order by t)
                               from unnest(allowed_mime_types || array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/xml','text/vcard']) t)
 where id = 'workshop-receipts' and allowed_mime_types is not null;

drop policy if exists "workshop members add receipts" on storage.objects;
create policy "workshop members add receipts" on storage.objects for insert to authenticated
  with check (bucket_id = 'workshop-receipts' and (storage.foldername(name))[2] in ('einkauf','ausgaben','archiv','fahrzeuge')
    and exists (select 1 from public.company_memberships cm
    where cm.company_id = (storage.foldername(name))[1] and cm.user_id = auth.uid() and cm.active = true));

drop policy if exists "wp staff role files" on storage.objects;
create policy "wp staff role files" on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('workshop-receipts','workshop-backup-files')
         or public.wp_staff_can((storage.foldername(name))[1],
              case when bucket_id = 'workshop-backup-files' then 'admin'
                   when (storage.foldername(name))[2] in ('ausgaben','archiv') then 'books'
                   when (storage.foldername(name))[2] = 'fahrzeuge' then 'base' else 'purchase' end))
  with check (bucket_id not in ('workshop-receipts','workshop-backup-files')
         or public.wp_staff_can((storage.foldername(name))[1],
              case when bucket_id = 'workshop-backup-files' then 'admin'
                   when (storage.foldername(name))[2] in ('ausgaben','archiv') then 'books'
                   when (storage.foldername(name))[2] = 'fahrzeuge' then 'base' else 'purchase' end));

commit;
