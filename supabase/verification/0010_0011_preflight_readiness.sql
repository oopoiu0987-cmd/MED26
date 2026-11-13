-- READ ONLY. Combined preflight and readiness for PR #5 (migrations 0010 and 0011).
-- Returns ONE JSON object. Performs no writes, no DDL, and no settings changes.
-- Expected BEFORE applying 0010/0011: every "0010_*" and "0011_*" marker is false.
-- Expected AFTER applying both: every marker and check is true, counts match the baseline.
select jsonb_build_object(
 'markers', jsonb_build_object(
   '0009_tables_and_rls', (select count(*) = 9 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relrowsecurity and c.relname in ('question_media','question_details','question_reviews','learning_events','flashcard_decks','flashcards','flashcard_reviews','question_reports','activity_log')),
   '0009_questions_archived_at', exists(select 1 from information_schema.columns where table_schema='public' and table_name='questions' and column_name='archived_at'),
   '0010_untimed_exam_stays_open', exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname='public' and p.proname='answer_available' and pg_get_functiondef(p.oid) like '%time_limit_seconds = 0%'),
   '0011_exam_status', exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname='exam_status'),
   '0011_abandon_open_exam', exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname='abandon_open_exam'),
   '0011_blocked_answer_code', exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname='public' and p.proname='check_answer' and pg_get_functiondef(p.oid) like '%answer blocked: exam open%')
 ),
 'readiness', jsonb_build_object(
   'buckets', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'private', public = false, 'limit', file_size_limit) order by id), '[]'::jsonb)
       from storage.buckets where id in ('question-pdfs','question-images','ai-import-pdfs')),
   'anon_can_read_correct_index', has_column_privilege('anon','public.questions','correct_index','SELECT'),
   'student_can_read_correct_index', has_column_privilege('authenticated','public.questions','correct_index','SELECT'),
   'anon_can_run_exam_status', coalesce(to_regprocedure('public.exam_status(uuid)') is not null and has_function_privilege('anon','public.exam_status(uuid)','EXECUTE'), false),
   'anon_can_run_abandon_open_exam', coalesce(to_regprocedure('public.abandon_open_exam(uuid)') is not null and has_function_privilege('anon','public.abandon_open_exam(uuid)','EXECUTE'), false),
   'rpcs_present', (select jsonb_object_agg(name, exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
       where n.nspname='public' and p.proname=name)) from unnest(array['check_answer','answer_feedback','start_exam','start_custom_exam','finish_exam','save_exam_answer','review_queue','student_dashboard','staff_overview','ai_import_recover']) name)
 ),
 'counts', jsonb_build_object(
   'auth_users', (select count(*) from auth.users),
   'profiles', (select count(*) from public.profiles),
   'owners', (select count(*) from public.profiles where role = 'owner'),
   'subjects', (select count(*) from public.subjects),
   'lessons', (select count(*) from public.lessons),
   'question_banks', (select count(*) from public.question_banks),
   'questions', (select count(*) from public.questions),
   'progress', (select count(*) from public.progress),
   'bookmarks', (select count(*) from public.bookmarks),
   'quiz_attempts', (select count(*) from public.quiz_attempts),
   'attempts_open', (select count(*) from public.quiz_attempts where status = 'in_progress'),
   'storage_objects', (select count(*) from storage.objects)
 ),
 'migration_level', jsonb_build_object(
   '0006', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='question_count'),
   '0007', (select count(*) = 5 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('ai_import_settings','ai_import_jobs','ai_import_batches','ai_import_calls','ai_import_requests')),
   '0008', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='ai_import_recover')
 )
) as preflight_readiness;
