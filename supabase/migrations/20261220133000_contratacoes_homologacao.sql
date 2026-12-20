-- ============================================================================
-- Módulo de Contratações, Datas de Homologação e Cruzamento de Documentos
-- ============================================================================

begin;

create table if not exists public.contratacoes_homologacao (
  id                   uuid primary key default gen_random_uuid(),
  candidato_nome       text not null check (length(trim(candidato_nome)) > 0),
  cpf                  text not null default '',
  telefone             text not null default '',
  email_origem         text not null default '',
  email_message_id     text not null default '',
  funcionario_id       uuid references public.funcionarios(id) on delete set null,
  empresa_id           uuid references public.empresas(id) on delete set null,
  empresa_nome         text not null default '',
  cargo                text not null default 'PROMOTOR',
  tipo_contratacao     text not null default 'CLT',
  data_admissao        date,
  data_limite_docs     date,
  data_homologacao     date,
  documentos_entregues jsonb not null default '[]'::jsonb,
  observacoes          text not null default '',
  status               text not null default 'pendente' check (status in ('pendente', 'apto', 'homologado', 'cancelado')),
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now()
);

create index if not exists idx_contratacoes_status on public.contratacoes_homologacao (status);
create index if not exists idx_contratacoes_homologacao_data on public.contratacoes_homologacao (data_homologacao);

alter table public.contratacoes_homologacao enable row level security;

drop policy if exists "systarhget_admin" on public.contratacoes_homologacao;
create policy "systarhget_admin" on public.contratacoes_homologacao
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.contratacoes_homologacao;
create trigger systarhget_auditoria
  after insert or update or delete on public.contratacoes_homologacao
  for each row execute function public.audit_trigger();

commit;
