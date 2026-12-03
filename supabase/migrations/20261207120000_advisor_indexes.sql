-- Auditoría previa a la beta: índices para las claves foráneas que señaló el
-- Performance Advisor de Supabase (unindexed_foreign_keys). Sin estos índices,
-- borrar un perfil obliga a recorrer toda la tabla para aplicar el
-- "on delete set null" / "on delete cascade".

create index if not exists audit_log_actor_idx on public.audit_log (actor_id);
create index if not exists reviews_reviewer_idx on public.reviews (reviewer_id);
