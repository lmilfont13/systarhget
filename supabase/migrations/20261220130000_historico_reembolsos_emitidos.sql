-- ============================================================================
-- Histórico e numeração única compartilhada de Recibos / NDs / Formulários SPAR
-- ============================================================================

begin;

create table if not exists public.reembolsos_emitidos (
  id               uuid primary key default gen_random_uuid(),
  numero           integer not null,
  numero_formatado text not null,
  cliente          text not null default '',
  competencia      text not null default '',
  documento_tipo   text not null default 'recibo',
  tomador_razao    text not null default '',
  total            numeric not null default 0,
  itens            jsonb not null default '[]'::jsonb,
  dados            jsonb not null default '{}'::jsonb,
  criado_em        timestamptz not null default now()
);

create index if not exists idx_reembolsos_emitidos_numero on public.reembolsos_emitidos (numero desc);
create index if not exists idx_reembolsos_emitidos_criado_em on public.reembolsos_emitidos (criado_em desc);

alter table public.reembolsos_emitidos enable row level security;

drop policy if exists "systarhget_admin" on public.reembolsos_emitidos;
create policy "systarhget_admin" on public.reembolsos_emitidos
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.reembolsos_emitidos;
create trigger systarhget_auditoria
  after insert or update or delete on public.reembolsos_emitidos
  for each row execute function public.audit_trigger();

commit;
