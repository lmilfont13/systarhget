-- Fila dedicada de Exames Médicos (ASO) integrada às homologações e admissões.
create table if not exists public.exames_medicos (
  id uuid primary key default gen_random_uuid(),
  contratacao_id uuid references public.contratacoes_homologacao(id) on delete set null,
  funcionario_id uuid references public.funcionarios(id) on delete set null,
  empresa_id uuid references public.empresas(id) on delete set null,
  colaborador_nome text not null,
  cpf text,
  telefone text,
  empresa_nome text,
  tipo_exame text not null default 'Demissional'
    check (tipo_exame in ('Admissional', 'Demissional', 'Periódico', 'Retorno ao Trabalho', 'Mudança de Função')),
  status text not null default 'solicitar'
    check (status in ('solicitar', 'encaminhado', 'agendado', 'realizado', 'faltou', 'dispensado', 'cancelado')),
  clinica_nome text,
  clinica_endereco text,
  data_agendamento date,
  horario text,
  data_realizacao date,
  resultado text,
  email_origem text,
  email_message_id text,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_exames_medicos_status_data
  on public.exames_medicos (status, data_agendamento asc);

create index if not exists idx_exames_medicos_contratacao
  on public.exames_medicos (contratacao_id);

alter table public.exames_medicos enable row level security;

drop policy if exists "admin gerencia exames_medicos" on public.exames_medicos;
create policy "admin gerencia exames_medicos"
  on public.exames_medicos
  for all
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.exames_medicos;
create trigger systarhget_auditoria
  after insert or update or delete on public.exames_medicos
  for each row execute function public.audit_trigger();
