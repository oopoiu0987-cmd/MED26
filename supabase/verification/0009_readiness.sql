-- Read-only metadata check. Run on the separately verified STAGING project.
-- Does not query student data, apply migrations or modify any setting.
select name, to_regclass('public.'||name) is not null as table_exists,
 exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=name and c.relrowsecurity) as rls_enabled
from unnest(array['question_media','question_details','question_reviews','learning_events','flashcard_decks','flashcards','flashcard_reviews','question_reports','activity_log']) name;
select name, exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=name) as rpc_exists
from unnest(array['student_dashboard','review_queue','start_custom_exam','abandon_exam','answer_feedback','staff_overview','ai_import_recover']) name;
select id, public=false as private_bucket, file_size_limit, allowed_mime_types
from storage.buckets where id in ('question-images','question-pdfs','ai-import-pdfs');
select tablename,policyname,cmd from pg_policies
where (schemaname='public' and tablename in ('question_media','question_details','question_reviews','flashcard_reviews','question_reports','activity_log'))
 or (schemaname='storage' and policyname in ('images_read','images_insert','images_delete'))
order by tablename,policyname;
select has_column_privilege('anon','public.questions','correct_index','SELECT') as anon_can_read_answers,
 has_column_privilege('authenticated','public.questions','correct_index','SELECT') as student_can_read_answers;
-- All table_exists/rls_enabled/rpc_exists/private_bucket values must be true.
-- Both *_can_read_answers must be false. These checks do not prove project isolation:
-- separately compare staging/production project references in the management console.
