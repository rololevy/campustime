-- =============================================================================
-- CampusTime · Consentimiento, exportación y borrado de la cuenta (Ley 25.326)
--
-- * accept_terms: guarda qué versión de los Términos y la Política de
--   privacidad aceptó cada persona y cuándo (consentimiento expreso).
-- * export_my_data: todos los datos de la persona en un JSON (derecho de
--   acceso). No incluye los reportes hechos sobre ella (protegen a quien
--   reportó) ni datos internos de moderación.
-- * prepare_account_deletion: antes de borrar la cuenta (eso lo hace el
--   servidor con la API de Auth), cancela las clases abiertas con
--   devolución, para que nadie quede con créditos reservados, y borra sus
--   entradas de la lista de espera. El resto se borra en cascada; los
--   movimientos de créditos quedan anonimizados y el saldo va al fondo
--   solidario (trigger existente).
-- =============================================================================

alter table public.profiles
  add column terms_version text check (char_length(terms_version) <= 32),
  add column terms_accepted_at timestamptz;

comment on column public.profiles.terms_version is
  'Versión de los Términos y la Política de privacidad que la persona aceptó (solo con accept_terms).';

create or replace function public.accept_terms(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_version is null or p_version !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'invalid_version';
  end if;
  update public.profiles
     set terms_version = p_version, terms_accepted_at = now()
   where id = auth.uid();
end;
$$;

create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_account uuid;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select a.id into v_account from public.credit_accounts a where a.owner_id = v_me;

  return jsonb_build_object(
    'generated_at', now(),
    'login', (select jsonb_build_object('email', u.email, 'created_at', u.created_at) from auth.users u where u.id = v_me),
    'profile', (
      select jsonb_build_object('display_name', p.display_name, 'bio', p.bio, 'role_type', p.role_type,
                                'created_at', p.created_at, 'suspended_at', p.suspended_at,
                                'terms_version', p.terms_version, 'terms_accepted_at', p.terms_accepted_at)
      from public.profiles p where p.id = v_me
    ),
    'affiliations', coalesce((
      select jsonb_agg(jsonb_build_object('email', a.email, 'status', a.status, 'institution', i.name, 'campus', c.name,
                                          'verified_at', a.verified_at) order by a.created_at)
      from public.affiliations a
      left join public.institutions i on i.id = a.institution_id
      left join public.campuses c on c.id = a.campus_id
      where a.user_id = v_me
    ), '[]'::jsonb),
    'skills', coalesce((
      select jsonb_agg(jsonb_build_object('skill', s.name, 'direction', us.direction, 'level', us.level,
                                          'description', us.description) order by s.name)
      from public.user_skills us join public.skills s on s.id = us.skill_id
      where us.user_id = v_me
    ), '[]'::jsonb),
    'availability', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', a.weekday, 'start', a.start_time, 'end', a.end_time)
                       order by a.weekday, a.start_time)
      from public.availability_slots a where a.user_id = v_me
    ), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'role', case when se.teacher_id = v_me then 'teacher' else 'learner' end,
               'with', coalesce(o.display_name, ''), 'skill', k.name, 'starts_at', se.starts_at,
               'duration_minutes', se.duration_minutes, 'status', se.status, 'note', se.note,
               'meeting_url', se.meeting_url, 'paid', se.paid, 'dispute_reason', se.dispute_reason,
               'created_at', se.created_at) order by se.starts_at)
      from public.sessions se
      join public.skills k on k.id = se.skill_id
      left join public.profiles o on o.id = case when se.teacher_id = v_me then se.learner_id else se.teacher_id end
      where v_me in (se.teacher_id, se.learner_id)
    ), '[]'::jsonb),
    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'with', coalesce(o.display_name, ''),
               'messages', coalesce((
                 select jsonb_agg(jsonb_build_object('from', case when m.sender_id = v_me then 'me' else 'other' end,
                                                     'body', m.body, 'sent_at', m.created_at) order by m.created_at)
                 from public.messages m where m.conversation_id = c.id
               ), '[]'::jsonb)) order by c.created_at)
      from public.conversations c
      left join public.profiles o on o.id = case when c.user_a = v_me then c.user_b else c.user_a end
      where v_me in (c.user_a, c.user_b)
    ), '[]'::jsonb),
    'reviews_written', coalesce((
      select jsonb_agg(jsonb_build_object('about', coalesce(o.display_name, ''), 'rating', r.rating, 'comment', r.comment,
                                          'created_at', r.created_at) order by r.created_at)
      from public.reviews r left join public.profiles o on o.id = r.reviewee_id
      where r.reviewer_id = v_me
    ), '[]'::jsonb),
    'reviews_about_me', coalesce((
      select jsonb_agg(jsonb_build_object('rating', r.rating, 'comment', r.comment, 'created_at', r.created_at)
                       order by r.created_at)
      from public.reviews r
      where r.reviewee_id = v_me and private.review_is_public(r.published_at, r.session_id)
    ), '[]'::jsonb),
    'credits', jsonb_build_object(
      'balance_minutes', (select a.balance_minutes from public.credit_accounts a where a.id = v_account),
      'held_minutes', (select a.held_minutes from public.credit_accounts a where a.id = v_account),
      'movements', coalesce((
        select jsonb_agg(jsonb_build_object('kind', m.kind, 'minutes', case when m.to_account = v_account then m.minutes else -m.minutes end,
                                            'memo', m.memo, 'created_at', m.created_at) order by m.created_at)
        from public.credit_movements m
        where v_account is not null and v_account in (m.from_account, m.to_account)
      ), '[]'::jsonb)
    ),
    'blocked_people', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(p.display_name, ''), 'since', b.created_at))
      from public.blocks b left join public.profiles p on p.id = b.blocked_id
      where b.blocker_id = v_me
    ), '[]'::jsonb),
    'reports_made', coalesce((
      select jsonb_agg(jsonb_build_object('context', r.context, 'reason', r.reason, 'details', r.details,
                                          'status', r.status, 'created_at', r.created_at) order by r.created_at)
      from public.reports r where r.reporter_id = v_me
    ), '[]'::jsonb),
    'domain_requests', coalesce((
      select jsonb_agg(jsonb_build_object('domain', d.domain, 'university_name', d.university_name, 'status', d.status,
                                          'created_at', d.created_at))
      from public.domain_requests d where d.requested_by = v_me
    ), '[]'::jsonb),
    'waitlist', coalesce((
      select jsonb_agg(jsonb_build_object('email', w.email, 'university_name', w.university_name,
                                          'wants_to_teach', w.wants_to_teach, 'wants_to_learn', w.wants_to_learn,
                                          'consent_version', w.consent_version, 'consented_at', w.consented_at))
      from public.waitlist_entries w
      where lower(w.email) in (select lower(u.email) from auth.users u where u.id = v_me
                               union select lower(a.email) from public.affiliations a where a.user_id = v_me)
    ), '[]'::jsonb),
    'staff_role', (select s.role from public.staff_roles s where s.user_id = v_me)
  );
end;
$$;

create or replace function public.prepare_account_deletion()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_session record;
  v_cancelled integer := 0;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Clases abiertas (pedidas, aceptadas o en disputa): se devuelven las reservas.
  for v_session in
    select s.id from public.sessions s
    where s.status in ('requested', 'accepted', 'disputed') and v_me in (s.teacher_id, s.learner_id)
  loop
    perform private.refund_session(v_session.id, 'cancelled');
    update public.sessions set cancelled_at = now(), cancelled_by = v_me where id = v_session.id;
    v_cancelled := v_cancelled + 1;
  end loop;

  delete from public.waitlist_entries w
   where lower(w.email) in (select lower(u.email) from auth.users u where u.id = v_me
                            union select lower(a.email) from public.affiliations a where a.user_id = v_me);

  return v_cancelled;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.accept_terms(text)',
    'public.export_my_data()',
    'public.prepare_account_deletion()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;
