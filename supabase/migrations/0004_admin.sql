-- MED26 · 0004 · Admin dashboard support (additive; does not reset or alter existing data)

-- 1. Bind each PDF path to its own bank. Prevents a bank from pointing at another bank's file.
--    NOT VALID: applies to new and changed rows immediately, without scanning existing rows.
alter table public.question_banks
  add constraint question_banks_pdf_path_scoped
  check (pdf_path is null or pdf_path like id::text || '/%') not valid;

-- 2. Atomic bulk import. Validates every item before writing anything, so a bad file
--    never leaves a bank half-imported. 'replace' removes existing questions first.
--    Type checks use IS DISTINCT FROM so a missing key (NULL type) is rejected, not skipped.
create or replace function public.replace_bank_questions(
  p_bank_id uuid,
  p_items jsonb,
  p_mode text default 'append'
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_choices jsonb;
  v_count integer := 0;
  v_base integer := 0;
  v_correct numeric;
begin
  if not public.is_staff() then
    raise exception 'only staff can import questions' using errcode = '42501';
  end if;
  if p_mode not in ('append', 'replace') then
    raise exception 'invalid mode' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.question_banks where id = p_bank_id) then
    raise exception 'bank not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'items must be an array' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) not between 1 and 1000 then
    raise exception 'between 1 and 1000 questions are required' using errcode = 'P0001';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_count := v_count + 1;

    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'question % is not an object', v_count using errcode = 'P0001';
    end if;

    if jsonb_typeof(v_item -> 'body') is distinct from 'string' then
      raise exception 'question % has no body', v_count using errcode = 'P0001';
    end if;
    if char_length(btrim(v_item ->> 'body')) not between 1 and 5000 then
      raise exception 'question % has an invalid body', v_count using errcode = 'P0001';
    end if;

    v_choices := v_item -> 'choices';
    if jsonb_typeof(v_choices) is distinct from 'array' then
      raise exception 'question % has no choices', v_count using errcode = 'P0001';
    end if;
    if jsonb_array_length(v_choices) not between 2 and 10 then
      raise exception 'question % must have 2 to 10 choices', v_count using errcode = 'P0001';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_choices) c
      where jsonb_typeof(c) is distinct from 'string'
         or char_length(btrim(c #>> '{}')) not between 1 and 1000
    ) then
      raise exception 'question % has an invalid choice', v_count using errcode = 'P0001';
    end if;

    if jsonb_typeof(v_item -> 'correct_index') is distinct from 'number' then
      raise exception 'question % has no correct_index', v_count using errcode = 'P0001';
    end if;
    v_correct := (v_item ->> 'correct_index')::numeric;
    if v_correct <> trunc(v_correct) or v_correct < 0 or v_correct >= jsonb_array_length(v_choices) then
      raise exception 'question % has an out-of-range correct_index', v_count using errcode = 'P0001';
    end if;

    if v_item ? 'explanation' and jsonb_typeof(v_item -> 'explanation') not in ('string', 'null') then
      raise exception 'question % has an invalid explanation', v_count using errcode = 'P0001';
    end if;
    if char_length(coalesce(v_item ->> 'explanation', '')) > 5000 then
      raise exception 'question % explanation is too long', v_count using errcode = 'P0001';
    end if;
  end loop;

  if p_mode = 'replace' then
    delete from public.questions where bank_id = p_bank_id;
  else
    select coalesce(max(position) + 1, 0) into v_base from public.questions where bank_id = p_bank_id;
  end if;

  insert into public.questions (bank_id, position, body, choices, correct_index, explanation)
  select
    p_bank_id,
    v_base + (src.ord - 1),
    btrim(src.item ->> 'body'),
    (select jsonb_agg(btrim(c #>> '{}') order by cs.c_ord)
       from jsonb_array_elements(src.item -> 'choices') with ordinality as cs(c, c_ord)),
    (src.item ->> 'correct_index')::integer,
    nullif(btrim(coalesce(src.item ->> 'explanation', '')), '')
  from jsonb_array_elements(p_items) with ordinality as src(item, ord);

  return v_count;
end $$;

revoke execute on function public.replace_bank_questions(uuid, jsonb, text) from public, anon;
grant execute on function public.replace_bank_questions(uuid, jsonb, text) to authenticated;

-- 3. set_user_role (0002) must not be callable by guests.
revoke execute on function public.set_user_role(uuid, public.user_role) from anon;
