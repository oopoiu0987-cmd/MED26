-- MED26 · 0003 · Private PDF storage for question banks
-- Bucket is private (public = false), PDF-only and capped at 20 MB.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-pdfs', 'question-pdfs', false, 20971520, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Read: staff always; guests and students only for PDFs of visible banks.
create policy question_pdfs_read on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'question-pdfs'
    and (
      public.is_staff()
      or exists (
        select 1 from public.question_banks b
        where b.pdf_path = storage.objects.name and public.is_bank_visible(b.id)
      )
    )
  );

create policy question_pdfs_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'question-pdfs' and public.is_staff());

create policy question_pdfs_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'question-pdfs' and public.is_staff())
  with check (bucket_id = 'question-pdfs' and public.is_staff());

create policy question_pdfs_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'question-pdfs' and public.is_staff());
