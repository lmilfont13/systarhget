-- Pacotes 2 e 3: Régua Automática de Cobrança, Faturamento Recorrente,
-- Links Mágicos para Promotores e suporte de auditoria/logs.

-- 1) Configuração da Régua Automática de Cobrança
create table if not exists public.regua_cobranca_config (
  id                          text primary key default 'padrao',
  ativa                       boolean not null default true,
  modo                        text not null default 'aprovar'
    check (modo in ('aprovar', 'automatico')),
  dias_antes                  integer not null default 2,
  dias_apos_cobranca          integer not null default 1,
  dias_escalonamento          integer[] not null default array[5, 10],
  cc_escalonamento            text not null default '',
  follow_up_homologacao_ativo boolean not null default true,
  homologacao_dias_clt        integer not null default 3,
  clientes_automaticos        jsonb not null default '[]'::jsonb,
  atualizado_em               timestamptz not null default now()
);

insert into public.regua_cobranca_config (id)
values ('padrao')
on conflict (id) do nothing;

alter table public.regua_cobranca_config enable row level security;

drop policy if exists "admin gerencia regua_cobranca_config" on public.regua_cobranca_config;
create policy "admin gerencia regua_cobranca_config"
  on public.regua_cobranca_config
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.regua_cobranca_config;
create trigger systarhget_auditoria
  after insert or update or delete on public.regua_cobranca_config
  for each row execute function public.audit_trigger();

-- 2) Fila de disparos da Régua Automática
create table if not exists public.regua_cobranca_fila (
  id              uuid primary key default gen_random_uuid(),
  origem          text not null check (origem in ('despesa', 'homologacao')),
  despesa_id      uuid references public.controle_despesas(id) on delete cascade,
  contratacao_id  uuid references public.contratacoes_homologacao(id) on delete cascade,
  etapa           text not null,
  cliente         text not null default '',
  para            text not null default '',
  cc              text not null default '',
  assunto         text not null,
  corpo           text not null,
  status          text not null default 'pendente'
    check (status in ('pendente', 'enviado', 'ignorado', 'cancelado', 'erro')),
  erro            text,
  enviado_em      timestamptz,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);

create unique index if not exists idx_regua_fila_despesa_etapa
  on public.regua_cobranca_fila (despesa_id, etapa)
  where despesa_id is not null and status in ('pendente', 'enviado');

create index if not exists idx_regua_fila_status_criado
  on public.regua_cobranca_fila (status, criado_em desc);

alter table public.regua_cobranca_fila enable row level security;

drop policy if exists "admin gerencia regua_cobranca_fila" on public.regua_cobranca_fila;
create policy "admin gerencia regua_cobranca_fila"
  on public.regua_cobranca_fila
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.regua_cobranca_fila;
create trigger systarhget_auditoria
  after insert or update or delete on public.regua_cobranca_fila
  for each row execute function public.audit_trigger();

-- 3) Despesas Recorrentes Mensais
create table if not exists public.despesas_recorrentes (
  id                uuid primary key default gen_random_uuid(),
  nome              text not null,
  titulo_modelo     text not null,
  categoria         text not null default 'Armazenamento',
  direcao           text not null default 'a_receber'
    check (direcao in ('a_receber', 'a_pagar')),
  empresa_nome      text not null default '',
  tomador_id        text,
  tomador_razao     text not null default '',
  contato_nome      text not null default '',
  contato_email     text not null default '',
  contato_telefone  text not null default '',
  valor             numeric(12,2) not null default 0,
  dia_vencimento    integer not null default 15
    check (dia_vencimento between 1 and 28),
  forma_pagamento   text not null default 'PIX',
  ativo             boolean not null default true,
  observacoes       text not null default '',
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);

insert into public.despesas_recorrentes (
  nome, titulo_modelo, categoria, direcao, empresa_nome, tomador_id,
  valor, dia_vencimento, forma_pagamento, ativo, observacoes
)
select * from (
  values
    (
      'Wella — Armazenamento MPDV',
      'Armazenamento MPDV {COMPETENCIA}',
      'Armazenamento',
      'a_receber',
      'WELLA',
      'sb-monique',
      380.00::numeric,
      15,
      'PIX',
      true,
      'Faturamento recorrente mensal de armazenamento MPDV.'
    ),
    (
      'Tirolez — Logística Fracionada',
      'Serviço de Armazenamento Exclusivo e Logística Fracionada ({COMPETENCIA})',
      'Armazenamento',
      'a_receber',
      'TIROLEZ',
      'sb-thiago',
      450.00::numeric,
      15,
      'PIX',
      true,
      'Locação de 03 estruturas metálicas verticalizadas exclusivas.'
    )
) as s (nome, titulo_modelo, categoria, direcao, empresa_nome, tomador_id, valor, dia_vencimento, forma_pagamento, ativo, observacoes)
where not exists (select 1 from public.despesas_recorrentes);

alter table public.despesas_recorrentes enable row level security;

drop policy if exists "admin gerencia despesas_recorrentes" on public.despesas_recorrentes;
create policy "admin gerencia despesas_recorrentes"
  on public.despesas_recorrentes
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.despesas_recorrentes;
create trigger systarhget_auditoria
  after insert or update or delete on public.despesas_recorrentes
  for each row execute function public.audit_trigger();

-- 4) Links Mágicos de Autoatendimento para Promotores
create table if not exists public.promotor_links_magicos (
  id                  uuid primary key default gen_random_uuid(),
  token               text unique not null,
  tipo                text not null check (tipo in ('termo_ativos', 'foto_aso', 'recebimento_kit')),
  colaborador_nome    text not null,
  cpf                 text,
  telefone            text,
  empresa_nome        text,
  contratacao_id      uuid references public.contratacoes_homologacao(id) on delete set null,
  exame_id            uuid references public.exames_medicos(id) on delete set null,
  funcionario_id      uuid references public.funcionarios(id) on delete set null,
  titulo              text not null,
  descricao           text not null default '',
  itens_lista         jsonb not null default '[]'::jsonb,
  status              text not null default 'pendente'
    check (status in ('pendente', 'concluido', 'expirado', 'cancelado')),
  assinatura_base64   text,
  comprovante_base64  text,
  comprovante_nome    text,
  observacao_promotor text,
  concluido_em        timestamptz,
  expira_em           timestamptz not null default (now() + interval '15 days'),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now()
);

create index if not exists idx_promotor_links_token
  on public.promotor_links_magicos (token);

create index if not exists idx_promotor_links_contratacao
  on public.promotor_links_magicos (contratacao_id);

create index if not exists idx_promotor_links_exame
  on public.promotor_links_magicos (exame_id);

alter table public.promotor_links_magicos enable row level security;

drop policy if exists "admin gerencia promotor_links_magicos" on public.promotor_links_magicos;
create policy "admin gerencia promotor_links_magicos"
  on public.promotor_links_magicos
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.promotor_links_magicos;
create trigger systarhget_auditoria
  after insert or update or delete on public.promotor_links_magicos
  for each row execute function public.audit_trigger();

-- 5) Estender check constraints existentes para 'regua_cobranca'
alter table public.homologacao_cobrancas
  drop constraint if exists homologacao_cobrancas_tipo_check;

alter table public.homologacao_cobrancas
  add constraint homologacao_cobrancas_tipo_check
  check (tipo = any (array[
    'cobranca'::text,
    'entrega'::text,
    'lote_setor'::text,
    'diretoria'::text,
    'cobranca_despesa'::text,
    'regua_cobranca'::text
  ]));

alter table public.homologacao_sync_logs
  drop constraint if exists homologacao_sync_logs_origem_check;

alter table public.homologacao_sync_logs
  add constraint homologacao_sync_logs_origem_check
  check (origem = any (array[
    'cron'::text,
    'manual'::text,
    'boletim'::text,
    'diretoria'::text,
    'regua_cobranca'::text
  ]));
