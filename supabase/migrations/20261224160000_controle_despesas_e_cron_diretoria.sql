-- Controle de Despesas (lançadas, programadas, recebidas e cobrança de atrasos)
-- + suporte a origem 'diretoria' em logs e tipo 'cobranca_despesa' em cobranças SMTP.

create table if not exists public.controle_despesas (
  id                 uuid primary key default gen_random_uuid(),
  titulo             text not null,
  categoria          text not null default 'Reembolso',
  direcao            text not null default 'a_receber' check (direcao in ('a_receber', 'a_pagar')),
  empresa_nome       text not null default '',
  tomador_id         text,
  tomador_razao      text not null default '',
  contato_nome       text not null default '',
  contato_email      text not null default '',
  contato_telefone   text not null default '',
  competencia        text not null default '',
  numero_documento   text not null default '',
  reembolso_id       uuid references public.reembolsos_emitidos(id) on delete set null,
  valor              numeric(12,2) not null default 0,
  valor_recebido     numeric(12,2) not null default 0,
  data_lancamento    date not null default current_date,
  data_vencimento    date,
  data_programada    date,
  data_recebimento   date,
  status             text not null default 'lancado'
    check (status in ('lancado', 'programado', 'recebido', 'contestada', 'cancelado')),
  forma_pagamento    text not null default '',
  observacoes        text not null default '',
  ultima_cobranca_em timestamptz,
  total_cobrancas    integer not null default 0,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);

create index if not exists idx_controle_despesas_status_venc
  on public.controle_despesas (status, data_vencimento);

create index if not exists idx_controle_despesas_empresa
  on public.controle_despesas (empresa_nome);

create index if not exists idx_controle_despesas_competencia
  on public.controle_despesas (competencia);

create unique index if not exists idx_controle_despesas_reembolso_id
  on public.controle_despesas (reembolso_id)
  where reembolso_id is not null;

alter table public.controle_despesas enable row level security;

drop policy if exists "admin gerencia controle_despesas" on public.controle_despesas;
create policy "admin gerencia controle_despesas"
  on public.controle_despesas
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.controle_despesas;
create trigger systarhget_auditoria
  after insert or update or delete on public.controle_despesas
  for each row execute function public.audit_trigger();

create table if not exists public.despesa_cobrancas (
  id          uuid primary key default gen_random_uuid(),
  despesa_id  uuid not null references public.controle_despesas(id) on delete cascade,
  canal       text not null default 'email' check (canal in ('email', 'whatsapp')),
  para        text not null default '',
  cc          text,
  assunto     text,
  mensagem    text not null default '',
  enviado_por text,
  criado_em   timestamptz not null default now()
);

create index if not exists idx_despesa_cobrancas_despesa_data
  on public.despesa_cobrancas (despesa_id, criado_em desc);

alter table public.despesa_cobrancas enable row level security;

drop policy if exists "admin gerencia despesa_cobrancas" on public.despesa_cobrancas;
create policy "admin gerencia despesa_cobrancas"
  on public.despesa_cobrancas
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.despesa_cobrancas;
create trigger systarhget_auditoria
  after insert or update or delete on public.despesa_cobrancas
  for each row execute function public.audit_trigger();

alter table public.homologacao_cobrancas
  drop constraint if exists homologacao_cobrancas_tipo_check;

alter table public.homologacao_cobrancas
  add constraint homologacao_cobrancas_tipo_check
  check (tipo = any (array['cobranca'::text, 'entrega'::text, 'lote_setor'::text, 'diretoria'::text, 'cobranca_despesa'::text]));

alter table public.homologacao_sync_logs
  drop constraint if exists homologacao_sync_logs_origem_check;

alter table public.homologacao_sync_logs
  add constraint homologacao_sync_logs_origem_check
  check (origem = any (array['cron'::text, 'manual'::text, 'boletim'::text, 'diretoria'::text]));
