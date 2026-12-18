-- ============================================================================
-- Modelos de despesas e tomadores de reembolso no banco de dados (Supabase)
-- Permite sincronizar entre vários computadores e usuários administradores.
-- ============================================================================

begin;

create table if not exists public.tomadores_reembolso (
  id           text primary key,
  label        text not null check (length(trim(label)) > 0),
  razao_social text not null default '',
  cnpj         text not null default '',
  endereco     text not null default '',
  contato      text not null default '',
  telefone     text not null default '',
  email        text not null default '',
  spar_empresa text not null default 'temporarios',
  criado_em    timestamptz not null default now()
);

create table if not exists public.modelos_reembolso (
  id           text primary key,
  nome         text not null check (length(trim(nome)) > 0),
  cliente      text not null default '',
  cidade       text not null default 'FORTALEZA',
  tomador_id   text not null default '',
  job          text not null default 'REEMBOLSO',
  descricao    text not null default '',
  tipo_despesa text not null default 'Outras despesas',
  qtd          numeric not null default 1,
  valor_unit   numeric not null default 0,
  criado_em    timestamptz not null default now()
);

alter table public.tomadores_reembolso enable row level security;
alter table public.modelos_reembolso enable row level security;

drop policy if exists "systarhget_admin" on public.tomadores_reembolso;
create policy "systarhget_admin" on public.tomadores_reembolso
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "systarhget_admin" on public.modelos_reembolso;
create policy "systarhget_admin" on public.modelos_reembolso
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.tomadores_reembolso;
create trigger systarhget_auditoria
  after insert or update or delete on public.tomadores_reembolso
  for each row execute function public.audit_trigger();

drop trigger if exists systarhget_auditoria on public.modelos_reembolso;
create trigger systarhget_auditoria
  after insert or update or delete on public.modelos_reembolso
  for each row execute function public.audit_trigger();

insert into public.tomadores_reembolso (id, label, razao_social, cnpj, endereco, contato, telefone, email, spar_empresa)
values
  (
    'sb-monique',
    'SB Serviços Temp. LTDA — Monique Alves (Wella)',
    'SB SERVICOS TEMP. LTDA',
    '02.859.937/0001-42',
    'Av. Brig. Faria Lima, 2369 Conj 1102 Sala 02 - Jardim Paulistano - São Paulo/SP CEP: 01452-922',
    'Monique Alves | Analista sênior',
    '',
    'nsantana@evertrade.com.br',
    'temporarios'
  ),
  (
    'sb-thiago',
    'SB Serviços Temp. LTDA — Thiago Favacho (Ever Promo)',
    'SB SERVICOS TEMP. LTDA',
    '02.859.937/0001-42',
    'Ever Promo Sb Serviços Temp. LTDA - Av. Brig. Faria Lima, 2369 Conj 1102 Sala 02 - Jardim Paulistano - São Paulo/SP CEP: 01452-922',
    'Thiago Favacho | Analista Operacional',
    '11 9 3498-0779',
    'trozario@evertrade.com.br',
    'temporarios'
  )
on conflict (id) do nothing;

insert into public.modelos_reembolso (id, nome, cliente, cidade, tomador_id, job, descricao, tipo_despesa, qtd, valor_unit)
values
  (
    'wella-armazenamento',
    'Wella — Armazenamento MPDV',
    'WELLA',
    'FORTALEZA',
    'sb-monique',
    'ARMAZENAMENTO',
    'ARMAZENAMENTO MPDV {COMPETENCIA}',
    'Outras despesas',
    1,
    380
  ),
  (
    'tirolez-logistica',
    'Tirolez — Logística Fracionada',
    'TIROLEZ',
    'FORTALEZA',
    'sb-thiago',
    'ARMAZENAMENTO',
    'Serviço de Armazenamento Exclusivo e Logística Fracionada ({COMPETENCIA}): Locação de 03 estruturas metálicas verticalizadas de uso estritamente exclusivo. Inclui gestão operacional do estoque com triagem, recebimento, organização manual por SKU e controle de enxoval fracionado.',
    'Outras despesas',
    3,
    150
  ),
  (
    'envios-correios',
    'Envios Correios / Manda Bem',
    '',
    'FORTALEZA',
    '',
    'ENVIOS CORREIOS',
    'Envios de materiais / cartas para promotores - {COMPETENCIA}',
    'Outras despesas',
    1,
    0
  )
on conflict (id) do nothing;

commit;
