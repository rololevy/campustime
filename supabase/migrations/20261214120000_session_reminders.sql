-- =============================================================================
-- CampusTime · Recordatorio de las clases del día siguiente
--
-- Una vez por día (cron de Vercel, 9 de la mañana de Argentina) el servidor
-- pide las clases aceptadas que empiezan al día siguiente y les manda un mail a
-- las dos personas. Cada clase se "reclama" una sola vez: si el cron corre dos
-- veces, la segunda no encuentra nada.
-- =============================================================================

alter table public.sessions add column reminder_sent_at timestamptz;

comment on column public.sessions.reminder_sent_at is 'Cuándo se mandó el recordatorio del día anterior (nulo: todavía no).';

create index sessions_reminder_pending_idx on public.sessions (starts_at)
  where status = 'accepted' and reminder_sent_at is null;

-- Marca y devuelve las clases aceptadas que empiezan entre p_from y p_to y
-- todavía no tuvieron recordatorio. Saltea las de personas suspendidas.
create or replace function public.claim_session_reminders(p_from timestamptz, p_to timestamptz)
returns table (
  session_id uuid,
  starts_at timestamptz,
  duration_minutes integer,
  meeting_url text,
  skill_name text,
  teacher_id uuid,
  teacher_name text,
  learner_id uuid,
  learner_name text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '2 days' then
    raise exception 'invalid_window';
  end if;

  return query
  with claimed as (
    update public.sessions s
       set reminder_sent_at = now()
     where s.status = 'accepted'
       and s.reminder_sent_at is null
       and s.starts_at >= p_from and s.starts_at < p_to
       and exists (select 1 from public.profiles t where t.id = s.teacher_id and t.suspended_at is null)
       and exists (select 1 from public.profiles l where l.id = s.learner_id and l.suspended_at is null)
    returning s.id, s.starts_at, s.duration_minutes, s.meeting_url, s.skill_id, s.teacher_id, s.learner_id
  )
  select c.id, c.starts_at, c.duration_minutes, c.meeting_url, k.name,
         c.teacher_id, coalesce(nullif(t.display_name, ''), 'Alguien'),
         c.learner_id, coalesce(nullif(l.display_name, ''), 'Alguien')
  from claimed c
  join public.skills k on k.id = c.skill_id
  join public.profiles t on t.id = c.teacher_id
  join public.profiles l on l.id = c.learner_id
  order by c.starts_at;
end;
$$;

revoke all on function public.claim_session_reminders(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_session_reminders(timestamptz, timestamptz) to service_role;
